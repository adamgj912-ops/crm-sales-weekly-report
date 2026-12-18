import {mkdir,readFile,writeFile,rename} from 'node:fs/promises';
import {join,isAbsolute} from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {withReadOnly} from './readonly.mjs';
import {weeklyWindow} from './calendar.mjs';
import {lists,weeklyList,until} from './queries.mjs';
import {openSchedule,openMonth,collectMonth,datesIn,boundaryDetails,closeFailedDetail} from './schedule.mjs';
import {prepare} from './prepare.mjs';

const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const local=t=>new Date(t+8*3600000).toISOString().slice(0,19)+'+08:00';
const sourceErrors=new Set([
  'HEADER_CHANGED','ROW_SHAPE_CHANGED','INVALID_CHECKPOINT','PAGE_REPEATED','REPEATED_PAGE',
  'TOTAL_CHANGED','INCOMPLETE_PAGES','EXTRA_PAGE','PAGE_LIMIT_REACHED','EARLY_LAST','PREMATURE_LAST',
  'EMPTY_PAGE','PAGE_MISSING','COVERAGE_MISMATCH','PERSONAL_STATUS_CHANGED','CARD_CHANGED',
  'READ_ONLY_WAIT_TIMEOUT','READ_ONLY_REQUEST_DENIED'
]);
function sourceError(message){
  const code=message.match(/^[A-Z_]{3,}/)?.[0]||'';
  if(sourceErrors.has(code)||/^(UNVERIFIED_|FAILED_QUERY_|CALENDAR_|TABLE_|PAGER_|MONTH_|DETAIL_|DATE_FILTER_|FILTER_RESET_|MENU_|PICKER_)/.test(code))
    return message.match(/^[A-Z_]+(?: p\d+ r\d+)?/)[0];
  return null;
}
export function period(start,cutoff=local(Date.now())){
  const end=Date.parse(cutoff);
  start??=local(end-((new Date(end+8*3600000).getUTCDay()+6)%7)*86400000).slice(0,10)+'T00:00:00+08:00';
  if(![start,cutoff].every(t=>Number.isFinite(Date.parse(t))&&local(Date.parse(t))===t)||
    !start.endsWith('T00:00:00+08:00')||end-Date.parse(start)>=7*86400000) throw Error('WEEKLY_PERIOD_REQUIRED');
  return {start,cutoff,window:weeklyWindow(start,cutoff)};
}

async function write(dir,name,data){
  const file=join(dir,name+'.json');
  await writeFile(file+'.tmp',JSON.stringify(data),{mode:0o600});
  await rename(file+'.tmp',file);
}

