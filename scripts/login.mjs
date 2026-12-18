// Only the task-owned CRM home is inspected. Never return page contents.
const home='https://crm.wpglb.com/';
const isCRM=url=>new URL(url).origin===new URL(home).origin;

export function loginState(snapshot){
  const menu=/客户关系管理/.test(snapshot)&&/线索管理|客户管理|报表中心|日程安排|拜访打卡记录/.test(snapshot);
  const expired=/(?:登录|会话)(?:状态)?(?:已)?(?:过期|失效|超时)|请重新登录|重新登录后/.test(snapshot);
  const form=/登录密码|验证码登录|扫码登录|密码登录|请输入密码|请登录/.test(snapshot)||
    /button\s+["']?登\s*录/.test(snapshot)&&/密码|验证码|账号|手机/.test(snapshot);
  if(menu&&form&&!expired) return 'uncertain';
  if(expired||form) return 'login';
  return menu?'ready':'uncertain';
}

// Use before withReadOnly parks this page. A failed recheck never opens a
// second window. task.handOff is the last browser operation of this round.
export async function checkLogin(task,{recheck=false,refresh=recheck}={}){
  const tab=(await task.tabs()).find(t=>t.label==='p1');
  if(tab?.openedBy!=='agent'||!isCRM(tab.url)) throw Error('DEDICATED_CRM_PAGE_REQUIRED');
  const page=task.page('p1');
  if(!isCRM(await page.url())) throw Error('DEDICATED_CRM_PAGE_REQUIRED');
  if(recheck&&refresh) await page.goto(home);
  if(!isCRM(await page.url())) return 'uncertain';
  const state=loginState(await page.snapshot());
  if(!isCRM(await page.url())) return 'uncertain';
  if(state!=='login') return state;
  await task.handOff();
  return recheck?'login_not_shared':'open_window';
}
