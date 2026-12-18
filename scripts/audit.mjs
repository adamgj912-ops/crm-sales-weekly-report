import {readFile,writeFile,rename} from 'node:fs/promises';
import {resolve,dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';

const required=['followups','future_tasks','new_records','open_items','stage_changes'];
const validKey=value=>typeof value==='string'?!!value.trim():Number.isSafeInteger(value)&&value!==0;
const present=value=>typeof value==='string'?!!value.trim():Array.isArray(value)?value.length>0:
  value&&typeof value==='object'?Object.keys(value).length>0:!!value;

// Compare at microsecond precision. Date.parse alone normalizes invalid dates
// and rounds away fractions at the cutoff.
function timestamp(value){
  if(typeof value!=='string') return null;
  const m=/^(\d{4}-\d\d-\d\d)[T ]([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d)(?:[.,](\d+))?)?(Z|[+-](?:[01]\d|2[0-3]):?[0-5]\d)$/.exec(value);
  if(!m||m[1].startsWith('0000')) return null;
  const day=Date.parse(m[1]+'T00:00:00Z');
  if(!Number.isFinite(day)||new Date(day).toISOString().slice(0,10)!==m[1]) return null;
  const ms=Date.parse(m[1]+'T'+m[2]+':'+m[3]+':'+(m[4]||'00')+m[6]);
  if(!Number.isFinite(ms)) return null;
  return BigInt(ms)*1000n+BigInt((m[5]||'').padEnd(6,'0').slice(0,6));
}

export function audit(data){
  const issues=[],fail=message=>issues.push(message);
  const start=timestamp(data.start),cutoff=timestamp(data.cutoff);
  const validPeriod=start!==null&&cutoff!==null;
  if(!validPeriod) fail('missing/invalid timezone-aware period');
  else if(start>cutoff) fail('invalid period');
  if(data.report_mode==='weekly'){
    if(!['direct_open_list','period_related'].includes(data.open_items_scope)) fail('missing/invalid open items scope');
    if(data.open_items_scope==='period_related'&&!present(data.scope_disclosure))
      fail('period-related scope requires report disclosure');
  }else if(data.report_mode==='historical_audit'){
    if(!present(data.historical_audit_requested)) fail('historical audit requires explicit request evidence');
  }else fail('missing/invalid report mode');
  if(!validKey(data.account_key)||data.scope_verified!==true) fail('run/scope unverified');
  const {sources=[],records=[]}=data;
  const byName=new Map(),bad=new Set(),counts=new Map(),keys=new Map(),events=new Map();
  const balances=new Map(),groups=new Map(required.map(k=>[k,new Set()]));
  let globalProblem=issues.length>0;
  for(const source of sources){
    const {name='?',status,pages=[],total}=source;
    const before=issues.length;
    if(typeof name!=='string'||!name.trim()||name==='?'||byName.has(name)){
      fail(name+': invalid/duplicate source');
      globalProblem=true;
    }
    byName.set(name,source);
    if(status==='not_visible'){
      if(!present(source.evidence)){
        fail(name+': scope exclusion lacks evidence');
        bad.add(name);
      }
      continue;
    }
    if(status!=='complete'){
      fail(name+': '+(status??'None')+' '+(source.evidence??''));
      bad.add(name);
      continue;
    }
    if(!present(source.evidence)) fail(name+': missing source evidence');
    if(!pages.length||pages.some((p,i)=>p.number!==i+1)) fail(name+': missing pages');
    if(pages.some(p=>!validKey(p.fingerprint))||new Set(pages.map(p=>p.fingerprint)).size!==pages.length)
      fail(name+': repeated/unidentified pages');
    if(pages.at(-1)?.last!==true||pages.slice(0,-1).some(p=>p.last)) fail(name+': invalid last page');
    if(pages.some(p=>!Number.isSafeInteger(p.count)||p.count<0)) fail(name+': invalid counts');
    else if(total!=null&&(!Number.isSafeInteger(total)||pages.reduce((n,p)=>n+p.count,0)!==total))
      fail(name+': count mismatch');
    if(source.filters_verified!==true) fail(name+': filters unverified');
    if(issues.length!==before) bad.add(name);
  }
  for(const [i,r] of records.entries()){
    const before=issues.length,name=r.source,src=byName.get(name),prefix='record '+i+': ';
    if(!src){
      fail(prefix+'unknown source');
      globalProblem=true;
      continue;
    }
    if(src.status==='not_visible'||!present(r.evidence)) fail(prefix+'invalid evidence');
    counts.set(name,(counts.get(name)||0)+1);
    const field=r.id?'id':'fallback_key',identity=String(r[field]||'').trim();
    if(!validKey(r[field])) fail(prefix+'no identity');
    if(src.namespace!==undefined&&!validKey(src.namespace)) fail(prefix+'invalid namespace');
    const key=JSON.stringify([src.namespace===undefined?name:src.namespace,field,identity]);
    if(keys.has(key)){
      fail(prefix+'duplicate '+field);
      bad.add(keys.get(key));
    }
    keys.set(key,name);
    if(r.event_key!=null&&!validKey(r.event_key)) fail(prefix+'invalid event key');
    else if(r.event_key){
      if(events.has(r.event_key)){
        fail(prefix+'duplicate event');
        bad.add(events.get(r.event_key));
      }
      events.set(r.event_key,name);
    }
    if(typeof r.weekly_fact!=='boolean') fail(prefix+'missing weekly_fact');
    else if(r.weekly_fact){
      const day=typeof r.event_at==='string'&&r.event_at.length===10;
      const event=timestamp(day?r.event_at+'T00:00:00+08:00':r.event_at);
      if(event===null) fail(prefix+'event time unverified');
      else if(!validPeriod||event<start||event+(day?86399000000n:0n)>cutoff) fail(prefix+'outside period');
      if(['草稿','作废'].includes(r.status)) fail(prefix+'excluded status');
    }
    if(issues.length!==before) bad.add(name);
  }
  for(const [name,src] of byName){
    if(src.status==='complete'&&!bad.has(name)){
      const read=src.pages.reduce((n,p)=>n+p.count,0),kept=counts.get(name)||0,omitted=src.omitted??[];
      for(const item of omitted){
        if(!present(item.reason)||!['excluded','duplicate'].includes(item.kind)||
          (item.kind==='duplicate'&&!events.has(item.ref))){
          fail(name+': unexplained omission');
          bad.add(name);
        }
      }
      if(kept+omitted.length!==read){
        fail(name+': read '+read+', saved '+kept+', omitted '+omitted.length);
        bad.add(name);
      }
      balances.set(name,{read,kept,omitted:omitted.length});
    }
    for(const category of src.covers||[]) groups.get(category)?.add(bad.has(name)?'blocked':src.status);
  }
  const categories={};
  for(const [name,states] of groups){
    if(!states.size) fail('uncovered: '+name);
    categories[name]=globalProblem||!states.size||states.has('blocked')?'blocked':
      states.has('complete')?'complete':'not_visible';
  }
  if(!sources.some(s=>s.status==='complete')) fail('no readable source');
  return {complete:!issues.length,issues,records:records.length,categories,balances:Object.fromEntries(balances),
    note:'结构校验不证明来源真实、语义正确或模块发现完整；仍须核对原文与范围。'};
}

export async function auditFile(path){
  const result=audit(JSON.parse(await readFile(path,'utf8')));
  const target=join(dirname(path),'audit.json');
  if(resolve(path)===resolve(target)) throw Error('EXPECTED_MANIFEST');
  await writeFile(target+'.tmp',JSON.stringify(result,null,2)+'\n',{mode:0o600});
  await rename(target+'.tmp',target);
  return result;
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const result=await auditFile(resolve(process.argv[2]));
  console.log(JSON.stringify(result));
  if(!result.complete) process.exitCode=2;
}