// One task, one dedicated page. A resume is explicit, never a lookup of the latest directory.
export async function runWeekly(task,{root,start,cutoff,resume,egoVersion='unknown'}={}){
  const started=Date.now(), id=resume||randomUUID();
  if(!isAbsolute(root)||!/^[0-9a-f-]{36}$/.test(id)||task.spaceId==null) throw Error('INVALID_RUN');
  const dir=join(root,'work','crm-sales-weekly-report',id);
  const read=async name=>JSON.parse(await readFile(join(dir,name+'.json'),'utf8'));
  let state;
  if(resume){
    state=await read('run');
    if(state.id!==resume||state.space!==task.spaceId||state.stopped||
      start&&start!==state.start||cutoff&&cutoff!==state.cutoff) throw Error('RUN_MISMATCH');
  }else{
    await mkdir(join(dir,'..'),{recursive:true,mode:0o700});
    await mkdir(dir,{mode:0o700});
    state={id,space:task.spaceId,egoVersion,...period(start,cutoff),done:{},errors:{},times:[],rounds:0};
  }
  const {window}=state;
  const persist=()=>write(dir,'run',state);
  state.rounds++;
  await persist();
  console.log('weekly',id);
  const scope=await withReadOnly(task,async page=>{
    const s=await page.snapshot();
    if(!s.includes('客户关系管理')||/登录密码|请登录|验证码登录/.test(s)) throw Error('LOGIN_REQUIRED');
    const v=await until(page,w=>w.menu.length>0,'MENU');
    if(v.dialog) throw Error('DIALOG_REVIEW_REQUIRED');
    if(!Number.isFinite(v.documentStart)||resume&&v.documentStart!==state.documentStart)
      throw Error('DOCUMENT_CHANGED');
    state.documentStart=v.documentStart;
    return v.menu.map(([n,,parent])=>parent?parent+'/'+n:n);
  });
  if(resume&&digest(scope)!==digest(state.menu)) throw Error('VISIBLE_SCOPE_CHANGED');
  state.menu=scope;
  if(resume&&state.departments){
    const live=await withReadOnly(task,openSchedule);
    if(live.path!==state.calendarPath||digest(live.departments)!==digest(state.departments))
      throw Error('DEPARTMENTS_CHANGED');
  }
  await persist();

  // Keep checkpoint files private until the protected callback has successfully exited.
  async function step(key,work){
    const file=digest(key);
    if(state.done[key]){
      const data=await read(file);
      if(digest(data)!==state.done[key]) throw Error('CHECKPOINT_MISMATCH');
      return data;
    }
    const before=Date.now();
    let prior=[];
    if(state.partial?.[key]){
      prior=await read(file+'-partial');
      if(digest(prior)!==state.partial[key]) throw Error('CHECKPOINT_MISMATCH');
    }
    let pending;
    const save=async data=>{
      await write(dir,file+'-partial',data);
      pending=digest(data);
    };
    try{
      const data=await withReadOnly(task,page=>work(page,prior,save));
      await write(dir,file,data);
      state.done[key]=digest(data);
      delete state.errors[key];
      if(state.partial) delete state.partial[key];
      return data;
    }catch(e){
      const message=String(e.message);
      const reason=sourceError(message);
      state.errors[key]=reason||'BROWSER_ERROR';
      if(!reason){
        state.stopped=true;
        throw e;
      }
      state.partial??={};
      if(!/^(UNVERIFIED_|READ_ONLY_WAIT_TIMEOUT)/.test(reason)) delete state.partial[key];
      else if(pending) state.partial[key]=pending;
      if(message.startsWith('READ_ONLY_REQUEST_DENIED')) console.log(key,message);
      return null;
    }finally{
      state.times.push({key,ms:Date.now()-before});
      await persist();
    }
  }
  for(const key of Object.keys(lists)){
    if(!scope.includes(lists[key][0])){state.errors[key]='MENU_NOT_VISIBLE';continue}
    await step(key,async (page,prior,save)=>{
      const pages=prior.slice();
      return weeklyList(page,key,window,id,prior,async p=>{pages.push(p);await save(pages)});
    });
  }
  const finish=async()=>{
    state.elapsedMs=(state.elapsedMs||0)+Date.now()-started;
    await persist();
    return {dir,elapsedMs:state.elapsedMs,rounds:state.rounds,completed:Object.keys(state.done).length,errors:state.errors};
  };
  if(state.calendarVisited&&!Object.keys(state.errors).some(k=>k.includes('/'))) return finish();
  if(!scope.some(p=>/^日程安排\/(个人|部门)跟进日程$/.test(p))){
    state.errors.calendar='MENU_NOT_VISIBLE';
    return finish();
  }
  let calendar;
  try{
    calendar=await withReadOnly(task,openSchedule);
    delete state.errors.calendar;
  }catch(e){
    const reason=e.message==='DEPARTMENT_SCOPE'?e.message:sourceError(String(e.message));
    if(!reason||state.departments) throw e;
    state.errors.calendar=reason;
    return finish();
  }
  if(state.departments&&digest(state.departments)!==digest(calendar.departments)) throw Error('DEPARTMENTS_CHANGED');
  state.departments=calendar.departments;
  state.calendarPath=calendar.path;
  state.months=[...new Set(datesIn(window).map(d=>d.slice(0,7)))];
  await persist();
  for(const department of calendar.ordered) for(const month of state.months){
    const key='calendar/'+department+'/'+month;
    const data=await step(key,(page,prior,save)=>collectMonth(page,{department,month,scope:calendar,
      window,refresh:Boolean(resume)||!calendar.fresh,prior,save}));
    if(!data||state.cutoff.endsWith('23:59:59+08:00')||!data.days.some(d=>d.date===window.end&&d.count)) continue;
    const detailKey='detail/'+department+'/'+window.end;
    const details=await step(detailKey,async page=>{
      if(resume){
        const live=await openMonth(page,department,month,calendar,true);
        if(live.days.find(d=>d.date===window.end)?.count!==data.days.find(d=>d.date===window.end)?.count)
          throw Error('CALENDAR_CHANGED');
      }
      return boundaryDetails(page,data,window.end);
    });
    if(!details) await withReadOnly(task,closeFailedDetail);
  }
  state.calendarVisited=true;
  return finish();
}

export async function weeklyReport(task,options){
  const result=await runWeekly(task,options);
  const before=Date.now();
  const summary=await prepare(result.dir,options.python);
  return {...summary,dir:result.dir,prepareMs:Date.now()-before};
}
