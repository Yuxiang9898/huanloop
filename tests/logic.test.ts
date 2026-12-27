import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import test from 'node:test'
import assert from 'node:assert/strict'
import type { DiaryEntry, HealthSnapshot } from '../src/types.ts'
import { appendUniqueBlocks, computeDiaryImport, createDiaryMarkdown, inferYearFromFilename, matchDateHeading, mondayKeyForDate, parseDiaryMarkdownDetailed } from '../src/lib/diary.ts'
import { extractDayLifestyle, summarizeLifestyleWeek } from '../src/lib/lifestyle.ts'
import { defaultExpenseDate, expenseDateRange, parseDiaryExpenses } from '../src/lib/expenses.ts'
import { createBlankAppData, createDemoData, DEMO_DIARY_TEXTS } from '../src/lib/week.ts'
import { clearDemoData, findUncertainDemoWeeks, migrateLegacyDemoData } from '../src/lib/demo-cleanup.ts'
import { extractWeekCandidates } from '../src/lib/candidates.ts'
import { mergeDailyHealthRecords, parseAppleHealthXmlText, parseHealthShortcutText, summarizeWeekHealthExtras } from '../src/lib/health-import.ts'
import { buildMonthlySummary, computeInsights } from '../src/lib/insights.ts'

const sampleText = readFileSync(resolve('tests/fixtures/diary-sample.md'), 'utf-8')

