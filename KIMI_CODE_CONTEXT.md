# 回环项目交接上下文

> 给 Kimi Code：请先完整阅读本文件，再改代码。这个项目不是普通打卡 App，而是一个「日记优先、每周校准」的个人生活系统。

## 1. 项目定位

项目名称：回环 · 日记与每周复盘

核心用户：YZ。用户希望把自己每周发给 Kimi 的日记、消费记录、健康数据、学习／健身／睡眠／工作复盘串起来，形成一个本地优先、可以长期积累的个人系统。

产品原则：

- 日记是原始事实，周检是对事实的整理。
- 不做泛泛的打卡页面；每次周检都要回答：行动兑现了什么、哪里卡住、下周只改哪一件事。
- 语气不惩罚用户。未完成不等于失败，可以主动暂停，也可以结转到下周。
- 本地优先。日记、周检、消费、健康摘要保存在浏览器本地（IndexedDB 主库 `huanloop-db` + localStorage 镜像）；不上传服务器。
- 不做假的 Kimi 连接。当前 App 不能读取用户与 Kimi 的历史聊天或个人记忆，只能由用户主动导入 Markdown／复制内容。

## 2. 当前已完成版本

当前版本：4.0.2（2026-12-27 无年份日记标题紧急修复版）

> v4.0.2 修复记录（2026-12-27）：
> - 支持无年份月日日期标题：`**12.01周二**`、`12.01 周二`、`12.01`、`12月1日`、`12月1号`、`12-01`、`12/01`（全角数字/标点同样兼容），日期前允许装饰符或 `日记`/`Day` 标签，星期支持 `周二`/`星期二`/`周天`/`周日` 紧邻或空格分隔，标题行本身绝不进正文。
> - 年份推断：`matchDateHeading` / `parseDiaryMarkdownDetailed` 增加可选 `options?: { defaultYear?: number; today?: Date }`；`DiaryView` 通过 `inferYearFromFilename(file.name)` 从文件名取年份（如 `2026-12日记.md` 取 2026），无文件名年份用本地当前年；无年份日期若比今天晚超过 7 天（跨年补导 12 月）年份减 1；文件内显式 `YYYY-…` 年份优先于 `defaultYear`。
> - 防误判与合法性：严格月日大小月/闰年校验（`13.01`、`02.30`、`2026-02-30` 均不识别）；无年份标题后仅允许星期与装饰符；`我们约在12.01见面讨论需求`、`今天聊到 12.05 的排期问题` 等正文行仍归入正文；同日多段仍走 `computeDiaryImport` 追加合并不覆盖旧正文。
> - 测试：单测扩到 19 个（原 15 个全过），`tests/e2e-regression.mjs` 增加真实文件名 `2026-12日记.md` 导入验收（共 48 条断言）。

