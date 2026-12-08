# ego 操作指南

每次先执行 `ego-browser skill` 并读到 `[ego-browser:skill] end of guide`；输出截断时保存到工作区临时文件分段读取。下面是 v2.2.1 已验证的基础写法，当前版本有变化则以运行时指南为准。不要导入 Playwright，不猜测 locator/context 等其他库方法。

## 创建与读取

在 shell 中运行；PowerShell 可把代码放入 `ego-browser nodejs -e '…'`，根据 shell 正确转义；较长代码可通过标准输入传入。

```bash
ego-browser nodejs <<'EOF'
const task = await taskSpace("CRM 销售周报");
const page = task.page("p1");
console.log({ spaceId: task.spaceId });
await page.goto("https://crm.wpglb.com");
console.log(await page.snapshot());
EOF
```

记住实际 spaceId，一个目标复用同一空间，不因错误新建。每个命令是新 Node 进程，JS 变量不保留，但空间和页面标签保留。后续用 `await taskSpace(实际ID)` 和实际页面标签续接；跨回复还要依当前指南核对空间 ownership 并 claim/takeOver，不能直接抢用户空间。不要检查或切换浏览器 profile，除非用户明确指定。

## 页面操作

- 先 snapshot 确定控件，再 `page.click("@实际ref")`、`page.fill(...)` 或 `page.selectOption(...)`。页面变化后重新观察，ref 不能持久化到本机操作说明。
- 用现有页面观察到的标识调用 `waitForSelector` / `waitForURL` 等等待明确结果；CRM 实测筛选按钮叫“搜索”，不能凭经验等待“查询”。点击成功不代表页面加载完成。
- 长页面用 `snapshot({scope:"full_page"})`，详情用 `snapshot({scope:"subtree",root:"@实际ref"})`；全文截断就缩小范围或分段读取，不能把截断当没有更多记录。
- `page.evaluate()` 可以只读提取已呈现 DOM，但需先确认表格结构；虚拟列表、固定列和分页会使当前 DOM 不完整。不要访问浏览器登录存储或猜测业务接口。
- 日期字段先检查标签和控件，填写后核对显示值再点击搜索。多同名按钮用当前 ref 消除歧义。
- 每页读取后点击实际“下一页”，等待页码或首条记录变化，直到已核对末页；指纹不变时检查是否仍加载或翻页失败。
- 优先语义操作；不调用系统全局鼠标键盘，不用剪贴板复制业务数据。不主动要求真人进行打字或窗口焦点验收；发生实际干扰或用户接管时停止相关操作。

## 登录与接手

需要本人登录、扫码、验证码或权限提示时：

```js
const task = await taskSpace(实际ID);
await task.handOff();
```

告知用户在哪个页面完成什么，停止浏览器操作且不调用 finish。本人确认后按当前指南 `takeOverTaskSpace(实际ID)`，检查 userPage，必要时 adopt，再检查登录和页面状态；已登录直接继续，不追加账号归属确认。用户主动接管时同样停止。

## 正常收尾

确定结果已读取后，在单独的最后一条脚本中执行：

```js
const task = await taskSpace(实际ID);
await task.finish({ keep: [] });
```

只在结果必须留给本人或本人要求时保留对应页面。不能关闭其他用户页面；错误或交接暂停不调用 finish。结束后不再操作本轮空间。
