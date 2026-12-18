// Runs inside ego. Only return the active view's filters and navigation state.
export function readView() {
  const all=(s,el=document)=>[...el.querySelectorAll(s)];
  const shown=x=>x.getClientRects().length>0;
  const text=x=>x.innerText.trim();
  const menu=all('[role=menu] span').filter(x=>x.childElementCount===0);
  const dates=all('form input[placeholder="开始日期"]');
  const filters=all('form input').filter(shown).filter(x=>x.value).map(x=>[x.name||x.placeholder,x.value]);
  const months=all('button[aria-label$="日日程"]').map(x=>x.getAttribute('aria-label')
    .match(/^(\d{4})年(\d+)月/)?.slice(1).map(n=>n.padStart(2,'0')).join('-'));
  const dialogs=all('[role=dialog]').filter(shown);
  return {
    documentStart:performance.timeOrigin,
    menu:menu.map(x=>[x.textContent.trim(),shown(x),
      x.closest('li')?.parentElement.closest('li')?.querySelector('span')?.textContent.trim()||'']).filter(([n])=>n),
    path:all('nav').map(text)[0]?.split('\n').join('/')||'',
    dates:dates.map(x=>{
      const box=x.closest('.ant-picker-range');
      let field=box;
      while(field && field.tagName!=='FORM' && !text(field)) field=field.parentElement;
      return {name:field?text(field):'',start:x.value,end:box?.querySelector('input[placeholder="结束日期"]')?.value};
    }),
    reset:all('button').filter(x=>shown(x)&&text(x)==='重置').length,
    size:all('.vxe-pager input').map(x=>x.value),
    filters,
    tags:all('form .ant-select-selection-item').filter(shown).map(text),
    fields:all('.vxe-table--main-wrapper thead th').map(x=>x.textContent.trim()),
    sort:all('.vxe-table--main-wrapper thead th[aria-sort]').map(x=>[text(x),x.getAttribute('aria-sort')]),
    pager:all('.vxe-pager').map(text),
    loading:!!document.querySelector('.vxe-table.is--loading,.ant-spin-spinning'),
    page:Number(document.querySelector('.vxe-pager--num-btn.is--active')?.textContent||1),
    picker:all('.ant-picker-dropdown:not(.ant-picker-dropdown-hidden) td.ant-picker-cell-in-view[title]').filter(shown).map(x=>x.title),
    department:document.querySelector('[aria-label="事业部切换"] button.font-medium')?.innerText.trim()||'',
    departments:all('[aria-label="事业部切换"] button').map(text),
    month:months.find(m=>m&&months.filter(x=>x===m).length>=28)||'',
    tabs:all('[role=tab]').map(x=>[text(x),x.getAttribute('aria-selected')==='true']),
    heading:document.querySelector('h2')?.innerText||'',
    calendarPage:Number(document.querySelector('.ant-pagination-item-active')?.textContent||1),
    cards:all('article').length,
    dialog:dialogs.length,
    detail:dialogs.length===1&&text(dialogs[0]).startsWith('日程详情')?
      text(dialogs[0]).split('个人打卡明细')[0].split(/\n+/).map(s=>s.trim()):[]
  };
}
