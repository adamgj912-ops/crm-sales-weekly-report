import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {audit,auditFile} from './audit.mjs';
import {check} from './check.mjs';

function fixture(){
  return {account_key:'run',scope_verified:true,report_mode:'weekly',open_items_scope:'direct_open_list',
    start:'2026-12-07T00:00:00+08:00',cutoff:'2026-12-08T11:01:27+08:00',
    sources:[{name:'fixture',status:'complete',evidence:'test',filters_verified:true,total:1,
      covers:['followups','new_records','stage_changes','open_items','future_tasks'],
      pages:[{number:1,last:true,count:1,fingerprint:'one'}]}],
    records:[{source:'fixture',id:'1',event_key:'visit',event_at:'2026-12-07',weekly_fact:true,evidence:'test'}]};
}

test('installed files load and audit offline only',async()=>{
  const result=await check();
  assert.equal(result.offline,'ok');
  assert.equal(result.ego,'unverified');
  assert.equal(result.crm,'unchecked');
});
test('date-only facts require a whole Beijing day, offset and fractional cutoffs are respected',()=>{
  const d=fixture();
  for(const [date,ok] of [['2026-12-07',true],['2026-12-08',false],['2026-12-06T16:00:00Z',true],
    ['2026-12-08T03:01:27.000001Z',false],['2026-12-08T03:01:27Z',true],
    ['2026-12-07T11:00:00',false],['2026-12-07T11:00:00+24:00',false],['2026-12-07T24:00:00Z',false]]){
    d.records[0].event_at=date;
    assert.equal(audit(d).complete,ok,date);
  }
  d.cutoff='2026-02-30T22:00:00Z';
  assert.ok(audit(d).issues.includes('missing/invalid timezone-aware period'));
});
test('duplicates must point to a retained event',()=>{
  const d=fixture();
  d.sources.push({...d.sources[0],name:'other'});
  d.records.push({...d.records[0],source:'other'});
  assert.ok(audit(d).issues.includes('record 1: duplicate event'));
  d.records.pop();
  d.sources[1].omitted=[{kind:'duplicate',reason:'same visit',ref:'other'}];
  assert.equal(audit(d).complete,false);
  d.sources[1].omitted[0].ref='visit';
  assert.equal(audit(d).complete,true);
});
test('only affected categories blocked, unknown sources block all',()=>{
  const d=fixture();
  d.sources.push({name:'history',status:'pending',covers:['stage_changes']});
  assert.equal(audit(d).categories.stage_changes,'blocked');
  assert.equal(audit(d).categories.followups,'complete');
  d.records[0].source='missing';
  assert.ok(Object.values(audit(d).categories).every(s=>s==='blocked'));
});
test('invalid flags and counts, missing evidence and omitted rows fail closed',()=>{
  for(const mutate of [d=>d.scope_verified='false',d=>d.sources[0].pages[0].count=true,
    d=>d.sources[0].filters_verified=false,d=>d.records[0].evidence=' ',d=>d.records[0].status='草稿',
    d=>d.records=[],d=>d.sources[0].pages=[],d=>d.sources[0].covers.pop()]){
    const d=fixture();mutate(d);assert.equal(audit(d).complete,false);
  }
});
test('structured values cannot masquerade as ids, event keys or page fingerprints',()=>{
  for(const value of [{},[],true,Number.MAX_SAFE_INTEGER+1]){
    for(const mutate of [d=>d.records[0].id=value,d=>d.records[0].event_key=value,
      d=>d.sources[0].pages[0].fingerprint=value,d=>d.sources[0].namespace=value]){
      const d=fixture();mutate(d);assert.equal(audit(d).complete,false);
    }
  }
});
test('offline recheck writes adjacent audit and preserves original manifest',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'周报 test '));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const file=join(dir,'manifest.json'),data=fixture();
  for(const records of [data.records,[]]){
    const raw=JSON.stringify({...data,records});
    await writeFile(file,raw);
    const result=await auditFile(file);
    assert.equal(result.complete,records.length>0);
    assert.deepEqual(JSON.parse(await readFile(join(dir,'audit.json'),'utf8')),result);
    assert.equal(await readFile(file,'utf8'),raw);
  }
});
