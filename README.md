# CRM 销售周报 Skill

通过本机 ego 浏览器只读访问 CRM，按本人账号可见范围采集、核对并生成周报。默认直接在对话中交付，不修改 CRM、不自动发送。

## 发给 AI 的一句话

> 请读取 https://github.com/adamgj912-ops/crm-sales-weekly-report 的 INSTALL.md，将这个 Skill 安装到你实际支持的本机技能目录，检查 ego 浏览器和 Python 3 环境；需要我安装软件或登录时告诉我具体步骤，安装完成后检查我自己的 CRM 登录状态。

安装后说：

> 使用 crm-sales-weekly-report，抓取上周一至周日的整周数据（北京时间），按我当前账号可见范围生成销售周报，直接在对话框回复。

## 适用环境

AI Agent 必须能读取本地文件、执行本机命令，并使用本机 ego 浏览器。普通无本机工具的网页聊天不能直接运行。Codex 有使用记录；其他 Agent 的技能加载机制需要适配，不承诺任意 Agent 自动安装。Windows 有安装指引，尚未完成端到端验证。

每位使用者安装自己的 ego、登录自己的 CRM；本仓库不提供账号、权限或登录状态。不要求额外安装独立的 ego Skill，运行时读取 ego-browser skill。

## 文件与维护

- SKILL.md：入口与操作边界。
- references/：采集、校验、报告及 ego 安装说明。
- scripts/：采集辅助、完整性校验及合成数据测试。
- INSTALL.md：给 AI 的安装与升级步骤。

不把运行数据、客户原文、周报、密码、Cookie、Token 或浏览器配置提交到本仓库。首次运行请核对日期范围、数据总数和负责人归属；采集不完整必须明确标注。
