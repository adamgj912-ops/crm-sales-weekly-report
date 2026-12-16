import assert from 'node:assert/strict';
import {allowedRequest,withReadOnly} from './readonly.mjs';
import {collectTable} from './table.mjs';
import {collectDay} from './calendar.mjs';

const crm='https://crm.wpglb.com';
const get='/api/wpglb-crm/customerFollow/getCustomerFollowDetails';
const list='/api/wpglb-crm/crmSchedule/getSchedulePage';
const event=(path,method='GET',host=crm)=>({
  method:'Fetch.requestPaused',
  params:{resourceType:'XHR',requestId:'fixture',request:{url:host+path,method}}
});
assert(allowedRequest(event(get+'?id=sample').params));
assert(allowedRequest(event('/api/wpglb-crm/customerLeadFollow/getCustomerLeadFollowDetails').params));
assert(allowedRequest(event(list,'POST').params));
const script={...event('/js/list-abc.js').params,resourceType:'Script'};
assert(allowedRequest(script));
assert(!allowedRequest(event('/js/list-abc.js').params));
assert(!allowedRequest({...script,request:{...script.request,method:'POST'}}));
assert(!allowedRequest({...script,request:{...script.request,url:crm+'/js/list-abc.js?write=1'}}));
for(const [path,method,host] of [[get,'DELETE'],[list,'PUT'],[list,'PATCH'],[get,'POST'],
    [get,'GET',crm+'.invalid'],[get+'?_method=DELETE'],[list+'/save','POST'],['/api/unknown']])
  assert(!allowedRequest(event(path,method,host).params));

let calls=[],queue=[];
const raw={url:async()=>crm+'/',events:async()=>queue.splice(0),
  cdp:async method=>calls.push(method),click:async sel=>calls.push(sel)};
const task={tabs:async()=>[{label:'p1',openedBy:'agent',url:crm}],page:()=>raw};
let saved;
await withReadOnly(task,async p=>{
  await assert.rejects(withReadOnly(task,assert.fail),/SESSION_BUSY/);
  saved=p;
  assert.throws(()=>p.evaluate(()=>true),/READER_DENIED/);
  assert.throws(()=>p.waitForFunction(()=>true),/WAIT_DENIED/);
  for(const action of ['新增','删除','分配','作废','转化','保存','编辑','AI 客户洞察']){
    assert.throws(()=>p.action('menu',action),/ACTION_DENIED/);
    assert.throws(()=>p.action(action),/ACTION_DENIED/);
  }
  await assert.rejects(p.filter('remark','x'),/FILTER_DENIED/);
  assert.deepEqual(calls,['Fetch.enable','Network.setBlockedURLs']);
  await p.action('tab','历史记录');
  await p.action('expand','跟进详情_1');
  queue.push(event(get),event(list,'POST'));
});
assert.deepEqual(calls.slice(-3),['Fetch.continueRequest','Fetch.continueRequest','Fetch.disable']);
await assert.rejects(saved.action('search'),/SESSION_ENDED/);
await assert.rejects(collectDay(raw,{}),/SESSION_REQUIRED/);
await assert.rejects(collectTable(raw,{fields:{test:'A'},total:1}),/SESSION_REQUIRED/);
for(const action of ['create','delete','assign','edit','convert','save','unknown']){
  calls=[];
  await assert.rejects(withReadOnly(task,async()=>{
    queue.push(event('/api/fixture/'+action,'POST'));
  }),/REQUEST_DENIED/);
  assert.deepEqual(calls.filter(c=>c.startsWith('Fetch.')),['Fetch.enable','Fetch.failRequest','Fetch.disable']);
}
await assert.rejects(withReadOnly({...task,tabs:async()=>[{label:'p1',openedBy:'unknown',url:crm}]},assert.fail),/DEDICATED/);
await assert.rejects(withReadOnly({...task,page:()=>({...raw,url:async()=>crm+'.invalid/'})},assert.fail),/DEDICATED/);
await assert.rejects(withReadOnly({...task,page:()=>({...raw,cdp:async()=>{throw Error('unsupported')}})},assert.fail),/unsupported/);
calls=[];
await withReadOnly(task,async()=>{
  queue.push(event('/logstash/logHandle/traceList','OPTIONS','https://admin.wpglb.com'));
  queue.push(event('/carbon.json','GET','https://api.simplesvg.com'));
});
assert.equal(calls.filter(c=>c==='Fetch.failRequest').length,2);
assert(!calls.includes('Fetch.continueRequest'));
for(const denied of [event('/other'),event('/external','POST','https://example.invalid'),
    event('/other','OPTIONS','https://admin.wpglb.com')]){
  await assert.rejects(withReadOnly(task,async()=>{queue.push(denied)}),/REQUEST_DENIED/);
}
// Failure during setup or a batch must leave unresolved requests paused.
for(const phase of ['startup','batch']){
  let started=false,failed=false;
  const commands=[];
  const broken={
    ...raw,
    events:async()=>{
      if(phase==='startup') throw Error('events unavailable');
      return queue.splice(0);
    },
    cdp:async (method,params)=>{
      commands.push([method,params]);
      if(method==='Fetch.failRequest'&&!failed){failed=true;throw Error('failure')}
    }
  };
  const badTask={...task,spaceId:phase,page:()=>broken};
  await assert.rejects(withReadOnly(badTask,async()=>{
    started=true;
    queue.push(event('/first','POST'),event('/second','POST'));
    await new Promise(resolve=>setTimeout(resolve,80));
  }),/INTERCEPTION_FAILED/);
  assert.equal(started,phase==='batch');
  assert(!commands.some(([m])=>m==='Fetch.disable'));
  assert(commands.some(([m,p])=>m==='Network.setBlockedURLs'&&p.urls[0]==='*'));
  await assert.rejects(withReadOnly(badTask,assert.fail),/INTERCEPTION_FAILED/);
}
const buttons=[{innerText:'12'}];
const table={querySelectorAll:s=>s==='thead th'?[{textContent:'跟进次数'}]:[{children:[{querySelectorAll:()=>buttons}]}]};
globalThis.document={querySelectorAll:()=>[table]};
raw.evaluate=async(fn,arg)=>fn(arg);
await withReadOnly(task,async p=>{
  await p.followDetails(1);
  assert.match(calls.at(-1),/button:has-text\("12"\)/);
  buttons.push({innerText:'保存'});
  await assert.rejects(p.followDetails(1),/NOT_VERIFIED/);
  buttons.shift();
  await assert.rejects(p.followDetails(1),/NOT_VERIFIED/);
});
console.log('read-only: request rules, restricted UI, session lifetime, fail closed passed');
