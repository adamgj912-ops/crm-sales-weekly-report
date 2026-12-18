# ego 只读会话

每次先执行 `ego-browser skill`，读完运行时指南。下面按 ego v2.3.1 编写。旧版只能按实际指南调整任务空间创建、续接和交接语法。无任务页归属信息、Fetch 请求拦截或事件读取能力时停止采集，不能直接操作页面代替。

## 首页与登录

安装检查和每次生成周报都先在后台检查登录。一个目标只用一个任务空间。首次用 createTaskSpace("CRM 销售周报")，仅在新建的专用 p1 打开 https://crm.wpglb.com/，后续用 useTaskSpace 续接。不得控制或关闭普通窗口或他人的标签。用户主动接手、失去控制或操作出错时立即停下，不能换空间绕过。

在进入 withReadOnly 之前，使用已创建的 task 执行下列检查。Windows 绝对路径用正斜杠。只输出状态，不打印登录表单。

~~~js
const {pathToFileURL}=await import('node:url');
const {checkLogin}=await import(pathToFileURL('/实际Skill目录/scripts/login.mjs').href);
console.log(await checkLogin(task));
~~~

- ready 表示已看到 CRM 导航。保持后台运行，不弹窗、不确认姓名。仅安装时收尾，周报请求继续采集。
- uncertain 表示证据不足。若页面还在加载，等首页导航或登录表单出现后复查一次。错误页、空白页或仍不明确时说明原因，不能推定已登录或反复弹窗。
- open_window 表示已调用 handOff。结束本轮浏览器调用，立即从本机终端执行下面对应系统的脚本。不要再操作任务页。

### 本人登录

在技能根目录执行一次，使用普通 ego 窗口，不调用系统默认浏览器。只打开固定 CRM 首页。不要复制登录信息，也不要代输密码、验证码或扫码。

- Windows 按安装指引，在公司策略允许时用 `powershell.exe -NoProfile -ExecutionPolicy Bypass -File ".\scripts\login-windows.ps1" -Open`，只作用于当前进程。若策略禁止脚本则用下方手动入口。
- macOS 用 `sh scripts/login-macos.sh --open`。

CRM_WINDOW_REQUESTED 仅表示已请求打开。提示本人「请在 ego 新窗口登录 CRM，完成后回这里回复‘已登录’。没看到窗口时，切到 ego，按 Ctrl+L（Mac 用 Command+L），输入 https://crm.wpglb.com/ 并回车。」脚本受阻或没有窗口时直接提供手动打开方式，不能声称已弹出。无需本人寻找右上角的任务入口。多配置时确保普通窗口和任务使用同一 ego 配置，无法确定时请本人在对应配置手动打开。

本人确认后按指南用 takeOverTaskSpace 接回同一个空间，重新导入 checkLogin，调用 `await checkLogin(task,{recheck:true})` 重新访问专用页首页。仅 ready 才能继续。后续复查（含加载中、本人手动登录后）一律用 `await checkLogin(task,{recheck:true,refresh:false})`，不再刷新或开窗。

login_not_shared 表示已再次交还控制。若普通窗口已登录，告知「普通窗口的登录还没同步。请点击 ego 右上角的数字，选择‘CRM 销售周报’，在该页面登录后回复‘已登录’。」本人确认后接回原空间复查，仍失败时停止并明确缺口。

上述刷新仅适用于尚未进入只读保护的专用首页。采集中遇到明确登录失效时停止本轮，不复用旧记录。仅在运行指南允许、仍持有控制且保护未失效时，交还控制并用上述普通窗口登录。已被只读保护阻断的页面不能刷新或手动解除阻断，要求本人登录后重新发起周报。拦截故障、权限不足或查询超时均不能直接当作登录失效。

## 采集

每轮业务操作必须在同一 withReadOnly 回调里完成，禁止并发或嵌套控制同一个页面，所有动作逐个 await。页面加载完成才退出回调。回调外不保留 page，不能直接使用原始页面点击、执行任意脚本或发请求。专用页在结束前会设置临时网络阻断，下一次进入拦截后恢复。无需把该页留给用户。

