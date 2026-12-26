import { addDays, addWeeks, endOfWeek, format, getISOWeek, startOfWeek } from 'date-fns'
import type { ActionItem, ActionStatus, AppData, AppSettings, DailyHealthRecord, DiaryEntry, Domain, DomainReview, ExpenseItem, FutureGoal, OverallReview, QuickNote, WeekEntry } from '../types'

export const currentMonday = () => startOfWeek(new Date(), { weekStartsOn: 1 })
export const weekKeyFor = (date: Date) => format(date, 'yyyy-MM-dd')
export const mondayFromKey = (key: string) => new Date(`${key}T12:00:00`)
export const toLocalIsoWithOffset = (date: Date) => {
  const pad = (value: number) => String(value).padStart(2, '0')
  const offsetMinutes = -date.getTimezoneOffset()
  const sign = offsetMinutes >= 0 ? '+' : '-'
  const abs = Math.abs(offsetMinutes)
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`
}
export const moveWeek = (key: string, amount: number) => weekKeyFor(addWeeks(mondayFromKey(key), amount))
export const weekNumber = (key: string) => getISOWeek(mondayFromKey(key))
export const weekLabel = (key: string) => {
  const monday = mondayFromKey(key)
  const sunday = endOfWeek(monday, { weekStartsOn: 1 })
  return `${format(monday, 'M月d日')} — ${format(sunday, 'M月d日')}`
}
export const weekShortLabel = (key: string) => `${format(mondayFromKey(key), 'M.d')} 周`
export const defaultSettings: AppSettings = { reviewDay: 0, reviewTime: '20:00', expenseBudget: 1200 }
export const actionStatusLabel: Record<ActionStatus, string> = { pending: '待检查', done: '已完成', partial: '部分完成', missed: '未完成' }

export const defaultDomains: Domain[] = [
  {
    id: 'learning', name: '学习', code: 'LEARN', description: '把输入变成可复用的输出',
    metrics: [
      { id: 'focus', label: '有效学习', target: 3, unit: '次' },
      { id: 'output', label: '输出笔记', target: 1, unit: '篇' },
    ],
    prompts: {
      win: '本周真正理解了什么，或做出了什么输出？',
      reflection: '什么学习只是收藏和输入，没有转化为能力？',
      next: '下周只保留哪一个学习动作？',
    },
  },
  {
    id: 'fitness', name: '健身', code: 'TRAIN', description: '训练、营养与恢复一起看',
    metrics: [
      { id: 'strength', label: '力量训练', target: 3, unit: '次' },
      { id: 'protein', label: '蛋白达标', target: 5, unit: '天' },
      { id: 'movement', label: '有氧 / 8k 步', target: 3, unit: '天' },
    ],
    prompts: {
      win: '哪一个训练或饮食动作执行得最好？',
      reflection: '没完成的部分，卡在时间、状态还是安排？',
      next: '下周最小、最确定的训练动作是什么？',
    },
  },
  {
    id: 'sleep', name: '睡眠', code: 'REST', description: '不只看时长，也看睡得是否连续',
    metrics: [
      { id: 'duration', label: '平均睡眠', target: 7.5, unit: '小时', step: 0.1 },
      { id: 'winddown', label: '23:40 前就寝', target: 5, unit: '晚' },
      { id: 'continuity', label: '连续睡眠（觉醒≤1次）', target: 5, unit: '晚' },
    ],
    prompts: {
      win: '哪一天睡得最好？之前做对了什么？',
      reflection: '哪一晚睡得最碎？工作、饮食或环境有什么变化？',
      next: '下周要守住哪一个睡前边界？',
    },
  },
  {
    id: 'work', name: '工作', code: 'WORK', description: '不只完成任务，也留下方法',
    metrics: [
      { id: 'output', label: '关键产出', target: 2, unit: '项' },
      { id: 'retrospective', label: '复盘 / 方法沉淀', target: 1, unit: '份' },
    ],
    prompts: {
      win: '哪个结果最值得讲清楚，并能证明你的价值？',
      reflection: '哪件事在重复消耗你？根因是什么？',
      next: '下周最重要的一个可见产出是什么？',
    },
  },
]

export const blankOverall = (): OverallReview => ({ mood: 0, energy: 0, summary: '', focus: '', done: false })
export const blankReview = (): DomainReview => ({ win: '', reflection: '', next: '', nextTrigger: '', done: false, paused: false, pauseReason: '' })

export function blankEntry(domains: Domain[]): WeekEntry {
  const values: WeekEntry['values'] = {}
  const reviews: WeekEntry['reviews'] = {}
  domains.forEach((domain) => {
    values[domain.id] = {}
    domain.metrics.forEach((metric) => { values[domain.id][metric.id] = 0 })
    reviews[domain.id] = blankReview()
  })
  return { values, reviews, overall: blankOverall(), actions: [], notes: [], expenses: [] }
}

const demoCopy: Record<string, { win: string; reflection: string; next: string }> = {
  learning: {
    win: '把 Agent 评测的排障方法整理成了可复用清单。',
    reflection: '输入不少，真正沉淀下来的还是太少。',
    next: '周日晚输出一篇学习笔记。',
  },
  fitness: {
    win: '完成 2 次力量训练，练后蛋白补充执行稳定。',
    reflection: '外食油脂偏高，有氧安排容易让位给加班。',
    next: '完成 3 次力量训练，至少 5 天蛋白达标。',
  },
  sleep: {
    win: '平均睡眠回到 7 小时以上。',
    reflection: '总时长够，但夜间觉醒影响了恢复感。',
    next: '记录觉醒次数，22:00 后停止工作。',
  },
  work: {
    win: '把一个复杂问题讲成了可复现、可验证的结论。',
    reflection: '任务切换偏多，方法沉淀还需要固定时间。',
    next: '周五前完成一份可复用的测试复盘。',
  },
}

const demoActions: Record<string, string> = {
  learning: '输出一篇 Agent 评测学习笔记。',
  fitness: '完成 3 次力量训练，练后及时补蛋白。',
  sleep: '22:00 后停止工作，记录夜间觉醒。',
  work: '整理一份可复用的测试复盘。',
}

export function createDemoData(): AppData {
  const domains = structuredClone(defaultDomains)
  const entries: Record<string, WeekEntry> = {}
  const now = currentMonday()
  const patterns: Record<string, number[][]> = {
    learning: [[2, 1], [1, 0], [3, 1], [2, 0], [3, 1], [2, 1]],
    fitness: [[2, 4, 2], [3, 5, 3], [1, 3, 1], [2, 5, 2], [3, 4, 3], [2, 5, 2]],
    sleep: [[6.8, 2, 2], [7.1, 3, 2], [7.4, 4, 3], [6.9, 2, 1], [7.3, 4, 3], [7.2, 3, 2]],
    work: [[2, 0], [1, 1], [2, 1], [3, 0], [2, 1], [2, 0]],
  }
  const statusSets: ActionStatus[][] = [
    ['done', 'done', 'partial', 'done'], ['partial', 'done', 'done', 'missed'],
    ['done', 'partial', 'done', 'done'], ['missed', 'done', 'partial', 'done'],
    ['done', 'done', 'done', 'partial'], ['done', 'partial', 'pending', 'pending'],
  ]
  for (let offset = -5; offset <= 0; offset += 1) {
    const key = weekKeyFor(addWeeks(now, offset))
    const entry = blankEntry(domains)
    domains.forEach((domain, domainIndex) => {
      domain.metrics.forEach((metric, index) => {
        entry.values[domain.id][metric.id] = patterns[domain.id][offset + 5][index]
      })
      entry.actions.push({
        id: `${key}-${domain.id}`, domainId: domain.id, text: demoActions[domain.id], targetWeek: key,
        status: statusSets[offset + 5][domainIndex], createdAt: `${key}T08:00:00.000Z`,
      })
      if (offset === 0) entry.reviews[domain.id] = { ...demoCopy[domain.id], done: ['learning', 'fitness'].includes(domain.id), paused: false, pauseReason: '' }
      else entry.reviews[domain.id] = { ...demoCopy[domain.id], done: true, paused: false, pauseReason: '' }
    })
    if (offset < 0) {
      entry.overall = { mood: 6 + ((offset + 6) % 3), energy: 6 + ((offset + 7) % 3), summary: '有推进，也有需要继续校准的地方。', focus: demoActions.work, done: true }
    } else {
      entry.overall = { mood: 7, energy: 6, summary: '', focus: '', done: false }
      entry.notes = [
        { id: 'demo-note-1', domainId: 'fitness', kind: 'win', text: '周二练后及时补充了蛋白饮，没有再忘记。', createdAt: `${key}T11:30:00.000Z` },
        { id: 'demo-note-2', domainId: 'sleep', kind: 'blocker', text: '周四夜间醒了三次，醒来后看了手机。', createdAt: `${key}T13:00:00.000Z` },
      ]
    }
    entry.expenses = createDemoExpenses(key, offset)
    entry.isDemo = true
    entries[key] = entry
  }
  const goals = createDemoGoals(now)
  const diary = createDemoDiary(weekKeyFor(now))
  return { schemaVersion: 4, domains, entries, diary, settings: { ...defaultSettings }, goals, isDemo: true, healthDaily: {}, trash: [] }
}

export const DEMO_GOAL_IDS = ['goal-sleep-demo', 'goal-training-demo']
export const DEMO_DIARY_TEXTS = [
  '今天把轨迹超时问题重新收敛到两个变量：查询路径和索引。午餐 36.8 元，练后蛋白饮 ¥18.4。',
  '夜间醒了三次，醒来后看了手机。先记录事实，周日再判断是不是工作边界的问题。地铁与共享单车 24 元。',
]

export function createDemoGoals(now: Date): FutureGoal[] {
  return [
    { id: DEMO_GOAL_IDS[0], title: '平均睡眠达到 7.5 小时', metric: 'sleep', target: 7.5, unit: '小时', deadline: weekKeyFor(addWeeks(now, 8)), createdAt: new Date().toISOString() },
    { id: DEMO_GOAL_IDS[1], title: '每周力量训练稳定 3 次', metric: 'strength', target: 3, unit: '次', deadline: weekKeyFor(addWeeks(now, 4)), createdAt: new Date().toISOString() },
  ]
}

export function createDemoDiary(weekKey: string): Record<string, DiaryEntry> {
  const now = mondayFromKey(weekKey)
  const diaryDate = (day: number) => format(addDays(now, day), 'yyyy-MM-dd')
  return {
    [diaryDate(1)]: { date: diaryDate(1), content: DEMO_DIARY_TEXTS[0], updatedAt: `${weekKey}T10:30:00.000Z` },
    [diaryDate(3)]: { date: diaryDate(3), content: DEMO_DIARY_TEXTS[1], updatedAt: `${weekKey}T13:20:00.000Z` },
  }
}

export function createBlankAppData(domains?: Domain[]): AppData {
  return {
    schemaVersion: 4,
    domains: structuredClone(domains ?? defaultDomains),
    entries: {},
    diary: {},
    settings: { ...defaultSettings },
    goals: [],
    isDemo: false,
    healthDaily: {},
    trash: [],
  }
}



export function expenseCategoryLabel(category: ExpenseItem['category']) {
  return { food: '餐饮', transport: '交通', social: '社交', health: '健康', home: '居住', shopping: '购物', work: '工作学习', other: '其他' }[category]
}

function createDemoExpenses(key: string, offset: number): ExpenseItem[] {
  const monday = mondayFromKey(key)
  const at = (day: number) => format(addDays(monday, day), 'yyyy-MM-dd')
  const current: ExpenseItem[] = [
    { id: `${key}-e1`, date: at(0), amount: 68.5, category: 'food', note: '午餐、无糖豆浆和鸡蛋', createdAt: `${key}T09:00:00.000Z` },
    { id: `${key}-e2`, date: at(1), amount: 36.8, category: 'health', note: '品酷蛋白饮两瓶', createdAt: `${key}T10:00:00.000Z` },
    { id: `${key}-e3`, date: at(2), amount: 24, category: 'transport', note: '地铁与共享单车', createdAt: `${key}T11:00:00.000Z` },
    { id: `${key}-e4`, date: at(3), amount: 96, category: 'food', note: '公司附近晚餐与加餐', createdAt: `${key}T12:00:00.000Z` },
    { id: `${key}-e5`, date: at(4), amount: 42.5, category: 'health', note: '吾岛希腊酸奶', createdAt: `${key}T13:00:00.000Z` },
  ]
  if (offset === 0) return current
  return [
    { id: `${key}-e1`, date: at(1), amount: 78 + Math.abs(offset) * 4, category: 'food', note: '工作餐与加餐', createdAt: `${key}T09:00:00.000Z` },
    { id: `${key}-e2`, date: at(3), amount: 55 + Math.abs(offset) * 3, category: offset % 2 ? 'transport' : 'health', note: offset % 2 ? '通勤与打车' : '蛋白与补剂', createdAt: `${key}T10:00:00.000Z` },
  ]
}

export function ensureEntry(entry: WeekEntry | undefined, domains: Domain[]): WeekEntry {
  const base = blankEntry(domains)
  if (!entry) return base
  domains.forEach((domain) => {
    base.values[domain.id] = { ...base.values[domain.id], ...entry.values?.[domain.id] }
    base.reviews[domain.id] = { ...baseReview(entry.reviews?.[domain.id]) }
  })
  return {
    ...base,
    overall: { ...blankOverall(), ...entry.overall },
    actions: Array.isArray(entry.actions) ? entry.actions.map((action) => ({ ...action })) : [],
    notes: Array.isArray(entry.notes) ? entry.notes.map((note) => ({ ...note })) : [],
    expenses: Array.isArray(entry.expenses) ? entry.expenses.map((expense) => ({ ...expense })) : [],
    health: entry.health ? structuredClone(entry.health) : undefined,
    isDemo: Boolean(entry.isDemo),
    usedCandidates: Array.isArray(entry.usedCandidates) ? [...entry.usedCandidates] : [],
    updatedAt: entry.updatedAt,
  }
}

function baseReview(review?: DomainReview): DomainReview {
  return review ? { ...blankReview(), ...review } : blankReview()
}

export function domainScore(domain: Domain, entry: WeekEntry): number {
  if (!domain.metrics.length) return 0
  const total = domain.metrics.reduce((sum, metric) => {
    const actual = entry.values[domain.id]?.[metric.id] ?? 0
    return sum + Math.min(actual / Math.max(metric.target, 0.01), 1)
  }, 0)
  return Math.round((total / domain.metrics.length) * 100)
}

export function overallScore(domains: Domain[], entry: WeekEntry): number {
  const activeDomains = domains.filter((domain) => !entry.reviews[domain.id]?.paused)
  if (!activeDomains.length) return 0
  return Math.round(activeDomains.reduce((sum, domain) => sum + domainScore(domain, entry), 0) / activeDomains.length)
}

export function reviewProgress(domains: Domain[], entry: WeekEntry): number {
  const total = domains.length + 1
  const done = domains.filter((domain) => entry.reviews[domain.id]?.done).length + (entry.overall.done ? 1 : 0)
  return Math.round((done / total) * 100)
}

export function actionStats(entry: WeekEntry) {
  const total = entry.actions.length
  const done = entry.actions.filter((action) => action.status === 'done').length
  const partial = entry.actions.filter((action) => action.status === 'partial').length
  const pending = entry.actions.filter((action) => action.status === 'pending').length
  const rate = total ? Math.round(((done + partial * 0.5) / total) * 100) : 0
  return { total, done, partial, pending, rate }
}

export function metricText(value: number) {
  return Number.isInteger(value) ? String(value) : value.toFixed(1)
}

export function createMarkdown(data: AppData, key: string): string {
  const entry = ensureEntry(data.entries[key], data.domains)
  const monday = mondayFromKey(key)
  const stats = actionStats(entry)
  const lines = [
    `# 回环周检 · ${format(monday, 'yyyy')} 年第 ${weekNumber(key)} 周`,
    '',
    `> ${weekLabel(key)}｜目标推进 ${overallScore(data.domains, entry)}%｜行动兑现 ${stats.rate}%`,
    '',
    '## 本周行动兑现', '',
  ]
  if (!entry.actions.length) lines.push('本周没有结转行动。', '')
  entry.actions.forEach((action) => {
    const domain = data.domains.find((item) => item.id === action.domainId)
    lines.push(`- [${action.status === 'done' ? 'x' : ' '}] ${domain?.name ?? '其他'}｜${action.text}｜${actionStatusLabel[action.status]}`)
  })
  lines.push('', '## 整体状态', '')
  lines.push(`- 情绪：${entry.overall.mood || '未填写'} / 10`, `- 精力：${entry.overall.energy || '未填写'} / 10`, `- 一句话总结：${entry.overall.summary || '未填写'}`, `- 下周唯一重点：${entry.overall.focus || '未填写'}`, '')
  data.domains.forEach((domain) => {
    const review = entry.reviews[domain.id]
    lines.push(`## ${domain.name}｜${review.paused ? '主动暂停' : `${domainScore(domain, entry)}%`}`, '')
    if (review.paused) lines.push(`> 暂停原因：${review.pauseReason || '未填写'}`, '')
    domain.metrics.forEach((metric) => {
      lines.push(`- ${metric.label}：${metricText(entry.values[domain.id]?.[metric.id] ?? 0)} / ${metric.target} ${metric.unit}`)
    })
    lines.push('', '### 成就', review.win || '未填写', '', '### 反思', review.reflection || '未填写', '', '### 下周一个动作', review.next || '未填写', '')
  })
  if (entry.health) {
    const health = entry.health
    lines.push('## 苹果健康同步', '')
    lines.push(`> 来源：${health.source}｜同步时间：${health.syncedAt}`, '')
    lines.push(`- 有效睡眠记录：${health.sleepNights.length} 晚`, `- 平均睡眠：${(health.averageSleepMinutes / 60).toFixed(1)} 小时`, `- 连续睡眠（觉醒≤1次）：${health.continuousNights} 晚`, `- 23:40 前就寝：${health.earlyBedNights} 晚`, `- 力量训练：${health.strengthSessions} 次`, `- 有氧或日行 8000 步：${health.activeDays} 天`, `- 日均步数：${health.averageSteps} 步`, '')
    health.sleepNights.forEach((night) => lines.push(`  - ${night.date}：${(night.totalMinutes / 60).toFixed(1)} 小时，觉醒 ${night.awakenings} 次，来源 ${night.source}`))
    lines.push('')
  }
  const sunday = addDays(monday, 6)
  const diaryEntries = Object.values(data.diary ?? {})
    .filter((item) => item.date >= key && item.date <= format(sunday, 'yyyy-MM-dd'))
    .sort((a, b) => a.date.localeCompare(b.date))
  lines.push('## 本周日记', '')
  if (!diaryEntries.length) lines.push('无记录。', '')
  diaryEntries.forEach((item) => {
    lines.push(`### ${item.date}`, '', item.content.trim() || '无内容。', '')
  })
  const expenseTotal = entry.expenses.reduce((sum, expense) => sum + expense.amount, 0)
  lines.push('## 本周消费', '')
  lines.push(`- 总消费：¥${expenseTotal.toFixed(2)}`, `- 周预算：¥${data.settings.expenseBudget.toFixed(2)}`, '')
  entry.expenses.forEach((expense) => lines.push(`- ${expense.date}｜${expenseCategoryLabel(expense.category)}｜¥${expense.amount.toFixed(2)}｜${expense.note}`))
  if (!entry.expenses.length) lines.push('无记录。')
  lines.push('')
  const notes = entry.notes.filter((note) => !note.used)
  lines.push('## 本周速记', '')
  if (!notes.length) lines.push('无。', '')
  notes.forEach((note) => {
    const domain = data.domains.find((item) => item.id === note.domainId)
    const kind = { win: '成就', blocker: '卡点', idea: '想法' }[note.kind]
    lines.push(`- ${domain?.name ?? '其他'}｜${kind}｜${note.text}`)
  })
  lines.push('', '---', '由回环生成，可继续放入 Obsidian 做周总结。')
  return lines.join('\n')
}

