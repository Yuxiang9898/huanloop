import type { HealthSample, Workout } from '@capgo/capacitor-health'
import { addDays, format } from 'date-fns'
import { mondayFromKey } from './week'
import type { HealthSnapshot, HealthWorkout, SleepNight } from '../types'

const strengthTypes = new Set(['functionalStrengthTraining', 'traditionalStrengthTraining', 'strengthTraining', 'weightlifting'])
const workoutLabels: Record<string, string> = {
  functionalStrengthTraining: '功能性力量', traditionalStrengthTraining: '力量训练', strengthTraining: '力量训练', weightlifting: '举重',
  running: '跑步', walking: '步行', cycling: '骑行', hiking: '徒步', swimming: '游泳', yoga: '瑜伽', pilates: '普拉提',
  highIntensityIntervalTraining: 'HIIT', crossTraining: '综合训练', elliptical: '椭圆机', rowing: '划船', other: '其他训练',
}

type SleepSegment = { state: string; startDate: string; endDate: string; minutes: number; source: string }
type AggregateSample = { startDate: string; value: number }

export function buildHealthSnapshot(weekKey: string, samples: HealthSample[], stepSamples: AggregateSample[], workouts: Workout[], syncedAt: string): HealthSnapshot {
  const segments = flattenSleep(samples)
  const grouped = new Map<string, Map<string, SleepSegment[]>>()
  segments.forEach((segment) => {
    const night = nightKey(segment.startDate)
    if (!grouped.has(night)) grouped.set(night, new Map())
    const sources = grouped.get(night)!
    if (!sources.has(segment.source)) sources.set(segment.source, [])
    sources.get(segment.source)!.push(segment)
  })
  const sleepNights: SleepNight[] = [...grouped.entries()].map(([date, sources]) => {
    const candidates = [...sources.entries()].map(([source, items]) => summarizeNight(date, source, items))
    return candidates.sort((a, b) => b.totalMinutes - a.totalMinutes)[0]
  }).filter((night) => night.totalMinutes >= 120).sort((a, b) => a.date.localeCompare(b.date))
  const averageSleepMinutes = sleepNights.length ? Math.round(sleepNights.reduce((sum, night) => sum + night.totalMinutes, 0) / sleepNights.length) : 0
  const stepMap = new Map<string, number>()
  stepSamples.forEach((sample) => {
    const date = format(new Date(sample.startDate), 'yyyy-MM-dd')
    stepMap.set(date, (stepMap.get(date) ?? 0) + Math.round(sample.value))
  })
  const steps = [...stepMap.entries()].map(([date, value]) => ({ date, label: format(new Date(`${date}T12:00:00`), 'M.d'), value })).sort((a, b) => a.date.localeCompare(b.date))
  const healthWorkouts: HealthWorkout[] = workouts.map((workout, index) => ({
    id: workout.platformId || `${workout.startDate}-${index}`,
    type: workout.workoutType,
    typeLabel: workoutLabels[workout.workoutType] ?? '其他训练',
    durationMinutes: Math.round(workout.duration / 60),
    startDate: workout.startDate,
    sourceName: workout.sourceName || 'Apple Health',
    caloriesKcal: workout.totalEnergyBurned && Number.isFinite(workout.totalEnergyBurned) && workout.totalEnergyBurned > 0 ? Math.round(workout.totalEnergyBurned) : undefined,
  })).sort((a, b) => a.startDate.localeCompare(b.startDate))
  const strengthSessions = healthWorkouts.filter((workout) => strengthTypes.has(workout.type)).length
  const activeDaySet = new Set(steps.filter((day) => day.value >= 8000).map((day) => day.date))
  healthWorkouts.filter((workout) => !strengthTypes.has(workout.type)).forEach((workout) => activeDaySet.add(format(new Date(workout.startDate), 'yyyy-MM-dd')))
  return {
    weekKey, syncedAt, source: 'Apple Health', sleepNights, averageSleepMinutes,
    continuousNights: sleepNights.filter((night) => night.awakenings <= 1).length,
    earlyBedNights: sleepNights.filter((night) => isEarlyBedtime(night.bedtime)).length,
    steps, averageSteps: steps.length ? Math.round(steps.reduce((sum, day) => sum + day.value, 0) / steps.length) : 0,
    daysOver8000: steps.filter((day) => day.value >= 8000).length,
    workouts: healthWorkouts, strengthSessions, activeDays: activeDaySet.size,
  }
}

