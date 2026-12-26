import { addDays, format } from 'date-fns'
import type { DailyHealthRecord, DailyHealthWorkout, HealthSnapshot, HealthWorkout, SleepNight } from '../types'
import { mondayFromKey } from './week'

const workoutLabels: Record<string, string> = {
  functionalStrengthTraining: '功能性力量', traditionalStrengthTraining: '力量训练', strengthTraining: '力量训练', weightlifting: '举重',
  running: '跑步', walking: '步行', cycling: '骑行', hiking: '徒步', swimming: '游泳', yoga: '瑜伽', pilates: '普拉提',
  highIntensityIntervalTraining: 'HIIT', crossTraining: '综合训练', elliptical: '椭圆机', rowing: '划船', coreTraining: '核心训练',
  dance: '舞蹈', badminton: '羽毛球', basketball: '篮球', soccer: '足球', tennis: '网球', golf: '高尔夫', flexibility: '柔韧性训练',
  mindAndBody: '身心训练', cooldown: '整理放松', other: '其他训练',
}

export const SHORTCUT_SAMPLE_TEMPLATE = `日期：2026-12-26
睡眠分钟：432
深睡分钟：68
觉醒次数：1
步数：8640
活动千卡：580
锻炼分钟：42
HRV：56.4
静息心率：54
正念分钟：10
训练：力量训练 | 45 | 310`

export const SHORTCUT_SETUP_STEPS = [
  '在 iPhone 打开「快捷指令」App → 右上角「+」新建快捷指令。',
  '添加「查找健康样本」动作：类型选「睡眠」，开始日期选「今天 00:00」，结束日期选「现在」，把结果转为分钟合计（或直接用下方文本变量拼成「睡眠分钟」）。',
  '用同样方式依次添加「查找健康样本」：步数（求和）、主动能量（活动千卡，求和）、锻炼时间（求和）、心率变异性 SDNN（平均）、静息心率（平均）、正念（时长求和）。',
  '添加「文本」动作，按下面模板格式拼好各行（变量用快捷指令的「选择变量」插入），再添加「拷贝至剪贴板」把这段文本复制。',
  '回到回环「健康」页，点击「从剪贴板读取健康数据」或手动粘贴后点「解析并保存」。',
]

function parseAttrs(tag: string): Record<string, string> {
  const attrs: Record<string, string> = {}
  const re = /([\w:]+)="([^"]*)"/g
  let match: RegExpExecArray | null
  while ((match = re.exec(tag)) !== null) attrs[match[1]] = match[2]
  return attrs
}

function parseEpoch(value: string): number {
  const match = value.trim().match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})(?:\s*([+-]\d{2}:?\d{2}))?/)
  if (!match) return NaN
  const tz = match[3] ? match[3].replace(/([+-]\d{2})(\d{2})$/, '$1:$2') : ''
  return new Date(`${match[1]}T${match[2]}${tz}`).getTime()
}

function addDaysKey(dateKey: string, days: number) {
  return format(addDays(new Date(`${dateKey}T12:00:00`), days), 'yyyy-MM-dd')
}

