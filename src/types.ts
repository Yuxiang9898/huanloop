export type Metric = {
  id: string
  label: string
  target: number
  unit: string
  step?: number
}

export type Domain = {
  id: string
  name: string
  code: string
  description: string
  metrics: Metric[]
  prompts: {
    win: string
    reflection: string
    next: string
  }
}

export type ActionStatus = 'pending' | 'done' | 'partial' | 'missed'

export type ActionMissReason = 'no_time' | 'low_energy' | 'too_big' | 'forgot' | 'gave_up'

export type ActionItem = {
  id: string
  domainId: string
  text: string
  targetWeek: string
  status: ActionStatus
  createdAt: string
  trigger?: string
  missReason?: ActionMissReason
}

export type QuickNoteKind = 'win' | 'blocker' | 'idea'

export type QuickNote = {
  id: string
  domainId: string
  kind: QuickNoteKind
  text: string
  createdAt: string
  used?: boolean
}

export type OverallReview = {
  mood: number
  energy: number
  summary: string
  focus: string
  done: boolean
}

export type DomainReview = {
  win: string
  reflection: string
  next: string
  nextTrigger?: string
  done: boolean
  paused: boolean
  pauseReason: string
}

export type SleepNight = {
  id: string
  date: string
  label: string
  totalMinutes: number
  deepMinutes: number
  remMinutes: number
  lightMinutes: number
  awakeMinutes: number
  awakenings: number
  bedtime?: string
  source: string
}

export type HealthWorkout = {
  id: string
  type: string
  typeLabel: string
  durationMinutes: number
  startDate: string
  sourceName: string
  caloriesKcal?: number
}

export type HealthSnapshot = {
  weekKey: string
  syncedAt: string
  source: 'Apple Health' | '演示数据'
  sleepNights: SleepNight[]
  averageSleepMinutes: number
  continuousNights: number
  earlyBedNights: number
  steps: { date: string; label: string; value: number }[]
  averageSteps: number
  daysOver8000: number
  workouts: HealthWorkout[]
  strengthSessions: number
  activeDays: number
}

export type ExpenseCategory = 'food' | 'transport' | 'social' | 'health' | 'home' | 'shopping' | 'work' | 'other'

export type ExpenseItem = {
  id: string
  date: string
  amount: number
  category: ExpenseCategory
  note: string
  createdAt: string
}

export type GoalMetric = 'score' | 'actionRate' | 'sleep' | 'strength' | 'expenses' | 'workouts' | 'calories' | 'alcohol'

export type FutureGoal = {
  id: string
  title: string
  metric: GoalMetric
  target: number
  unit: string
  deadline: string
  createdAt: string
}

export type WeekEntry = {
  values: Record<string, Record<string, number>>
  reviews: Record<string, DomainReview>
  overall: OverallReview
  actions: ActionItem[]
  notes: QuickNote[]
  expenses: ExpenseItem[]
  health?: HealthSnapshot
  isDemo?: boolean
  usedCandidates?: string[]
  updatedAt?: string
}

export type DiaryEntry = {
  date: string
  content: string
  updatedAt: string
}

export type AppSettings = {
  reviewDay: number
  reviewTime: string
  expenseBudget: number
}

export type DailyHealthWorkout = {
  id: string
  typeLabel: string
  durationMinutes: number
  caloriesKcal?: number
  startTime?: string
}

export type DailyHealthRecord = {
  date: string
  source: 'Apple Health'
  method: 'export-xml' | 'shortcut' | 'native'
  importedAt: string
  sleepMinutes?: number
  deepMinutes?: number
  remMinutes?: number
  awakeCount?: number
  bedtime?: string
  steps?: number
  activeCaloriesKcal?: number
  exerciseMinutes?: number
  hrvMs?: number
  restingHeartRate?: number
  mindfulnessMinutes?: number
  workouts?: DailyHealthWorkout[]
}

export type TrashItem = {
  id: string
  kind: 'diary'
  label: string
  deletedAt: string
  diary: DiaryEntry
}

export type AppData = {
  schemaVersion: number
  domains: Domain[]
  entries: Record<string, WeekEntry>
  diary: Record<string, DiaryEntry>
  settings: AppSettings
  goals: FutureGoal[]
  isDemo: boolean
  healthDaily?: Record<string, DailyHealthRecord>
  trash?: TrashItem[]
}

export type View = 'diary' | 'week' | 'review' | 'trends' | 'health' | 'expenses' | 'framework'
