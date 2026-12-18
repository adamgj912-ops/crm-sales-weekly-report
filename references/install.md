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

运行 `ego-browser skill` 并读到指南结束标记。按指南用 `ego-browser nodejs` 通过标准输入执行下列 JS，替换为安装目录的真实绝对路径。Windows 路径用正斜杠（例如 C:/Users/...），PowerShell 5.1 管道输入用 UTF-8 无 BOM，避免中文路径被替换成问号。

~~~js
const {pathToFileURL}=await import('node:url');
const {check}=await import(pathToFileURL('/实际Skill目录/scripts/check.mjs').href);
console.log(await check());
~~~

只认本轮返回的 offline 为 ok。它检查必要文件、采集入口和合成清单正反例，crm 仍是 unchecked。出错时先核对安装路径和漏装文件，没有通过就不能报告就绪。无需单独安装 Python 或 Node.js。

## 4. 仅检查 CRM 登录

安装任务按 [首页与登录](ego-operations.md) 打开 https://crm.wpglb.com/，只确认登录状态。已有登录直接使用，不查姓名。未登录时交还专用页由本人登录，确认后接回原空间复查。本人自行处理密码、验证码和扫码，不在聊天中索取。打不开或无法确认则报告未核实，不推定已登录。已完成时按运行指南单独收尾。仅检查环境的请求不打开 CRM。

只安装时到此停止，分别报告技能位置和发现状态、ego、离线自检、CRM 登录状态，提示下一句“使用 CRM 销售周报 Skill，帮我生成上周一至周日的个人销售周报”。同一请求明确要求生成周报时，沿用登录空间回到 SKILL.md，完成周报再收尾。
