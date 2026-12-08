# 给 AI Agent 的安装指引

本仓库本身就是 crm-sales-weekly-report 技能目录。只安装技能及其支持文件，不执行 CRM 写操作，不发送报告。

1. 检查自己是否能执行本机命令、读写本地文件。没有这些工具时，明确说明不能在此环境安装，请用户转到有本机执行能力的 Agent；不要声称已安装。
2. 确认当前 Agent 实际支持的用户级 Skill 目录。Codex 当前官方目录为 ~/.agents/skills；如本机配置另有目录，核对后使用。其他 Agent 依其本机文档选择目录，不把 Codex 的路径直接套用。无技能自动加载机制时，可保留独立本地目录并明确告知需手动读取 SKILL.md。
3. 从 https://github.com/adamgj912-ops/crm-sales-weekly-report 克隆或下载到临时目录，记录取得的提交版本。网络或私有仓库授权失败时报告实际错误，不要求用户把访问令牌粘贴进聊天。
4. 阅读 SKILL.md。检查目标目录及其他技能目录是否已有同名版本；已有版本先保留备份和本地改动，不能覆盖丢失。只在一个实际使用的位置安装。将 SKILL.md、agents/、references/、scripts/ 完整复制到目标 crm-sales-weekly-report/，不要只复制入口文件，不改无关全局配置。
5. 核对相对引用的文件存在，并按 Agent 的发现机制检查能否读取该 Skill；如果需重启或新开对话，明确告知。安装文件成功与 Agent 已发现技能分别报告。
6. 检查 Python 3 是否可用（完整性校验使用标准库），检查 ego-browser 命令。运行 ego-browser skill 获取当前运行指南；命令缺失时按 references/install.md 引导本人从 https://lite.ego.app/ 安装并完成首次引导，不猜测安装命令。辅助测试需要 Node.js，可用 ego 自带 Node 运行时；不为安装 Skill 无条件另装 Node。
7. 技能文件安装不等于 CRM 就绪。按技能检查本人 CRM 登录状态；需要扫码、验证码、系统权限时由本人操作。不要复制分发者的账号、浏览器数据或历史采集结果。
8. 报告实际安装路径、提交版本、技能发现状态、ego 和 Python 状态、CRM 登录状态及待本人完成的步骤。用户仅要求安装时不自动开始采集周报。

## 后续升级

用户要求更新时，读取新版本并比较本地改动，先备份再替换技能文件，保留用户独立的运行数据。不在生成周报过程中自动升级软件或技能。

Codex 目录参考：https://learn.chatgpt.com/docs/build-skills
