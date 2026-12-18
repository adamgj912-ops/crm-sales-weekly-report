// For a dedicated, already authenticated ego page. No API calls or request replay.
import {readCalendarPage,monthPlan,calendarReady} from './calendar.mjs';
import {extractTable,tableReady,tableLast} from './table.mjs';
import {readView} from './view.mjs';
const origin = 'https://crm.wpglb.com';
const paths = new Set([
  'GET /api/wpglb-auth/oauth/user-info',
  'GET /api/wpglb-system/menu/routes',
  'POST /api/wpglb-system/user/userList',
  'POST /api/wpglb-system/userViewConfig/getSearchConfig',
  'POST /api/wpglb-system/userViewConfig/getColumnConfig',
  ...[
    'customerLead/clueDepartmentsList','customerLead/introducingDepartmentsList',
    'customerLead/getLeadFollowStatistics','customerLead/getCustomerLeadDetails',
    'customerLead/getCustomerLeadFollowByCustomerCode','customerLeadProfile/getProfile',
    'customerLeadLog/selectCustomerLeadLogListByIdAndType','customerLeadFollow/getDraftByLeadId',
    'customerLeadFollow/getCustomerLeadFollowDetails',
    'customerFollow/getCustomerDistributionStatistics','customerFollow/getCustomerFollowDetails',
    'customerFollowLog/selectCustomerFollowLogListById',
    'crmSchedule/getScheduleStatistics','crmSchedule/getCalendarSummary',
    'crmSchedule/getScheduleDetails','crmScheduleCheckin/listBySchedule',
  ].map(p=>'GET /api/wpglb-crm/'+p),
  ...[
    'customerLead/getCustomerLeadPage','customerLeadFollow/getCustomerLeadFollowPage',
    'customerFollow/getCustomerFollowPage','customerFollowRecord/getCustomerFollowRecordPage',
    'crmScheduleCheckin/getCheckinRecordPage','crmSchedule/getSchedulePage',
    'sysPageConstant/list','sysPageConstant/listForValue','activity/activityInfo/selectIdAndNameList',
    'customerLeadNotice/getCustomerLeadNoticeList',
  ].map(p=>'POST /api/wpglb-crm/'+p)
]);

