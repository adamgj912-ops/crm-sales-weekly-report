# 采集执行与完成门禁

## 默认周报边界

默认 report_mode=weekly，不包含全部历史未结盘点。用户明确要求全历史盘点时才使用 historical_audit，并单独说明扩大后的范围。

- 周内事实按业务日期筛选，不能只按创建日期或最新跟进日期截取；周内结果必须读至末页，不设置任意条数上限。
- 未完成事项优先使用可直接筛选未完成状态的列表（不限创建日期）；无此入口时，仅整理本期记录明确涉及的未完成事项，披露“未完成事项仅覆盖本期记录涉及事项，未做全历史盘点”。这是默认周报边界，不是采集失败，也不声称全部历史未结为零。
- 后续计划只查询报告期后一自然周及本期记录明确提到的后续动作；无日期动作单独说明，不全库查找无日期事项。
- 默认禁止逐月向前扫描历史日历、无日期条件遍历全部跟进或全库导出。历史查询必须关联具体客户/事项、缺失字段与报告结论，限定该对象；无法按业务日期或对象缩小范围时标明实际限制，禁止以“不漏项”为由全库回溯。
- pending 仅指上述边界内可执行工作，不包含证明全历史无遗漏。页面异常仅做一次针对性修复（筛选、页码、加载状态）；仍失败则记 blocked、保留已采数据，继续其他来源，不整批重跑。

## 先确定数据覆盖，再优化读取

先建立任务清单，每项记 pending / complete / not_visible / blocked：

| 必需覆盖 | 优先来源与核对 |
|---|---|
| followups 本周动作 | 线索与客户的逐条跟进，包括已转化、归档客户；以业务日期判定 |
| new_records 新增 | 各实际可见新增入口，创建日期可用于此类事实 |
| stage_changes 状态变化 | 变更历史/对应事件时间，不能拿今天阶段推断本周转化 |
| open_items 未完成 | 可直接查询的未完成列表；无此入口则限本期记录涉及事项，明确披露范围 |
| future_tasks 后续安排 | 当前账号全部可见部门/个人日程，含陪同页签、分页；检查报告期后一周及本期记录明确提到的后续动作 |

发现菜单不等于已采集；缺少某入口需查看实际范围才可记 not_visible。角色名称不证明权限。“本周创建记录”不能覆盖“本周发生动作”：提前建日程、补录、转化、归档都可能造成漏项。优先业务日期过滤；只能按创建时间检索时，只允许按具体相关客户/事项扩大候选集合并核实业务日期，无法证明覆盖就保留 blocked 及具体原因，不伪造完整统计。

`pending` 是仍可执行的工作，不能作为交付草稿的理由。持续完成所有可读项；`blocked` 必须记实际失败、同空间一次诊断结果、受影响范围和继续条件。仅失败受阻的项可留空，其余继续。日期不明先读详情/日程，不能因列表字段不足直接结束。没有完备范围证据，禁止输出总业绩、零记录、全量未结等结论。

## 分层读取，减少模型往返

### 默认快速执行路线

已用 ego 在专用 p1 确认登录后，普通周报先用下面的固定入口。实际替换目录、空间名和版本。Windows 的模块路径通过 node:url 的 pathToFileURL 转换。首次校验与权限检查仍按 validation.md 执行。

```js
const task=await useTaskSpace('CRM 销售周报');
const {pathToFileURL}=await import('node:url');
const {weeklyReport}=await import(pathToFileURL('/实际Skill目录/scripts/weekly.mjs').href);
const summary=await weeklyReport(task,{root:'/当前工作区绝对路径',egoVersion:'当前版本'});
console.log(summary);
```

