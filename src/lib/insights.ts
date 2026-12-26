import { addDays, format } from 'date-fns'
import type { ActionMissReason, AppData, DiaryEntry } from '../types'
import { todayKey } from './diary'
import { extractDayLifestyle } from './lifestyle'
import { ensureEntry, weekKeyFor } from './week'

export type InsightItem = {
  id: string
  title: string
  body: string
  sample: string
}

export type InsightNote = {
  id: string
  text: string
}

export type InsightReport = {
  insights: InsightItem[]
  observing: InsightNote[]
}

const TOPICS = [
  { label: '工作与项目', pattern: /加班|项目|需求|上线|会议|客户|评审|绩效|deadline|排障/i },
  { label: '学习与输出', pattern: /学习|阅读|读书|笔记|输出|课程|论文|学会|方法论/i },
  { label: '训练与运动', pattern: /训练|健身|跑步|力量|游泳|骑行|有氧|深蹲|卧推/i },
  { label: '睡眠与作息', pattern: /睡眠|失眠|熬夜|早睡|觉醒|醒来|入睡|就寝|深睡/ },
  { label: '关系与社交', pattern: /家人|父母|朋友|同事|聚会|见面|聊天|孩子|应酬/ },
  { label: '金钱与消费', pattern: /消费|预算|买|花钱|支出|超支|¥|元/ },
  { label: '压力与焦虑', pattern: /焦虑|压力|烦躁|内耗|疲惫|崩溃|担心|低落/ },
  { label: '放松与恢复', pattern: /散步|放松|正念|冥想|呼吸|休息|恢复|电影|音乐/ },
]

export const missReasonLabels: Record<ActionMissReason, string> = {
  no_time: '没时间',
  low_energy: '状态差/精力低',
  too_big: '目标太大',
  forgot: '忘了',
  gave_up: '主动放弃',
}

function shiftDateKey(dateKey: string, days: number) {
  return format(addDays(new Date(`${dateKey}T12:00:00`), days), 'yyyy-MM-dd')
}

function mean(values: number[]) {
  return values.reduce((sum, v) => sum + v, 0) / values.length
}

function round1(value: number) {
  return Math.round(value * 10) / 10
}

export function computeTopicFrequency(diary: Record<string, DiaryEntry>, startDate: string, endDate: string) {
  const entries = Object.values(diary).filter((item) => item.date >= startDate && item.date <= endDate && item.content.trim())
  const activeDiaryDays = entries.length
  return TOPICS.map((topic) => {
    const daysMentioned = entries.filter((entry) => topic.pattern.test(entry.content)).length
    return { topic: topic.label, daysMentioned, activeDiaryDays, percent: activeDiaryDays ? Math.round((daysMentioned / activeDiaryDays) * 100) : 0 }
  }).filter((item) => item.daysMentioned > 0).sort((a, b) => b.daysMentioned - a.daysMentioned || a.topic.localeCompare(b.topic))
}

