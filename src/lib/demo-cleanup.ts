import type { AppData, WeekEntry } from '../types'
import { createDemoData, DEMO_DIARY_TEXTS, DEMO_GOAL_IDS } from './week'

let signatureCache: { texts: Set<string>; notes: Set<string> } | null = null

function getDemoSignatures() {
  if (signatureCache) return signatureCache
  const demo = createDemoData()
  const texts = new Set<string>()
  const notes = new Set<string>()
  Object.values(demo.entries).forEach((entry) => {
    Object.values(entry.reviews).forEach((review) => {
      if (review.win) texts.add(review.win)
      if (review.reflection) texts.add(review.reflection)
      if (review.next) texts.add(review.next)
    })
    entry.actions.forEach((action) => texts.add(action.text))
    entry.expenses.forEach((expense) => notes.add(expense.note))
  })
  signatureCache = { texts, notes }
  return signatureCache
}

function demoScore(entry: WeekEntry) {
  const { texts, notes } = getDemoSignatures()
  let reviewHits = 0
  Object.values(entry.reviews ?? {}).forEach((review) => {
    if (review.win && texts.has(review.win.trim())) reviewHits += 1
    if (review.reflection && texts.has(review.reflection.trim())) reviewHits += 1
  })
  let actionHits = 0
  ;(entry.actions ?? []).forEach((action) => { if (texts.has(action.text.trim())) actionHits += 1 })
  let expenseHits = 0
  ;(entry.expenses ?? []).forEach((expense) => { if (notes.has(expense.note.trim())) expenseHits += 1 })
  return { reviewHits, actionHits, expenseHits }
}

function isCertainDemoEntry(entry: WeekEntry, appIsDemo: boolean) {
  if (entry.isDemo) return true
  if (!appIsDemo) return false
  const score = demoScore(entry)
  return score.reviewHits >= 4 || (score.reviewHits >= 2 && score.actionHits >= 3)
}

export function findUncertainDemoWeeks(data: AppData): string[] {
  const result: string[] = []
  Object.entries(data.entries).forEach(([key, entry]) => {
    if (isCertainDemoEntry(entry, data.isDemo)) return
    const { reviewHits, actionHits, expenseHits } = demoScore(entry)
    if (reviewHits >= 2 || actionHits >= 3 || expenseHits >= 2) result.push(key)
  })
  return result.sort()
}

export type DemoCleanupResult = {
  data: AppData
  removedWeeks: number
  removedDiaryCount: number
  removedGoalCount: number
}

export function clearDemoData(data: AppData, extraWeekKeys: string[] = []): DemoCleanupResult {
  const extraSet = new Set(extraWeekKeys)
  const entries: AppData['entries'] = {}
  let removedWeeks = 0
  Object.entries(data.entries).forEach(([key, entry]) => {
    if (isCertainDemoEntry(entry, data.isDemo) || extraSet.has(key)) removedWeeks += 1
    else entries[key] = entry
  })

  const diary: AppData['diary'] = {}
  let removedDiaryCount = 0
  Object.entries(data.diary).forEach(([date, entry]) => {
    const isVerbatimDemo = DEMO_DIARY_TEXTS.some((text) => text.trim() === entry.content.trim())
    if (isVerbatimDemo) removedDiaryCount += 1
    else diary[date] = entry
  })

  const goals = data.goals.filter((goal) => !DEMO_GOAL_IDS.includes(goal.id))
  const removedGoalCount = data.goals.length - goals.length

  return {
    data: { ...data, entries, diary, goals, isDemo: false },
    removedWeeks,
    removedDiaryCount,
    removedGoalCount,
  }
}

export function migrateLegacyDemoData(data: AppData) {
  const first = clearDemoData(data)
  const uncertainWeeks = findUncertainDemoWeeks(first.data)
  const changed = first.removedWeeks > 0 || first.removedDiaryCount > 0 || first.removedGoalCount > 0 || data.isDemo !== first.data.isDemo
  return { ...first, changed, uncertainWeeks }
}