- 默认按北京时间本周一至运行开始。指定历史周时传 start、cutoff，例如 `2026-12-07T00:00:00+08:00` 和 `2026-12-13T23:59:59+08:00`。非整日起点、超一周、全历史盘点或未适配模块，按下文在保护内分项读取。
- 先看 errors、issues、pending、categories，再读 summary.dir 中的 brief.json。按证据编号查 manifest.json 与 audit.json。列表读取按创建或打卡时间，已包含截止日计划时间校验。日程、档案、打卡、录入分开陈述。责任人是查询时所见，不倒推为期末归属。列表里的数只用于对应入口，检查其他可见来源、权限、疑似重复与更正后再写正文。
- 核对本轮 run.json 的菜单及可见筛选，优先查可直接读取的未结入口。快速入口只覆盖两张个人跟进、线索汇总、客户跟进、拜访打卡和跟进日程。若存在其他相关入口须继续查。个人视图、缺失菜单和未知结构均不能据此推断全量为零。
- 同一任务、同一专用页、登录和范围未变化时，传 `resume:'本轮运行ID'` 只补未完成来源，先检查当前页面和具体失败原因。需要时在同一空间针对性修复一次，再调用原入口。切换账号、登录变化、页面重载或权限变化须使用新运行，不复用旧数据。只读保护异常、用户接管或失去控制立即停下。
- 业务日期和阶段变化初始标为 pending。按报告主张定向查相关客户的历史，必要时用 queries.mjs 的 `await locateCustomer(page,实际客户代码)` 清除旧筛选、核对唯一命中，再按 ego 操作指南打开非零跟进次数核验客户及原文。能证明单个事件仍不意味着全量覆盖。无完整证据或确实受阻时写明范围和尝试结果，仅保留可复核的结论。
- 补查结束，在本轮 manifest.json 逐项补入已验证的来源、页码和明细。只在覆盖有证据时替换对应 pending，仍缺范围则改为 blocked，记录失败及影响。保留原始排除说明与重复疑点，按下文重新运行 auditFile，输出为本轮 audit.json。以复核后的清单为准，brief.json 仅用于初筛。不要再调用 prepare 覆盖人工核对结果。存在未完成的可执行项继续处理，确实无法补齐才给不完整草稿。

### 适配变化及分项补查

- 先列出本次每个输出结论需要哪些字段与来源。覆盖要求不等于每条记录打开详情；来源足够就不重复读取。
- 日程使用 `scripts/calendar.mjs` 的 weeklyWindow(start,cutoff) 和 planDays(days,window) 选非空日期。核对部门菜单和选中样式、月份、每日数字及页签合计。先记切换前所有 article 的 innerText 按换行拼接的 previousRows，切换后验证目标查询加载完成，再调用 checkpointDay。首日核对容量及卡片结构，个人模式传 personal:true 且不传 department。两种模式都要读取陪同页签，零条需核实。不能确认加载完成时停在该项。检查点限本轮同一范围，禁止整月重跑。
- 不把全局 networkidle 当通用等待。现场曾因 chrome://new-tab-page 无关资源等待10秒超时；优先目标查询完成信号、页签数字、目标页码及行数。查询切换后必须先验证加载完成再取 expectedTotal，禁止沿用上一日期/部门总数。无法区分同总数旧数据时恢复读取观察，不能用更短等待牺牲正确性。
- 只读报告期及后一周有记录的日期。默认不调用 planDays 扩展历史月份；历史未结数量非零或未知都不能触发逐月扫描。特定事项追溯须符合上述边界。
- 详情请求必须带具体缺失字段和要支持的报告结论。日历日期+已完成状态能支持日级安排描述时，不为取得不使用的精确时间打开详情；实际执行时间无法证明时不能把计划日期当实际日期。不要把所有“有详情按钮”都变成必读任务。
- 首个详情先验证提取不为空再批量；快照的 unordered_list 不意味着DOM必为 ul/li。必需字段未取得立即停止该适配器，修复后续读，禁止空字段跑完整批。
- 只读会话内以受保护的列表和详情为来源，不使用未经核验的导出。只能按创建时间筛选时不能据此缩小跟进范围，缺少业务时间证据时披露缺口。
- 运行中已验证的路线与字段映射直接复用，只在变化时重发现。禁止把按同一截止时刻的重新排版变成重新采集；用户要求最新数据时必须刷新，不能用旧快照冒充新数据。

