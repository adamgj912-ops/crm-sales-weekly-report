import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {withReadOnly,allowedRequest} from './readonly.mjs';
import {tableLast} from './table.mjs';
import {dateScope,menuIndex,pager,lists} from './queries.mjs';
import {period,weeklyReport} from './weekly.mjs';
import {datesIn,parseTabs,parseDetail,closeFailedDetail,collectMonth} from './schedule.mjs';
import {buildManifest} from './prepare.mjs';

const origin='https://crm.wpglb.com';
const queue=[],commands=[];
const raw={url:async()=>origin,cdp:async m=>commands.push(m),events:async()=>queue.splice(0),
  evaluate:async(fn,arg)=>{assert.notEqual(arg,undefined);return fn===tableLast}};
const task={spaceId:'example',tabs:async()=>[{label:'p1',url:origin,openedBy:'agent'}],page:()=>raw};
const path='crmSchedule/getSchedulePage';
const paused=(id,url=origin+'/api/wpglb-crm/'+path,method='POST')=>({
  method:'Fetch.requestPaused',params:{networkId:id,requestId:id,request:{url,method},resourceType:'XHR'}});
const finish=(id,status)=>[
  {method:'Network.responseReceived',params:{requestId:id,response:{status}}},
  {method:'Network.loadingFinished',params:{requestId:id}}];

test('ego no-argument reader, stale, failed, concurrent, reversed and fresh completions',async()=>{
  await withReadOnly(task,async p=>{
    assert.equal(await p.evaluate(tableLast),true);
    queue.push(paused('old'),...finish('old',200));
    const before=await p.mark();
    assert.deepEqual(p.finishedSince(before),{});
    queue.push(paused('A'),paused('B'),...finish('B',500),...finish('A',200));
    const after=await p.mark();
    assert.equal(p.finishedSince(before)[path],false);
    queue.push(paused('C'));
    await p.mark();
    assert.deepEqual(p.finishedSince(after),{});
    queue.push(...finish('C',200));
    await p.mark();
    assert.equal(p.finishedSince(after)[path],true);
    const pair=await p.mark();
    queue.push(paused('D'),paused('E'),...finish('E',200),...finish('D',200));
    await p.mark();
    assert.equal(p.finishedSince(pair)[path],true);
    queue.push(paused('old'));
    const stale=await p.mark();
    queue.push(paused('new'),...finish('new',200),...finish('old',200));
    await p.mark();
    assert.equal(p.finishedSince(stale)[path],false);
  });
  assert(commands.includes('Network.disable'));
});

test('home HEAD remains blocked and business HEAD/POST is fatal',async()=>{
  const h=paused('head',origin+'/','HEAD');
  assert(!allowedRequest(h.params));
  commands.length=0;
  await withReadOnly(task,async()=>{queue.push(h)});
  assert(commands.includes('Fetch.failRequest')&&!commands.includes('Fetch.continueRequest'));
  for(const [path,method] of [['/api/unknown','HEAD'],['/?x=1','HEAD'],['/','POST']])
    await assert.rejects(withReadOnly(task,async()=>queue.push(paused('x',origin+path,method))),/REQUEST_DENIED/);
});

test('schedule attachment metadata stays denied and isolated to the detail dialog',async()=>{
  const url=origin+'/api/wpglb-oss/fileStorage/listFileByCode';
  const attachment=paused('file',url);
  const t={...task,page:()=>({...raw,click:async()=>{}})};
  assert(!allowedRequest(attachment.params));
  commands.length=0;
  await withReadOnly(t,async p=>{await p.action('calendarDetail');queue.push(attachment)});
  assert(commands.includes('Fetch.failRequest')&&!commands.includes('Fetch.continueRequest'));
  await assert.rejects(withReadOnly(t,async()=>queue.push(attachment)),/REQUEST_DENIED/);
  for(const bad of [paused('extra',url+'?other'),paused('wrong',url,'PUT'),paused('unknown',url+'/save')]){
    await assert.rejects(withReadOnly(t,async p=>{await p.action('calendarDetail');queue.push(bad)}),/REQUEST_DENIED/);
  }
});