export function allowedRequest({request,resourceType}) {
  const {url,method,headers}=request;
  const u=new URL(url);
  if(u.origin!==origin || u.username || u.password || !url.startsWith(origin+'/')) return false;
  if(Object.keys(headers||{}).some(k=>/^x-(?:http-)?method(?:-override)?$/i.test(k))) return false;
  for(const key of u.searchParams.keys()) if(/^_?method$/i.test(key)) return false;
  if(url.split(/[?#]/,1)[0]!==origin+u.pathname) return false;
  if(method==='GET' && !u.search && !u.hash){
    if(resourceType==='Script' && /^\/js\/[\w.-]+\.m?js$/.test(u.pathname)) return true;
    if(resourceType==='Stylesheet' && /^\/css\/[\w.-]+\.css$/.test(u.pathname)) return true;
  }
  if(['Script','Stylesheet','Font','Image'].includes(resourceType))
    return method==='GET' && /^\/(?:assets|static)\/[a-zA-Z0-9._/-]+\.(?:m?js|css|woff2?|ttf|png|webp|svg|ico|jpe?g)$/.test(u.pathname);
  return ['Fetch','XHR'].includes(resourceType) && paths.has(method+' '+u.pathname);
}

const sessions=new WeakMap();
const busy=new Set();
const quarantined=new Set();
// These observed home metadata, telemetry and icon requests are still denied. Only their
// absence is non-fatal to the report.
const optionalResources=new Set([
  'HEAD https://crm.wpglb.com/',
  'HEAD https://crm.wpglb.com/index.html',
  'POST https://admin.wpglb.com/logstash/logHandle/traceList',
  'POST https://admin.wpglb.com/logstash/eventLog/eventReport',
  'OPTIONS https://admin.wpglb.com/logstash/logHandle/traceList',
  'OPTIONS https://admin.wpglb.com/logstash/eventLog/eventReport',
  'GET https://admin.wpglb.com/logstash/platform/query/json',
  'GET https://api.iconify.design/carbon.json',
  'GET https://api.iconify.design/lucide.json',
  'GET https://api.iconify.design/ep.json',
  'GET https://api.unisvg.com/carbon.json',
  'GET https://api.simplesvg.com/carbon.json'
]);
export function guarded(page) {
  const entry=sessions.get(page);
  if(!entry) throw Error('READ_ONLY_SESSION_REQUIRED');
  entry.check();
}

// Each action is named. Only internal extractors get the browser evaluator.
function target(action,value,index) {
  const at=sel=>{
    if(!Number.isSafeInteger(index)||index<0) throw Error('INVALID_INDEX');
    return sel+' >> nth='+index;
  };
  if(typeof value!=='string') throw Error('READ_ONLY_ACTION_DENIED');
  switch(action){
    case 'menu':
      if(['线索管理','客户管理','日程安排','拜访打卡记录','线索跟进','线索汇总','个人跟进','客户跟进','个人跟进日程','部门跟进日程'].includes(value))
        return at('[role=menu] span:text-is("'+value+'")');
      break;
    case 'tab':
      if(['基本资料','跟进记录','历史记录','线索跟进记录'].includes(value)) return 'loc=role:tab[name="'+value+'"]';
      if(['个人跟进','陪同拜访'].includes(value)) return '[role=tab]:has-text("'+value+'")';
      break;
    case 'expand':
      if(/^跟进详情_[1-9]\d*$/.test(value)) return 'text="'+value+'"';
      break;
    case 'search': return 'loc=role:button[name="搜索"]';
    case 'resetFilters': return 'loc=role:button[name="重置"]';
    case 'nextTable': return '.vxe-pager--next-btn';
    case 'nextCalendar': return 'li[title="下一页"] button';
    case 'calendarDetail': return at('article button:has-text("查看详情")');
    case 'closeDetail': return 'loc=role:button[name="关 闭"]';
    case 'department':
      if(/^[\p{L}\p{N} ()（）-]{1,60}$/u.test(value))
        return '[aria-label="事业部切换"] button:text-is("'+value+'")';
      break;
    case 'month':
      if(['上个月','下个月'].includes(value)) return 'button[aria-label="'+value+'"]';
      break;
    case 'day':
      if(/^\d{4}年\d{1,2}月\d{1,2}日日程$/.test(value)) return 'button[aria-label="'+value+'"]';
      break;
    case 'dateStart': return at('form input[placeholder="开始日期"]');
    case 'earlierDates': return '.ant-picker-dropdown:not(.ant-picker-dropdown-hidden) .ant-picker-panel:first-child .ant-picker-header-prev-btn';
    case 'laterDates': return '.ant-picker-dropdown:not(.ant-picker-dropdown-hidden) .ant-picker-panel:last-child .ant-picker-header-next-btn';
    case 'date':
      if(/^\d{4}-\d{2}-\d{2}$/.test(value)) return '.ant-picker-dropdown:not(.ant-picker-dropdown-hidden) td[title="'+value+'"].ant-picker-cell-in-view';
      break;
    case 'calendarPage':
      if(/^[1-9]\d*$/.test(value)) return 'li[title="'+value+'"]';
      break;
    case 'tablePage':
      if(/^[1-9]\d*$/.test(value)) return '.vxe-pager--num-btn:text-is("'+value+'")';
      break;
  }
  throw Error('READ_ONLY_ACTION_DENIED');
}

function followButton(row){
  const tables=document.querySelectorAll('.vxe-table--main-wrapper');
  if(tables.length!==1 || !Number.isSafeInteger(row)||row<1) return null;
  const headers=[...tables[0].querySelectorAll('thead th')].map(h=>h.textContent.trim());
  const col=headers.indexOf('跟进次数');
  if(col<0||headers.lastIndexOf('跟进次数')!==col) return null;
  const cells=tables[0].querySelectorAll('tbody > tr')[row-1]?.children;
  if(cells?.length!==headers.length) return null;
  const buttons=cells[col].querySelectorAll('button');
  if(buttons.length!==1||!/^[1-9]\d*$/.test(buttons[0].innerText.trim())) return null;
  return '.vxe-table--main-wrapper tbody > tr:nth-child('+row+') td:nth-child('+(col+1)+') button:has-text("'+buttons[0].innerText.trim()+'")';
}

export async function withReadOnly(task,work,label='p1') {
  const key=task.spaceId+':'+label;
  if(quarantined.has(key)) throw Error('READ_ONLY_INTERCEPTION_FAILED');
  if(busy.has(key)) throw Error('READ_ONLY_SESSION_BUSY');
  busy.add(key);
  try {
    const tab=(await task.tabs()).find(t=>t.label===label);
    if(tab?.openedBy!=='agent'||new URL(tab.url).origin!==origin) throw Error('DEDICATED_CRM_PAGE_REQUIRED');
    return await run(task.page(label),work,key);
  } finally { busy.delete(key); }
}

async function run(raw,work,key) {
  if(new URL(await raw.url()).origin!==origin) throw Error('DEDICATED_CRM_PAGE_REQUIRED');
  let live=true, failure, stopping=false;
  const check=()=>{
    if(failure) throw failure;
    if(!live) throw Error('SESSION_ENDED');
    if(blocked.size) throw Error('READ_ONLY_REQUEST_DENIED');
  };
  const checkPage=async()=>{
    check();
    if(new URL(await raw.url()).origin!==origin) throw Error('CRM_ORIGIN_CHANGED');
    check();
  };
  const blocked=new Set();
  // Match only the lifecycle of allowlisted UI reads. Never report request data.
  const pending=new Map(), completed=new Map();
  let sequence=0, tracking=false, latestMark=0, viewingSchedule=false;
  let draining=Promise.resolve();
  function drain(){
    draining=draining.then(readEvents);
    return draining;
  }
  async function readEvents(){
    for(const e of await raw.events()){
      if(tracking && e.method.startsWith('Network.')){
        const id=e.params.requestId, item=pending.get(id);
        if(!item) continue;
        if(e.method==='Network.responseReceived') item.status=e.params.response.status;
        if(e.method==='Network.loadingFinished'||e.method==='Network.loadingFailed'){
          pending.delete(id);
          completed.set(item.key,{seq:Math.max(item.seq,completed.get(item.key)?.seq||0),
            lastFailure:(!item.overlap&&e.method==='Network.loadingFinished'&&item.status===200)?
              completed.get(item.key)?.lastFailure||0:Math.max(item.seq,completed.get(item.key)?.lastFailure||0)});
        }
        continue;
      }
      if(e.method!=='Fetch.requestPaused') continue;
      const {requestId,request,resourceType}=e.params;
      if(allowedRequest(e.params)){
        const path=new URL(request.url).pathname;
        if(tracking && e.params.networkId && path.startsWith('/api/wpglb-crm/')){
          const key=path.slice('/api/wpglb-crm/'.length);
          // The calendar loads both tabs in one action. A request from before
          // this action, or a failure in either tab, still invalidates the result.
          const overlap=[...pending.values()].some(x=>x.key===key&&
            (key!=='crmSchedule/getSchedulePage'||x.seq<=latestMark));
          pending.set(e.params.networkId,{key,seq:++sequence,overlap});
        }
        await raw.cdp('Fetch.continueRequest',{requestId});
      }
      else {
        await raw.cdp('Fetch.failRequest',{requestId,errorReason:'BlockedByClient'});
        const u=new URL(request.url);
        // The schedule dialog fetches attachment metadata separately. Block it
        // even when the independently verified text is sufficient for the report.
        if(viewingSchedule&&resourceType==='XHR'&&request.method==='POST'&&
           request.url===origin+'/api/wpglb-oss/fileStorage/listFileByCode'&&
           !Object.keys(request.headers||{}).some(k=>/^x-(?:http-)?method(?:-override)?$/i.test(k))) continue;
        const optional=optionalResources.has(request.method+' '+u.origin+u.pathname)&&
          (request.method!=='HEAD'||(resourceType==='XHR'&&request.url===origin+u.pathname));
        if(!optional && (['XHR','Fetch','Document'].includes(resourceType) ||
           u.pathname.startsWith('/api/') || !['GET','HEAD','OPTIONS'].includes(request.method)))
          blocked.add(request.method+' '+resourceType+' '+(u.origin===origin?
            (/^\/(?:index\.html)?$/.test(u.pathname)?'home':u.pathname.startsWith('/api/')?'api':'other'):'external'));
      }
    }
  }
  const call=async (method,...args)=>{
    await checkPage();
    const result=await raw[method](...args);
    check();
    return result;
  };
  const click=sel=>call('click',sel,{label:'周报只读浏览'});
  // Long single SDK waits can starve the CDP event pump.
  const wait=async(fn,arg)=>{
    const deadline=Date.now()+10000;
    do {
      if(await call('evaluate',fn,arg)) return true;
      await new Promise(done=>setTimeout(done,60));
    } while(Date.now()<deadline);
    throw Error('READ_ONLY_WAIT_TIMEOUT');
  };
  const page=Object.freeze({
    async mark(){
      await checkPage();
      if(!tracking){
        await raw.cdp('Network.enable');
        tracking=true;
      }
      try{await drain()}catch{throw stop()}
      check();
      latestMark=sequence;
      return sequence;
    },
    finishedSince(mark){
      check();
      const current=[...completed].filter(([,v])=>v.seq>mark);
      return Object.fromEntries(current.filter(([key])=>![...pending.values()].some(p=>p.key===key))
        .map(([k,v])=>[k,v.lastFailure<=mark]));
    },
    evaluate(fn,args={}){
      if(![readCalendarPage,monthPlan,extractTable,tableLast,readView].includes(fn)) throw Error('READ_ONLY_READER_DENIED');
      return call('evaluate',fn,args);
    },
    waitForFunction(fn,args){
      if(![calendarReady,tableReady].includes(fn)) throw Error('READ_ONLY_WAIT_DENIED');
      return wait(fn,args);
    },
    snapshot:()=>call('snapshot',{scope:'full_page'}),
    action:(name,value='',index=0)=>{
      const sel=target(name,value,index);
      viewingSchedule=name==='calendarDetail';
      return click(sel);
    },
    async followDetails(row){
      const sel=await call('evaluate',followButton,row);
      if(!sel) throw Error('FOLLOW_BUTTON_NOT_VERIFIED');
      await click(sel);
    },
    async filter(field,value){
      if(!['corporateName','customerCode','customerName'].includes(field) || typeof value!=='string')
        throw Error('READ_ONLY_FILTER_DENIED');
      await call('fill','form input[name="'+field+'"]',value);
    },
    waitText:text=>{
      if(typeof text!=='string'||!text) throw Error('INVALID_TEXT');
      return wait(s=>document.body.innerText.includes(s),text);
    },
    calendarState:()=>call('evaluate',()=>({
      heading:document.querySelector('h2')?.innerText,
      tabs:[...document.querySelectorAll('[role=tab]')].map(t=>t.innerText),
      previousRows:[...document.querySelectorAll('article')].map(x=>x.innerText).join('\n')
    }))
  });
  const stop=()=>{
    quarantined.add(key);
    failure=Error('READ_ONLY_INTERCEPTION_FAILED');
    return failure;
  };
  const poll=async()=>{
    try {
      while(!stopping) {
        await drain();
        if(!stopping) await new Promise(done=>setTimeout(done,20));
      }
    } catch {stop()}
  };
  let pump;
  await raw.cdp('Fetch.enable',{patterns:[{urlPattern:'*',requestStage:'Request'}]});
  try {
    try {
      await drain();
      if(!blocked.size) await raw.cdp('Network.setBlockedURLs',{urls:[]});
    } catch { throw stop() }
    check();
    pump=poll();
    sessions.set(page,{check});
    return await work(page);
  } finally {
    live=false;
    sessions.delete(page);
    // Park the dedicated target before releasing Fetch, including delayed requests.
    try { await raw.cdp('Network.setBlockedURLs',{urls:['*']}); }
    catch { stop() }
    finally { stopping=true; }
    await pump;
    // Never release unresolved paused requests after a failed batch.
    if(failure) throw failure;
    try {
      await drain();
      if(tracking) await raw.cdp('Network.disable');
      await raw.cdp('Fetch.disable');
    } catch { throw stop() }
    if(blocked.size) throw Error('READ_ONLY_REQUEST_DENIED: '+[...blocked].join(', '));
  }
}