> v4.0.1 修复记录（保持 iPhone PWA 窄列壳、森林配色与功能定位不变）：
> - 日记草稿安全：草稿提升到 `DiaryView` 受控状态，`DiaryEditor` 只以 `key={selectedDate}` 在切日期时重置；快速记一句/晚间收口通过 `appendUniqueBlocks` 同时合并进当前草稿与已存正文；dirty 时切日期、切底部 Tab（`App.tsx` `diaryDirtyRef` + `navigate` 守卫）、点写今天的日记、顶栏切周统一弹 `有未保存修改，离开将丢失，确定继续吗？`，并加 `beforeunload` 保护。
> - 周-日期口径一致：`selectedDate` 提升到 `App.tsx` 与 `selectedWeek` 联动；顶栏切周时 `selectedDate` 不在新周则取今天或该周周一；日记内切日期跨周时自动同步 `selectedWeek`。
> - 导入不覆盖旧正文：新增 `src/lib/diary.ts` `computeDiaryImport`（纯函数，返回 `items` 与 `overwriteCount`），同日按「已有正文 → 文件正文 → 按序未归属段」段落级去重追加；`overwriteCount` 与行内提示统一基于最终合并项在 `data.diary` 是否已存在计算。
> - 导出往返零未归属：解析首个日期标题前的前言区时忽略 `# 回环日记...` 和 `> 导出时间：...` 行（正文内部同名文本不忽略）。
> - 演示数据零污染与隔离预览：新用户默认用 `createBlankAppData()` 起步（真实 `entries`/`diary`/`goals` 全空，不再预写演示日记/指标/消费）；演示内容只在用户点「看看演示预览」时以内存 `demoPreview` 隔离展示（不写入 `useWeeklyStore` 持久化），带琥珀色横幅可退出。清理/迁移逻辑在 `src/lib/demo-cleanup.ts`：只自动清 `isDemo` 周或高特征确认未改演示周、逐字等于 `DEMO_DIARY_TEXTS` 的演示日记、`DEMO_GOAL_IDS` 目标；无法 100% 确认的已编辑演示周由 `findUncertainDemoWeeks` 识别并保留，UI 二次确认后才删周（永不删日记）。老用户启动一次性迁移（flag `huanloop-demo-cleanup-v1`）前先调 `saveSnapshot` 存快照。
> - 消费切周与分类：`App.tsx` 给 `ExpensesView` 加 `key={selectedWeek}`（切周重挂载即重算 `defaultExpenseDate` 钳制范围并清空 `preview`）；分类加 `categoryManual` 标记，手动选分类后备注不再覆盖，保存新一笔后重置自动归类。
> - 文案：导出日历 toast 按 `settings.reviewDay` 显示星期；框架页存储文案改为 IndexedDB 主库 + localStorage 镜像，快照说明区分「实时自动保存」与「按小时/关键操作快照」。
> - PWA 离线：`vite.config.ts` 开启 `build.manifest: 'manifest.json'`，`public/sw.js` 升 `huanloop-v7`，install 预缓存 `./`、`./index.html` 与 Vite manifest 内全部打包 JS/CSS（含懒加载分包）；导航 network-first 失败兜底 `caches.match('./', { ignoreVary: true })`（ignoreVary 必须加，否则预缓存字符串 URL 与带 Origin/Vary 的模块请求匹配不上导致离线 JS 不加载），所有 `cache.put` 写入均纳入 `event.waitUntil` 且只缓存同源 `response.ok`。
> - 测试：`tests/logic.test.ts` 扩到 15 个用例（原有 10 个全保留）；新增可重复执行的 `tests/e2e-regression.mjs`（`npm run test:e2e`，环境变量 `BASE_URL` 可指向本地预览或线上地址，`PLAYWRIGHT_CORE_PATH` / `CHROME_PATH` 可指定依赖路径），覆盖草稿合并与脏确认、孤儿导入合并、导出往返、演示迁移与快照、消费切周与分类、离线断网刷新与懒加载。

