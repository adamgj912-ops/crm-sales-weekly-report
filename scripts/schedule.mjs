import {monthPlan,planDays,collectDay,readCalendarPage,reconcile} from './calendar.mjs';
import {navigate,change,until,localTimestamp} from './queries.mjs';
import {readView} from './view.mjs';

const daily='crmSchedule/getSchedulePage';
const monthly=['crmSchedule/getCalendarSummary','crmSchedule/getScheduleStatistics',daily];
export function datesIn(window){
  const dates=[];
  for(const [a,b] of [[window.start,window.end],[window.nextStart,window.nextEnd]]){
    for(let day=a;day<=b;day=new Date(Date.parse(day)+86400000).toISOString().slice(0,10)) dates.push(day);
  }
  return dates;
}

export function parseTabs(v,day){
  if(v.heading!==day.label.slice(0,-2)+' 日程安排'||v.tabs.length!==2) return null;
  const tabs=v.tabs.map(([text,active])=>{
    const m=text.match(/^(个人跟进|陪同拜访)\s*\((\d+)\)$/);
    return m&&{tab:m[1],total:Number(m[2]),active};
  });
  if(!tabs.every(Boolean)||tabs[0].tab===tabs[1].tab||tabs[0].total+tabs[1].total!==day.count||
     tabs.filter(t=>t.active).length!==1) return null;
  return tabs;
}

export async function openSchedule(page){
  const {menu}=await page.evaluate(readView);
  const has=name=>menu.some(([n,,p])=>p==='日程安排'&&n===name);
  const team=has('部门跟进日程');
  if(!team&&!has('个人跟进日程')) throw Error('NO_CALENDAR_MENU');
  const path='日程安排/'+(team?'部门':'个人')+'跟进日程';
  const mark=await page.mark();
  const v=await navigate(page,path,[],w=>w.month&&w.heading&&w.tabs.length===2&&Boolean(w.department)===team);
  const departments=team?v.departments:[''];
  if(!departments.includes(v.department)||new Set(departments).size!==departments.length) throw Error('DEPARTMENT_SCOPE');
  const fresh=monthly.every(k=>page.finishedSince(mark)[k]);
  // A cached department view must switch away before it can be verified again.
  const ordered=departments.filter(d=>d!==v.department);
  if(fresh) ordered.unshift(v.department);
  else ordered.push(v.department);
  return {path,departments,ordered,fresh};
}

export async function openMonth(page,department,month,scope,refresh){
  let v=await page.evaluate(readView);
  const ready=w=>w.path===scope.path&&w.department===department&&w.tabs.length===2&&w.month;
  if(v.department!==department){
    v=await change(page,()=>page.action('department',department),monthly,ready,'DEPARTMENT');
    refresh=false;
  }
  if(refresh&&v.month===month){
    // A resume can skip every other department as already complete.
    const other=scope.departments.find(d=>d!==department);
    if(other){
      await change(page,()=>page.action('department',other),monthly,
        w=>w.path===scope.path&&w.department===other,'DEPARTMENT_REFRESH');
      v=await change(page,()=>page.action('department',department),monthly,ready,'DEPARTMENT');
    }else{
      v=await change(page,()=>page.action('month','下个月'),monthly,
        w=>ready(w)&&w.month!==month,'MONTH_REFRESH');
    }
  }
  const seen=new Set();
  while(v.month!==month){
    const before=v.month;
    if(!before||seen.has(before)||seen.size>=12) throw Error('CALENDAR_MONTH_RANGE');
    seen.add(before);
    v=await change(page,()=>page.action('month',before<month?'下个月':'上个月'),monthly,
      w=>ready(w)&&w.month!==before,'MONTH');
  }
  const m=await page.evaluate(monthPlan,{department,month});
  if(JSON.stringify(m.departments)!==JSON.stringify(department?scope.departments:[])) throw Error('DEPARTMENTS_CHANGED');
  return m;
}

async function dayTabs(page,department,day){
  const ready=v=>v.department===department&&parseTabs(v,day);
  const heading=day.label.slice(0,-2)+' 日程安排';
  let v=await page.evaluate(readView);
  const previous=v.heading!==heading?(await page.calendarState()).previousRows:null;
  if(v.heading!==heading) v=await change(page,()=>page.action('day',day.label),[daily],ready,'DAY');
  else v=await until(page,ready,'DAY_TABS');
  return {heading,tabs:parseTabs(v,day),previous};
}

async function openTab(page,department,day,tab,number,action){
  const ready=v=>v.department===department&&v.calendarPage===number&&
    parseTabs(v,day)?.some(t=>t.active&&t.tab===tab.tab&&t.total===tab.total);
  return action?change(page,action,[daily],ready,'CALENDAR_PAGE'):until(page,ready,'TAB');
}

