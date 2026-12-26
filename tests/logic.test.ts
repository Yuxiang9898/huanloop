import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import test from 'node:test'
import assert from 'node:assert/strict'
import type { DiaryEntry, HealthSnapshot } from '../src/types.ts'
import { matchDateHeading, parseDiaryMarkdownDetailed } from '../src/lib/diary.ts'
import { extractDayLifestyle, summarizeLifestyleWeek } from '../src/lib/lifestyle.ts'
import { parseDiaryExpenses } from '../src/lib/expenses.ts'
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