export function computeInsights(data: AppData, referenceDate = todayKey()): InsightReport {
  const insights: InsightItem[] = []
  const observing: InsightNote[] = []
  const healthDaily = data.healthDaily ?? {}
  const windowStart = shiftDateKey(referenceDate, -55)

  // 1. 饮酒日记 × 次日晨起日睡眠（睡眠按 nightKey 归晨起日，即日记日期 +1 天）
  const drinkSleep: number[] = []
  const soberSleep: number[] = []
  Object.values(data.diary).forEach((entry) => {
    if (entry.date < windowStart || entry.date > referenceDate) return
    const life = extractDayLifestyle(entry.content)
    if (!life.alcoholEvidence) return
    const sleepRecord = healthDaily[shiftDateKey(entry.date, 1)]
    if (!sleepRecord || sleepRecord.source !== 'Apple Health' || sleepRecord.sleepMinutes === undefined) return
    if (life.alcoholCount > 0) drinkSleep.push(sleepRecord.sleepMinutes)
    else soberSleep.push(sleepRecord.sleepMinutes)
  })
  if (drinkSleep.length >= 3 && soberSleep.length >= 3) {
    const dMean = round1(mean(drinkSleep) / 60)
    const sMean = round1(mean(soberSleep) / 60)
    const diff = round1(Math.abs(dMean - sMean))
    const direction = dMean === sMean ? '两者均值相近' : dMean < sMean ? '有饮酒记录的次日睡眠均值更短一些' : '有饮酒记录的次日睡眠均值更长一些'
    insights.push({
      id: 'alcohol-sleep',
      title: '饮酒记录与睡眠时长',
      body: `近 8 周里，有饮酒记录的 ${drinkSleep.length} 晚之后睡眠均值约 ${dMean} 小时；明确记录没喝酒的 ${soberSleep.length} 晚之后约 ${sMean} 小时，相差约 ${diff} 小时（${direction}）。`,
      sample: `样本：饮酒夜 ${drinkSleep.length} 晚 / 明确未饮酒夜 ${soberSleep.length} 晚 · 来源：日记＋Apple 健康（本地导入） · 只反映同时出现，不代表因果`,
    })
  } else if (drinkSleep.length + soberSleep.length > 0) {
    observing.push({ id: 'alcohol-sleep-obs', text: `「饮酒与睡眠」已配对 ${drinkSleep.length + soberSleep.length} 晚（饮酒夜 ${drinkSleep.length} / 明确未饮酒夜 ${soberSleep.length}），每边至少积累 3 晚后才生成对照，期间不拿不足的数据下结论。` })
  }

  // 2. 日记压力/加班关键词 × 同日 HRV
  const stressHrv: number[] = []
  const calmHrv: number[] = []
  Object.values(data.diary).forEach((entry) => {
    if (entry.date < windowStart || entry.date > referenceDate) return
    const hrv = healthDaily[entry.date]?.hrvMs
    if (hrv === undefined || healthDaily[entry.date]?.source !== 'Apple Health') return
    if (/加班|焦虑|压力|内耗|失眠|熬夜/.test(entry.content)) stressHrv.push(hrv)
    else calmHrv.push(hrv)
  })
  if (stressHrv.length >= 3 && calmHrv.length >= 3) {
    const a = round1(mean(stressHrv))
    const b = round1(mean(calmHrv))
    insights.push({
      id: 'stress-hrv',
      title: '压力词与 HRV（心率变异性）',
      body: `近 8 周里，提到加班/焦虑/压力/失眠的 ${stressHrv.length} 天，当日 HRV 均值约 ${a} ms；其余有 HRV 记录的 ${calmHrv.length} 天均值约 ${b} ms。HRV 个体基线差异很大，只适合和你自己的过去比。`,
      sample: `样本：压力相关日 ${stressHrv.length} 天 / 其他日 ${calmHrv.length} 天 · 来源：日记＋Apple 健康（本地导入）`,
    })
  }

  // 3. 周级训练次数 × 整体情绪
  const refMonday = weekKeyFor(currentMondayOf(referenceDate))
  const activeMoods: number[] = []
  const lowMoods: number[] = []
  for (let offset = -7; offset <= 0; offset += 1) {
    const wk = shiftDateKey(refMonday, offset * 7)
    const mood = data.entries[wk]?.overall.mood ?? 0
    if (!mood) continue
    const diaryText = Object.values(data.diary).filter((d) => d.date >= wk && d.date <= shiftDateKey(wk, 6))
    let workoutEvidence = false
    let workoutCount = 0
    diaryText.forEach((d) => {
      const dayLife = extractDayLifestyle(d.content)
      workoutEvidence = workoutEvidence || dayLife.workoutEvidence
      workoutCount += dayLife.workoutCount
    })
    if (!workoutEvidence) continue
    if (workoutCount >= 2) activeMoods.push(mood)
    else if (workoutCount === 0) lowMoods.push(mood)
  }
  if (activeMoods.length >= 2 && lowMoods.length >= 2) {
    insights.push({
      id: 'workout-mood',
      title: '训练记录与每周情绪',
      body: `有日记记录的周里，训练 ≥2 次的 ${activeMoods.length} 周平均情绪为 ${round1(mean(activeMoods))}/10；明确记录但没训练或只记了 0 次训练线索的 ${lowMoods.length} 周平均情绪为 ${round1(mean(lowMoods))}/10。`,
      sample: `样本：${activeMoods.length} 周 vs ${lowMoods.length} 周 · 来源：日记与周检情绪自评`,
    })
  }

  // 4. 未记录但已积累少量样本的对照提示
  if (!insights.length && !observing.length) {
    observing.push({ id: 'waiting', text: '日记与 Apple 健康数据都持续记录后，这里会自动计算「饮酒×睡眠」「压力词×HRV」「训练×情绪」三组本地对照。样本不足的配对不会被硬算成结论。' })
  }

  return { insights, observing }
}

