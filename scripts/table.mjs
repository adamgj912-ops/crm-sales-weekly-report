import {guarded} from './readonly.mjs';
export function extractTable(config) {
  const {headerSelector, bodySelector, fields} = config;
  const headers = document.querySelectorAll(headerSelector);
  const bodies = document.querySelectorAll(bodySelector);
  if (headers.length !== 1 || bodies.length !== 1) throw Error('TABLE_AMBIGUOUS');
  const normalize = s => (s || '').replace(/\s+/g, ' ').trim();
  const head = [...headers[0].querySelectorAll('th,td')].map(x => normalize(x.textContent));
  const indices = Object.entries(fields).map(([key, label]) => {
    const matches = head.flatMap((h, i) => h === label ? [i] : []);
    if (matches.length !== 1) throw Error('HEADER_CHANGED: ' + label);
    return [key, matches[0]];
  });
  return [...bodies[0].querySelectorAll('tbody > tr')].map(tr => {
    const cells = [...tr.children].filter(n => /^(TD|TH)$/.test(n.tagName));
    if (cells.length !== head.length) throw Error('ROW_SHAPE_CHANGED');
    return Object.fromEntries(indices.map(([key, i]) => [key, normalize(cells[i].textContent)]));
  });
}

// Validate one full query after reading the final page.
export function validatePages(pages, expectedTotal) {
  if (!Number.isInteger(expectedTotal) || expectedTotal < 0) throw Error('TOTAL_UNKNOWN');
  const seen = new Set();
  let count = 0;
  for (const [i, p] of pages.entries()) {
    if (p.number !== i + 1 || !Array.isArray(p.rows)) throw Error('PAGE_MISSING');
    if (p.last && i < pages.length-1) throw Error('PREMATURE_LAST');
    if (!p.rows.length && expectedTotal) throw Error('EMPTY_PAGE');
    const fingerprint = JSON.stringify(p.rows);
    if (seen.has(fingerprint)) throw Error('PAGE_REPEATED');
    seen.add(fingerprint); count += p.rows.length;
  }
  if (!pages.length || count !== expectedTotal || pages.at(-1).last !== true) throw Error('COVERAGE_MISMATCH');
  return {pages: pages.length, rows: count};
}

export function tableReady({number,total,size}) {
  const active=document.querySelector('.vxe-pager--num-btn.is--active');
  const rows=document.querySelectorAll('.vxe-table--main-wrapper tbody > tr');
  const pagers=document.querySelectorAll('.vxe-pager');
  return (!active?total<=size:Number(active.textContent)===number) && pagers.length===1 &&
    Number(pagers[0].innerText.match(/共\s*(\d+)\s*条记录/)?.[1])===total&&!document.querySelector('.vxe-table.is--loading')&&
    rows.length===Math.min(size,total-size*(number-1));
}

export function tableLast(){
  const btn=document.querySelector('.vxe-pager--next-btn');
  return !btn||btn.disabled||btn.classList.contains('is--disabled');
}

// Call after confirming the VXE selectors, query and first page in the visible view.
export async function collectTable(page,{fields,total,size=20,runId,queryKey,onPage=async()=>{},resume=[],next}) {
  if(!Number.isInteger(total)||total<0||!Number.isInteger(size)||size<1) throw Error('TABLE_QUERY');
  if(!fields||!Object.keys(fields).length) throw Error('TABLE_FIELDS');
  const scoped=[runId,queryKey].every(x=>typeof x==='string'&&x.trim());
  const scope=scoped ? JSON.stringify([runId,queryKey,fields,total,size]) : null;
  const pageCount=Math.max(1,Math.ceil(total/size));
  if(resume.length && (!scope || resume.length>pageCount || resume.some((p,i)=>
      p.scope!==scope || p.number!==i+1 || p.last!==(i+1===pageCount) ||
      !Array.isArray(p.rows) || p.rows.length!==Math.min(size,total-i*size)))) {
    throw Error('INVALID_CHECKPOINT');
  }
  const config={fields,headerSelector:'.vxe-table--main-wrapper table.vxe-table--header',
    bodySelector:'.vxe-table--main-wrapper table.vxe-table--body'};
  const pages=resume.slice();
  for(let number=pages.length+1; number<=pageCount;number++){
    guarded(page);
    await page.waitForFunction(tableReady,{number,total,size});
    const rows=await page.evaluate(extractTable,config);
    const last=await page.evaluate(tableLast);
    if(last!==(number*size>=total)) throw Error('PAGER_MISMATCH');
    if(pages.some(p=>JSON.stringify(p.rows)===JSON.stringify(rows))) throw Error('PAGE_REPEATED');
    const item={number,rows,last,scope};
    pages.push(item);
    await onPage(item);
    if(!last) await (next?next(number+1):page.action('nextTable'));
  }
  validatePages(pages,total);
  return pages;
}