> v4 重要变化（用户 2026-12-26 决策）：
> - 产品形态收敛为 **仅支持 iPhone 上的 PWA 网页版**，放弃电脑端独立布局与电脑-手机跨端同步（移动壳 `.mobile-pwa-shell` 居中窄列、底部 7 项导航常驻，无桌面侧栏）。
> - 数据源定位为「每天日记 + Apple Watch 健康数据」。注意：iOS 网页沙盒不允许 PWA 直接实时读 HealthKit，因此用两条 **100% 本地、真实** 桥梁接入手表数据：
>   1. 健康 App「导出所有健康数据」→ 文件 App 解压 zip → 在健康页选择 `export.xml`（`src/lib/health-import.ts` 分块流式解析，不在内存建整棵 DOM；睡眠按来源合并区间并择优、步数跨来源取最大值防 iPhone+手表重复累加、支持 HRV/静息心率/活动千卡/锻炼分钟/正念分钟与训练热量）。
>   2. iOS「快捷指令」查找健康样本生成固定格式文本 → 粘贴或剪贴板读取进健康页（健康页有完整图文步骤与格式模板）。
> - 日粒度健康仓库：`AppData.healthDaily`（`Record<date, DailyHealthRecord>`），只存 `source: 'Apple Health'` 的真实导入数据。演示健康数据默认不显示统计卡、永不写入 `healthDaily`，只在手动点「先看看界面演示效果」时预览且有显著横幅。`WeekEntry.health` 仍保留用于兼容与「写入本周周检」。
> - 存储主库从 localStorage 升级为 **IndexedDB（`huanloop-db`）**，localStorage 保留即时镜像与旧版兼容；自动快照（`src/lib/storage.ts`，每小时或清空前/导入前，保留最近 15 份）+ 日记回收站（`AppData.trash`，保留最近 20 篇，可在框架页恢复）。
> - 日记零摩擦：首页「快速记一句」自动带 `HH:mm` 时间戳追加到当天日记、「晚间 60 秒收口」三句短答写进日记、「今日焦点」卡展示上次周检重点。
> - 自律不惩罚：下周动作支持 If–Then「触发场景」（`DomainReview.nextTrigger` 同步到下周 `ActionItem.trigger`）；标「未做」后可一键选归因标签（`ActionItem.missReason`：没时间/状态差/目标太大/忘了/主动放弃），月度一页纸按归因给缩小目标的建议。
> - 清醒洞察与月度一页纸：`src/lib/insights.ts` + `src/components/InsightsPanel.tsx`，纯本地统计「饮酒×次日睡眠」「压力词×HRV」「训练×情绪」（每边至少 3 晚/2 周样本护栏，只说相关不说因果）+ 近 4 周话题占比 + 月度 Markdown 导出。
> - PWA 通知限制：iOS PWA 不支持无服务器的可靠后台定时本地推送，提醒继续用导出 `.ics` 进系统日历，不做假通知。若用户日后想要 HealthKit 实时自动同步与原生推送，仍需 iOS 原生壳 + TestFlight（`src/lib/health.ts` 的时区窗口 bug 已顺手修掉：改为本地零点带 offset 的 ISO）。

已保存的网站版本：

- 版本描述：日记优先的完整周检
- Version ID：16a49f936885
- Big version：3

当前已实现模块：

1. 日记 Diary
   - 默认首页和第一导航。
   - 按天写、改、删日记。
   - 支持导入 `.md` / `.markdown` / `.txt`；上传图片明确提示只支持文本 Markdown，不做假 OCR。
   - 宽松日期识别（`src/lib/diary.ts` 的 `matchDateHeading` / `parseDiaryMarkdownDetailed`）：支持带年份 `-`、`/`、`.`、`年月日`，以及无年份 `12.01`、`12月1日`/`号`、`12-01`、`12/01`（含 `**12.01周二**` 紧邻星期），不补零、全角、`【】`/`[]`/加粗/列表/`Day` 装饰；无年份年份取文件名优先、其次当前年并做 >7 天跨年回退；正文里的日期提及不误判。
   - 自动剥离 YAML frontmatter；无日期前置文字进入「有未归属内容」预览，可手动选归属日期并入。
   - 同一文件内同日内容段落级去重合并；重复导入同一天时在原正文后追加未重复段落，不覆盖旧正文。
   - 支持导出本周日记和全部日记。

2. 本周 Week
   - 本周目标推进总览。
   - 行动兑现检查。
   - 未完成行动可标记完成／部分完成／未完成，也可转为下一次周检动作。
   - 速记 Quick Capture。
   - 演示数据可单独清理（只删带 `isDemo` 标记的周，完整保留真实日记）。

3. 周检 Review
   - 学习、健身、睡眠、工作四个默认领域。
   - 每个领域有指标、成就、反思、下周动作。
   - 支持主动暂停某个领域。
   - 支持整体情绪、精力、一句话总结、下周唯一重点。
   - 新增「本周日记事实候选」（`src/lib/candidates.ts`）：本地筛出成就/卡点线索，用户可选领域和归入位置后确认收录（记录于 `entry.usedCandidates`），不自动下结论。