function currentMondayOf(dateKey: string) {
  const date = new Date(`${dateKey}T12:00:00`)
  const day = (date.getDay() + 6) % 7
  return addDays(date, -day)
}

export function buildMonthlySummary(data: AppData, month: string) {
  const start = `${month}-01`
  const lastDay = format(new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0), 'yyyy-MM-dd')
  const today = todayKey()
  const end = today < start ? start : lastDay < today ? lastDay : today

  const diaryEntries = Object.values(data.diary).filter((d) => d.date >= start && d.date <= end && d.content.trim())
  const totalChars = diaryEntries.reduce((sum, d) => sum + d.content.trim().length, 0)

  let alcohol = 0
  let workouts = 0
  let calories = 0
  diaryEntries.forEach((d) => {
    const life = extractDayLifestyle(d.content)
    alcohol += life.alcoholCount
    workouts += life.workoutCount
    calories += life.calories
  })

  const weekKeys: string[] = []
  for (let t = new Date(`${start}T12:00:00`).getTime(); t <= new Date(`${end}T12:00:00`).getTime(); t += 86400000) {
    const date = new Date(t)
    const day = (date.getDay() + 6) % 7
    const monday = format(new Date(t - day * 86400000), 'yyyy-MM-dd')
    if (!weekKeys.includes(monday)) weekKeys.push(monday)
  }

  const statuses = { done: 0, partial: 0, missed: 0, pending: 0 }
  const reasons: Record<ActionMissReason, number> = { no_time: 0, low_energy: 0, too_big: 0, forgot: 0, gave_up: 0 }
  let reasonTotal = 0
  let pausedDomains = 0
  const moods: number[] = []
  const energies: number[] = []

  weekKeys.forEach((wk) => {
    if (!data.entries[wk]) return
    const entry = ensureEntry(data.entries[wk], data.domains)
    entry.actions.forEach((action) => {
      statuses[action.status] += 1
      if (action.missReason && (action.status === 'missed' || action.status === 'partial')) {
        reasons[action.missReason] += 1
        reasonTotal += 1
      }
    })
    pausedDomains += data.domains.filter((d) => entry.reviews[d.id]?.paused).length
    if (entry.overall.mood) moods.push(entry.overall.mood)
    if (entry.overall.energy) energies.push(entry.overall.energy)
  })

  const healthRecords = Object.values(data.healthDaily ?? {}).filter((r) => r.date >= start && r.date <= end && r.source === 'Apple Health')
  const sleepDays = healthRecords.filter((r) => r.sleepMinutes !== undefined).map((r) => r.sleepMinutes as number)
  const hrvDays = healthRecords.filter((r) => r.hrvMs !== undefined).map((r) => r.hrvMs as number)
  const topics = computeTopicFrequency(data.diary, start, end).slice(0, 4)

  let suggestion = '继续按自己的节奏记录，不为了凑满指标而勉强补数据。'
  if (reasonTotal >= 3) {
    const top = (Object.entries(reasons) as [ActionMissReason, number][]).sort((a, b) => b[1] - a[1])[0]
    if (top[0] === 'too_big') suggestion = `本月已标注的未完成/部分完成原因里，「目标太大」出现最多（${top[1]} 次）。下月可以优先把动作缩小一档，再谈坚持。`
    else if (top[0] === 'low_energy') suggestion = `本月未兑现较多和「状态/精力」相关（${top[1]} 次）。下月建议把动作放在精力较好的时段，或降低目标频次。`
    else if (top[0] === 'no_time') suggestion = `本月未兑现较多和「时间不够」相关（${top[1]} 次）。下月与其加计划，不如减少挤占时间的安排。`
  }

  return {
    month, start, end,
    diaryDays: diaryEntries.length,
    totalChars,
    alcohol, workouts, calories,
    alcoholEvidenceDays: diaryEntries.filter((d) => extractDayLifestyle(d.content).alcoholEvidence).length,
    sleepAverageHours: sleepDays.length ? round1(mean(sleepDays) / 60) : null,
    sleepDaysCount: sleepDays.length,
    hrvAverage: hrvDays.length ? round1(mean(hrvDays)) : null,
    hrvDaysCount: hrvDays.length,
    statuses, reasons, reasonTotal, pausedDomains,
    moodAverage: moods.length ? round1(mean(moods)) : null,
    energyAverage: energies.length ? round1(mean(energies)) : null,
    topics, suggestion,
  }
}

