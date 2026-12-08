// Read-only ego calendar adapter. Select a verified department/day before calling.
// No imports, profiles, storage, credentials, direct APIs or business mutations.
export function readCalendarPage() {
  const tabs = [...document.querySelectorAll('[role=tab]')];
  const active = tabs.find(x => x.getAttribute('aria-selected') === 'true');
  const match = active?.textContent.match(/\((\d+)\)/);
  if (!match) throw Error('CALENDAR_NOT_READY');
  const rows = [...document.querySelectorAll('article')].map(x => {
    const status = x.parentElement.querySelector(':scope > div')?.textContent.trim();
    if (!/^(未开始|待完善|已完成)（\d+）$/.test(status || '')) throw Error('CALENDAR_STATUS_CHANGED');
    return {status: status.split('（')[0], text: x.innerText.replace(/\n查看详情\s*$/, '').trim()};
  });
  const next = document.querySelector('li[title="下一页"]');
  return {total: Number(match[1]), rows, next: !!next && !next.classList.contains('ant-pagination-disabled')};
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

export async function collectDay(page, {expectedTotal, pageSize=10, dayHeading, onPage = async()=>{}, maxPages=1000} = {}) {
  if(!Number.isInteger(expectedTotal)||expectedTotal<0||!dayHeading||!Number.isInteger(pageSize)||pageSize<1) throw Error('VERIFIED_QUERY_REQUIRED');
  const pages=[];
  for(let n=0;n<maxPages;n++) {
    await page.waitForFunction(({total,size,number,heading,previous})=>{
      if(![...document.querySelectorAll('h1,h2,h3,h4')].some(x=>x.textContent.trim()===heading)) return false;
      const active=document.querySelector('[role=tab][aria-selected="true"]');
      const match=active?.textContent.match(/\((\d+)\)/);
      if(!match||Number(match[1])!==total) return false;
      const rows=[...document.querySelectorAll('article')];
      if(rows.length!==Math.min(size,Math.max(0,total-(number-1)*size))) return false;
      const current=document.querySelector('.ant-pagination-item-active');
      if(total>size&&current?.textContent.trim()!==String(number)) return false;
      return previous===null||rows.map(x=>x.innerText).join('\n')!==previous;
    },{total:expectedTotal,size:pageSize,number:n+1,heading:dayHeading,previous:n?pages[n-1].fingerprint:null},{timeout:10000});
    const data=await page.evaluate(readCalendarPage);
    data.fingerprint=await page.evaluate(()=>[...document.querySelectorAll('article')].map(x=>x.innerText).join('\n'));
    if(pages.some(p=>JSON.stringify(p.rows)===JSON.stringify(data.rows))) throw Error('REPEATED_PAGE');
    pages.push(data); await onPage({number:n+1,...data});
    if(!data.next) return {rows:reconcile(pages),pages:pages.length,total:data.total};
    await page.click('li[title="下一页"] button');
  }
  throw Error('PAGE_LIMIT_REACHED');
}

// Plan only: never declares a source complete. Supply parsed ISO local dates from verified UI.
export function planDays(days,{start,end,nextStart,nextEnd,openTotal}) {
  if(![start,end,nextStart,nextEnd].every(x=>/^\d{4}-\d{2}-\d{2}$/.test(x))) throw Error('INVALID_DATE');
  const seen=new Set();
  return days.filter(d=>{
    if(seen.has(d.date)) throw Error('DUPLICATE_DATE');seen.add(d.date);
    if(!Number.isInteger(d.count)||d.count<0) throw Error('INVALID_COUNT');
    return d.count>0;
  }).map(d=>({...d,reason:d.date>=start&&d.date<=end?'report-period':
    d.date>=nextStart&&d.date<=nextEnd?'next-week':
    d.date<start&&openTotal!==0?'historical-open-candidate':
    d.date>end&&d.date<nextStart?'remaining-this-week':null})).filter(d=>d.reason);
}
