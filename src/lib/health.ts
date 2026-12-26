import { Capacitor } from '@capacitor/core'
import { Health } from '@capgo/capacitor-health'
import { mondayFromKey, toLocalIsoWithOffset } from './week'
import { buildHealthSnapshot } from './health-processing'
import type { HealthSnapshot } from '../types'

export { buildHealthSnapshot, createDemoHealth } from './health-processing'

export function isNativeHealthAvailable() {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'ios'
}

export async function syncAppleHealth(weekKey: string): Promise<HealthSnapshot> {
  if (!isNativeHealthAvailable()) throw new Error('当前环境不能直接读取苹果健康，请在 iOS 原生版中打开。')
  const availability = await Health.isAvailable()
  if (!availability.available) throw new Error(availability.reason || '这台设备不支持 HealthKit。')
  await Health.requestAuthorization({ read: ['sleep', 'steps', 'workouts'], write: [] })
  const monday = mondayFromKey(weekKey)
  const localStart = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate(), 0, 0, 0, 0)
  const localEnd = new Date(localStart)
  localEnd.setDate(localEnd.getDate() + 7)
  const startDate = toLocalIsoWithOffset(localStart)
  const endDate = toLocalIsoWithOffset(localEnd)
  const [sleepResult, stepsResult, workoutResult] = await Promise.all([
    Health.readSamples({ dataType: 'sleep', startDate, endDate, limit: 1000, ascending: true }),
    Health.queryAggregated({ dataType: 'steps', startDate, endDate, bucket: 'day', aggregation: 'sum' }),
    Health.queryWorkouts({ startDate, endDate, limit: 100, ascending: true }),
  ])
  return buildHealthSnapshot(weekKey, sleepResult.samples, stepsResult.samples, workoutResult.workouts, new Date().toISOString())
}