function normalizeDateText(value: string): string | null {
  const m = value.trim().match(/(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})日?/)
  if (!m) return null
  const month = Number(m[2])
  const day = Number(m[3])
  if (month < 1 || month > 12 || day < 1 || day > 31) return null
  return `${m[1]}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

function nightKeyFromStart(start: string) {
  const dateKey = start.slice(0, 10)
  const hour = Number(start.slice(11, 13))
  return hour >= 18 ? addDaysKey(dateKey, 1) : dateKey
}

type Interval = { s: number; e: number }

function mergeIntervals(items: Interval[]): Interval[] {
  const sorted = items.filter((i) => Number.isFinite(i.s) && Number.isFinite(i.e) && i.e > i.s).sort((a, b) => a.s - b.s)
  const merged: Interval[] = []
  sorted.forEach((item) => {
    const last = merged[merged.length - 1]
    if (last && item.s <= last.e) last.e = Math.max(last.e, item.e)
    else merged.push({ ...item })
  })
  return merged
}

function mergedMinutes(items: Interval[]) {
  const merged = mergeIntervals(items)
  return { minutes: merged.reduce((sum, i) => sum + (i.e - i.s) / 60000, 0), count: merged.length }
}

type SleepSeg = { s: number; e: number; kind: 'deep' | 'rem' | 'light' | 'awake'; startRaw: string }

type DayBucket = {
  stepsBySource: Map<string, number>
  activeBySource: Map<string, number>
  exerciseBySource: Map<string, number>
  hrvSum: number
  hrvCount: number
  restingSum: number
  restingCount: number
  mindfulIntervals: Interval[]
  workouts: Map<string, DailyHealthWorkout>
}

function emptyBucket(): DayBucket {
  return { stepsBySource: new Map(), activeBySource: new Map(), exerciseBySource: new Map(), hrvSum: 0, hrvCount: 0, restingSum: 0, restingCount: 0, mindfulIntervals: [], workouts: new Map() }
}

function bucketFor(map: Map<string, DayBucket>, date: string) {
  let bucket = map.get(date)
  if (!bucket) {
    bucket = emptyBucket()
    map.set(date, bucket)
  }
  return bucket
}

function normalizeWorkoutType(raw: string): string {
  const stripped = raw.replace(/^HKWorkoutActivityType/, '')
  return stripped.charAt(0).toLowerCase() + stripped.slice(1)
}

function addToSourceMap(map: Map<string, number>, source: string, amount: number) {
  if (!Number.isFinite(amount)) return
  map.set(source, (map.get(source) ?? 0) + amount)
}

function maxOfSourceMap(map: Map<string, number>): number | undefined {
  const values = [...map.values()].filter((v) => Number.isFinite(v))
  return values.length ? Math.max(...values) : undefined
}

class AppleHealthXmlAccumulator {
  private sleep = new Map<string, Map<string, SleepSeg[]>>()
  private days = new Map<string, DayBucket>()
  readonly importedAt: string

  constructor(importedAt: string) {
    this.importedAt = importedAt
  }

  handleRecordTag(tag: string) {
    const attrs = parseAttrs(tag)
    const type = attrs.type
    const start = attrs.startDate
    const end = attrs.endDate
    if (!type || !start) return
    const date = start.slice(0, 10)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return
    const value = Number(attrs.value)
    const source = attrs.sourceName || 'Apple Health'
    const s = parseEpoch(start)
    const e = end ? parseEpoch(end) : NaN

    if (type === 'HKCategoryTypeIdentifierSleepAnalysis') {
      const rawValue = attrs.value || ''
      const isAsleep = rawValue.includes('Asleep')
      const kind = rawValue.includes('Deep') ? 'deep' : rawValue.includes('REM') ? 'rem' : rawValue.includes('Awake') ? 'awake' : isAsleep ? 'light' : null
      if (!kind || !Number.isFinite(s) || !Number.isFinite(e)) return
      const nightKey = nightKeyFromStart(start)
      let bySource = this.sleep.get(nightKey)
      if (!bySource) {
        bySource = new Map()
        this.sleep.set(nightKey, bySource)
      }
      let list = bySource.get(source)
      if (!list) {
        list = []
        bySource.set(source, list)
      }
      list.push({ s, e, kind, startRaw: start })
      return
    }

    if (type === 'HKCategoryTypeIdentifierMindfulSession') {
      if (!Number.isFinite(s) || !Number.isFinite(e)) return
      bucketFor(this.days, date).mindfulIntervals.push({ s, e })
      return
    }

    if (!Number.isFinite(value)) return
    const bucket = bucketFor(this.days, date)
    if (type === 'HKQuantityTypeIdentifierStepCount') addToSourceMap(bucket.stepsBySource, source, value)
    else if (type === 'HKQuantityTypeIdentifierActiveEnergyBurned') addToSourceMap(bucket.activeBySource, source, value)
    else if (type === 'HKQuantityTypeIdentifierAppleExerciseTime') addToSourceMap(bucket.exerciseBySource, source, value)
    else if (type === 'HKQuantityTypeIdentifierHeartRateVariabilitySDNN') {
      bucket.hrvSum += value
      bucket.hrvCount += 1
    } else if (type === 'HKQuantityTypeIdentifierRestingHeartRate') {
      bucket.restingSum += value
      bucket.restingCount += 1
    }
  }

  handleWorkout(openTag: string, inner: string) {
    const attrs = parseAttrs(openTag)
    const start = attrs.startDate
    if (!start) return
    const date = start.slice(0, 10)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return
    const end = attrs.endDate ? parseEpoch(attrs.endDate) : NaN
    const s = parseEpoch(start)
    const rawDuration = Number(attrs.duration)
    const durationAttr = attrs.durationUnit === 'sec' ? rawDuration / 60 : rawDuration
    const durationMinutes = Number.isFinite(durationAttr) && durationAttr > 0
      ? Math.round(durationAttr)
      : Number.isFinite(s) && Number.isFinite(end) ? Math.round((end - s) / 60000) : 0
    let calories: number | undefined
    const statsRe = /<WorkoutStatistics\b[^>]*\/?>/g
    let statMatch: RegExpExecArray | null
    while ((statMatch = statsRe.exec(inner)) !== null) {
      const st = parseAttrs(statMatch[0])
      if (st.type === 'HKQuantityTypeIdentifierActiveEnergyBurned' && st.sum !== undefined) {
        const val = Number(st.sum)
        if (Number.isFinite(val) && val > 0) calories = Math.round(val)
      }
    }
    const typeKey = normalizeWorkoutType(attrs.workoutActivityType || '')
    const label = workoutLabels[typeKey] || '训练'
    const timePart = start.slice(11, 16)
    const id = `ah-workout-${date}-${start.slice(11, 19)}-${typeKey}`
    const workout: DailyHealthWorkout = {
      id,
      typeLabel: label,
      durationMinutes: Math.max(0, durationMinutes),
      caloriesKcal: calories,
      startTime: timePart,
    }
    bucketFor(this.days, date).workouts.set(id, workout)
  }

  finalize(): Record<string, DailyHealthRecord> {
    const out: Record<string, DailyHealthRecord> = {}

    this.sleep.forEach((bySource, date) => {
      let best: { source: string; total: number; deep: number; rem: number; awakenings: number; bedtime?: string } | null = null
      bySource.forEach((segs) => {
        const asleepIntervals = segs.filter((seg) => seg.kind !== 'awake').map(({ s, e }) => ({ s, e }))
        const total = mergedMinutes(asleepIntervals).minutes
        if (total < 120) return
        const deep = mergedMinutes(segs.filter((seg) => seg.kind === 'deep').map(({ s, e }) => ({ s, e }))).minutes
        const rem = mergedMinutes(segs.filter((seg) => seg.kind === 'rem').map(({ s, e }) => ({ s, e }))).minutes
        const awakeSegs = mergeIntervals(segs.filter((seg) => seg.kind === 'awake').map(({ s, e }) => ({ s, e })))
        const awakenings = awakeSegs.filter((i) => i.e - i.s >= 60 * 1000).length
        const earliest = segs.filter((seg) => seg.kind !== 'awake').sort((a, b) => a.s - b.s)[0]
        if (!best || total > best.total) {
          best = { source: 'Apple Health', total, deep, rem, awakenings, bedtime: earliest?.startRaw.slice(11, 16) }
        }
      })
      if (best) {
        const found = best as { source: string; total: number; deep: number; rem: number; awakenings: number; bedtime?: string }
        out[date] = {
          date, source: 'Apple Health', method: 'export-xml', importedAt: this.importedAt,
          sleepMinutes: Math.round(found.total),
          deepMinutes: Math.round(found.deep),
          remMinutes: Math.round(found.rem),
          awakeCount: found.awakenings,
          bedtime: found.bedtime,
        }
      }
    })

    this.days.forEach((bucket, date) => {
      const workouts = [...bucket.workouts.values()]
      const partial: Partial<DailyHealthRecord> = { date }
      const steps = maxOfSourceMap(bucket.stepsBySource)
      const active = maxOfSourceMap(bucket.activeBySource)
      const exercise = maxOfSourceMap(bucket.exerciseBySource)
      if (steps !== undefined) partial.steps = Math.round(steps)
      if (active !== undefined) partial.activeCaloriesKcal = Math.round(active)
      if (exercise !== undefined) partial.exerciseMinutes = Math.round(exercise)
      if (bucket.hrvCount) partial.hrvMs = Math.round((bucket.hrvSum / bucket.hrvCount) * 10) / 10
      if (bucket.restingCount) partial.restingHeartRate = Math.round(bucket.restingSum / bucket.restingCount)
      if (bucket.mindfulIntervals.length) {
        const mindful = Math.round(mergedMinutes(bucket.mindfulIntervals).minutes)
        if (mindful > 0) partial.mindfulnessMinutes = mindful
      }
      if (workouts.length) partial.workouts = workouts.sort((a, b) => (a.startTime ?? '').localeCompare(b.startTime ?? ''))
      if (Object.keys(partial).length > 1) out[date] = { ...out[date], ...partial, date, source: 'Apple Health', method: 'export-xml', importedAt: this.importedAt }
    })

    return out
  }
}

export function parseAppleHealthXmlText(text: string): DailyHealthRecord[] {
  const acc = new AppleHealthXmlAccumulator(new Date().toISOString())
  const tokenRe = /<Record\b|<Workout\b/g
  let pos = 0
  while (true) {
    tokenRe.lastIndex = pos
    const match = tokenRe.exec(text)
    if (!match) break
    const tagStart = match.index
    const gt = text.indexOf('>', tagStart)
    if (gt === -1) break
    const tag = text.slice(tagStart, gt + 1)
    if (tag.startsWith('<Record')) {
      if (tag.endsWith('/>')) pos = gt + 1
      else {
        const close = text.indexOf('</Record>', gt + 1)
        if (close === -1) { pos = gt + 1; continue }
        pos = close + 9
      }
      acc.handleRecordTag(tag)
    } else {
      if (tag.endsWith('/>')) { acc.handleWorkout(tag, ''); pos = gt + 1 }
      else {
        const close = text.indexOf('</Workout>', gt + 1)
        if (close === -1) { pos = gt + 1; continue }
        acc.handleWorkout(tag, text.slice(gt + 1, close))
        pos = close + 10
      }
    }
  }
  return Object.values(acc.finalize()).sort((a, b) => a.date.localeCompare(b.date))
}

export async function parseAppleHealthXmlFile(file: File, chunkSize = 4 * 1024 * 1024): Promise<DailyHealthRecord[]> {
  const acc = new AppleHealthXmlAccumulator(new Date().toISOString())
  let buffer = ''
  const drain = (isFinal: boolean): number => {
    let pos = 0
    while (true) {
      const rest = buffer.slice(pos)
      const m = /<Record\b|<Workout\b/.exec(rest)
      if (!m || m.index === undefined) return isFinal ? buffer.length : Math.max(pos, buffer.length - 64)
      const tagStart = pos + m.index
      const gt = buffer.indexOf('>', tagStart)
      if (gt === -1) return tagStart
      const tag = buffer.slice(tagStart, gt + 1)
      if (tag.startsWith('<Record')) {
        if (tag.endsWith('/>')) { acc.handleRecordTag(tag); pos = gt + 1 }
        else {
          const close = buffer.indexOf('</Record>', gt + 1)
          if (close === -1) {
            if (isFinal) return buffer.length
            return tagStart
          }
          acc.handleRecordTag(tag)
          pos = close + 9
        }
      } else {
        if (tag.endsWith('/>')) { acc.handleWorkout(tag, ''); pos = gt + 1 }
        else {
          const close = buffer.indexOf('</Workout>', gt + 1)
          if (close === -1) {
            if (isFinal) return buffer.length
            return tagStart
          }
          acc.handleWorkout(tag, buffer.slice(gt + 1, close))
          pos = close + 10
        }
      }
    }
  }

  let offset = 0
  while (offset < file.size) {
    const next = Math.min(file.size, offset + chunkSize)
    buffer += await file.slice(offset, next).text()
    const consumed = drain(false)
    buffer = buffer.slice(consumed)
    offset = next
  }
  drain(true)
  return Object.values(acc.finalize()).sort((a, b) => a.date.localeCompare(b.date))
}

function parseNum(text: string): number | undefined {
  const m = text.replace(/,/g, '').match(/-?\d+(?:\.\d+)?/)
  return m ? Number(m[0]) : undefined
}

function parseDurationMin(text: string): number | undefined {
  const hourMatch = text.match(/(\d+(?:\.\d+)?)\s*(?:小时|h|hr)/i)
  const minMatch = text.match(/(\d+(?:\.\d+)?)\s*(?:分钟|分|min|m\b)/i)
  if (hourMatch || minMatch) {
    return Math.round((hourMatch ? Number(hourMatch[1]) * 60 : 0) + (minMatch ? Number(minMatch[1]) : 0))
  }
  const num = parseNum(text)
  if (num === undefined) return undefined
  return num <= 16 && num >= 1 ? Math.round(num * 60) : Math.round(num)
}

const keyAliases: Record<string, string> = {
  日期: 'date', date: 'date', day: 'date',
  睡眠分钟: 'sleep_min', sleep_min: 'sleep_min', sleepminutes: 'sleep_min',
  睡眠: 'sleep', sleep: 'sleep',
  深睡分钟: 'deep_min', deep_min: 'deep_min', 深睡: 'deep_min',
  rem分钟: 'rem_min', rem_min: 'rem_min', rem: 'rem_min',
  觉醒次数: 'awake_count', awakenings: 'awake_count',
  就寝: 'bedtime', bedtime: 'bedtime',
  步数: 'steps', steps: 'steps',
  活动千卡: 'active_kcal', 活动热量: 'active_kcal', active_kcal: 'active_kcal',
  锻炼分钟: 'exercise_min', exercise_min: 'exercise_min',
  hrv: 'hrv', 心率变异: 'hrv', 心率变异性: 'hrv',
  静息心率: 'resting_hr', resting_hr: 'resting_hr',
  正念分钟: 'mindful_min', 正念: 'mindful_min', mindful_min: 'mindful_min',
  训练: 'workout', workout: 'workout',
}

export function parseHealthShortcutText(text: string): DailyHealthRecord[] {
  const importedAt = new Date().toISOString()
  const groups: { date: string; fields: { key: string; value: string }[] }[] = []
  let current: { date: string; fields: { key: string; value: string }[] } | null = null

  text.split(/\r?\n/).forEach((rawLine) => {
    const line = rawLine.trim().replace(/^[-*]\s+/, '')
    if (!line || line.startsWith('```') || line.startsWith('#')) return
    const sep = line.match(/^([^:：=]+)[:：=]\s*(.+)$/)
    if (!sep) return
    const key = keyAliases[sep[1].trim().toLowerCase()]
    if (!key) return
    const value = sep[2].trim()
    if (key === 'date') {
      const date = normalizeDateText(value)
      if (!date) return
      current = { date, fields: [] }
      groups.push(current)
      return
    }
    if (current) current.fields.push({ key, value })
  })

  const records: DailyHealthRecord[] = []
  groups.forEach((group, groupIndex) => {
    const record: DailyHealthRecord = { date: group.date, source: 'Apple Health', method: 'shortcut', importedAt }
    const workouts: DailyHealthWorkout[] = []
    group.fields.forEach(({ key, value }, idx) => {
      switch (key) {
        case 'sleep_min': { const v = parseNum(value); if (v !== undefined) record.sleepMinutes = Math.round(v); break }
        case 'sleep': { const v = parseDurationMin(value); if (v !== undefined) record.sleepMinutes = v; break }
        case 'deep_min': { const v = parseDurationMin(value); if (v !== undefined) record.deepMinutes = v; break }
        case 'rem_min': { const v = parseDurationMin(value); if (v !== undefined) record.remMinutes = v; break }
        case 'awake_count': { const v = parseNum(value); if (v !== undefined) record.awakeCount = Math.round(v); break }
        case 'bedtime': { const m = value.match(/\d{1,2}:\d{2}/); if (m) record.bedtime = m[0]; break }
        case 'steps': { const v = parseNum(value); if (v !== undefined) record.steps = Math.round(v); break }
        case 'active_kcal': { const v = parseNum(value); if (v !== undefined) record.activeCaloriesKcal = Math.round(v); break }
        case 'exercise_min': { const v = parseNum(value); if (v !== undefined) record.exerciseMinutes = Math.round(v); break }
        case 'hrv': { const v = parseNum(value); if (v !== undefined) record.hrvMs = Math.round(v * 10) / 10; break }
        case 'resting_hr': { const v = parseNum(value); if (v !== undefined) record.restingHeartRate = Math.round(v); break }
        case 'mindful_min': { const v = parseNum(value); if (v !== undefined) record.mindfulnessMinutes = Math.round(v); break }
        case 'workout': {
          const parts = value.split(/[|｜,，]/).map((p) => p.trim()).filter(Boolean)
          const label = parts[0]
          if (label) {
            const minutes = parts[1] ? (parseDurationMin(parts[1]) ?? parseNum(parts[1]) ?? 0) : 0
            const kcal = parts[2] ? parseNum(parts[2]) : undefined
            workouts.push({ id: `sc-${group.date}-${groupIndex}-${idx}`, typeLabel: label.slice(0, 20), durationMinutes: Math.round(minutes), caloriesKcal: kcal !== undefined ? Math.round(kcal) : undefined })
          }
          break
        }
      }
    })
    if (workouts.length) record.workouts = workouts
    const hasMetric = Object.keys(record).some((k) => !['date', 'source', 'method', 'importedAt'].includes(k))
    if (hasMetric) records.push(record)
  })
  return records
}