4. 趋势 Trends
   - 4／8／12 周范围切换。
   - 本周 vs 上周、或本周 vs 近 4 周均值（生活方式均值跳过未记录周）。
   - 目标推进、行动兑现、情绪、消费对比，以及饮酒记录／训练次数／热量消耗对比、三张统计卡、可切换指标柱状图、历史周简要数据。
   - 生活方式识别在 `src/lib/lifestyle.ts`：优先日记（分句计数、排除否定句），训练与热量可回退到 `source === 'Apple Health'` 的真实快照（热量只取 `HealthWorkout.caloriesKcal`，来自插件 `totalEnergyBurned`，不用步数/时长换算），否则显示「未记录」（value 为 null），不用演示健康数据。
   - 未来目标设置和删除，支持目标指标：目标推进、行动兑现、平均睡眠、力量训练、周消费上限、每周训练次数、每周热量消耗、每周饮酒次数上限（上限目标可为 0）。

5. 健康 Health
   - Web 端显示演示数据，明确标注不是用户真实健康记录。
   - iOS 原生端通过 Capacitor Health 插件读取 Apple Health。
   - 只读睡眠、步数、体能训练；不写入 Apple Health。
   - 健康数据可写入本周睡眠和健身指标，不覆盖手工文字复盘。

6. 消费 Expenses
   - 手动记录消费。
   - 周预算设置。
   - 分类统计、每日消费图、主要流向图。
   - 一键从本周已保存日记提取消费（无需再粘贴），勾选预览确认后写入；重复条目按 `date-amount-note` 标为已存在、默认不勾选。
   - 也支持粘贴日记文本提取（日期标题同样走宽松 `matchDateHeading`）。
   - 只导入当前选中周范围内的条目。

7. 框架 Framework
   - 管理领域和指标。
   - 导出完整 JSON 数据（记录上次备份时间到 localStorage `huanloop-last-backup-at`，超过 14 天或有真实数据未备份时提醒）。
   - 导入 JSON 前显示差异预览（新增/覆盖周与日记、当前独有记录数），可选「合并导入」或「整体替换导入」。
   - 设置周检时间、清空记录。

8. 导出 Export
   - 导出 Markdown 周检。
   - 复制 Kimi 周总结 prompt。
   - 下载每周复盘提醒 `.ics`。
   - 周检 Markdown 现在包含「本周日记」和「本周消费」。

## 3. 技术栈

- React 19
- TypeScript
- Vite
- Tailwind CSS
- Radix UI
- lucide-react
- date-fns
- Recharts
- Capacitor 8.7.1
- `@capgo/capacitor-health` 8.14.1

项目类型：前端静态 Web App + 可选 iOS 原生壳。

## 4. 本地运行命令

安装依赖：

```bash
npm install
```

本地开发：

```bash
npm run dev
```

生产构建：

```bash
npm run build
```

本地预览生产包：

```bash
npm run preview
```

代码检查：

```bash
npm run lint
```

单元测试（`node:test` + 项目已有 esbuild 打包，测试数据在 `tests/fixtures/diary-sample.md`）：

```bash
npm test
```

iOS 同步：

```bash
npm run ios:sync
```

注意：Capacitor 8 CLI 要求 Node.js >= 22。若本机 Node 版本低于 22，请先切换 Node 22，再执行 iOS 同步。

打开 iOS 工程：

```bash
npm run ios:open
```

但用户当前没有 Mac，只有 iPad，所以本机暂时不能直接 Xcode 运行 iOS 工程。

## 5. 数据存储

主存储：IndexedDB 数据库 `huanloop-db`（object store `kv` 存整份 `AppData`、`snapshots` 存本地快照），由 `src/hooks/useWeeklyStore.ts` 和 `src/lib/storage.ts` 管理。

