import {readFile,writeFile,rename} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {lists,localTimestamp,verifyDates} from './queries.mjs';
import {validatePages} from './table.mjs';
import {reconcile,weeklyWindow} from './calendar.mjs';
import {datesIn,cardCustomer} from './schedule.mjs';

const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const allCategories=['followups','open_items','future_tasks'];
export function buildManifest(state,load){
  const {start,cutoff,id,done,errors}=state;
  const window=weeklyWindow(start,cutoff), sources=[],records=[];
  if(!state.menu?.length||state.stopped||hash(window)!==hash(state.window)) throw Error('RUN_UNVERIFIED');
  const manifest={report_mode:'weekly',account_key:id,scope_verified:true,start,cutoff,
    open_items_scope:'period_related',scope_disclosure:'未完成事项仅覆盖本期记录涉及事项，未做全历史盘点',
    sources,records};
  const gap=(name,covers,evidence,calendar=false)=>sources.push({name,covers,status:'blocked',evidence,calendar});
  function add(name,covers,pages,total,evidence,convert,calendar=false){
    const src={name,covers,total,status:'complete',filters_verified:true,evidence,pages:[],omitted:[]};
    const seen=new Set();
    sources.push(src);
    for(const p of pages){
      src.pages.push({number:p.number,count:p.rows.length,fingerprint:hash(p.rows),last:p.last??!p.next});
      for(const [i,row] of p.rows.entries()){
        const ref=name+' p'+p.number+' r'+(i+1);
        const record=convert(row,p.number,i);
        if(typeof record==='string'){
          src.omitted.push({kind:'excluded',reason:ref+' '+record});
          continue;
        }
        const key=hash([name,record]);
        if(seen.has(key)){
          src.omitted.push({kind:'duplicate',ref:key,reason:ref+' 同来源字段完全一致，合并展示，待复核'});
          gap(ref+' 重复疑点',covers,'无稳定事件编号，不能确认实际发生次数',calendar);
          continue;
        }
        seen.add(key);
        records.push({source:name,evidence:ref,event_key:key,fallback_key:key,weekly_fact:false,...record});
      }
    }
  }
  for(const [key,[path,,fields]] of Object.entries(lists)){
    const fresh=key.startsWith('new'),visit=key==='visit';
    const covers=fresh?['new_records']:visit?['open_items']:['followups','open_items'];
    if(!done[key]){gap(path,covers,errors[key]||'未完成');continue}
    const data=load(key), {total,pages,field,size}=data;
    if(data.path!==path||data.start!==window.start||data.end!==window.end||
       field!==(visit?'打卡日期':'创建时间')) throw Error('QUERY_MISMATCH');
    validatePages(pages,total);
    for(const p of pages){
      const [run,query,columns,count,capacity]=JSON.parse(p.scope);
      if(run!==id||hash(columns)!==hash(fields)||count!==total||size!==capacity||
        hash(JSON.parse(query).slice(0,4))!==hash([path,field,data.start,data.end])||
        p.rows.length!==Math.min(size,total-size*(p.number-1))) throw Error('PAGE_SCOPE');
    }
    const problem=verifyDates(pages,key,window);
    if(problem){gap(path,covers,problem);continue}
    add(path,covers,pages,total,[path,field,data.start,data.end].join(' '),r=>{
      const at=localTimestamp(visit?r.time:r.created);
      if(at>cutoff) return '晚于截止时间';
      if(['草稿','作废','取消','已取消'].includes(r.status)) return r.status;
      if(fresh||visit) return {...r,event_at:at,weekly_fact:true,usage:visit?'打卡':'新增档案'};
      return {...r,created_at:at,usage:'按录入时间，实际跟进日期另核'};
    });
  }
  const dates=datesIn(window);
  const cards=new Map();
  if(!state.departments?.length) gap('日程范围',allCategories,errors.calendar||'未核实',true);
  for(const dept of state.departments||[]){
    for(const month of new Set(dates.map(d=>d.slice(0,7)))){
      const name='calendar/'+dept+'/'+month;
      if(!done[name]){gap(name,allCategories,errors[name]||'未完成',true);continue}
      const {days,groups,department}=load(name);
      if(dept!==department||hash(days.map(d=>d.date))!==hash(dates.filter(d=>d.startsWith(month)))||
         groups.some(g=>!days.some(d=>d.date===g.date))) throw Error('CALENDAR_DATES');
      add(name,['future_tasks','open_items'],[{number:1,last:true,rows:days}],days.length,
        state.calendarPath+' 日期及页签合计',d=>({event_at:d.date,text:'日程合计'+d.count,usage:'日期对账，不计入事项'}));
      for(const d of days){
        const gs=groups.filter(g=>g.date===d.date);
        if(gs.reduce((n,g)=>n+g.total,0)!==d.count||(d.count&&
            (gs.length!==2||!['个人跟进','陪同拜访'].every(t=>gs.some(g=>g.tab===t))))) throw Error('DAY_TOTAL');
        const boundary=d.date===window.end&&!cutoff.endsWith('23:59:59+08:00')&&d.count;
        const detailKey='detail/'+dept+'/'+d.date;
        const details=boundary&&done[detailKey]?load(detailKey):[];
        const slot=(tab,number,index)=>JSON.stringify([tab,number,index]);
        const bySlot=new Map(details.map(x=>[slot(x.tab,x.number,x.index),x]));
        if(boundary&&(details.length!==d.count||bySlot.size!==d.count||gs.some(g=>g.pages.some(p=>
          p.rows.some((row,i)=>{
            const item=bySlot.get(slot(g.tab,p.number,i));
            return !item||!localTimestamp(item.start)||!item.start.startsWith(d.date+' ')||
              !item.customer||cardCustomer(row,!dept)!==item.customer;
          }))))){
          gap(detailKey,['open_items','followups'],errors[detailKey]||'截止日详情未核实',true);
          continue;
        }
        for(const g of gs){
          if(!g.total) continue;
          if(reconcile(g.pages).length!==g.total) throw Error('TAB_TOTAL');
          const future=d.date>=window.nextStart;
          const source=[dept||'个人',d.date,g.tab].join('/');
          add(source,[future?'future_tasks':'open_items'],g.pages,g.total,state.calendarPath+' '+source,(row,n,i)=>{
            const detail=bySlot.get(slot(g.tab,n,i));
            if(detail&&localTimestamp(detail.start)>cutoff) return '计划时间晚于截止';
            const customer=detail?.customer||cardCustomer(row,!dept);
            const signature=hash([d.date,customer,row.text]);
            if(cards.has(signature)&&cards.get(signature)!==source)
              gap(source+' 跨来源疑点 '+n+'-'+i,[future?'future_tasks':'open_items'],
                '同日同客户同文另见 '+cards.get(signature)+'，核实前不合计',true);
            cards.set(signature,source);
            return {...row,...detail,customer,event_at:detail?localTimestamp(detail.start):d.date,
              executor:row.text.match(/跟进人[：:]\s*([^\n]+)/)?.[1],usage:future?'下周日程':'本期日程，非实际跟进次数'};
          },true);
        }
      }
    }
  }
  for(const [name,covers,evidence] of [
    ['业务日期覆盖',['followups'],'列表按创建时间筛选，跨期补录及实际执行日期需另核'],
    ['阶段变更',['stage_changes'],'核对有变更主张的相关客户及可见历史，不能由当前阶段推断']
  ]) sources.push({name,covers,status:'pending',evidence});
  return manifest;
}