export function createKimiPrompt(data: AppData, key: string): string {
  return [
    '你是我的个人周总结助手。请只依据下面的记录分析，不要把缺失数据当成问题，也不要空泛鼓励。',
    '',
    '请按这个顺序输出：',
    '1. 先检查本周行动的兑现情况，区分完成、部分完成和未完成，不把所有未完成都归因于执行力。',
    `2. 找出${data.domains.map((domain) => domain.name).join('、')}之间值得关注的关联，区分记录中的事实与你的推测。`,
    '3. 每个领域最多给一个调整建议；如果运行良好，就明确建议维持，不要为了建议而建议。',
    '4. 检查情绪、精力与行动安排是否互相影响，并指出下周最应该守住的一个重点。',
    '5. 输出一份可直接保存到 Obsidian 的周总结，以及 1—3 条 brain/proposed/ 更新提案；每条提案都要说明依据。',
    '6. 最后问我两个真正能补全信息的问题，不要一次给一堆问题。',
    '',
    '以下是本周原始记录：',
    '',
    createMarkdown(data, key),
  ].join('\n')
}

export function createCalendar(settings: AppSettings): string {
  const now = new Date()
  let delta = (settings.reviewDay - now.getDay() + 7) % 7
  const [hour, minute] = settings.reviewTime.split(':').map(Number)
  if (delta === 0 && (now.getHours() > hour || (now.getHours() === hour && now.getMinutes() >= minute))) delta = 7
  const next = addDays(now, delta)
  const start = new Date(next)
  start.setHours(hour, minute, 0, 0)
  const end = new Date(start.getTime() + 30 * 60 * 1000)
  const time = `${String(hour).padStart(2, '0')}${String(minute).padStart(2, '0')}00`
  const days = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA']
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Huanloop//Weekly Review//ZH-CN', 'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT', `UID:huanloop-weekly-${settings.reviewDay}-${time}@local`, `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')}`,
    `DTSTART:${format(start, "yyyyMMdd'T'HHmmss")}`, `DTEND:${format(end, "yyyyMMdd'T'HHmmss")}`, `RRULE:FREQ=WEEKLY;BYDAY=${days[settings.reviewDay]}`,
    'SUMMARY:回环 · 每周复盘', 'DESCRIPTION:用15分钟检查行动兑现、领域进度、成就与反思，并确定下周唯一重点。',
    'BEGIN:VALARM', 'TRIGGER:-PT10M', 'ACTION:DISPLAY', 'DESCRIPTION:该做本周周检了', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR',
  ].join('\r\n')
}

