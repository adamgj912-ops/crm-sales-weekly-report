import assert from 'node:assert/strict';
import {withReadOnly} from './readonly.mjs';
import {planDays,reconcile,collectDay,readCalendarPage,weeklyWindow,checkpointDay,monthPlan} from './calendar.mjs';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const options={start:'2026-12-07',end:'2026-12-08',nextStart:'2026-12-14',nextEnd:'2026-12-20',openTotal:0};
const days=[{date:'2026-12-01',count:5},{date:'2026-12-07',count:25},{date:'2026-12-09',count:1},{date:'2026-12-14',count:0}];
assert.deepEqual(planDays(days,options).map(d=>d.date),['2026-12-07']);
assert.equal(planDays(days,{...options,openTotal:null}).length,1);
assert.equal(planDays(days,{...options,openTotal:2}).length,1);
assert.equal(planDays(days,{...options,openTotal:2,report_mode:'historical_audit',historical_audit_requested:true}).length,2);
assert.deepEqual(weeklyWindow('2026-12-28T00:00:00+08:00','2027-01-03T23:59:59+08:00'),{
  start:'2026-12-28',end:'2027-01-03',nextStart:'2027-01-04',nextEnd:'2027-01-10'});
assert.deepEqual(reconcile([{total:0,rows:[],next:false}]),[]);
assert.throws(()=>reconcile([{total:2,rows:[1],next:false}]),/INCOMPLETE/);
assert.throws(()=>reconcile([{total:2,rows:[1],next:true},{total:2,rows:[1],next:false}]),/REPEATED/);
assert.throws(()=>reconcile([{total:2,rows:[1],next:true},{total:3,rows:[2],next:false}]),/TOTAL_CHANGED/);
const query={expectedTotal:2,pageSize:1,dayHeading:'fixture',tab:'个人跟进',personal:true};
let index=1;
const tab={getAttribute:()=>'true',textContent:'个人跟进 (2)'};
globalThis.document={
  querySelectorAll:s=>s==='article'?[{innerText:'待完善\n'+index+'\n查看详情\n完善跟进'}]:
    s==='[role=tab]'?[tab]:[{textContent:'fixture'}],
  querySelector:s=>s.includes('role=tab')?tab:s.includes('active')?{textContent:String(index)}:
    s.includes('下一页')?{classList:{contains:()=>index===2}}:null
};
let interrupted=false;
const raw={url:async()=>'https://crm.wpglb.com/',cdp:async()=>{},events:async()=>[],
  waitForFunction:async(fn,args)=>{if(!fn(args)) throw Error('WAIT')},
  evaluate:async(fn,args)=>{const result=fn(args);if(result===false)throw Error('WAIT');return result},
  click:async()=>{if(interrupted) throw Error('interrupted');index++}};
await withReadOnly({tabs:async()=>[{label:'p1',openedBy:'agent',url:await raw.url()}],page:()=>raw},async page=>{
assert.throws(()=>readCalendarPage({...query,tab:'陪同拜访'}),/SCOPE/);
assert.throws(()=>readCalendarPage({...query,department:'dept'}),/SCOPE/);
await assert.rejects(collectDay(page,{...query,previousRows:'待完善\n1\n查看详情\n完善跟进'}),/WAIT/);
const result=await collectDay(page,query);
assert.deepEqual(result.rows.map(r=>r.text),['待完善\n1','待完善\n2']);
const dir=await mkdtemp(join(tmpdir(),'calendar-test-'));
try {
  index=1;
  interrupted=true;
  await assert.rejects(checkpointDay(page,dir,query),/interrupted/);
  interrupted=false;
  const resumed=await checkpointDay(page,dir,query,async number=>{assert.equal(number,2);index=number});
  assert.deepEqual(resumed,result);
  assert.deepEqual(await checkpointDay(null,dir,query),result);
} finally {await rm(dir,{recursive:true,force:true})}
});
const buttons=Array.from({length:31},(_,i)=>({getAttribute:()=> '2026年12月'+(i+1)+'日日程',
  innerText:String(i+1)+(i===6?'\n待完善\n1\n已完成\n2':'')}));
globalThis.document={body:{innerText:'个人本月总日程\n3'},querySelector:()=>null,querySelectorAll:s=>s.startsWith('button')?buttons:[]};
assert.equal(monthPlan({month:'2026-12'}).days[6].count,3);
buttons.pop();
assert.throws(()=>monthPlan({month:'2026-12'}),/MONTH_MISMATCH/);
console.log('calendar: month, windows, scope, stale rows, personal cards, resume and reuse passed');