下列示例中的 page 只指 withReadOnly 回调提供的受限对象，全部操作在回调内完成。用 page.calendarState() 读取页签和 previousRows。首个部门加载完后用 monthPlan 读 departments，逐个按实际名称用 page.action('department',name) 切换。核实加载信号，同数时单独核实。个人视图不传 department。跨月逐月调用，不重复采集相邻月份。

~~~js
const {monthPlan,weeklyWindow,planDays} = await import((await import('node:url')).pathToFileURL('/实际Skill目录/scripts/calendar.mjs').href);
const windowDates=weeklyWindow(start,cutoff);
const {days,departments}=await page.evaluate(monthPlan,{department:verifiedDept,month:'YYYY-MM'});
const work=planDays(days,windowDates);
// 每个 day 先记 previousRows，再用 await page.action('day',day.label) 切换。
// 核对日期标题、所有页签计数之和等于 day.count。切页签也须更新 previousRows。
~~~

调用示例（ego Node环境，选择实际日期和页签后）：
```js
const {checkpointDay} = await import((await import('node:url')).pathToFileURL('/实际Skill目录/scripts/calendar.mjs').href);
const result = await checkpointDay(page, runDir+'/calendar', {
  expectedTotal: verifiedTotal, pageSize: verifiedPageSize, dayHeading: verifiedHeading,
  department: verifiedDept, tab: verifiedTab, previousRows
}, async n => { await page.action('calendarPage',String(n)); });
// result.rows 含状态与事项原文；不包含未读到的详情字段。
```

1. 每个新页面结构只读一次适量 snapshot，确认菜单、字段、筛选和分页。已确认结构用紧凑 DOM 提取，不重复输出全页树；只在结构变化、歧义或错误时重新 snapshot。
2. 大批量按已核实的每页容量分批读取，核对筛选、总量和业务日期。
3. 按表头提取最少字段。固定列与主体只读一份，虚拟滚动须确认真实渲染范围。行号、VXE rowid 等渲染 ID 不作业务 ID。
4. VXE 列表选好期间且加载完成后，使用 scripts/table.mjs 的 collectTable(page,{fields,total,size,runId,queryKey,onPage,resume})。按实际表头映射字段，核实每页容量。runId 为本轮唯一运行标识，queryKey 用 JSON.stringify([菜单路径,部门,页签,实际筛选条件,排序]) 生成。onPage 保存含 scope 的完整单页证据。中断后重新核实查询和页码，定位到首个未读页，再传同一查询的连续页面给 resume。无标识的页面不能续读。特殊表格可单独使用 extractTable，先现场确定唯一 headerSelector/bodySelector。遇字段缺失、重名、行列不齐即停止。
5. 每页采集、计数、指纹校验、写证据、翻页和等待尽量放在同一次 ego 脚本；有依赖的页面动作保持顺序。批次适中，用户接管、失去控制或结构变更立即停止，不再排队动作。
6. 等待真实分页页码、筛选值和结果加载完成；不要等待“某个客户名应该出现”，不要把瞬时空壳的“暂无日程”当零。固定时间睡眠不能替代加载校验。日期控件只读时用日历，不反复 fill，也不强行解除 readonly。
7. 缺业务日期、执行人、全文、状态变化证据时再开详情；其他字段不重复开详情。样本可验证映射，但不能代替逐条事实或全量覆盖。

`validatePages(pages,total)` 检查连续页、重复页、实际行数和末页。每页写 `{number, rows, last}`；每个筛选/部门/页签单独计页。总数未知时不要编数，记录逐页指纹、行数及实际末页证据，交给 manifest 校验。分页变化时重核总数；反复变化不能硬凑。

## 证据与核验清单

工作区每次运行使用新目录，保存精简事实、manifest 和校验结果，不把业务数据放入 Skill。缓存只复用字段映射与菜单路线，每次检查登录、可见范围和页面结构，不核验账号归属；不跨运行复用业务记录，不默认增量抓取能捕获修改/删除/补录。