export function createMonthlyMarkdown(summary: ReturnType<typeof buildMonthlySummary>) {
  const lines = [
    `# 月度一页纸 · ${summary.month}`,
    '',
    `> ${summary.start} — ${summary.end}｜由回环在本地生成`,
    '',
    '## 记录概览',
    `- 写日记天数：${summary.diaryDays} 天（累计 ${summary.totalChars} 字）`,
    `- 日记中识别到的线索：训练次数 ${summary.workouts} 次、热量消耗 ${summary.calories} 千卡、饮酒记录 ${summary.alcohol} 次（只统计有提及的日记，未提及不计 0）`,
    `- 睡眠均值：${summary.sleepAverageHours !== null ? `${summary.sleepAverageHours} 小时（${summary.sleepDaysCount} 晚 Apple 健康导入数据）` : '未导入'}`,
    `- HRV 均值：${summary.hrvAverage !== null ? `${summary.hrvAverage} ms（${summary.hrvDaysCount} 天）` : '未导入'}`,
    `- 情绪均值：${summary.moodAverage ?? '—'} / 10，精力均值：${summary.energyAverage ?? '—'} / 10`,
    '',
    '## 行动兑现与归因',
    `- 完成 ${summary.statuses.done} · 部分完成 ${summary.statuses.partial} · 未完成 ${summary.statuses.missed} · 待定 ${summary.statuses.pending}`,
    `- 主动暂停领域次数：${summary.pausedDomains}`,
  ]
  const reasonParts = (Object.entries(summary.reasons) as [ActionMissReason, number][]).filter(([, v]) => v > 0).map(([k, v]) => `${missReasonLabels[k]} ${v} 次`)
  lines.push(`- 已标注原因：${reasonParts.length ? reasonParts.join('、') : '未标注'}`)
  lines.push('', '## 日记里反复出现的话题', summary.topics.length ? summary.topics.map((t) => `- ${t.topic}：${t.daysMentioned} 天提到（占有日记天数的 ${t.percent}%）`).join('\n') : '本月日记还不足以统计话题。')
  lines.push('', '## 给自己的校准提示', summary.suggestion, '', '---', '口径说明：未记录不等于 0；话题与关联只来自本地关键词与统计，不构成因果结论。')
  return lines.join('\n')
}