function flattenSleep(samples: HealthSample[]): SleepSegment[] {
  return samples.flatMap((sample) => {
    const source = sample.sourceName || 'Apple Health'
    if (sample.stages?.length) {
      return sample.stages.map((stage) => ({
        state: stage.stage, startDate: stage.startDate, endDate: stage.endDate,
        minutes: stage.durationMinutes || minutesBetween(stage.startDate, stage.endDate), source,
      }))
    }
    return [{ state: sample.sleepState || 'asleep', startDate: sample.startDate, endDate: sample.endDate, minutes: sample.value || minutesBetween(sample.startDate, sample.endDate), source }]
  })
}

function summarizeNight(date: string, source: string, segments: SleepSegment[]): SleepNight {
  const minutes = (state: string) => Math.round(segments.filter((segment) => segment.state === state).reduce((sum, segment) => sum + segment.minutes, 0))
  const deepMinutes = minutes('deep')
  const remMinutes = minutes('rem')
  const lightMinutes = minutes('light') + minutes('asleep')
  const awakeMinutes = minutes('awake')
  const sorted = [...segments].sort((a, b) => a.startDate.localeCompare(b.startDate))
  return {
    id: `${date}-${source}`, date, label: format(new Date(`${date}T12:00:00`), 'M.d'),
    totalMinutes: deepMinutes + remMinutes + lightMinutes, deepMinutes, remMinutes, lightMinutes, awakeMinutes,
    awakenings: segments.filter((segment) => segment.state === 'awake').length,
    bedtime: sorted[0]?.startDate, source,
  }
}

function nightKey(dateString: string) {
  const date = new Date(dateString)
  return format(date.getHours() >= 18 ? addDays(date, 1) : date, 'yyyy-MM-dd')
}

function isEarlyBedtime(bedtime?: string) {
  if (!bedtime) return false
  const date = new Date(bedtime)
  const minutes = date.getHours() * 60 + date.getMinutes()
  return minutes >= 18 * 60 && minutes <= 23 * 60 + 40
}

function minutesBetween(start: string, end: string) {
  return Math.max(0, (new Date(end).getTime() - new Date(start).getTime()) / 60000)
}

export function createDemoHealth(weekKey: string): HealthSnapshot {
  const monday = mondayFromKey(weekKey)
  const durations = [432, 408, 456, 426, 444, 414]
  const awakenings = [1, 2, 0, 1, 3, 1]
  const sleepNights = durations.map((totalMinutes, index) => {
    const date = format(addDays(monday, index + 1), 'yyyy-MM-dd')
    const deepMinutes = Math.round(totalMinutes * 0.16)
    const remMinutes = Math.round(totalMinutes * 0.27)
    return { id: `demo-${date}`, date, label: format(addDays(monday, index + 1), 'M.d'), totalMinutes, deepMinutes, remMinutes, lightMinutes: totalMinutes - deepMinutes - remMinutes, awakeMinutes: awakenings[index] * 8, awakenings: awakenings[index], bedtime: `${format(addDays(monday, index), 'yyyy-MM-dd')}T23:${index % 2 ? '35' : '10'}:00`, source: '演示数据' }
  })
  const values = [8230, 6500, 10240, 7800, 9100, 11200, 5400]
  const steps = values.map((value, index) => ({ date: format(addDays(monday, index), 'yyyy-MM-dd'), label: format(addDays(monday, index), 'M.d'), value }))
  const workouts: HealthWorkout[] = [
    { id: 'demo-w1', type: 'functionalStrengthTraining', typeLabel: '功能性力量', durationMinutes: 52, startDate: `${format(addDays(monday, 1), 'yyyy-MM-dd')}T18:30:00`, sourceName: '演示数据' },
    { id: 'demo-w2', type: 'running', typeLabel: '跑步', durationMinutes: 32, startDate: `${format(addDays(monday, 3), 'yyyy-MM-dd')}T19:10:00`, sourceName: '演示数据' },
    { id: 'demo-w3', type: 'traditionalStrengthTraining', typeLabel: '力量训练', durationMinutes: 58, startDate: `${format(addDays(monday, 4), 'yyyy-MM-dd')}T18:20:00`, sourceName: '演示数据' },
  ]
  return { weekKey, syncedAt: new Date().toISOString(), source: '演示数据', sleepNights, averageSleepMinutes: Math.round(durations.reduce((a, b) => a + b, 0) / durations.length), continuousNights: sleepNights.filter((night) => night.awakenings <= 1).length, earlyBedNights: 4, steps, averageSteps: Math.round(values.reduce((a, b) => a + b, 0) / values.length), daysOver8000: values.filter((value) => value >= 8000).length, workouts, strengthSessions: 2, activeDays: 5 }
}