`manifest.json` 顶层：
- `report_mode`：默认 weekly；`open_items_scope`：direct_open_list 或 period_related；后者须提供非空 `scope_disclosure` 并原样写入报告。historical_audit 仅用于用户明确要求全历史盘点。
- `account_key`：本次运行隔离标识（兼容字段名，不要求账号身份）；`scope_verified`：已核对；`start`,`cutoff`：带时区的 ISO 时间。
- `sources`：每个查询独立记录 `name,status,covers,evidence,filters_verified,total,pages`。covers 使用上表英文分类；只有范围有真实证据的查询才能覆盖一类。一个模块有多部门/页签时全部列出，不能只用其中一页代表整个类别。
- `pages`：`number,count,fingerprint,last`；没有总量时 total=null，必须遍历至末页。
- `records`：`source,id`（真实稳定 ID）或 `fallback_key`，`evidence`（来源菜单/记录标识/实际链接），`event_at,created_at,owner,executor,creator,status,text,weekly_fact`。仅周内事实设置 weekly_fact=true；历史未结和未来计划不硬塞入周内。无 ID 的联合键含来源、客户、业务日期、执行人和原文；相似记录保留重复疑点。

- 每个 source.name 唯一，records.source 必须与之对应。每个完整查询按同一粒度核对，页面数出的行数 = 保留明细 + 逐条排除。主表客户和一对多跟进拆为两个查询。每条记录显式给布尔 weekly_fact。只知日期可用 YYYY-MM-DD，仅整天已在范围内时使用。来源 namespace 表示相同的业务 ID 空间，多部门分页或不同查询共享同一空间时使用同名。
- 同一事件跨模块展示，按可靠事件标识或已核实的客户、日期、执行人和原文映射生成一致 event_key，仅保留一条主记录。各来源 omitted 数组逐行记录 {kind:"duplicate",ref:保留的event_key,reason:依据} 或 {kind:"excluded",reason:原因及行标识}。不能确认的重复继续核查，仍有疑点标 blocked，不擅自合并。不同事项不能使用客户 ID 代替事件 ID。
- 在 ego-browser nodejs 中执行下列代码，使用本轮绝对路径，Windows 用正斜杠。核对本次返回的 complete、issues、balances 和 categories。失败时不能复用旧 audit.json。先修可处理缺口，仍受阻的部分明确标注，保留其他独立已核实结论。not_visible 只表示权限范围，不作零。即使 complete 为 true 仍需核对来源、语义、时间、跨模块重复和建议依据。

~~~js
const {pathToFileURL}=await import('node:url');
const {auditFile}=await import(pathToFileURL('/实际Skill目录/scripts/audit.mjs').href);
console.log(await auditFile('/本轮绝对目录/manifest.json'));
~~~

## 测量

记录开始/完成时间、ego 调用次数、页面数、提取行数、详情数、输出字符量、补救次数、未完成项。比较同账号同时间范围同模块同完整性的数据；未采全的旧草稿不能作为更快完整报告的基线。静态输出字数减少、离线解析提速和真实端到端提速分别报告，未实测不能称“100倍”。

## 已验证的调用小样

2026-12-08 线索跟进页面只读验证：主体 `.vxe-table--main-wrapper` 内 header/body 分别为 `table.vxe-table--header` / `table.vxe-table--body`，20行可提取。此选择器是候选缓存，使用前核对现场；不是所有页面通用保证。

```js
// 在 ego-browser nodejs 中执行；复用本任务已有 task/page。
const { extractTable, validatePages } = await import((await import('node:url')).pathToFileURL('/实际Skill目录/scripts/table.mjs').href);
const rows = await page.evaluate(extractTable, {
  headerSelector: '.vxe-table--main-wrapper table.vxe-table--header',
  bodySelector: '.vxe-table--main-wrapper table.vxe-table--body',
  fields: { customer: '公司名称', owner: '责任人', text: '最新跟进记录', date: '最新跟进时间' }
});
// 此小样只读取最新记录，不能直接作为全量历史跟进数据。
// 页码、总数、末页与筛选必须另从实际控件读取；不要推测填入。
```

开发回归使用 `node --test scripts/test_*.mjs`，仅用合成数据，不连接 CRM。真实小样与离线测试分开记录。缺少请求拦截能力时禁止开始 CRM 采集。
