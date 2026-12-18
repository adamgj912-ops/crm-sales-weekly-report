# 环境安装与自检

由有本机权限的 Agent 执行，先定位实际安装的 Skill 根目录。只在用户授权安装运行环境时安装缺失的软件。只查环境或日常生成周报时，缺少软件就报告具体缺项，不自行升级、换浏览器或安装其他依赖。

## 1. 检测并复用

Windows 用 `Get-Command ego-browser -CommandType Application`，Mac 用 `command -v ego-browser` 并检查 ~/.local/bin/ego-browser。确认来源是 ego lite。能运行 `ego-browser skill` 则跳过下载，直接做第 3 步。已有应用但首次设置未完成时打开应用，由本人完成设置。命令来自旧版、报错或安全策略阻止时说明原因，不覆盖、不反复安装。更新旧版需要单独授权。

## 2. 仅在缺失时按系统安装

终端切到 Skill 根目录，执行匹配平台的脚本。给下载、权限提示和安装至少 10 分钟。下载失败时检查网络，签名或校验失败时停止，不能跳过检查。遇到企业策略限制应联系 IT，不改机器安全配置。手动安装入口为 [ego 官方下载页](https://lite.ego.app/download)。

### Windows 10 及以上（x64、ARM64）

先提醒本人留意任务栏的安装授权提示，核对发布者为 CITRO LABS PTE. LIMITED。使用 Windows PowerShell 5.1，在公司策略允许时运行：

~~~powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File ".\scripts\install-windows.ps1"
~~~

执行策略参数只作用于本次进程。脚本校验固定版本的 [官方脚本](https://github.com/citrolabs/ego-lite/blob/aa6659cf86bb3e0e16625baa1d5785bbad0e38f5/skills/ego-browser/scripts/install.ps1)，再由官方脚本检测已有安装、验证安装包签名、安装并打开首次设置。退出码非零即失败，保留错误原因。权限拒绝或超时（如 75003）后停止，未经本人同意不重复弹窗。已安装但未打开时从开始菜单启动 ego lite。

### macOS（Apple 芯片、Intel）

~~~sh
sh scripts/install-macos.sh
~~~

脚本按架构从 ego 官方 CDN 下载，只读挂载并校验应用签名、开发团队和系统安全评估。优先安装到 /Applications，不可写时用 ~/Applications。保留系统保护，不使用 sudo，不覆盖已有安装。

### 本人首次设置

请本人完成首次设置，可跳过导入浏览器数据，不代选导入、不迁移其他人的登录状态。本人确认后继续。若终端暂时找不到命令，Windows 使用官方安装脚本打印的完整路径（PowerShell 用 & 调用），Mac 使用 ~/.local/bin/ego-browser。必要时重新打开客户端，继续本步骤，不重复安装。

## 3. 运行自检

先在当前桌面用户的普通终端运行 `ego-browser nodejs -e "console.log('EGO_RUNTIME_READY')"`。必须实际打印 EGO_RUNTIME_READY 且命令成功，不能只看退出码。安装过多个版本时，核对实际运行的 ego 与命令路径，避免新浏览器配上旧命令。仅能运行 skill 命令、显示浏览器窗口或用系统 Node.js 跑通单测，都不能证明 ego 已就绪。

### Windows 首次设置仍被拦截

若提示 `Please complete the onboarding process first`，暂停 CRM 操作。安装或修复任务按以下步骤处理，日常周报只提示需完成设置。不要静默等待、反复安装、修改配置标记、清除浏览器数据或跳过首次设置。

1. 确认当前 Windows 用户及运行权限与桌面一致。核对 `Get-Command ego-browser.exe -All` 和正在运行的 ego.exe 对应版本。优先用官方安装器打印且与当前版本相符的完整路径。不要写死版本号或选取任意目录下的同名程序。
2. 已经有首次设置窗口时提醒本人切过去。没有窗口时，按 [官方 Windows 安装脚本](https://github.com/citrolabs/ego-lite/blob/aa6659cf86bb3e0e16625baa1d5785bbad0e38f5/skills/ego-browser/scripts/install.ps1#L194) 的 Start-Onboarding 流程，在非管理员 PowerShell 中让 `$cli` 指向已核对的 ego-browser.exe 完整路径，执行一次 `Start-Process -FilePath $cli -ArgumentList 'onboarding'`。立即提示「请切到 ego 窗口，完成首次设置直到出现普通浏览器主页。可以跳过数据导入。完成后回复‘已完成’。」选项由本人决定。
3. 本人确认后用同一个程序运行 `& $cli nodejs -e "console.log('EGO_RUNTIME_READY')"`。若仍报错，停止重试，报告实际版本、命令路径、是否同一用户和错误原文，不把原因断定为本人漏点。若出现其他错误（如程序退出），单独报告，不能当作 CRM 登录失败。无需反复执行周报单元测试。

### 运行环境通过后

运行 `ego-browser skill` 并读到指南结束标记。按指南用 `ego-browser nodejs` 通过标准输入执行下列 JS，替换为安装目录的真实绝对路径。Windows 路径用正斜杠（例如 C:/Users/...），PowerShell 5.1 管道输入用 UTF-8 无 BOM，避免中文路径被替换成问号。

~~~js
const {pathToFileURL}=await import('node:url');
const {check}=await import(pathToFileURL('/实际Skill目录/scripts/check.mjs').href);
console.log(await check());
~~~

要求本轮 offline 为 ok 且 ego 为 available。前者检查必要文件、采集入口和合成清单正反例，后者检查任务空间接口。ego 为 unverified 时不能继续，确认使用的是 ego 的 nodejs 子命令并核对当前指南。crm 仍是 unchecked，须继续第 4 步。无需单独安装 Python 或 Node.js。

## 4. 仅检查 CRM 登录

安装任务执行 [首页与登录](ego-operations.md) 的 checkLogin。已登录时不打开普通窗口。需要登录时由 Agent 执行对应平台的前台窗口脚本，请本人在 ego 普通窗口登录，确认后在原任务空间复查。未核实前不能报告就绪。仅检查环境的请求不打开 CRM。

只安装时到此停止，分别报告技能位置和发现状态、ego、离线自检、CRM 登录状态，提示下一句“使用 CRM 销售周报 Skill，帮我生成上周一至周日的个人销售周报”。同一请求明确要求生成周报时，沿用登录空间回到 SKILL.md，完成周报再收尾。