同步镜像 localStorage key（兼容旧版与快速读取）：

```ts
huanloop-weekly-v1
```

当前 schemaVersion：

```ts
4
```

核心类型在：

```ts
src/types.ts
```

重要结构：

- `AppData`
  - `domains`
  - `entries`
  - `diary`
  - `settings`
  - `goals`
  - `isDemo`
  - `healthDaily`（日粒度真实 Apple 健康记录）
  - `trash`（日记回收站）
- `WeekEntry`
  - `values`
  - `reviews`
  - `overall`
  - `actions`
  - `notes`
  - `expenses`
  - `health`
  - `isDemo?`（演示周标记；用户编辑该周后清除）
  - `usedCandidates?`（已收录的日记事实候选 id）
- `HealthWorkout`
  - 可选 `caloriesKcal`（映射 `@capgo/capacitor-health` 的 `totalEnergyBurned`，单位千卡）
- `DiaryEntry`
  - `date`
  - `content`
  - `updatedAt`
- `ExpenseItem`
  - `date`
  - `amount`
  - `category`
  - `note`
- `FutureGoal`
  - `metric`
  - `target`
  - `deadline`

数据初始化和归一化在：

```ts
src/lib/week.ts
```

修改数据结构时必须同步检查：

- `createDemoData()`
- `blankEntry()`
- `ensureEntry()`
- `normalizeAppData()`
- `createMarkdown()`
- `createKimiPrompt()`

## 6. 关键文件地图

入口和应用状态：

- `src/main.tsx`
- `src/App.tsx`
- `src/hooks/useWeeklyStore.ts`

核心数据模型：

- `src/types.ts`

周、Markdown、Demo、导出逻辑：

- `src/lib/week.ts`

日记解析、导出、统计：

- `src/lib/diary.ts`

消费解析和分类：

- `src/lib/expenses.ts`

Apple Health Web 桥接：

- `src/lib/health.ts`

健康数据纯处理逻辑：

- `src/lib/health-processing.ts`

生活方式指标、日记事实候选、森林色板：

- `src/lib/lifestyle.ts`
- `src/lib/candidates.ts`
- `src/lib/palette.ts`

页面组件：

- `src/components/DiaryView.tsx`
- `src/components/WeekView.tsx`
- `src/components/ReviewView.tsx`
- `src/components/TrendsView.tsx`
- `src/components/HealthView.tsx`
- `src/components/ExpensesView.tsx`
- `src/components/FrameworkView.tsx`

共享组件：

- `src/components/ActionList.tsx`
- `src/components/ExportMenu.tsx`
- `src/components/QuickCapture.tsx`
- `src/components/DomainIcon.tsx`
- `src/components/ProgressRing.tsx`

样式：

- `src/index.css`

PWA：

- `public/manifest.webmanifest`
- `public/sw.js`
- `public/icons/`

iOS：

- `capacitor.config.ts`
- `ios/App/App/App.entitlements`
- `ios/App/App/Info.plist`

## 7. Apple Health / iOS 注意事项

已配置：

- `App.entitlements` 开启 HealthKit。
- `Info.plist` 已写中文 `NSHealthShareUsageDescription`。
- 使用 `@capgo/capacitor-health` 读取：
  - sleep
  - steps
  - workouts

隐私边界：

- 只读，不写入。
- 不上传健康数据。
- Web/PWA 端不能直接连接 HealthKit；默认展示本地真实导入数据（export.xml 或快捷指令摘要），演示数据只在用户主动点预览时出现，明确标注非真实且不参与任何统计与周检写入。

当前限制：

- 用户没有 Mac，只有 iPad。
- 本地 Xcode 构建暂时不可执行。
- 若要真机运行，需要 Mac/Xcode，或云端 iOS 构建与签名。

## 8. Kimi / AI 集成边界

