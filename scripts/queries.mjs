import {readView} from './view.mjs';
import {collectTable,extractTable} from './table.mjs';

const base={customer:'公司名称',owner:'责任人',dept:'归属部门',creator:'创建人',created:'创建时间'};
const follow={...base,status:'跟进状态',method:'跟进方式',text:'跟进记录'};
export const lists={
  lead:['线索管理/个人跟进','customerLeadFollow/getCustomerLeadFollowPage',follow],
  newlead:['线索管理/线索汇总','customerLead/getCustomerLeadPage',{...base,origin:'线索来源',code:'客户代码'}],
  cust:['客户管理/个人跟进','customerFollowRecord/getCustomerFollowRecordPage',{...follow,customer:'客户代码'}],
  newcust:['客户管理/客户跟进','customerFollow/getCustomerFollowPage',{...base,customer:'客户代码'}],
  visit:['拜访打卡记录','crmScheduleCheckin/getCheckinRecordPage',
    {person:'打卡人',method:'跟进方式',status:'跟进状态',created:'打卡日期',time:'开始打卡时间'}]
};

export async function until(page,test,label) {
  const deadline=Date.now()+12000;
  do {
    const view=await page.evaluate(readView);
    if(test(view)) return view;
    await new Promise(resolve=>setTimeout(resolve,65));
  } while(Date.now()<deadline);
  throw Error('UNVERIFIED_'+label);
}

// A new, successfully finished read is required even if both result sets are empty.
export async function change(page,action,keys,ready,label) {
  const mark=await page.mark();
  await action();
  return until(page,v=>{
    const done=page.finishedSince(mark);
    if(keys.some(k=>done[k]===false)) throw Error('FAILED_QUERY_'+label);
    return keys.every(k=>done[k]) && !v.loading && ready(v);
  },label);
}

export function menuIndex(menu,path) {
  const parts=path.split('/'), name=parts.at(-1), parent=parts.length>1?parts[0]:'';
  const matches=menu.filter(([n])=>n===name);
  const items=matches.filter(([, ,p])=>p===parent);
  if(items.length!==1) throw Error('MENU_UNVERIFIED_'+path);
  return {name,parent,index:matches.indexOf(items[0]),visible:items[0][1]};
}

export async function navigate(page,path,keys,ready) {
  let view=await page.evaluate(readView);
  const {name,parent,visible}=menuIndex(view.menu,path);
  if(view.path===path) return until(page,v=>v.path===path&&!v.loading&&ready(v),'CURRENT_VIEW');
  if(!visible && parent){
    await page.action('menu',parent);
    view=await until(page,v=>menuIndex(v.menu,path).visible,'MENU');
  }
  const item=menuIndex(view.menu,path);
  if(!item.visible) throw Error('MENU_HIDDEN');
  return change(page,()=>page.action('menu',name,item.index),keys,v=>v.path===path&&ready(v),'NAVIGATION');
}

export function pager(view){
  const total=Number(view.pager[0]?.match(/共\s*(\d+)\s*条记录/)?.[1]);
  const size=Number(view.size[0]?.match(/^(\d+)\s*条\/页$/)?.[1]);
  if(view.pager.length!==1 || view.size.length!==1 || !Number.isSafeInteger(total) || !Number.isSafeInteger(size) || !size)
    throw Error('PAGER_UNVERIFIED');
  return {total,size};
}

function clean(v){
  return !v.tags.length&&!v.filters.length&&v.dates.every(d=>d.start===''&&d.end==='');
}
async function openList(page,key,scope) {
  const [path,request,fields]=lists[key];
  const ready=v=>v.pager.length===1&&Object.values(fields).every(f=>v.fields.includes(f));
  let v=await navigate(page,path,[],w=>ready(w)&&w.dates.length>0);
  const query=async(action,number,match,label)=>{
    const run=()=>change(page,action,[request],w=>w.path===path&&ready(w)&&match(w)&&w.page===number,label);
    try{return await run()}
    catch(e){
      if(number!==1||e.message!=='UNVERIFIED_'+label) throw e;
      // One recovery after a restored view swallowed the search click.
      const live=await page.evaluate(readView);
      if(live.path!==path||live.loading||live.dialog||!ready(live)||live.picker.length||
        (label==='RESET'?live.reset!==1:!match(live))) throw e;
      const s=await page.snapshot();
      if(!s.includes(label==='RESET'?'name="重置"':'name="搜索"')) throw e;
      return run();
    }
  };
  if(!clean(v)&&!scope(v)){
    // Cached views can finish restoring a prior search after the breadcrumb changes.
    await page.snapshot();
    v=await until(page,w=>w.path===path&&ready(w)&&w.reset===1&&!w.loading,'RESTORE');
    if(v.reset!==1) throw Error('FILTER_RESET_UNVERIFIED');
    v=await query(()=>page.action('resetFilters'),1,clean,'RESET');
  }
  const check=(action,number=1)=>query(action,number,scope,'RESULT');
  return {v,check};
}

