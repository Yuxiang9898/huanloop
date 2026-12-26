import type { DailyHealthRecord, DiaryEntry, HealthSnapshot } from '../types'
import { diaryEntriesForWeek } from './diary'
import { dailyRecordsForWeek } from './health-import'

export type LifestyleSource = '日记识别' | 'Apple Health' | '未记录'
export type LifestyleKey = 'alcohol' | 'workout' | 'calories'

export type LifestyleValue = {
  value: number | null
  source: LifestyleSource
}

export type LifestyleWeekSummary = {
  alcohol: LifestyleValue
  workout: LifestyleValue
  calories: LifestyleValue
}

export const lifestyleMeta: Record<LifestyleKey, { label: string; unit: string }> = {
  alcohol: { label: '饮酒记录', unit: '次' },
  workout: { label: '训练次数', unit: '次' },
  calories: { label: '热量消耗', unit: '千卡' },
}

const alcoholKeyword = /喝酒|喝了|啤酒|白酒|红酒|葡萄酒|洋酒|威士忌|鸡尾酒|清酒|精酿|应酬|酒局|酒吧|小酌|饮酒/i
const workoutKeyword = /健身房|健身|力量训练|练腿|练背|练胸|练肩|练手臂|撸铁|卧推|深蹲|硬拉|跑步|有氧|游泳|团课|体能训练/
const caloriePattern = /(\d{2,5}(?:\.\d{1,2})?)\s*(千\s*卡|大卡|kcal|卡)/gi

function isNegatedBefore(clause: string, matchIndex: number) {
  const prefix = clause.slice(Math.max(0, matchIndex - 8), matchIndex)
  return /(?:没有?|未|不曾|忍住)\s*(?:去|练|做|喝|参加)?\s*$/.test(prefix)
}

export type DiaryDayLifestyle = {
  alcoholCount: number
  alcoholEvidence: boolean
  workoutCount: number
  workoutEvidence: boolean
  calories: number
  calorieEvidence: boolean
}

export function extractDayLifestyle(content: string): DiaryDayLifestyle {
  const result: DiaryDayLifestyle = {
    alcoholCount: 0,
    alcoholEvidence: false,
    workoutCount: 0,
    workoutEvidence: false,
    calories: 0,
    calorieEvidence: false,
  }

  const clauses = content.split(/[\n。！？!?；;，,、]+/).map((item) => item.trim()).filter(Boolean)
  clauses.forEach((clause) => {
    const cleaned = clause.replace(/酒店/g, '')
    const alcoholMatch = alcoholKeyword.exec(cleaned)
    const hasAlcoholBar = /(?:^|[^a-z])bar(?:$|[^a-z])/i.test(cleaned)
    const hasAlcoholJu = /局/.test(cleaned) && /酒|喝/.test(cleaned)
    if (alcoholMatch || hasAlcoholBar || hasAlcoholJu) {
      result.alcoholEvidence = true
      const index = alcoholMatch ? alcoholMatch.index : cleaned.search(hasAlcoholBar ? /bar/i : /局/)
      if (!isNegatedBefore(cleaned, index) && !/(滴酒未沾|没喝成|未喝|没喝)/.test(cleaned)) {
        result.alcoholCount += 1
      }
    } else if (/没喝|滴酒未沾|戒酒/.test(cleaned)) {
      result.alcoholEvidence = true
    }

    const workoutMatch = workoutKeyword.exec(cleaned)
    if (workoutMatch) {
      result.workoutEvidence = true
      if (!isNegatedBefore(cleaned, workoutMatch.index) && !/没去成|没去上|取消训练/.test(cleaned)) {
        result.workoutCount += 1
      }
    }

    caloriePattern.lastIndex = 0
    let match: RegExpExecArray | null
    let clauseCalories = 0
    while ((match = caloriePattern.exec(cleaned)) !== null) {
      const amount = Number(match[1])
      const before = cleaned.slice(Math.max(0, match.index - 8), match.index)
      if (amount > 0 && amount <= 5000 && !/(?:摄入|吃了?|食用|吸收)\s*$/.test(before) && !isNegatedBefore(cleaned, match.index)) {
        clauseCalories += amount
      }
    }
    if (clauseCalories > 0) {
      result.calories += clauseCalories
      result.calorieEvidence = true
    }
  })

  return result
}

export function summarizeLifestyleWeek(
  diary: Record<string, DiaryEntry>,
  weekKey: string,
  health?: HealthSnapshot,
  healthDaily?: Record<string, DailyHealthRecord>,
): LifestyleWeekSummary {
  const entries = diaryEntriesForWeek(diary, weekKey)
  let alcoholCount = 0
  let alcoholEvidence = false
  let workoutCount = 0
  let workoutEvidence = false
  let calories = 0
  let calorieEvidence = false

  entries.forEach((entry) => {
    const day = extractDayLifestyle(entry.content)
    alcoholCount += day.alcoholCount
    workoutCount += day.workoutCount
    calories += day.calories
    alcoholEvidence = alcoholEvidence || day.alcoholEvidence
    workoutEvidence = workoutEvidence || day.workoutEvidence
    calorieEvidence = calorieEvidence || day.calorieEvidence
  })

  const appleHealth = health?.source === 'Apple Health' ? health : undefined
  const dailyWorkouts = dailyRecordsForWeek(healthDaily, weekKey).flatMap((record) => record.workouts ?? [])
  const dailyCalories = dailyWorkouts.reduce((sum, workout) => sum + (workout.caloriesKcal ?? 0), 0)
  const healthCalories = appleHealth
    ? appleHealth.workouts.reduce((sum, workout) => sum + (workout.caloriesKcal ?? 0), 0)
    : 0

  return {
    alcohol: alcoholEvidence
      ? { value: alcoholCount, source: '日记识别' }
      : { value: null, source: '未记录' },
    workout: workoutEvidence
      ? { value: workoutCount, source: '日记识别' }
      : dailyWorkouts.length
        ? { value: dailyWorkouts.length, source: 'Apple Health' }
        : appleHealth && appleHealth.workouts.length
          ? { value: appleHealth.workouts.length, source: 'Apple Health' }
          : { value: null, source: '未记录' },
    calories: calorieEvidence
      ? { value: Math.round(calories), source: '日记识别' }
      : dailyCalories > 0
        ? { value: Math.round(dailyCalories), source: 'Apple Health' }
        : appleHealth && healthCalories > 0
          ? { value: Math.round(healthCalories), source: 'Apple Health' }
          : { value: null, source: '未记录' },
  }
}

export function lifestyleValueLabel(item: LifestyleValue, unit?: string) {
  if (item.value === null) return '未记录'
  const unitText = unit ?? ''
  return `${item.value}${unitText ? ` ${unitText}` : ''}`
}