test('示例 Markdown 四种日期装饰格式全部识别', () => {
  const result = parseDiaryMarkdownDetailed(sampleText)
  assert.equal(result.entries.length, 4)
  assert.deepEqual(result.entries.map((item) => item.date), ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04'])
  assert.equal(result.entries[0].content, '今天力量训练 1 次，消耗 520 千卡，晚上没喝酒。')
  assert.equal(result.entries[1].content, '健身房练背 45 分钟，消耗 480kcal。')
  assert.equal(result.entries[2].content, '晚上应酬喝了两杯啤酒。')
  assert.equal(result.entries[3].content, '跑步 5 公里，消耗 360 大卡。')
  assert.equal(result.unassigned.length, 0)
})

test('支持的日期格式与装饰符号完整覆盖', () => {
  const headings: [string, string][] = [
    ['2026.12.01', '2026-12-01'],
    ['2026-12-02', '2026-12-02'],
    ['2026/12/03', '2026-12-03'],
    ['2026年12月01日', '2026-12-01'],
    ['2026年12月5日', '2026-12-05'],
    ['2026.12.6', '2026-12-06'],
    ['２０２６．１２．０７', '2026-12-07'],
    ['【2026.12.08】', '2026-12-08'],
    ['[2026/12/09]', '2026-12-09'],
    ['**2026.12.10 周四**', '2026-12-10'],
    ['- 2026年12月11日', '2026-12-11'],
    ['Day 2026.12.12', '2026-12-12'],
    ['《2026.12.13》', '2026-12-13'],
    ['## ２０２６年１２月１４日 周一', '2026-12-14'],
  ]
  headings.forEach(([line, expected]) => {
    assert.equal(matchDateHeading(line)?.date, expected, `应识别标题：${line}`)
  })
})

test('正文日期提及不误判、同日合并、无效日期忽略', () => {
  const text = [
    '2026-12-01',
    '第一段记录。',
    '我们今天复盘了 2026-12-01 的线上事故，讨论了三个小时才找到根因。',
    '2026.13.40',
    '仍然属于 12 月 1 日。',
    '## 2026年12月1日',
    '第二段补充。',
  ].join('\n')
  const result = parseDiaryMarkdownDetailed(text)
  assert.equal(result.entries.length, 1)
  assert.match(result.entries[0].content, /第一段记录。/)
  assert.match(result.entries[0].content, /我们今天复盘了 2026-12-01 的线上事故/)
  assert.match(result.entries[0].content, /仍然属于 12 月 1 日。/)
  assert.match(result.entries[0].content, /第二段补充。/)
})

test('frontmatter 剥离且未归属内容不静默丢失', () => {
  const text = [
    '---',
    'title: 十二月合集',
    'date: 2026-12-01',
    '---',
    '# 十二月合集',
    '这段前言没有日期标题，需要保留提示。',
    '',
    '2026-12-01',
    '正文内容。',
  ].join('\n')
  const result = parseDiaryMarkdownDetailed(text)
  assert.equal(result.frontmatterRemoved, true)
  assert.equal(result.entries.length, 1)
  assert.equal(result.entries[0].content, '正文内容。')
  assert.equal(result.unassigned.length, 1)
  assert.match(result.unassigned[0].text, /这段前言没有日期标题/)
  assert.doesNotMatch(result.unassigned[0].text, /title:/)
})

test('生活方式识别排除否定句、控制同条计数、区分来源与未记录', () => {
  const result = parseDiaryMarkdownDetailed(sampleText)
  const diary = Object.fromEntries(result.entries.map((item) => [item.date, item]))
  const week = summarizeLifestyleWeek(diary, '2026-11-30')
  assert.deepEqual(week.alcohol, { value: 1, source: '日记识别' })
  assert.deepEqual(week.workout, { value: 3, source: '日记识别' })
  assert.deepEqual(week.calories, { value: 1360, source: '日记识别' })

  const negated = extractDayLifestyle('今天没去健身房，晚上没喝酒。中午忍住没喝。')
  assert.equal(negated.workoutCount, 0)
  assert.equal(negated.alcoholCount, 0)
  assert.equal(negated.workoutEvidence, true)
  assert.equal(negated.alcoholEvidence, true)

  const multiple = extractDayLifestyle('中午喝了一杯啤酒，晚上喝了威士忌。没想到应酬又喝了白酒。')
  assert.equal(multiple.alcoholCount, 3)

  const intake = extractDayLifestyle('晚餐吃了 800 大卡，今天没跑步。')
  assert.equal(intake.calories, 0)
  assert.equal(intake.workoutCount, 0)

  const emptyWeek = summarizeLifestyleWeek({}, '2026-11-30')
  assert.deepEqual(emptyWeek.alcohol, { value: null, source: '未记录' })
  assert.deepEqual(emptyWeek.workout, { value: null, source: '未记录' })
  assert.deepEqual(emptyWeek.calories, { value: null, source: '未记录' })

  const demoHealth = { source: '演示数据', workouts: [{ durationMinutes: 40 }] } as unknown as HealthSnapshot
  assert.equal(summarizeLifestyleWeek({}, '2026-11-30', demoHealth).workout.source, '未记录')

  const appleHealth = {
    source: 'Apple Health',
    workouts: [
      { id: '1', type: 'running', typeLabel: '跑步', durationMinutes: 30, startDate: '2026-12-01T08:00:00', sourceName: 'Watch', caloriesKcal: 310 },
      { id: '2', type: 'yoga', typeLabel: '瑜伽', durationMinutes: 25, startDate: '2026-12-02T08:00:00', sourceName: 'Watch' },
    ],
  } as unknown as HealthSnapshot
  const healthWeek = summarizeLifestyleWeek({}, '2026-11-30', appleHealth)
  assert.deepEqual(healthWeek.workout, { value: 2, source: 'Apple Health' })
  assert.deepEqual(healthWeek.calories, { value: 310, source: 'Apple Health' })
})

test('消费解析兼容宽松日期标题', () => {
  const parsed = parseDiaryExpenses('【2026.12.01】\n午餐 36.8 元\n- ２０２６．１２．０２\n地铁 4 元', '2026-11-30')
  assert.equal(parsed.items.length, 2)
  assert.equal(parsed.items[0].date, '2026-12-01')
})

test('日记事实候选提取可用', () => {
  const entries: DiaryEntry[] = [{ date: '2026-12-01', content: '今天终于完成了评测脚本输出，很有成就感。\n但是睡眠卡住了，夜里醒了三次。', updatedAt: '2026-12-01T20:00:00' }]
  const diary = Object.fromEntries(entries.map((item) => [item.date, item]))
  const domains = [
    { id: 'learning', name: '学习', code: 'L', description: '', metrics: [], prompts: { win: '', reflection: '', next: '' } },
    { id: 'sleep', name: '睡眠', code: 'S', description: '', metrics: [], prompts: { win: '', reflection: '', next: '' } },
  ]
  const candidates = extractWeekCandidates(diary, domains, '2026-11-30')
  assert.equal(candidates.length, 2)
  assert.equal(candidates[0].field, 'win')
  assert.equal(candidates[1].field, 'reflection')
  assert.equal(candidates[1].domainId, 'sleep')
})

test('Apple 健康 export.xml 解析睡眠去重、跨源步数取最大、HRV 与训练热量', () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<HealthData locale="zh_CN">
  <Record type="HKCategoryTypeIdentifierSleepAnalysis" sourceName="iPhone" startDate="2026-12-20 23:00:00 +0800" endDate="2026-12-21 07:00:00 +0800" value="HKCategoryValueSleepAnalysisInBed"/>
  <Record type="HKCategoryTypeIdentifierSleepAnalysis" sourceName="Watch" startDate="2026-12-20 23:30:00 +0800" endDate="2026-12-21 00:30:00 +0800" value="HKCategoryValueSleepAnalysisAsleepCore"/>
  <Record type="HKCategoryTypeIdentifierSleepAnalysis" sourceName="Watch" startDate="2026-12-21 00:30:00 +0800" endDate="2026-12-21 01:00:00 +0800" value="HKCategoryValueSleepAnalysisAsleepDeep"/>
  <Record type="HKCategoryTypeIdentifierSleepAnalysis" sourceName="Watch" startDate="2026-12-21 01:00:00 +0800" endDate="2026-12-21 02:00:00 +0800" value="HKCategoryValueSleepAnalysisAsleepREM"/>
  <Record type="HKCategoryTypeIdentifierSleepAnalysis" sourceName="Watch" startDate="2026-12-21 02:00:00 +0800" endDate="2026-12-21 03:00:00 +0800" value="HKCategoryValueSleepAnalysisAsleepCore"/>
  <Record type="HKCategoryTypeIdentifierSleepAnalysis" sourceName="Watch" startDate="2026-12-21 03:00:00 +0800" endDate="2026-12-21 04:00:00 +0800" value="HKCategoryValueSleepAnalysisAwake"/>
  <Record type="HKCategoryTypeIdentifierSleepAnalysis" sourceName="Watch" startDate="2026-12-21 04:00:00 +0800" endDate="2026-12-21 07:00:00 +0800" value="HKCategoryValueSleepAnalysisAsleepCore"/>
  <Record type="HKQuantityTypeIdentifierStepCount" sourceName="iPhone" startDate="2026-12-21 09:00:00 +0800" endDate="2026-12-21 10:00:00 +0800" value="3000"/>
  <Record type="HKQuantityTypeIdentifierStepCount" sourceName="Apple Watch" startDate="2026-12-21 09:00:00 +0800" endDate="2026-12-21 10:00:00 +0800" value="8500"/>
  <Record type="HKQuantityTypeIdentifierHeartRateVariabilitySDNN" sourceName="Apple Watch" startDate="2026-12-21 06:00:00 +0800" endDate="2026-12-21 06:01:00 +0800" value="50"/>
  <Record type="HKQuantityTypeIdentifierHeartRateVariabilitySDNN" sourceName="Apple Watch" startDate="2026-12-21 08:00:00 +0800" endDate="2026-12-21 08:01:00 +0800" value="60"/>
  <Record type="HKQuantityTypeIdentifierRestingHeartRate" sourceName="Apple Watch" startDate="2026-12-21 06:05:00 +0800" endDate="2026-12-21 06:06:00 +0800" value="54"/>
  <Workout workoutActivityType="HKWorkoutActivityTypeFunctionalStrengthTraining" duration="45" durationUnit="min" startDate="2026-12-21 18:30:00 +0800" endDate="2026-12-21 19:15:00 +0800">
    <WorkoutEvent type="HKWorkoutEventTypeSegment" date="2026-12-21 18:30:00 +0800"/>
    <WorkoutStatistics type="HKQuantityTypeIdentifierActiveEnergyBurned" sum="320.4"/>
  </Workout>
</HealthData>`
  const records = parseAppleHealthXmlText(xml)
  assert.equal(records.length, 1)
  const r = records[0]
  assert.equal(r.date, '2026-12-21')
  assert.equal(r.sleepMinutes, 390, 'Watch 总睡眠应取并集 6.5 小时=390 分钟，排除 InBed 与清醒段且不跨源重复')
  assert.equal(r.deepMinutes, 30)
  assert.equal(r.remMinutes, 60)
  assert.equal(r.awakeCount, 1)
  assert.equal(r.bedtime, '23:30')
  assert.equal(r.steps, 8500, 'iPhone 与 Watch 步数不应相加，取更完整的 8500')
  assert.equal(r.hrvMs, 55)
  assert.equal(r.restingHeartRate, 54)
  assert.equal(r.workouts?.length, 1)
  assert.equal(r.workouts?.[0].caloriesKcal, 320)
  assert.equal(summarizeWeekHealthExtras({ [r.date]: r }, '2026-12-21').hrvAverage, 55)

  const life = summarizeLifestyleWeek({}, '2026-12-21', undefined, { [r.date]: r })
  assert.deepEqual(life.workout, { value: 1, source: 'Apple Health' })
  assert.deepEqual(life.calories, { value: 320, source: 'Apple Health' })
})

test('快捷指令文本解析与按日合并', () => {
  const text = `日期：2026-12-21
睡眠分钟：450
步数：9000
HRV：58.2
静息心率：52
训练：力量训练 | 40 | 280
训练：跑步 | 25 | 240`
  const parsed = parseHealthShortcutText(text)
  assert.equal(parsed.length, 1)
  assert.equal(parsed[0].sleepMinutes, 450)
  assert.equal(parsed[0].workouts?.length, 2)
  assert.equal(parsed[0].method, 'shortcut')

  const base = parseAppleHealthXmlText(`<Record type="HKQuantityTypeIdentifierStepCount" sourceName="Watch" startDate="2026-12-21 08:00:00 +0800" endDate="2026-12-21 09:00:00 +0800" value="8000"/>`)
  const { merged } = mergeDailyHealthRecords({}, [...base, ...parsed])
  assert.equal(merged['2026-12-21'].sleepMinutes, 450)
  assert.equal(merged['2026-12-21'].steps, 9000, '快捷指令后导入的步数更新当天值，但保留其他字段')
})

test('本地关联洞察有样本护栏，月度汇总归因与导出文本', () => {
  const diary: Record<string, DiaryEntry> = {}
  const healthDaily: Record<string, NonNullable<import('../src/types.ts').AppData['healthDaily']>[string]> = {}
  const base = '2026-12-01'
  for (let i = 0; i < 12; i += 1) {
    const d = new Date(`${base}T12:00:00`)
    d.setDate(d.getDate() + i)
    const key = d.toISOString().slice(0, 10)
    diary[key] = { date: key, content: i % 2 === 0 ? '晚上应酬喝了一杯啤酒' : '今晚没喝酒，正常休息', updatedAt: '2026-12-01T22:00:00' }
    const next = new Date(d)
    next.setDate(next.getDate() + 1)
    const sleepDate = next.toISOString().slice(0, 10)
    healthDaily[sleepDate] = { date: sleepDate, source: 'Apple Health', method: 'export-xml', importedAt: '2026-12-01T08:00:00', sleepMinutes: i % 2 === 0 ? 360 : 450, hrvMs: 50 }
  }
  const data = {
    schemaVersion: 4, domains: [], entries: {}, diary, settings: { reviewDay: 0, reviewTime: '20:00', expenseBudget: 1000 },
    goals: [], isDemo: false, healthDaily,
  } as unknown as import('../src/types.ts').AppData
  const report = computeInsights(data, '2026-12-13')
  const alcoholInsight = report.insights.find((i) => i.id === 'alcohol-sleep')
  assert(alcoholInsight, '6 晚饮酒 + 6 晚未饮酒应生成睡眠对照洞察')
  assert.match(alcoholInsight!.body, /6 小时/)
  assert.match(alcoholInsight!.body, /7\.5 小时/)

  const tinyData = { ...data, diary: { [Object.keys(diary)[0]]: Object.values(diary)[0] } }
  const tinyReport = computeInsights(tinyData, '2026-12-13')
  assert.equal(tinyReport.insights.length, 0, '样本不足时不硬凑结论')
  assert(tinyReport.observing.length >= 1)

  const monthly = buildMonthlySummary(data, '2026-12')
  assert.equal(monthly.alcohol, 6)
  assert.equal(monthly.sleepDaysCount, 12)
})

test('导出全部 → 再导入：0 条未归属、正文与日期一致且幂等不叠字', () => {
  const original: DiaryEntry[] = [
    { date: '2026-12-21', content: '第一段事实。\n\n第二段：正文里写 # 回环日记 与 > 导出时间：2026-01-01 也不能被删。', updatedAt: '2026-12-21T20:00:00.000Z' },
    { date: '2026-12-22', content: '普通第二天记录。', updatedAt: '2026-12-22T20:00:00.000Z' },
  ]
  const md = createDiaryMarkdown(original, '回环日记 · 全部')
  const parsed = parseDiaryMarkdownDetailed(md)
  assert.equal(parsed.unassigned.length, 0, '导出文件前言不产生未归属内容')
  assert.equal(parsed.entries.length, 2)
  assert.deepEqual(parsed.entries.map((e) => ({ date: e.date, content: e.content })), original.map((e) => ({ date: e.date, content: e.content })), '正文内部同名文本保留且内容一致')

  const existing = Object.fromEntries(original.map((e) => [e.date, { ...e }]))
  const first = computeDiaryImport(parsed.entries, parsed.unassigned, {}, existing)
  const second = computeDiaryImport(parsed.entries, parsed.unassigned, {}, Object.fromEntries(first.items.map((e) => [e.date, e])))
  assert.equal(first.overwriteCount, 2, '两天都已在已有日记中，overwriteCount=2')
  assert.deepEqual(first.items.map((e) => e.content), original.map((e) => e.content))
  assert.deepEqual(second.items.map((e) => e.content), original.map((e) => e.content), '重复往返导入不重复叠字')
})

test('未归属段落指定已有日期：原正文在前、文件正文与多段未归属稳定追加且不重复', () => {
  const existing = {
    '2026-12-22': { date: '2026-12-22', content: '用户原有的正文绝不能丢', updatedAt: '2026-12-22T08:00:00.000Z' },
  }
  const entries: DiaryEntry[] = [{ date: '2026-12-22', content: '文件里的当日正文', updatedAt: '2026-12-22T09:00:00.000Z' }]
  const chunks = [
    { id: 'u1', text: '第一段未归属内容', lineNumber: 1 },
    { id: 'u2', text: '第二段未归属内容', lineNumber: 5 },
  ]
  const result = computeDiaryImport(entries, chunks, { u1: '2026-12-22', u2: '2026-12-22' }, existing)
  assert.equal(result.items.length, 1)
  assert.equal(result.overwriteCount, 1, '仅由未归属指定到已有日期也计入 overwriteCount')
  assert.equal(result.items[0].content, '用户原有的正文绝不能丢\n\n文件里的当日正文\n\n第一段未归属内容\n\n第二段未归属内容')

  const onlyChunk = computeDiaryImport([], chunks, { u1: '2026-12-22' }, existing)
  assert.equal(onlyChunk.overwriteCount, 1)
  assert.equal(onlyChunk.items[0].content, '用户原有的正文绝不能丢\n\n第一段未归属内容')
  assert.equal(appendUniqueBlocks('原文A\n\n原文B', ['原文B', '原文C']), '原文A\n\n原文B\n\n原文C')
})

test('同文件重复日期段落合并不重复不丢段', () => {
  const parsed = parseDiaryMarkdownDetailed('2026-12-21\n第一段。\n\n## 2026-12-21\n第二段补充。\n\n## 2026-12-21\n第一段。')
  assert.equal(parsed.entries.length, 1)
  assert.equal(parsed.entries[0].content, '第一段。\n\n第二段补充。')
})

test('演示数据隔离、安全清理迁移与老用户保护', () => {
  const blank = createBlankAppData()
  assert.equal(blank.diary && Object.keys(blank.diary).length, 0, '新用户初始真实日记为空')
  assert.equal(Object.keys(blank.entries).length, 0)
  assert.equal(blank.goals.length, 0)

  const legacy = createDemoData()
  // 模拟用户在某演示周自己写了一篇真实日记，并修改了其中一天的演示日记
  const weekKey = mondayKeyForDate(Object.keys(legacy.diary)[0])
  const userDiaryDate = Object.values(legacy.diary)[0].date
  legacy.diary[userDiaryDate] = { date: userDiaryDate, content: '用户自己修改后的日记内容', updatedAt: '2026-12-26T12:00:00' }
  legacy.diary['2026-12-26'] = { date: '2026-12-26', content: '用户今天亲手写的全新日记 55 元午餐', updatedAt: '2026-12-26T12:30:00' }
  const demoWeekKey = Object.keys(legacy.entries)[1]
  legacy.entries[demoWeekKey] = { ...legacy.entries[demoWeekKey], isDemo: false } // 模拟编辑过指标的演示周残留
  legacy.isDemo = false // 真实 App 的 updateEntry 在编辑该周时会同时把顶层 isDemo 置 false

  const migrated = migrateLegacyDemoData(legacy)
  assert.equal(migrated.changed, true)
  const cleaned = migrated.data
  assert(!Object.values(cleaned.entries).some((e) => e.isDemo), '带 isDemo 标记的演示周被清除')
  assert.equal(Object.values(cleaned.diary).filter((d) => DEMO_DIARY_TEXTS.includes(d.content.trim())).length, 0, '逐字未改的演示日记被清除')
  assert.equal(cleaned.diary[userDiaryDate].content, '用户自己修改后的日记内容', '被用户改过的演示日记绝不被误删')
  assert(cleaned.diary['2026-12-26'].content.includes('55 元午餐'), '用户同周真实日记保留')
  assert(!cleaned.goals.some((g) => g.id === 'goal-sleep-demo' || g.id === 'goal-training-demo'), '演示目标被清除')
  assert(migrated.uncertainWeeks.includes(demoWeekKey), '被改过的演示周被识别为不确定残留，不擅自删除')

  // 用户明确确认后才清不确定周，且不删当天日记
  const confirmed = clearDemoData(cleaned, migrated.uncertainWeeks)
  assert(!confirmed.data.entries[demoWeekKey], '确认后清除不确定周')
  assert(confirmed.data.diary['2026-12-26'], '清不确定周也不删用户日记')
  assert(findUncertainDemoWeeks(confirmed.data).length === 0)

  // 清理后统计与消费提取不含演示数据，但保留用户真实数据
  assert(!Object.values(cleaned.entries).some((e) => e.isDemo))
  const weekExpenses = parseDiaryExpenses(createDiaryMarkdown(Object.values(cleaned.diary)), weekKey)
  assert(weekExpenses.items.every((item) => item.amount !== 24 || !item.note.includes('地铁与共享单车')), '演示交通 24 元不再进入消费提取')
  assert(weekExpenses.items.some((item) => item.note.includes('55 元午餐') || item.amount === 55), '用户真实消费仍能被正常提取')
})

test('消费默认日期钳制与日期所属周一计算', () => {
  const monday = mondayKeyForDate('2026-12-23')
  assert.equal(monday, '2026-12-21')
  const pastWeekDate = defaultExpenseDate('2026-12-14')
  assert.ok(pastWeekDate >= '2026-12-14' && pastWeekDate <= '2026-12-20')
  assert.equal(pastWeekDate, '2026-12-14', '非本周默认取该周周一')
  const localToday = new Date()
  const localTodayKey = `${localToday.getFullYear()}-${String(localToday.getMonth() + 1).padStart(2, '0')}-${String(localToday.getDate()).padStart(2, '0')}`
  const thisWeek = mondayKeyForDate(localTodayKey)
  assert.equal(defaultExpenseDate(thisWeek), localTodayKey)
  assert.deepEqual(expenseDateRange(thisWeek).min, thisWeek)
})


test('无年份月日标题 **12.01周二** 在 defaultYear=2026 下精确识别且无残留', () => {
  const text = '**12.01周二**\n12月1日的正文内容\n\n**12.02周三**\n12月2日的正文内容'
  const result = parseDiaryMarkdownDetailed(text, { defaultYear: 2026, today: new Date(2026, 11, 20) })
  assert.equal(result.entries.length, 2)
  assert.deepEqual(result.entries.map((e) => e.date), ['2026-12-01', '2026-12-02'])
  assert.equal(result.unassigned.length, 0)
  assert.equal(result.entries[0].content, '12月1日的正文内容')
  assert.equal(result.entries[1].content, '12月2日的正文内容')
  assert(!result.entries[0].content.includes('12.01') && !result.entries[0].content.includes('周二') && !result.entries[0].content.includes('**'))
})

test('文件名 2026-12日记.md 提取年份与跨年推断、显式年份优先', () => {
  assert.equal(inferYearFromFilename('2026-12日记.md'), 2026)
  assert.equal(inferYearFromFilename('我的日记.md'), undefined)
  const fileText = '**12.01周二**\n12月1日的正文内容\n\n**12.02周三**\n12月2日的正文内容'
  const defaultYear = inferYearFromFilename('2026-12日记.md') ?? new Date().getFullYear()
  const parsed = parseDiaryMarkdownDetailed(fileText, { defaultYear })
  assert.equal(defaultYear, 2026)
  assert.deepEqual(parsed.entries.map((e) => e.date), ['2026-12-01', '2026-12-02'])

  // 次年 1 月初补导去年 12 月日记（无年份）→ 年份减 1；显式年份优先于 defaultYear
  const crossYear = parseDiaryMarkdownDetailed('**12.25周六**\n去年圣诞记录\n\n2025-11-30\n显式年份记录\n', { defaultYear: 2027, today: new Date(2027, 0, 3) })
  assert.deepEqual(crossYear.entries.map((e) => e.date), ['2025-11-30', '2026-12-25'])
  assert.equal(crossYear.unassigned.length, 0)

  // 文件名没有年份时默认用本地当前年
  const noYearFile = inferYearFromFilename('日记备份.md') ?? 2026
  const fallback = parseDiaryMarkdownDetailed('12月05日\n正文', { defaultYear: noYearFile, today: new Date(2026, 11, 20) })
  assert.equal(fallback.entries[0].date, '2026-12-05')
})

test('无年份标题格式集合与星期剔除（日记/Day 标签、周天、号、不补零）', () => {
  const cases: [string, string][] = [
    ['**12.01周二**', '2026-12-01'],
    ['12.01 星期二', '2026-12-01'],
    ['12.01', '2026-12-01'],
    ['**12月1日 周二**', '2026-12-01'],
    ['12月1日', '2026-12-01'],
    ['12月1号', '2026-12-01'],
    ['12-01', '2026-12-01'],
    ['12/01', '2026-12-01'],
    ['日记 12.02 周天', '2026-12-02'],
    ['Day 12.03 星期日', '2026-12-03'],
    ['- 【12.4】周日', '2026-12-04'],
  ]
  cases.forEach(([line, expected]) => {
    const hit = matchDateHeading(line, { defaultYear: 2026, today: new Date(2026, 11, 20) })
    assert.equal(hit?.date, expected, `应识别无年份标题：${line}`)
    assert.equal(hit?.remainder, '', '标题行不残留星期或装饰进正文')
  })

  // 闰年与大小月校验
  assert.equal(matchDateHeading('**2024-02-29**')?.date, '2024-02-29', '闰年 2 月 29 合法')
  assert.equal(matchDateHeading('**2026-02-29**', { defaultYear: 2026 }), null, '非闰年 2 月 29 非法')
})

test('防误判：正文日期提及、长句后缀与非法月日不当标题', () => {
  assert.equal(matchDateHeading('今天聊到 12.05 的排期问题', { defaultYear: 2026 }), null)
  assert.equal(matchDateHeading('我们约在12.01见面讨论需求', { defaultYear: 2026 }), null)
  assert.equal(matchDateHeading('12.01 今天要开一个很长的需求评审会议讨论季度排期', { defaultYear: 2026 }), null)
  assert.equal(matchDateHeading('**13.01**', { defaultYear: 2026 }), null)
  assert.equal(matchDateHeading('02.30', { defaultYear: 2026 }), null)
  assert.equal(matchDateHeading('**2026-02-30**'), null)
  assert.equal(matchDateHeading('**2026-13-01**'), null)

  // 放入上下文：正文行保留在前一篇正文里，不拆篇、不丢失；非法标题行不被当成日记日期
  const text = [
    '2026-12-01',
    '早上正常记录。',
    '今天聊到 12.05 的排期问题',
    '我们约在12.01见面讨论需求',
    '12.01 今天要开一个很长的需求评审会议讨论季度排期',
    '**2026-02-30**',
    '后面这段也不属于 2 月 30 日。',
    '2026-12-02',
    '第二天正文',
  ].join('\n')
  const result = parseDiaryMarkdownDetailed(text, { defaultYear: 2026 })
  assert.equal(result.entries.length, 2, '只有首尾两个合法标题成篇')
  assert.deepEqual(result.entries.map((e) => e.date), ['2026-12-01', '2026-12-02'])
  assert(result.entries[0].content.includes('今天聊到 12.05 的排期问题'))
  assert(result.entries[0].content.includes('我们约在12.01见面讨论需求'))
  assert(result.entries[0].content.includes('12.01 今天要开一个很长的需求评审会议讨论季度排期'))
  assert(!result.entries.some((e) => e.date.includes('2026-02-30')))
})