export async function collectMonth(page,{department,month,scope,window,refresh=!scope.fresh,prior=[],save=async()=>{}}){
  const plan=await openMonth(page,department,month,scope,refresh);
  const dates=new Set(datesIn(window));
  const days=plan.days.filter(d=>dates.has(d.date));
  const groups=[];
  for(const day of planDays(days,window)){
    const {tabs,heading,previous}=await dayTabs(page,department,day);
    for(const t of tabs){
      const item={date:day.date,tab:t.tab,total:t.total,pages:[]};
      groups.push(item);
      if(!t.total) continue;
      let v=await page.evaluate(readView);
      const selected=parseTabs(v,day)?.some(x=>x.active&&x.tab===t.tab);
      const previousRows=(!selected||v.calendarPage!==1)?(await page.calendarState()).previousRows:previous;
      if(!selected) v=await openTab(page,department,day,t,1,()=>page.action('tab',t.tab));
      else if(v.calendarPage!==1) v=await openTab(page,department,day,t,1,()=>page.action('calendarPage','1'));
      else v=await openTab(page,department,day,t,1);
      const size=v.cards;
      if(!size||size>t.total) throw Error('CALENDAR_SIZE_UNVERIFIED');
      const next=n=>openTab(page,department,day,t,n,()=>page.action('nextCalendar'));
      const saved=prior.find(g=>g.date===day.date&&g.tab===t.tab);
      if(saved&&saved.total!==t.total) throw Error('CALENDAR_TOTAL_CHANGED');
      const resume=saved?.pages||[];
      for(const priorPage of resume){
        const live=await page.evaluate(readCalendarPage,{dayHeading:heading,tab:t.tab,department,personal:!department});
        if(live.number!==priorPage.number||live.total!==t.total||live.fingerprint!==priorPage.fingerprint||
          live.next!==priorPage.next||JSON.stringify(live.rows)!==JSON.stringify(priorPage.rows))
          throw Error('CALENDAR_CHANGED');
        if(live.next) await next(live.number+1);
      }
      if(resume.length&&resume.at(-1).next===false){
        const key=JSON.stringify([heading,t.tab,department,!department,size,t.total]);
        if(resume.some((x,i)=>x.scope!==key||x.number!==i+1)||reconcile(resume).length!==t.total)
          throw Error('INVALID_CHECKPOINT');
        item.pages=resume;
        continue;
      }
      item.pages=resume.slice();
      await collectDay(page,{expectedTotal:t.total,pageSize:size,dayHeading:heading,
        department,personal:!department,tab:t.tab,resume,next,previousRows,onPage:async data=>{
          item.pages.push(data);
          await save(groups);
        }});
    }
  }
  return {department,month,days,groups};
}

export function cardCustomer(row,personal=false){
  return row.text.split('\n')[personal?1:0]?.trim();
}

export function parseDetail(snapshot,row,date,personal=false){
  if(Array.isArray(snapshot)) return detailFields(snapshot,row,date,personal);
  const dialogs=snapshot.split('dialog "日程详情"');
  if(dialogs.length!==2) throw Error('DETAIL_DIALOG');
  const parts=[...dialogs[1].split('个人打卡明细')[0].matchAll(/text "(.*?)"/g)].map(m=>m[1]);
  return detailFields(parts,row,date,personal);
}

function detailFields(parts,row,date,personal){
  const get=k=>parts.includes(k)?parts[parts.indexOf(k)+1]:'';
  const customer=get('客户/线索'),start=get('开始时间'),owner=get('负责人');
  if(!customer||customer!==cardCustomer(row,personal)||!owner?.trim()||
      /^(?:--|负责人|开始时间|结束时间|跟进方式|计划备注)$/.test(owner.trim())||parts[2]!==row.status||
      !localTimestamp(start)||!start.startsWith(date+' '))
    throw Error('DETAIL_MISMATCH');
  const pos=parts.indexOf('计划备注');
  const rest=pos<0?[]:parts.slice(pos+1);
  const end=rest.findIndex(x=>/^(?:附件|附件列表|照片|打卡照片|打卡图片|个人打卡明细|关\s*闭)(?:[：:]|$)/.test(x));
  const note=rest.slice(0,end<0?rest.length:end).join('\n').trim();
  return {customer,start,owner,note};
}

export async function closeFailedDetail(page){
  const v=await page.evaluate(readView);
  if(!v.dialog) return;
  if(v.dialog!==1||!(await page.snapshot()).includes('dialog "日程详情"')) throw Error('DIALOG_REVIEW_REQUIRED');
  await page.action('closeDetail');
  await until(page,w=>!w.dialog,'CLOSE_DETAIL');
}

// Detail failures do not invalidate a separately committed month.
export async function boundaryDetails(page,monthData,date){
  const {department,days,groups}=monthData;
  const current=await page.evaluate(readView);
  if(current.department!==department||current.month!==monthData.month) throw Error('DETAIL_SCOPE_CHANGED');
  const day=days.find(d=>d.date===date);
  const {heading,tabs}=await dayTabs(page,department,day);
  const details=[];
  for(const t of tabs.filter(t=>t.total)){
    const group=groups.find(g=>g.date===date&&g.tab===t.tab);
    const v=await page.evaluate(readView);
    if(!parseTabs(v,day)?.some(x=>x.active&&x.tab===t.tab))
      await openTab(page,department,day,t,1,()=>page.action('tab',t.tab));
    else if(v.calendarPage!==1) await openTab(page,department,day,t,1,()=>page.action('calendarPage','1'));
    for(const ps of group.pages){
      if(ps.number>1) await openTab(page,department,day,t,ps.number,()=>page.action('nextCalendar'));
      const actual=await page.evaluate(readCalendarPage,{dayHeading:heading,tab:t.tab,department,personal:!department});
      if(actual.number!==ps.number||actual.total!==t.total||actual.fingerprint!==ps.fingerprint) throw Error('CARD_CHANGED');
      for(const [index,row] of ps.rows.entries()){
        const view=await change(page,()=>page.action('calendarDetail','',index),['crmSchedule/getScheduleDetails'],
          w=>w.dialog===1,'DETAIL');
        let detail;
        if(view.detail.includes('计划备注')){
          try{detail=parseDetail(view.detail,row,date,!department)}catch{ /* Check the accessible dialog below. */ }
        }
        if(!detail){
          await page.waitText('计划备注');
          detail=parseDetail(await page.snapshot(),row,date,!department);
        }
        details.push({tab:t.tab,number:ps.number,index,...detail});
        await page.action('closeDetail');
        await until(page,w=>!w.dialog,'CLOSE_DETAIL');
      }
    }
  }
  return details;
}
