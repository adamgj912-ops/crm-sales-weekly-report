import assert from 'node:assert/strict';
import {withReadOnly} from './readonly.mjs';
import {collectTable,extractTable,validatePages} from './table.mjs';
function fixture(headers,rows) {
 globalThis.document={querySelectorAll(selector){return selector==='head'?[{querySelectorAll:()=>headers.map(textContent=>({textContent}))}]:[{querySelectorAll:()=>rows.map(row=>({children:row.map(textContent=>({tagName:'TD',textContent}))}))}];}};
}
const cfg={headerSelector:'head',bodySelector:'body',fields:{customer:'Customer',owner:'Owner'}};
fixture(['Customer','Owner'],[['A','B']]);assert.deepEqual(extractTable(cfg),[{customer:'A',owner:'B'}]);
fixture(['Owner','Customer'],[['B','A']]);assert.deepEqual(extractTable(cfg),[{customer:'A',owner:'B'}]);
fixture(['Customer'],[['A']]);assert.throws(()=>extractTable(cfg),/HEADER_CHANGED/);
fixture(['Customer','Customer','Owner'],[['A','A','B']]);assert.throws(()=>extractTable(cfg),/HEADER_CHANGED/);
fixture(['Customer','Owner'],[['A']]);assert.throws(()=>extractTable(cfg),/ROW_SHAPE/);
assert.deepEqual(validatePages([{number:1,rows:[{a:1}],last:true}],1),{pages:1,rows:1});
assert.throws(()=>validatePages([{number:1,rows:[1]},{number:2,rows:[1],last:true}],2),/REPEATED/);
assert.throws(()=>validatePages([{number:1,rows:[1],last:true},{number:2,rows:[2],last:true}],2),/PREMATURE_LAST/);
assert.throws(()=>validatePages([{number:1,rows:[],last:true}],3),/EMPTY/);
assert.deepEqual(validatePages([{number:1,rows:[],last:true}],0),{pages:1,rows:0});
const opts={fields:cfg.fields,total:2,size:1,runId:'run-1',queryKey:'module-A/week-1'};
const saved=[];
let pageNumber=1;
const raw={
  url:async()=>'https://crm.wpglb.com/',cdp:async()=>{},events:async()=>[],
  waitForFunction:async (_,args)=>assert.equal(args.number,pageNumber),
  evaluate:async (fn,arg)=>fn.name==='tableReady'?arg.number===pageNumber:fn===extractTable?[{customer:String(pageNumber),owner:'X'}]:pageNumber===2,
  click:async()=>{throw Error('interrupted')}
};
await withReadOnly({tabs:async()=>[{label:'p1',openedBy:'agent',url:await raw.url()}],page:()=>raw},async page=>{
await assert.rejects(collectTable(page,{...opts,onPage:async p=>saved.push(p)}),/interrupted/);
assert.equal(saved.length,1);
for(const change of [{queryKey:'module-B/week-1'},{runId:'run-2'},{queryKey:''},
    {fields:{customer:'Code'}},{total:3},{size:2}]){
  await assert.rejects(collectTable(null,{...opts,...change,resume:saved}),/INVALID_CHECKPOINT/);
}
pageNumber=2;
const complete=await collectTable(page,{...opts,resume:saved});
assert.deepEqual(complete.map(p=>p.rows[0].customer),['1','2']);
await assert.rejects(collectTable(null,{...opts,resume:complete,queryKey:'module-A/week-2'}),/INVALID_CHECKPOINT/);
console.log('table: extraction, pagination, interruption, resume and query isolation passed');
});
