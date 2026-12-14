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

- 先列出本次每个输出结论需要哪些字段与来源。覆盖要求不等于每条记录打开详情；来源足够就不重复读取。
- 日程使用 `scripts/calendar.mjs` 的 weeklyWindow(start,cutoff) 和 planDays(days,window) 选非空日期。核对部门菜单和选中样式、月份、每日数字及页签合计。先记切换前所有 article 的 innerText 按换行拼接的 previousRows，切换后验证目标查询加载完成，再调用 checkpointDay。首日核对容量及卡片结构，个人模式传 personal:true 且不传 department。两种模式都要读取陪同页签，零条需核实。不能确认加载完成时停在该项。检查点限本轮同一范围，禁止整月重跑。
- 不把全局 networkidle 当通用等待。现场曾因 chrome://new-tab-page 无关资源等待10秒超时；优先目标查询完成信号、页签数字、目标页码及行数。查询切换后必须先验证加载完成再取 expectedTotal，禁止沿用上一日期/部门总数。无法区分同总数旧数据时恢复读取观察，不能用更短等待牺牲正确性。
- 只读报告期及后一周有记录的日期。默认不调用 planDays 扩展历史月份；历史未结数量非零或未知都不能触发逐月扫描。特定事项追溯须符合上述边界。
- 详情请求必须带具体缺失字段和要支持的报告结论。日历日期+已完成状态能支持日级安排描述时，不为取得不使用的精确时间打开详情；实际执行时间无法证明时不能把计划日期当实际日期。不要把所有“有详情按钮”都变成必读任务。
- 首个详情先验证提取不为空再批量；快照的 unordered_list 不意味着DOM必为 ul/li。必需字段未取得立即停止该适配器，修复后续读，禁止空字段跑完整批。
- 全量导出与页面列表择一作为主来源，不对同一数据重复分页。能按业务日期取得完备数据则用服务端筛选；只能按创建时间筛选不能据此缩小跟进范围。导出必须限定本期业务日期或具体对象；没有适当筛选时标记覆盖缺口，不默认全库导出。
- 运行中已验证的路线与字段映射直接复用，只在变化时重发现。禁止把按同一截止时刻的重新排版变成重新采集；用户要求最新数据时必须刷新，不能用旧快照冒充新数据。

部门和日期选择（ego Node 环境，先选择已核实的月份和部门）。首个部门加载完后用 monthPlan 读 departments，逐个按实际名称切换。每次核实选中样式及加载完成信号，两个部门恰好同数时单独核实。个人视图不传 department。跨月逐月调用，不重复采集月历首尾的相邻月份。

~~~js
const {monthPlan,weeklyWindow,planDays} = await import('/实际Skill目录/scripts/calendar.mjs');
const windowDates=weeklyWindow(start,cutoff);
const {days,departments}=await page.evaluate(monthPlan,{department:verifiedDept,month:'YYYY-MM'});
const work=planDays(days,windowDates);
// 对每个 day，先记 previousRows，再按 button[aria-label="…"] 选择 day.label。
// 核对日期标题、所有页签计数之和等于 day.count。切页签也须更新 previousRows。
~~~

调用示例（ego Node环境，选择实际日期和页签后）：
```js
const {checkpointDay} = await import('/实际Skill目录/scripts/calendar.mjs');
const result = await checkpointDay(page, runDir+'/calendar', {
  expectedTotal: verifiedTotal, pageSize: verifiedPageSize, dayHeading: verifiedHeading,
  department: verifiedDept, tab: verifiedTab, previousRows
}, async n => { await page.click('li[title="'+n+'"]'); }); // 先确认现场分页选择器
// result.rows 含状态与事项原文；不包含未读到的详情字段。
```

1. 每个新页面结构只读一次适量 snapshot，确认菜单、字段、筛选和分页。已确认结构用紧凑 DOM 提取，不重复输出全页树；只在结构变化、歧义或错误时重新 snapshot。
2. 大批量优先现场存在且权限允许的只读导出，验证导出覆盖当前筛选、总量、业务时间、草稿及转化范围。导出格式需用对应工具读取；不假定导出天然完整。
3. 无合适导出则按页面实际提供的每页容量增大分页，并按表头提取最少字段。固定列与主体只读一份，虚拟滚动须确认真实渲染范围。行号、VXE rowid 等渲染 ID 不作业务 ID。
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
- 运行 `python3 <Skill目录>/scripts/audit.py <manifest.json>`。用 balances 逐来源核数，用 categories 分别检查五项。退出 2 先修可处理缺口，仍受阻的部分明确标注，保留其他独立已核实结论。not_visible 只表示权限范围，不作零。退出 0 仍需核对来源、语义、时间、跨模块重复和建议依据。回归运行 Python 测试及 `node --test scripts/test_calendar.mjs scripts/test_table.mjs`。

## 测量

记录开始/完成时间、ego 调用次数、页面数、提取行数、详情数、输出字符量、补救次数、未完成项。比较同账号同时间范围同模块同完整性的数据；未采全的旧草稿不能作为更快完整报告的基线。静态输出字数减少、离线解析提速和真实端到端提速分别报告，未实测不能称“100倍”。

## 已验证的调用小样

2026-12-08 线索跟进页面只读验证：主体 `.vxe-table--main-wrapper` 内 header/body 分别为 `table.vxe-table--header` / `table.vxe-table--body`，20行可提取。此选择器是候选缓存，使用前核对现场；不是所有页面通用保证。

```js
// 在 ego-browser nodejs 中执行；复用本任务已有 task/page。
const { extractTable, validatePages } = await import('/实际Skill目录/scripts/table.mjs');
const rows = await page.evaluate(extractTable, {
  headerSelector: '.vxe-table--main-wrapper table.vxe-table--header',
  bodySelector: '.vxe-table--main-wrapper table.vxe-table--body',
  fields: { customer: '公司名称', owner: '责任人', text: '最新跟进记录', date: '最新跟进时间' }
});
// 此小样只读取最新记录，不能直接作为全量历史跟进数据。
// 页码、总数、末页与筛选必须另从实际控件读取；不要推测填入。
```

回归：`python3 scripts/test_audit.py` 与 `node scripts/test_table.mjs`。两者仅用合成数据，不连接 CRM。真实小样结果与离线测试分别记录，不声称整周采集已验证。Python 3 与 Node 为脚本运行条件；缺少时检查可用运行环境，不能跳过核验假装通过。ego 自带 Node 可用于提取；离线 Python 门禁不可用时逐项按同一规则核验，并说明未运行脚本。