const start='2026-12-28T00:00:00+08:00',cutoff='2026-12-30T12:00:00+08:00';
const win=period(undefined,cutoff);
test('a cached empty month must be queried before reuse, even when other departments are complete',async()=>{
  const scope={departments:['A','B'],path:'日程安排/部门跟进日程',fresh:false};
  const view={path:scope.path,department:'A',month:'2026-12',tabs:[1,2]};
  const actions=[];
  const page={
    mark:async()=>0,
    action:async(k,v)=>{actions.push([k,v]);view.department=v},
    finishedSince:()=>({'crmSchedule/getCalendarSummary':true,'crmSchedule/getScheduleStatistics':true,
      'crmSchedule/getSchedulePage':true}),
    evaluate:async fn=>fn.name==='monthPlan'?{departments:scope.departments,days:datesIn(win.window)
      .filter(d=>d.startsWith(view.month)).map(date=>({date,count:0}))}:{...view}
  };
  const opts={scope,department:'A',month:'2026-12',window:win.window};
  const result=await collectMonth(page,opts);
  assert.deepEqual(actions,[['department','B'],['department','A']]);
  assert.equal(result.days.length,3);
  view.month='2027-01';
  page.finishedSince=()=>({'crmSchedule/getCalendarSummary':false});
  await assert.rejects(collectMonth(page,{...opts,month:view.month}),/FAILED_QUERY/);
});
test('Monday, next week and exact date scope, zero-row list and same-name menu',()=>{
  assert.equal(win.start,start);
  assert.deepEqual(datesIn(win.window).slice(-2),['2027-01-09','2027-01-10']);
  assert.throws(()=>period(start,'2027-01-04T00:00:00+08:00'));
  const dates=[{name:'创建时间',start:'2026-12-28',end:'2026-12-30'}];
  const v={dates,tags:[],filters:[['开始日期',dates[0].start],['结束日期',dates[0].end]]};
  assert(dateScope(v,'创建时间',win.window.start,win.window.end));
  v.filters.push(['customerCode','x']);
  assert(!dateScope(v,'创建时间',win.window.start,win.window.end));
  assert.deepEqual(pager({pager:['共 0 条记录'],size:['20条/页']}),{total:0,size:20});
  const menu=[['个人跟进',false,'线索管理'],['个人跟进',true,'客户管理']];
  assert.equal(menuIndex(menu,'客户管理/个人跟进').index,1);
  assert.throws(()=>menuIndex([...menu,menu[1]],'客户管理/个人跟进'));
});

test('two tabs and exact customer on cutoff day',()=>{
  const v={heading:'2026年12月30日 日程安排',tabs:[['个人跟进 (1)',true],['陪同拜访 (0)',false]]};
  const day={label:'2026年12月30日日程',count:1};
  assert.equal(parseTabs(v,day).length,2);
  assert.equal(parseTabs(v,{...day,count:2}),null);
  const row={text:'ABC\n线索',status:'已完成'};
  const s='dialog "日程详情"\n'+['日程详情','计划','已完成','客户/线索','ABC','负责人','甲','开始时间',
    '2026-12-30 10:30:20'].map(x=>'text "'+x+'"').join('\n');
  assert.equal(parseDetail(s,row,'2026-12-30').owner,'甲');
  assert.throws(()=>parseDetail(s,{...row,text:'ABCX'},'2026-12-30'));
  assert.throws(()=>parseDetail(s,{...row,text:'XYZ\nABC'},'2026-12-30'));
  assert.throws(()=>parseDetail(s.replace('text "甲"',''),row,'2026-12-30'));
  const personal={...row,text:'已完成\nABC\n客户'};
  assert.equal(parseDetail(s,personal,'2026-12-30',true).customer,'ABC');
  assert.equal(parseDetail(s+'\ntext "计划备注"\ntext "第一行"\ntext "附件"\ntext "附件列表加载失败"',row,'2026-12-30').note,'第一行');
  assert.equal(parseDetail(['日程详情','计划','已完成','客户/线索','ABC','负责人','甲','开始时间',
    '2026-12-30 10:30:20','计划备注','第一行','第二行','关 闭'],row,'2026-12-30').note,'第一行\n第二行');
});

test('clean up only a verified failed schedule detail',async()=>{
  let dialog=1;
  const page={evaluate:async()=>({dialog}),snapshot:async()=>'dialog "other"',
    action:async name=>{assert.equal(name,'closeDetail');dialog=0}};
  await assert.rejects(closeFailedDetail(page),/DIALOG_REVIEW_REQUIRED/);
  page.snapshot=async()=>'dialog "日程详情"';
  await closeFailedDetail(page);
  assert.equal(dialog,0);
});