当前正确做法：

- 用户导出 Markdown 或复制 Kimi 周总结 prompt。
- 用户主动把内容粘贴给 Kimi。
- App 不直接读取 Kimi 历史聊天、个人记忆或浏览器登录态。

如果未来接 Kimi API：

- 只能调用模型推理 API。
- 不能把 API Key 放前端。
- 需要后端保存或转发请求。
- 只能发送用户明确选择的日记／周检内容。
- 不要声称能读取 Kimi 个人记忆，除非官方确实提供对应授权接口。

## 9. 设计和交互约束

- 中文界面。
- 森林系列视觉 tokens（`src/index.css` `:root`）：深松林绿 `--pine-900`（`#16382b`，主色/深色面板/主要按钮）、苔原米白背景 `--mist-100`（`#f0f0e6`）、雾绿 `--mist-200`（`#e3ebe0`）、苔藓绿 `--moss-500`、蕨类绿 `--fern-600`（进度条）、新芽绿 `--sprout-300`（`#b7df94`，自然强调而非霓虹）、琥珀 `--amber-500`／`--amber-700`、树皮棕 `--bark-600`、湿润石头灰绿 `--stone-500`（小字 ≥ 4.5:1 对比度）、controlled red `--red-600`（`#b0433a`，仅用于删除/错误）。
- 图表色统一走 `src/lib/palette.ts` 的 `forestPalette` / `categoryPalette`（与 CSS 同色值），不出现默认蓝紫色。
- PWA manifest、`index.html` theme-color、Capacitor `backgroundColor` 与上述 token 保持一致。
- 保留纸感、serif 标题、克制、非 SaaS 模板感；不要引入 Emoji 图标堆砌。
- 不要把卡片套卡片做得过重。
- 移动端底部导航现在是 7 项：日记、本周、周检、趋势、健康、消费、框架。
- 保持 375px 宽度无横向溢出。
- 保持按钮和输入框可触达，移动端点击区域不要小于 44px。

## 10. 已验证结果

最近一次验证：

- `npm run build` 通过。
- `npm run lint` 通过。
- 浏览器控制台 0 errors / 0 warnings。
- 375、768、1024、1440 宽度均无横向溢出。
- 日记写入、Markdown 导入、导出全部日记均已实际验证。
- 消费日记解析和导入已实际验证。
- 趋势范围切换、历史对比、未来目标新增已实际验证。
- 生产依赖安全检查结果为 0 vulnerabilities。

## 11. 当前最值得继续做的方向

本轮已完成：日记→消费预览提取、日记→周检事实候选、Markdown 宽松解析＋未归属处理、JSON 导入差异预览＋定期备份提醒、清空演示保留日记修复、森林配色、生活方式趋势三指标。

剩余可选方向：

1. iPad 使用体验
   - 优化 PWA 安装引导。
   - 在真机 iPad Safari 上验证日期输入、文件导入、下载体验（当前已在桌面 Chromium 验证，未跑 iPad 真机）。

2. 生活方式识别的持续校准
   - 当前是保守关键词＋分句规则；若后续发现特定误报/漏报，优先在 `src/lib/lifestyle.ts` 补否定词规则并加 `tests/logic.test.ts` 用例。

3. Kimi API 后端（用户当前明确不做）
   - 除非用户再次明确要求并理解隐私边界，否则不接后端、不接 Kimi API。
   - 不要把 API Key 放前端。

## 12. 修改时的硬规则

- 不要破坏本地优先和隐私边界。
- 不要把演示健康数据伪装成真实 Apple Health 数据。
- 不要加入需要登录才能使用核心功能的设计。
- 不要把 App 改成普通任务清单或打卡工具。
- 不要让周检变成大量字段的填表负担；优先从日记和健康数据中减少输入。
- 修改数据结构后必须跑：
  - `npm run build`
  - `npm run lint`
  - 浏览器实际流程验证