export function normalizeAppData(value: unknown): AppData | null {
  if (!value || typeof value !== 'object') return null
  const candidate = value as Partial<AppData>
  if (!Array.isArray(candidate.domains) || !candidate.domains.length || !candidate.entries || typeof candidate.entries !== 'object') return null
  const validDomains = candidate.domains.every((domain) => domain && typeof domain.id === 'string' && typeof domain.name === 'string' && Array.isArray(domain.metrics))
  if (!validDomains) return null
  const safeEntries: Record<string, WeekEntry> = {}
  Object.entries(candidate.entries).forEach(([key, value]) => {
    if (value && typeof value === 'object') safeEntries[key] = ensureEntry(value, candidate.domains as Domain[])
  })
  const safeDiary: Record<string, DiaryEntry> = {}
  if (candidate.diary && typeof candidate.diary === 'object') {
    Object.entries(candidate.diary).forEach(([key, value]) => {
      if (value && typeof value.content === 'string') safeDiary[key] = { date: value.date || key, content: value.content, updatedAt: value.updatedAt || new Date().toISOString() }
    })
  }
  const safeHealthDaily: Record<string, DailyHealthRecord> = {}
  if (candidate.healthDaily && typeof candidate.healthDaily === 'object') {
    Object.entries(candidate.healthDaily).forEach(([key, value]) => {
      if (value && typeof value === 'object' && typeof value.date === 'string' && value.source === 'Apple Health') safeHealthDaily[key] = value
    })
  }
  return {
    schemaVersion: 4,
    domains: candidate.domains,
    entries: safeEntries,
    diary: safeDiary,
    settings: { ...defaultSettings, ...candidate.settings },
    goals: Array.isArray(candidate.goals) ? candidate.goals : [],
    isDemo: Boolean(candidate.isDemo),
    healthDaily: safeHealthDaily,
    trash: Array.isArray(candidate.trash) ? candidate.trash.filter((item) => item && item.kind === 'diary' && item.diary) : [],
  }
}

export type { ActionItem, QuickNote }
