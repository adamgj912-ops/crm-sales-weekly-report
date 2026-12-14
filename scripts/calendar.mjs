// Read-only ego calendar adapter. Select a verified department/day before calling.
// No imports, profiles, storage, credentials, direct APIs or business mutations.
export function readCalendarPage(query={}) {
  const tabs = [...document.querySelectorAll('[role=tab]')];
  const active = tabs.find(x => x.getAttribute('aria-selected') === 'true');
  const match = active?.textContent.match(/\((\d+)\)/);
  if (!match) throw Error('CALENDAR_NOT_READY');
  const {tab,department,dayHeading,personal}=query;
  const heading=[...document.querySelectorAll('h1,h2,h3,h4')].find(x=>x.textContent.trim()===dayHeading);
  const activeDept=document.querySelector('[aria-label="事业部切换"] button.font-medium');
  if (dayHeading && (!heading || (activeDept?.textContent.trim()||'')!==(department||'') ||
      active.textContent.split('(')[0].trim()!==tab || document.querySelector('.ant-spin-spinning')))
    throw Error('CALENDAR_SCOPE_CHANGED');
  const rows = [...document.querySelectorAll('article')].map(x => {
    if(personal) {
      const status=x.innerText.split('\n')[0].trim();
      if(!/^(未开始|待完善|已完成)$/.test(status)) throw Error('PERSONAL_STATUS_CHANGED');
      return {status,text:x.innerText.split('\n查看详情')[0].trim()};
    }
    const status = x.parentElement.querySelector(':scope > div')?.textContent.trim();
    if (!/^(未开始|待完善|已完成)（\d+）$/.test(status || '')) throw Error('CALENDAR_STATUS_CHANGED');
    return {status: status.split('（')[0], text: x.innerText.replace(/\n查看详情\s*$/, '').trim()};
  });
  const next = document.querySelector('li[title="下一页"]');
  const number=Number(document.querySelector('.ant-pagination-item-active')?.textContent||1);
  const fingerprint=[...document.querySelectorAll('article')].map(x=>x.innerText).join('\n');
  return {total: Number(match[1]), rows, number, fingerprint, next: !!next && !next.classList.contains('ant-pagination-disabled')};
}

export function reconcile(pages) {
  if (!pages.length) throw Error('NO_PAGES');
  const total = pages[0].total;
  if (!Number.isInteger(total) || total < 0) throw Error('INVALID_TOTAL');
  const seen = new Set();
  for (let i=0;i<pages.length;i++) {
    const p=pages[i], key=JSON.stringify(p.rows);
    if(p.total!==total) throw Error('TOTAL_CHANGED');
    if(seen.has(key)) throw Error('REPEATED_PAGE');
    seen.add(key);
    if(i<pages.length-1&&!p.next) throw Error('EXTRA_PAGE');
  }
  if(pages.at(-1).next || pages.reduce((n,p)=>n+p.rows.length,0)!==total) throw Error('INCOMPLETE_PAGES');
  return pages.flatMap(p=>p.rows);
}

export async function collectDay(page, {expectedTotal, pageSize=10, dayHeading, tab, department, personal=false,
  previousRows, resume=[], onPage = async()=>{}} = {}) {
  if(!Number.isInteger(expectedTotal)||expectedTotal<0||!dayHeading||!tab||Boolean(department)===personal||
     !Number.isInteger(pageSize)||pageSize<1) throw Error('VERIFIED_QUERY_REQUIRED');
  const query={dayHeading,tab,department,personal};
  const scope=JSON.stringify([dayHeading,tab,department,personal,pageSize,expectedTotal]);
  const pages=resume.slice();
  if(pages.some((p,i)=>p.scope!==scope||p.number!==i+1||p.total!==expectedTotal||!p.next||
        p.rows.length!==pageSize||!p.fingerprint)) throw Error('INVALID_CHECKPOINT');
  for(let n=pages.length;n<Math.max(1,Math.ceil(expectedTotal/pageSize));n++) {
    await page.waitForFunction(({total,size,number,heading,previous})=>{
      if(![...document.querySelectorAll('h1,h2,h3,h4')].some(x=>x.textContent.trim()===heading)) return false;
      const active=document.querySelector('[role=tab][aria-selected="true"]');
      const match=active?.textContent.match(/\((\d+)\)/);
      if(!match||Number(match[1])!==total) return false;
      const rows=[...document.querySelectorAll('article')];
      if(rows.length!==Math.min(size,Math.max(0,total-(number-1)*size))) return false;
      const current=document.querySelector('.ant-pagination-item-active');
      if(total>size&&current?.textContent.trim()!==String(number)) return false;
      return !document.querySelector('.ant-spin-spinning') && (!total || previous==null||rows.map(x=>x.innerText).join('\n')!==previous);
    },{total:expectedTotal,size:pageSize,number:n+1,heading:dayHeading,previous:n?pages[n-1].fingerprint:previousRows},{timeout:10000});
    const data=await page.evaluate(readCalendarPage,query);
    if(data.total!==expectedTotal || data.number!==n+1 || data.rows.length!==Math.min(pageSize,expectedTotal-n*pageSize)
       || (n===0 && expectedTotal && data.fingerprint===previousRows)) throw Error('CALENDAR_CHANGED');
    data.scope=scope;
    if(pages.some(p=>JSON.stringify(p.rows)===JSON.stringify(data.rows))) throw Error('REPEATED_PAGE');
    pages.push(data); await onPage({number:n+1,...data});
    if(!data.next) return {rows:reconcile(pages),pages:pages.length,total:data.total};
    if((n+1)*pageSize>=expectedTotal) throw Error('EXTRA_PAGE');
    await page.click('li[title="下一页"] button');
  }
  throw Error('PAGE_LIMIT_REACHED');
}