export async function prepare(dir,python='python3'){
  const read=async f=>JSON.parse(await readFile(join(dir,f+'.json'),'utf8'));
  const state=await read('run'), data=new Map();
  for(const [name,sum] of Object.entries(state.done)){
    const value=await read(hash(name));
    if(hash(value)!==sum) throw Error('CHECKPOINT_MISMATCH');
    data.set(name,value);
  }
  const m=buildManifest(state,k=>data.get(k));
  const save=async (file,text)=>{
    const path=join(dir,file);
    await writeFile(path+'.tmp',text,{mode:0o600});
    await rename(path+'.tmp',path);
  };
  await save('manifest.json',JSON.stringify(m));
  const audit=spawnSync(python,['-B',fileURLToPath(new URL('./audit.py',import.meta.url)),join(dir,'manifest.json')],
    {encoding:'utf8',maxBuffer:16*1024*1024});
  if(![0,2].includes(audit.status)) throw Error('AUDIT_FAILED_OR_PYTHON_MISSING');
  const result=JSON.parse(audit.stdout);
  await save('audit.json',audit.stdout);
  const {balances,categories,issues}=result;
  const summary={start:m.start,cutoff:m.cutoff,departments:state.departments?.length,
    elapsedMs:state.elapsedMs,rounds:state.rounds,errors:state.errors,categories,issues,
    lists:Object.fromEntries(Object.values(lists).map(([name])=>[name,balances[name]||null])),
    pending:m.sources.filter(s=>s.status==='pending').map(s=>s.name),
    calendar:m.records.filter(r=>r.usage.startsWith('本期日程')).length,
    next:m.records.filter(r=>r.usage==='下周日程').length};
  if(!state.calendarVisited||m.sources.some(s=>s.calendar&&s.covers.includes('open_items')))
    summary.calendar=null;
  if(!state.calendarVisited||categories.future_tasks!=='complete') summary.next=null;
  const facts=m.records.filter(r=>!r.usage.startsWith('日期对账')).map(r=>{
    const {event_key,fallback_key,source,...record}=r;
    return record;
  });
  await save('brief.json',JSON.stringify({summary,disclosure:m.scope_disclosure,facts}));
  await save('setup.md',['https://crm.wpglb.com/','ego '+state.egoVersion,'运行 '+state.id,
    '采集区间 '+m.start+' 至 '+m.cutoff,'已读取可见菜单，日期筛选与分页按来源核验。',
    ...m.sources.map(s=>[s.name,s.status,s.evidence].join(' ')),
    '首次详情、试读、原文与建议的人工核对结果需另记。'].join('\n'));
  return summary;
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const summary=await prepare(resolve(process.argv[2]),process.argv[3]);
  console.log(JSON.stringify(summary));
  if(summary.issues.length) process.exitCode=2;
}