export function mergeDailyHealthRecords(
  existing: Record<string, DailyHealthRecord>,
  incoming: DailyHealthRecord[],
): { merged: Record<string, DailyHealthRecord>; changedDays: number } {
  const merged: Record<string, DailyHealthRecord> = { ...existing }
  let changedDays = 0
  incoming.forEach((item) => {
    const prev = merged[item.date]
    if (!prev) {
      merged[item.date] = structuredClone(item)
      changedDays += 1
      return
    }
    const next: DailyHealthRecord = { ...prev }
    const patch = item as unknown as Record<string, unknown>
    Object.entries(patch).forEach(([key, value]) => {
      if (key === 'workouts' || key === 'importedAt') return
      if (value !== undefined) (next as unknown as Record<string, unknown>)[key] = value
    })
    if (item.workouts?.length || prev.workouts?.length) {
      const byKey = new Map<string, DailyHealthWorkout>()
      ;[...(prev.workouts ?? []), ...(item.workouts ?? [])].forEach((w) => {
        const key = `${w.startTime ?? w.id}-${w.typeLabel}-${w.durationMinutes}`
        byKey.set(key, w)
      })
      next.workouts = [...byKey.values()].sort((a, b) => (a.startTime ?? '').localeCompare(b.startTime ?? ''))
    }
    next.importedAt = item.importedAt || prev.importedAt
    next.method = item.method
    merged[item.date] = next
    changedDays += 1
  })
  return { merged, changedDays }
}