// Plan only: never declares a source complete. Supply parsed ISO local dates from verified UI.
export function planDays(days,{start,end,nextStart,nextEnd,openTotal,report_mode='weekly',historical_audit_requested}) {
  if(![start,end,nextStart,nextEnd].every(x=>/^\d{4}-\d{2}-\d{2}$/.test(x))) throw Error('INVALID_DATE');
  const seen=new Set();
  if(!(start<=end&&end<nextStart&&nextStart<=nextEnd)) throw Error('INVALID_RANGE');
  return days.filter(d=>{
    if(seen.has(d.date)) throw Error('DUPLICATE_DATE');seen.add(d.date);
    if(!Number.isInteger(d.count)||d.count<0) throw Error('INVALID_COUNT');
    return d.count>0;
  }).map(d=>({...d,reason:d.date>=start&&d.date<=end?'report-period':
    d.date>=nextStart&&d.date<=nextEnd?'next-week':
    d.date<start&&report_mode==='historical_audit'&&historical_audit_requested&&openTotal!==0?'historical-open-candidate':null})).filter(d=>d.reason);
}

export function weeklyWindow(start,cutoff) {
  const local=iso=>{
    if(!/(Z|[+-]\d\d:\d\d)$/.test(iso)) throw Error('TIMEZONE_REQUIRED');
    return new Date(Date.parse(iso)+8*3600000);
  };
  const day=d=>d.toISOString().slice(0,10), date=local(cutoff);
  if(local(start)>date) throw Error('INVALID_PERIOD');
  const next=new Date(date.getTime()+(7-(date.getUTCDay()+6)%7)*86400000);
  return {start:day(local(start)),end:day(date),nextStart:day(next),nextEnd:day(new Date(next.getTime()+6*86400000))};
}

// Inspect the selected, fully loaded month. The caller verifies query completion after switching departments.
export function monthPlan({department,month}) {
  const buttons=[...document.querySelectorAll('[aria-label="事业部切换"] button')];
  const selected=buttons.filter(x=>x.classList.contains('font-medium'));
  if((department && (selected.length!==1||selected[0].innerText.trim()!==department))||
     (!department && buttons.length)||document.querySelector('.ant-spin-spinning')) throw Error('MONTH_SCOPE');
  const label=department?'部门本月总日程':'个人本月总日程';
  const total=Number(document.body.innerText.split(label)[1]?.trim().match(/^\d+/)?.[0]);
  const days=[];
  for(const b of document.querySelectorAll('button[aria-label$="日日程"]')) {
    const match=b.getAttribute('aria-label').match(/^(\d{4})年(\d+)月(\d+)日日程$/);
    if(!match) continue;
    const date=match.slice(1).map(x=>x.padStart(2,'0')).join('-');
    if(date.slice(0,7)!==month) continue;
    const count=b.innerText.trim().split(/\s+/).slice(1).filter(x=>/^\d+$/.test(x)).reduce((a,v)=>a+Number(v),0);
    days.push({date,count,label:b.getAttribute('aria-label')});
  }
  const [year,m]=month.split('-').map(Number);
  if(days.length!==new Date(Date.UTC(year,m,0)).getUTCDate()||new Set(days.map(d=>d.date)).size!==days.length||
     days.reduce((a,d)=>a+d.count,0)!==total) throw Error('MONTH_MISMATCH');
  return {days,total,departments:buttons.map(b=>b.innerText.trim())};
}

// Cache within one verified run only. Reopen the first unsaved page before resuming.
export async function checkpointDay(page, dir, opts, locate) {
  const fs=await import('node:fs/promises'), {createHash}=await import('node:crypto');
  const key=JSON.stringify([opts.department,opts.dayHeading,opts.tab,opts.pageSize,opts.expectedTotal]);
  const file=dir+'/'+createHash('sha256').update(key).digest('hex')+'.json';
  await fs.mkdir(dir,{recursive:true});
  let pages=[];
  try { pages=JSON.parse(await fs.readFile(file,'utf8')); }
  catch(e){ if(e.code!=='ENOENT') throw e; }
  if(pages.length && !pages.at(-1).next) {
    const rows=reconcile(pages);
    if(rows.length!==opts.expectedTotal) throw Error('CHECKPOINT_TOTAL');
    return {rows,pages:pages.length,total:rows.length};
  }
  if(pages.length) await locate(pages.length+1);
  return collectDay(page,{...opts,resume:pages,onPage:async data=>{
    pages.push(data);
    await fs.writeFile(file+'.tmp',JSON.stringify(pages),{mode:0o600});
    await fs.rename(file+'.tmp',file);
  }});
}
