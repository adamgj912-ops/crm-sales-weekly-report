import test from 'node:test';
import assert from 'node:assert/strict';
import {checkLogin,loginState} from './login.mjs';

function fixture(text,openedBy='agent',url='https://crm.wpglb.com/'){
  const actions=[];
  const task={
    tabs:async()=>[{label:'p1',openedBy,url}],
    page:label=>{
      assert.equal(label,'p1');
      return {url:async()=>url,snapshot:async()=>text,goto:async to=>actions.push(to)};
    },
    handOff:async()=>actions.push('handoff')
  };
  return {task,actions};
}
test('ready CRM stays in background, loading/errors do not prompt',async()=>{
  for(const text of ['客户关系管理 线索管理','客户关系管理','网络错误','客户关系管理 客户管理 请登录']){
    const {task,actions}=fixture(text);
    assert.equal(await checkLogin(task),text==='客户关系管理 线索管理'?'ready':'uncertain');
    assert.deepEqual(actions,[]);
  }
});
test('login and expiry request an ordinary window only after handoff',async()=>{
  for(const text of ['验证码登录','登录密码','button "登 录" 账号','客户关系管理 客户管理 登录已过期',
    '客户关系管理 客户管理 登录状态已过期','客户关系管理 线索管理 会话已过期','用户登录超时']){
    const {task,actions}=fixture(text);
    assert.equal(await checkLogin(task),'open_window');
    assert.deepEqual(actions,['handoff']);
  }
});
test('after confirmation refresh only task CRM home, no repeat launch on missing login',async()=>{
  for(const text of ['登录密码','客户关系管理 客户管理']){
    const {task,actions}=fixture(text);
    const ready=loginState(text)==='ready';
    assert.equal(await checkLogin(task,{recheck:true}),ready?'ready':'login_not_shared');
    assert.deepEqual(actions,['https://crm.wpglb.com/',...ready?[]:['handoff']]);
  }
});
test('late login screen after a loading page never creates a second window',async()=>{
  const {task,actions}=fixture('加载中');
  assert.equal(await checkLogin(task,{recheck:true}),'uncertain');
  const late=fixture('请登录');
  assert.equal(await checkLogin(late.task,{recheck:true,refresh:false}),'login_not_shared');
  assert.deepEqual(actions,['https://crm.wpglb.com/']);
  assert.deepEqual(late.actions,['handoff']);
});
test('unknown tabs, other origins and failed handoff cannot request a window',async()=>{
  for(const {task,actions} of [fixture('登录密码','unknown'),fixture('登录密码','agent','https://example.org/')]){
    await assert.rejects(checkLogin(task),/DEDICATED_CRM_PAGE_REQUIRED/);
    assert.deepEqual(actions,[]);
  }
  const {task}=fixture('登录密码');
  task.handOff=async()=>{throw Error('USER_CONTROL')};
  await assert.rejects(checkLogin(task),/USER_CONTROL/);
});
