import {access} from 'node:fs/promises';
import {weeklyReport} from './weekly.mjs';
import {withReadOnly} from './readonly.mjs';
import {audit} from './audit.mjs';

// No CRM, browser pages or customer files. Run from the installed directory.
export async function check(){
  for(const file of ['SKILL.md','agents/openai.yaml','references/install.md',
    'references/collection.md','references/ego-operations.md','references/validation.md',
    'references/crm.md','references/report.md','scripts/view.mjs']){
    await access(new URL('../'+file,import.meta.url));
  }
  if(typeof weeklyReport!=='function'||typeof withReadOnly!=='function') throw Error('MODULE_MISSING');
  const sample={
    report_mode:'weekly',open_items_scope:'direct_open_list',account_key:'synthetic',scope_verified:true,
    start:'2026-12-07T00:00:00+08:00',cutoff:'2026-12-13T23:59:59+08:00',
    sources:[{name:'fixture',status:'complete',evidence:'fixture',filters_verified:true,total:1,
      covers:['followups','future_tasks','new_records','open_items','stage_changes'],
      pages:[{number:1,last:true,count:1,fingerprint:'p1'}]}],
    records:[{source:'fixture',id:'1',event_at:'2026-12-07',weekly_fact:true,evidence:'fixture'}]
  };
  if(!audit(sample).complete||audit({...sample,records:[]}).complete) throw Error('AUDIT_SELF_TEST_FAILED');
  return {offline:'ok',runtime:process.version,crm:'unchecked'};
}