test('manifest balances cutoff, draft and duplicate, blocks cross-tab overlap and missing days',()=>{
  const state={...win,id:'task',menu:['线索管理'],departments:['D'],done:{lead:true},errors:{}};
  const query=JSON.stringify([lists.lead[0],'创建时间',win.window.start,win.window.end,[]]);
  const row={customer:'a',status:'完成',created:'2026-12-30 12:00:00',text:'A'};
  const rows=[row,row,{...row,status:'草稿'},{...row,created:'2026-12-30 12:00:01'}];
  const data={lead:{path:lists.lead[0],field:'创建时间',total:4,size:20,start:win.window.start,end:win.window.end,
    pages:[{scope:JSON.stringify([state.id,query,lists.lead[2],4,20]),number:1,rows,last:true}]}};
  for(const month of ['2026-12','2027-01']){
    const k='calendar/D/'+month;
    const days=datesIn(win.window).filter(d=>d.startsWith(month)).map(date=>({date,count:date==='2027-01-04'?2:0}));
    const groups=month==='2026-12'?[]:['个人跟进','陪同拜访'].map(tab=>({date:'2027-01-04',tab,total:1,
      pages:[{number:1,total:1,next:false,rows:[{status:'未开始',text:'同一客户\n跟进人：甲'}]}]}));
    data[k]={department:'D',days,groups};state.done[k]=true;
  }
  const m=buildManifest(state,k=>data[k]);
  assert.equal(m.records.filter(r=>r.source===lists.lead[0]).length,1);
  assert.equal(m.sources[0].omitted.length,3);
  assert(m.sources.some(s=>s.status==='blocked'&&s.name.includes('跨来源')));
  data['calendar/D/2026-12'].days.pop();
  assert.throws(()=>buildManifest(state,k=>data[k]),/CALENDAR_DATES/);
});

test('bad filters and incomplete check-ins do not erase valid unrelated rows',()=>{
  const state={...win,id:'task',menu:['线索管理'],done:{newlead:true,visit:true},errors:{}};
  const {start,end}=win.window;
  const visit={created:'2026-12-30',time:''};
  function load(key){
    const [path,,fields]=lists[key],field=key==='visit'?'打卡日期':'创建时间';
    const query=JSON.stringify([path,field,start,end,[]]);
    const scope=JSON.stringify([state.id,query,fields,1,20]);
    const row=key==='visit'?visit:{created:'2026-12-30 09:00:00'};
    return {path,field,total:1,size:20,start,end,pages:[{scope,number:1,rows:[row],last:true}]};
  }
  for(const time of ['','2026-12-20 11:00:00','2026-12-29 10:00:00','2026-12-30 24:00:00']){
    visit.time=time;
    const m=buildManifest(state,load);
    assert.equal(m.records.length,1);
    assert.equal(m.records[0].source,lists.newlead[0]);
    assert.equal(m.sources.find(s=>s.name===lists.visit[0]).status,'blocked');
  }
  visit.time='2026-12-30 12:00:01';
  const src=buildManifest(state,load).sources.find(s=>s.name===lists.visit[0]);
  assert.equal(src.status,'complete');
  assert.equal(src.omitted.length,1);
});

test('cutoff detail count alone cannot prove the identity of every card',()=>{
  const key='calendar/A/2026-12', date=win.window.end, detail='detail/A/'+date;
  const state={...win,id:'x',menu:['日程安排'],departments:['A'],done:{[key]:true,[detail]:true},errors:{}};
  const days=datesIn(win.window).filter(d=>d.startsWith('2026-12')).map(d=>({date:d,count:d===date?2:0}));
  const tab='个人跟进',rows=[{text:'A'},{text:'B'}];
  const groups=[{date,tab,total:2,pages:[{number:1,total:2,next:false,rows}]},{date,tab:'陪同拜访',total:0,pages:[]}];
  const item={tab,number:1,index:0,customer:'A',start:date+' 09:00:00'};
  const m=buildManifest(state,k=>k===key?{days,groups,department:'A'}:[item,item]);
  assert(m.sources.some(s=>s.name===detail&&s.status==='blocked'));
  assert(!m.records.some(r=>r.customer));
});

test('an unverified calendar entry cannot produce a zero total or prevent the offline audit',async()=>{
  const root=await mkdtemp(join(tmpdir(),'weekly-test-'));
  const browser={...raw,snapshot:async()=>'客户关系管理',evaluate:async()=>({
    menu:[['部门跟进日程',true,'日程安排']],path:'日程安排/部门跟进日程',documentStart:123,
    month:'2026-12',department:'A',departments:['B'],tabs:[1,2],heading:'day'
  })};
  try{
    const summary=await weeklyReport({...task,page:()=>browser},{root,start:win.start,cutoff});
    assert.equal(summary.errors.calendar,'DEPARTMENT_SCOPE');
    assert.equal(summary.calendar,null);
    assert.equal(summary.next,null);
  }finally{await rm(root,{recursive:true,force:true})}
});