async function pick(page,date){
  let v=await until(page,x=>x.picker.length>0,'PICKER');
  const seen=new Set();
  while(!v.picker.includes(date)){
    const first=v.picker[0];
    if(seen.has(first)||seen.size>=12) throw Error('PICKER_RANGE');
    seen.add(first);
    await page.action(date<first?'earlierDates':'laterDates');
    v=await until(page,x=>x.picker.length>0&&x.picker[0]!==first,'PICKER_MONTH');
  }
  if(v.picker.filter(d=>d===date).length!==1) throw Error('PICKER_AMBIGUOUS');
  await page.action('date',date);
}

export function dateScope(v,field,start,end){
  const matching=v.dates.filter(d=>d.name===field);
  return matching.length===1&&matching[0].start===start&&matching[0].end===end&&
    v.dates.every(d=>d.name===field||(!d.start&&!d.end))&&!v.tags.length&&
    v.filters.length===2&&v.filters.every(([,val])=>val===start||val===end);
}

export function localTimestamp(value){
  if(typeof value!=='string'||!/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(value)) return null;
  const time=value.replace(' ','T');
  const ms=Date.parse(time+'Z');
  return Number.isFinite(ms)&&new Date(ms).toISOString().slice(0,19)===time?time+'+08:00':null;
}

export function verifyDates(pages,key,{start,end}){
  for(const p of pages) for(const [index,row] of p.rows.entries()){
    const at=localTimestamp(key==='visit'?row.time:row.created);
    const day=at?.slice(0,10);
    if(!at||day<start||day>end||(key==='visit'&&row.created?.slice(0,10)!==day))
      return 'TABLE_DATE_UNVERIFIED p'+p.number+' r'+(index+1);
  }
  return null;
}

export async function weeklyList(page,key,{start,end},runId,resume=[],onPage){
  const [path,,fields]=lists[key];
  const field=key==='visit'?'打卡日期':'创建时间';
  const scope=v=>dateScope(v,field,start,end);
  const {v,check}=await openList(page,key,scope);
  const index=v.dates.findIndex(d=>d.name===field);
  if(index<0 || v.dates.filter(d=>d.name===field).length!==1) throw Error('DATE_FILTER_UNVERIFIED');
  // A restored filter can be reused, but the result must always be refreshed.
  if(!scope(v)){
    await page.action('dateStart','',index);
    await pick(page,start);
    await pick(page,end);
  }
  await until(page,w=>!w.picker.length&&scope(w),'DATE_RANGE');
  const result=await check(()=>page.action('search'));
  const {total,size}=pager(result);
  const next=async n=>{
    const after=pager(await check(()=>page.action('nextTable'),n));
    if(after.total!==total||after.size!==size) throw Error('TABLE_CHANGED');
  };
  const queryKey=JSON.stringify([path,field,start,end,result.sort]);
  if(resume.length) {
    if(resume[0].scope!==JSON.stringify([runId,queryKey,fields,total,size])) throw Error('INVALID_CHECKPOINT');
    for(const prior of resume){
      const rows=await page.evaluate(extractTable,{fields,
        headerSelector:'.vxe-table--main-wrapper table.vxe-table--header',
        bodySelector:'.vxe-table--main-wrapper table.vxe-table--body'});
      if(JSON.stringify(rows)!==JSON.stringify(prior.rows)) throw Error('TABLE_CHANGED');
      if(!prior.last) await next(prior.number+1);
    }
  }
  const pages=await collectTable(page,{fields,total,size,runId,queryKey,resume,onPage,next});
  const problem=verifyDates(pages,key,{start,end});
  if(problem) throw Error(problem);
  return {path,field,start,end,total,size,pages};
}

// Only for a specific customer relevant to a report claim. Do not retain the weekly date filter.
export async function locateCustomer(page,code){
  if(typeof code!=='string'||!/^[A-Za-z0-9_-]{1,48}$/.test(code)) throw Error('CUSTOMER_CODE_REQUIRED');
  const scope=v=>v.filters.length===1&&v.filters[0][0]==='customerCode'&&v.filters[0][1]===code&&
    !v.tags.length&&v.dates.every(d=>!d.start&&!d.end);
  const {check}=await openList(page,'newcust',scope);
  await page.filter('customerCode',code);
  await until(page,scope,'CUSTOMER_CODE');
  const v=await check(()=>page.action('search'));
  const {total,size}=pager(v);
  if(total!==1) throw Error('CUSTOMER_NOT_UNIQUE');
  const [p]=await collectTable(page,{fields:{code:'客户代码',count:'跟进次数'},total,size});
  if(p.rows[0]?.code!==code) throw Error('CUSTOMER_MISMATCH');
  return p.rows[0];
}