~~~js
const task = await useTaskSpace("CRM 销售周报");
const {withReadOnly}=await import((await import('node:url')).pathToFileURL('/实际Skill目录/scripts/readonly.mjs').href);
await withReadOnly(task, async page=>{
  const view=await page.snapshot();
  // 先检查当前页面，按实际可见控件选择后续动作。仅输出必要片段。
  console.log(view.split("navigation")[0].slice(0,1200));
});
~~~

先用 page.snapshot() 确认目标，再按下表调用。页面变化后检查新状态。遇同名菜单以父级及实际可见项确认，不能猜测索引。使用 page.waitText('目标文字') 等可见信号并核对加载结果，正文中已有的同名文字不能作唯一依据。

| 目标 | 回调内调用（均需 await） |
|---|---|
| 菜单 | page.action('menu','线索管理')，再 page.action('menu','个人跟进',0)，同名项索引从 0 开始 |
| 名称和代码 | page.filter('corporateName',名称)，也支持 customerCode 和 customerName，仅用于列表查询表单 |
| 日期与搜索 | 有残留时先核对当前搜索面板的唯一“重置”，page.action('resetFilters') 清空列表条件。page.action('dateStart','',日期控件索引)，再依次用 page.action('date','YYYY-MM-DD') 点击起止日并核对，最后 page.action('search') |
| 跟进次数 | page.followDetails(本页行号)，从 1 开始，检查唯一非零数字按钮。进入后比对客户编号或公司名称，不匹配立即停用该条 |
| 详情与历史 | page.action('tab','跟进记录')，再 page.action('expand','跟进详情_1')，按当前折叠项名称展开。还支持历史记录、线索跟进记录、基本资料。页面可能记住上次页签 |
| 日程 | page.action('department',部门名称)、page.action('month','上个月'或'下个月')、page.action('day',日期按钮名称)、page.action('tab','个人跟进'或'陪同拜访') |
| 日程详情 | page.action('calendarDetail','',卡片索引)，从 0 开始，核实客户与时间后读取。page.action('closeDetail') 关闭 |
| 翻页 | page.action('nextTable') 或 page.action('nextCalendar')，续读指定页用 tablePage 或 calendarPage 及页码字符串 |

按 collection.md 给现有采集器传受限 page。page.evaluate 和 waitForFunction 仅接受包内已登记的读取函数。禁止直接调用 Fetch、网络接口、CDP、原始点击、键盘、坐标、导出和上传。仅由只读模块在专用页内使用 CDP 暂停、阻断和观察已允许查询的完成信号。只在内存按已知路径核对成功、失败和请求顺序，不保存请求头、原始事件、凭证或请求体。首页无参数 HEAD 元数据检查仍被拒绝，不作为业务请求成功或失败的依据。

## 边界与收尾

发生 READ_ONLY_INTERCEPTION_FAILED 时立即停用该专用页，不重试、不解除网络阻断、不复用该页面的未核实数据，按照 ego 运行时故障流程处理。业务查询或未知数据请求被拒时该轮不算成功，不能按零记录处理。已识别的外部日志和图标请求也会被拦截。日程详情弹窗单独加载的附件列表仍被拦截，不读取附件。仅在独立的详情查询成功、日期和客户与卡片一致时使用文字，不能据此判断是否有附件或照片。

仅放行匹配站点、资源类型、请求方式和路径的已核对读取请求，包含部分查询 POST。其他请求拦截。业务请求被拒时丢弃受影响的未核实结果，记录具体缺口。无权限、登录失效和保护不可用分开报告。禁止自行把被拒地址加入清单，新增业务查询需要独立核验其只读用途。

保护覆盖本次会话的专用页和浏览器实际交给拦截器的请求，不覆盖登录、其他页面、独立进程、直接绕开 Skill 的操作或服务端权限。正常读完后在单独的最后一轮用 await task.finish({keep:[]}) 收尾。