export function dailyRecordsForWeek(healthDaily: Record<string, DailyHealthRecord> | undefined, weekKey: string): DailyHealthRecord[] {
  if (!healthDaily) return []
  const monday = mondayFromKey(weekKey)
  const sunday = format(addDays(monday, 6), 'yyyy-MM-dd')
  return Object.values(healthDaily).filter((item) => item.date >= weekKey && item.date <= sunday).sort((a, b) => a.date.localeCompare(b.date))
}

export function buildWeekHealthSnapshot(healthDaily: Record<string, DailyHealthRecord> | undefined, weekKey: string): HealthSnapshot | null {
  const records = dailyRecordsForWeek(healthDaily, weekKey)
  if (!records.length) return null
  const nights: SleepNight[] = records.filter((r) => r.sleepMinutes !== undefined).map((r) => {
    const total = r.sleepMinutes ?? 0
    const deep = r.deepMinutes ?? Math.round(total * 0.18)
    const rem = r.remMinutes ?? Math.round(total * 0.25)
    return {
      id: `daily-${r.date}`, date: r.date, label: format(new Date(`${r.date}T12:00:00`), 'M.d'),
      totalMinutes: total, deepMinutes: deep, remMinutes: rem,
      lightMinutes: Math.max(0, total - deep - rem), awakeMinutes: 0, awakenings: r.awakeCount ?? 0,
      bedtime: r.bedtime, source: 'Apple 健康（本地导入）',
    }
  })
  const averageSleepMinutes = nights.length ? Math.round(nights.reduce((s, n) => s + n.totalMinutes, 0) / nights.length) : 0
  const steps = records.filter((r) => r.steps !== undefined).map((r) => ({ date: r.date, label: format(new Date(`${r.date}T12:00:00`), 'M.d'), value: r.steps ?? 0 }))
  const averageSteps = steps.length ? Math.round(steps.reduce((s, d) => s + d.value, 0) / steps.length) : 0
  const workouts: HealthWorkout[] = []
  let strengthSessions = 0
  const activeDaysSet = new Set(steps.filter((s) => s.value >= 8000).map((s) => s.date))
  records.forEach((r) => {
    ;(r.workouts ?? []).forEach((w, index) => {
      const isStrength = /力量|举重|哑铃|杠铃|Strength/.test(w.typeLabel)
      if (isStrength) strengthSessions += 1
      else activeDaysSet.add(r.date)
      workouts.push({ id: `${r.date}-w-${index}`, type: isStrength ? 'traditionalStrengthTraining' : 'workout', typeLabel: w.typeLabel, durationMinutes: w.durationMinutes, startDate: `${r.date}T${w.startTime ?? '12:00'}:00`, sourceName: 'Apple 健康（本地导入）', caloriesKcal: w.caloriesKcal })
    })
  })

  const syncedAt = records.reduce((latest, r) => (r.importedAt > latest ? r.importedAt : latest), records[0].importedAt)
  const earlyBedNights = nights.filter((n) => {
    if (!n.bedtime) return false
    const [h, m] = n.bedtime.split(':').map(Number)
    return h >= 18 && (h * 60 + m) <= 23 * 60 + 40
  }).length

  return {
    weekKey, syncedAt, source: 'Apple Health',
    sleepNights: nights, averageSleepMinutes,
    continuousNights: nights.filter((n) => n.awakenings <= 1).length, earlyBedNights,
    steps, averageSteps, daysOver8000: steps.filter((s) => s.value >= 8000).length,
    workouts, strengthSessions, activeDays: activeDaysSet.size,
  }
}

export function summarizeWeekHealthExtras(healthDaily: Record<string, DailyHealthRecord> | undefined, weekKey: string) {
  const records = dailyRecordsForWeek(healthDaily, weekKey)
  const avg = (values: (number | undefined)[]) => {
    const list = values.filter((v): v is number => v !== undefined)
    return list.length ? Math.round((list.reduce((s, v) => s + v, 0) / list.length) * 10) / 10 : null
  }
  const sum = (values: (number | undefined)[]) => {
    const list = values.filter((v): v is number => v !== undefined)
    return list.length ? Math.round(list.reduce((s, v) => s + v, 0)) : null
  }
  return {
    hrvAverage: avg(records.map((r) => r.hrvMs)),
    hrvDays: records.filter((r) => r.hrvMs !== undefined).length,
    restingHrAverage: avg(records.map((r) => r.restingHeartRate)),
    activeCaloriesTotal: sum(records.map((r) => r.activeCaloriesKcal)),
    activeCaloriesDays: records.filter((r) => r.activeCaloriesKcal !== undefined).length,
    exerciseMinutesTotal: sum(records.map((r) => r.exerciseMinutes)),
    mindfulnessMinutesTotal: sum(records.map((r) => r.mindfulnessMinutes)),
  }
}
