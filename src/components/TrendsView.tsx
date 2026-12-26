import { useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowRight, Award, CalendarCheck, ChartNoAxesCombined, HeartPulse, Plus, Target, Trash2 } from 'lucide-react'
import { addDays, differenceInCalendarDays, format } from 'date-fns'
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis, Area, AreaChart } from 'recharts'
import type { AppData, FutureGoal, GoalMetric, WeekEntry } from '../types'
import { actionStats, currentMonday, domainScore, ensureEntry, moveWeek, overallScore, weekKeyFor, weekLabel, weekShortLabel } from '../lib/week'
import { lifestyleMeta, summarizeLifestyleWeek } from '../lib/lifestyle'
import type { LifestyleKey, LifestyleValue } from '../lib/lifestyle'
import { forestPalette } from '../lib/palette'
import { InsightsPanel } from './InsightsPanel'

type Props = { data: AppData; onOpenWeek: (key: string) => void; onSaveGoal: (goal: FutureGoal, isNew: boolean) => void; onDeleteGoal: (id: string) => void }

const metricMeta: Record<GoalMetric, { label: string; unit: string; limit?: boolean }> = {
  score: { label: '目标推进', unit: '%' },
  actionRate: { label: '行动兑现', unit: '%' },
  sleep: { label: '平均睡眠', unit: '小时' },
  strength: { label: '力量训练', unit: '次' },
  expenses: { label: '周消费上限', unit: '元', limit: true },
  workouts: { label: '每周训练次数目标', unit: '次' },
  calories: { label: '每周热量消耗目标', unit: '千卡' },
  alcohol: { label: '每周饮酒次数上限', unit: '次', limit: true },
}

const lifestyleKeys: LifestyleKey[] = ['workout', 'alcohol', 'calories']
const lifestyleColors: Record<LifestyleKey, string> = {
  workout: forestPalette.pine,
  alcohol: forestPalette.amber,
  calories: forestPalette.fern,
}

type ComparisonItem = {
  label: string
  current: number | string
  baseline: number | string
  delta: number | null
  unit: string
  baselineLabel: string
  inverse: boolean
  source?: string
}

export function TrendsView({ data, onOpenWeek, onSaveGoal, onDeleteGoal }: Props) {
  const [domainId, setDomainId] = useState('all')
  const [range, setRange] = useState(8)
  const [baselineMode, setBaselineMode] = useState<'last' | 'average'>('average')
  const [lifestyleChartKey, setLifestyleChartKey] = useState<LifestyleKey>('workout')
  const [goalForm, setGoalForm] = useState({ title: '', metric: 'sleep' as GoalMetric, target: 7.5, deadline: format(addDays(new Date(), 28), 'yyyy-MM-dd') })
  const currentKey = weekKeyFor(currentMonday())
  const allKeys = useMemo(() => Object.keys(data.entries).filter((key) => key <= currentKey).sort(), [data.entries, currentKey])
  const keys = allKeys.slice(-range)
  const latestKey = keys[keys.length - 1]
  const latest = latestKey ? ensureEntry(data.entries[latestKey], data.domains) : null

  const lifestyleByWeek: Record<string, ReturnType<typeof summarizeLifestyleWeek>> = {}
  keys.forEach((key) => {
    lifestyleByWeek[key] = summarizeLifestyleWeek(data.diary, key, data.entries[key]?.health, data.healthDaily)
  })
  const currentLifestyle = summarizeLifestyleWeek(data.diary, currentKey, data.entries[currentKey]?.health, data.healthDaily)

  const lifestyleChartData = keys.map((key) => {
    const item = lifestyleByWeek[key]?.[lifestyleChartKey]
    return { key, label: weekShortLabel(key), value: item?.value ?? null, source: item?.source ?? '未记录' }
  })
  const lifestyleRecordedValues = lifestyleChartData.map((item) => item.value).filter((value): value is number => value !== null)

  const chartData = keys.map((key) => {
    const entry = ensureEntry(data.entries[key], data.domains)
    const domain = data.domains.find((item) => item.id === domainId)
    return { key, label: weekShortLabel(key), score: domain ? domainScore(domain, entry) : overallScore(data.domains, entry) }
  })
  const scores = chartData.map((item) => item.score)
  const average = scores.length ? Math.round(scores.reduce((sum, value) => sum + value, 0) / scores.length) : 0
  const allActions = keys.flatMap((key) => ensureEntry(data.entries[key], data.domains).actions)
  const actionRate = allActions.length ? Math.round((allActions.reduce((sum, action) => sum + (action.status === 'done' ? 1 : action.status === 'partial' ? 0.5 : 0), 0) / allActions.length) * 100) : 0
  const wins = keys.reduce((sum, key) => {
    const entry = ensureEntry(data.entries[key], data.domains)
    return sum + data.domains.filter((domain) => entry.reviews[domain.id]?.win.trim()).length + entry.notes.filter((note) => note.kind === 'win').length
  }, 0)
  const moods = keys.map((key) => ensureEntry(data.entries[key], data.domains).overall.mood).filter(Boolean)
  const moodAverage = moods.length ? (moods.reduce((sum, value) => sum + value, 0) / moods.length).toFixed(1) : '—'
  const domainAverages = data.domains.map((domain) => {
    const values = keys.map((key) => domainScore(domain, ensureEntry(data.entries[key], data.domains)))
    return { domain, average: values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : 0 }
  }).sort((a, b) => b.average - a.average)
  const best = domainAverages[0]
  const lowest = domainAverages[domainAverages.length - 1]
  const comparison = compareSummary(data, currentKey, baselineMode)

  const saveGoal = (event: FormEvent) => {
    event.preventDefault()
    const minTarget = metricMeta[goalForm.metric].limit && goalForm.metric === 'alcohol' ? 0 : 0.1
    if (!goalForm.title.trim() || goalForm.target < minTarget) return
    onSaveGoal({ id: `goal-${Date.now()}`, title: goalForm.title.trim(), metric: goalForm.metric, target: goalForm.target, unit: metricMeta[goalForm.metric].unit, deadline: goalForm.deadline, createdAt: new Date().toISOString() }, true)
    setGoalForm({ ...goalForm, title: '' })
  }

  return (
    <div className="view trends-view">
      <div className="view-intro trend-intro"><span className="eyebrow">CONTINUITY, NOT PERFECTION</span><h1>看趋势，<span className="serif-accent">不责备单周。</span></h1><p>选择时间范围，和过去比较；再设置未来目标，看当前离它还有多远。</p></div>
      <section className="trend-stats" aria-label="历史统计">
        <div><ChartNoAxesCombined size={23} /><span>平均目标推进</span><strong>{average}<small>%</small></strong></div>
        <div><CalendarCheck size={23} /><span>行动兑现率</span><strong>{actionRate}<small>%</small></strong></div>
        <div><Award size={23} /><span>记录成就</span><strong>{wins}<small>条</small></strong></div>
        <div><HeartPulse size={23} /><span>平均情绪</span><strong>{moodAverage}<small>{moodAverage !== '—' ? '/ 10' : ''}</small></strong></div>
      </section>

      <section className="comparison-section" aria-labelledby="comparison-title">
        <div className="section-heading compact"><div><span className="section-index">COMPARE</span><h2 id="comparison-title">本周与过去相比</h2></div><div className="baseline-switch"><button className={baselineMode === 'last' ? 'active' : ''} onClick={() => setBaselineMode('last')}>上周</button><button className={baselineMode === 'average' ? 'active' : ''} onClick={() => setBaselineMode('average')}>近4周均值</button></div></div>
        {comparison.length ? (
          <div className="comparison-grid">
            {comparison.map((item) => (
              <div className="comparison-card" key={item.label}>
                <span>{item.label}</span>
                <strong>{item.current}{typeof item.current === 'number' && <small>{item.unit}</small>}</strong>
                {item.delta !== null
                  ? <em className={item.delta === 0 ? '' : (item.delta > 0) !== item.inverse ? 'up' : 'down'}>{item.delta >= 0 ? '+' : ''}{item.delta}{item.unit}</em>
                  : <em className="neutral">—</em>}
                <small>对比{item.baselineLabel} {item.baseline}{typeof item.baseline === 'number' ? item.unit : ''}</small>
                {item.source && <small className="comparison-source">来源：{item.source}</small>}
              </div>
            ))}
          </div>
        ) : <div className="empty-state">至少记录一周后，这里会出现对比。</div>}
      </section>

      <section className="lifestyle-section" aria-labelledby="lifestyle-title">
        <div className="section-heading">
          <div><span className="section-index">LIFESTYLE SIGNAL</span><h2 id="lifestyle-title">生活方式记录</h2><p>优先从已保存日记本地识别；日记没有相关记录时，训练次数与训练热量回退到你在本机导入的 Apple 健康数据（不使用演示数据），都没有则显示「未记录」，不按 0 处理。否定句不计入次数，不做步数或时长换算。</p></div>
          <div className="range-filters" aria-label="生活方式时间范围">{[4, 8, 12].map((weeks) => <button key={weeks} className={range === weeks ? 'active' : ''} onClick={() => setRange(weeks)}>{weeks}周</button>)}</div>
        </div>
        <div className="lifestyle-cards">
          {lifestyleKeys.map((key) => {
            const currentItem = currentLifestyle[key]
            const recorded = keys.map((weekKey) => lifestyleByWeek[weekKey]?.[key].value).filter((value): value is number => value !== null)
            const rangeAverage = recorded.length ? (Math.round((recorded.reduce((sum, value) => sum + value, 0) / recorded.length) * 10) / 10) : null
            return (
              <article className="lifestyle-card" key={key}>
                <span>{lifestyleMeta[key].label} · 本周</span>
                <strong>{currentItem.value ?? '未记录'}{currentItem.value !== null && <small> {lifestyleMeta[key].unit}</small>}</strong>
                <small>来源：{currentItem.source}</small>
                <small>近 {range} 周有记录周均值：{rangeAverage ?? '未记录'}{rangeAverage !== null ? ` ${lifestyleMeta[key].unit}` : ''}</small>
              </article>
            )
          })}
        </div>
        <div className="lifestyle-chart-head">
          <div className="chart-filters" aria-label="生活方式图表指标">
            {lifestyleKeys.map((key) => <button key={key} className={lifestyleChartKey === key ? 'active' : ''} onClick={() => setLifestyleChartKey(key)}>{lifestyleMeta[key].label}</button>)}
          </div>
          <span className="chart-unit">{lifestyleMeta[lifestyleChartKey].unit} · 空白周为未记录</span>
        </div>
        <div className="chart-wrap" aria-label={`每周${lifestyleMeta[lifestyleChartKey].label}柱状图`}>
          {lifestyleRecordedValues.length ? (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={lifestyleChartData} margin={{ top: 16, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke={forestPalette.grid} />
                <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fill: forestPalette.stone, fontSize: 12 }} />
                <YAxis allowDecimals={lifestyleChartKey === 'alcohol' || lifestyleChartKey === 'workout' ? false : true} axisLine={false} tickLine={false} tick={{ fill: forestPalette.stone, fontSize: 11 }} />
                <Tooltip contentStyle={chartTooltip} formatter={(value, _name, entry) => [`${value} ${lifestyleMeta[lifestyleChartKey].unit}`, `${lifestyleMeta[lifestyleChartKey].label}（${(entry?.payload as { source?: string })?.source ?? ''}）`]} />
                <Bar dataKey="value" radius={[4, 4, 0, 0]} maxBarSize={44}>
                  {lifestyleChartData.map((item) => <Cell key={item.key} fill={lifestyleColors[lifestyleChartKey]} fillOpacity={item.key === currentKey ? 1 : 0.78} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          ) : <div className="empty-health">近 {range} 周还没有「{lifestyleMeta[lifestyleChartKey].label}」来源数据。写下相关日记后，这里会按周呈现，未记录周不会按 0 补齐。</div>}
        </div>
      </section>

      <InsightsPanel data={data} />

      <section className="goal-section" aria-labelledby="goal-title">
        <div className="section-heading"><div><span className="section-index">FUTURE TARGET</span><h2 id="goal-title">未来目标对照</h2><p>目标只显示当前值、差距和剩余时间，不假装能预测结果。未记录的生活指标不会按 0 计算。</p></div></div>
        <div className="goal-grid">
          {data.goals.map((goal) => { const progress = latest ? goalProgress(goal, latestKey, latest, data) : null; const days = differenceInCalendarDays(new Date(`${goal.deadline}T12:00:00`), new Date()); const meta = metricMeta[goal.metric]; return <article className="goal-card" key={goal.id}><button className="goal-delete" aria-label={`删除目标${goal.title}`} onClick={() => { if (window.confirm(`删除目标「${goal.title}」吗？`)) onDeleteGoal(goal.id) }}><Trash2 size={15} /></button><span>{meta.label} · {days >= 0 ? `剩 ${days} 天` : `已过期 ${Math.abs(days)} 天`}</span><h3>{goal.title}</h3>{progress ? <><div className="goal-values"><strong>{formatGoal(progress.current)}<small> / {goal.target} {goal.unit}</small></strong><em>{progress.percent}%</em></div><div className="linear-progress goal-progress"><span style={{ width: `${progress.percent}%` }} /></div><p>{meta.limit ? progress.remaining >= 0 ? `距离上限还有 ${formatGoal(progress.remaining)} ${goal.unit}` : `已超出 ${formatGoal(Math.abs(progress.remaining))} ${goal.unit}` : `还差 ${formatGoal(progress.remaining)} ${goal.unit}`}{progress.source ? ` · 来源：${progress.source}` : ''}</p></> : <p>还没有可计算的本周数据（未记录不按 0 处理）。</p>}</article> })}
          <form className="goal-card goal-form" onSubmit={saveGoal}>
            <span><Target size={15} /> 新目标</span>
            <input required maxLength={40} value={goalForm.title} onChange={(event) => setGoalForm({ ...goalForm, title: event.target.value })} placeholder="例如：每周训练 3 次" />
            <div className="goal-form-grid">
              <select aria-label="目标指标" value={goalForm.metric} onChange={(event) => { const metric = event.target.value as GoalMetric; setGoalForm({ ...goalForm, metric, target: metric === 'workouts' ? 3 : metric === 'calories' ? 1500 : metric === 'alcohol' ? 2 : metric === 'expenses' ? 1200 : goalForm.target }) }}>
                {Object.entries(metricMeta).map(([id, meta]) => <option key={id} value={id}>{meta.label}</option>)}
              </select>
              <input aria-label="目标值" required type="number" min={goalForm.metric === 'alcohol' ? 0 : 0.1} step="0.1" value={goalForm.target} onChange={(event) => setGoalForm({ ...goalForm, target: Number(event.target.value) || 0 })} />
              <input aria-label="截止日期" required type="date" value={goalForm.deadline} onChange={(event) => setGoalForm({ ...goalForm, deadline: event.target.value })} />
            </div>
            <button className="secondary-button" type="submit"><Plus size={16} />添加目标</button>
          </form>
        </div>
      </section>

      {best && lowest && best.domain.id !== lowest.domain.id && <div className="trend-insight"><span>长期信号</span><p>目前「{best.domain.name}」的平均推进最稳定（{best.average}%）；「{lowest.domain.name}」相对更需要观察（{lowest.average}%）。这只是历史记录，不是下一步结论。</p></div>}
      <section className="chart-section" aria-labelledby="trend-chart-title">
        <div className="section-heading"><div><span className="section-index">WEEKLY SIGNAL</span><h2 id="trend-chart-title">目标推进走势</h2></div><div className="chart-heading-actions"><div className="range-filters" aria-label="时间范围">{[4, 8, 12].map((weeks) => <button key={weeks} className={range === weeks ? 'active' : ''} onClick={() => setRange(weeks)}>{weeks}周</button>)}</div><div className="chart-filters" aria-label="趋势领域筛选"><button className={domainId === 'all' ? 'active' : ''} onClick={() => setDomainId('all')}>全部</button>{data.domains.map((domain) => <button key={domain.id} className={domainId === domain.id ? 'active' : ''} onClick={() => setDomainId(domain.id)}>{domain.name}</button>)}</div></div></div>
        <div className="chart-wrap" aria-label="每周目标推进折线图"><ResponsiveContainer width="100%" height="100%"><AreaChart data={chartData} margin={{ top: 20, right: 8, left: -24, bottom: 0 }}><defs><linearGradient id="scoreFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={forestPalette.pine} stopOpacity={0.24} /><stop offset="100%" stopColor={forestPalette.pine} stopOpacity={0.02} /></linearGradient></defs><XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fill: forestPalette.stone, fontSize: 12 }} dy={10} /><YAxis domain={[0, 100]} ticks={[0, 50, 100]} axisLine={false} tickLine={false} tick={{ fill: forestPalette.stone, fontSize: 12 }} /><Tooltip contentStyle={{ ...chartTooltip, fontSize: '13px' }} itemStyle={{ color: forestPalette.tooltipFg }} labelStyle={{ color: forestPalette.tooltipLabel, marginBottom: '4px' }} formatter={(value) => [`${value}%`, '目标推进']} /><Area type="monotone" dataKey="score" stroke={forestPalette.pine} strokeWidth={2.5} fill="url(#scoreFill)" activeDot={{ r: 6, fill: forestPalette.sprout, stroke: forestPalette.deepPine, strokeWidth: 2 }} dot={{ r: 4, fill: forestPalette.paper, stroke: forestPalette.pine, strokeWidth: 2 }} animationDuration={240} /></AreaChart></ResponsiveContainer></div>
      </section>
      <section className="history-section" aria-labelledby="history-title">
        <div className="section-heading compact"><div><span className="section-index">ARCHIVE</span><h2 id="history-title">每一周，都有迹可循</h2></div><span className="chart-unit">简要：饮=饮酒记录 · 练=训练次数 · 热=热量消耗</span></div>
        <div className="history-list">{[...allKeys].reverse().map((key) => {
          const entry = ensureEntry(data.entries[key], data.domains)
          const done = data.domains.filter((domain) => entry.reviews[domain.id]?.done).length
          const stats = actionStats(entry)
          const life = summarizeLifestyleWeek(data.diary, key, entry.health, data.healthDaily)
          const brief = (item: LifestyleValue, suffix = '') => item.value === null ? '未' : `${item.value}${suffix}`
          return (
            <button key={key} onClick={() => onOpenWeek(key)} className="history-row">
              <span className="history-date"><strong>{weekLabel(key)}</strong><small>{done} / {data.domains.length} 领域{entry.overall.done ? '＋整体' : ''}已复盘</small></span>
              <span className="history-extra"><small>行动</small>{stats.total ? `${stats.rate}%` : '—'}</span>
              <span className="history-extra"><small>情绪</small>{entry.overall.mood || '—'}</span>
              <span className="history-lifestyle" title={`来源：饮酒 ${life.alcohol.source}，训练 ${life.workout.source}，热量 ${life.calories.source}`}>
                <span>饮 {brief(life.alcohol)}</span><span>练 {brief(life.workout)}</span><span>热 {brief(life.calories, life.calories.value !== null ? '卡' : '')}</span>
              </span>
              <span className="history-score">{overallScore(data.domains, entry)}<small>%</small></span>
              <span className="history-open">打开周检<ArrowRight size={16} /></span>
            </button>
          )
        })}{!allKeys.length && <div className="empty-state">完成第一次周检后，这里会留下你的连续记录。</div>}</div>
      </section>
    </div>
  )
}

const chartTooltip = { background: forestPalette.tooltipBg, border: '1px solid rgba(183, 223, 148, 0.28)', borderRadius: '10px', color: forestPalette.tooltipFg, fontSize: '12px' } as const

function compareSummary(data: AppData, currentKey: string, mode: 'last' | 'average'): ComparisonItem[] {
  const currentWeek = ensureEntry(data.entries[currentKey], data.domains)
  const currentSummary = summary(currentWeek, data)
  const baselineKeys = mode === 'last' ? [moveWeek(currentKey, -1)] : Array.from({ length: 4 }, (_, index) => moveWeek(currentKey, index - 4))
  const baselineWeeks = baselineKeys.map((key) => ({ key, entry: data.entries[key] }))
  const hasBaseline = baselineWeeks.some((item) => item.entry)
  const baselineEntries = baselineWeeks.filter((item) => item.entry).map((item) => ensureEntry(item.entry, data.domains))
  const baselineSummary = baselineEntries.length ? baselineEntries.map((entry) => summary(entry, data)).reduce((sum, item) => ({ score: sum.score + item.score / baselineEntries.length, actionRate: sum.actionRate + item.actionRate / baselineEntries.length, mood: sum.mood + item.mood / baselineEntries.length, expenses: sum.expenses + item.expenses / baselineEntries.length }), { score: 0, actionRate: 0, mood: 0, expenses: 0 }) : null
  const baselineLabel = mode === 'last' ? '上周' : '近4周均值'

  const items: ComparisonItem[] = []
  if (hasBaseline && baselineSummary) {
    items.push(
      { label: '目标推进', current: currentSummary.score, baseline: Math.round(baselineSummary.score), delta: Math.round(currentSummary.score - baselineSummary.score), unit: '%', baselineLabel, inverse: false },
      { label: '行动兑现', current: currentSummary.actionRate, baseline: Math.round(baselineSummary.actionRate), delta: Math.round(currentSummary.actionRate - baselineSummary.actionRate), unit: '%', baselineLabel, inverse: false },
      { label: '情绪', current: currentSummary.mood || '—', baseline: baselineSummary.mood ? baselineSummary.mood.toFixed(1) : '—', delta: currentSummary.mood && baselineSummary.mood ? Math.round((currentSummary.mood - baselineSummary.mood) * 10) / 10 : null, unit: '', baselineLabel, inverse: false },
      { label: '消费', current: Math.round(currentSummary.expenses), baseline: Math.round(baselineSummary.expenses), delta: Math.round(currentSummary.expenses - baselineSummary.expenses), unit: '元', baselineLabel, inverse: true },
    )
  }

  lifestyleKeys.forEach((key) => {
    const meta = lifestyleMeta[key]
    const currentItem = summarizeLifestyleWeek(data.diary, currentKey, data.entries[currentKey]?.health, data.healthDaily)[key]
    const baselineValues = baselineKeys
      .map((weekKey) => summarizeLifestyleWeek(data.diary, weekKey, data.entries[weekKey]?.health, data.healthDaily)[key].value)
      .filter((value): value is number => value !== null)
    const baselineAvg = baselineValues.length ? baselineValues.reduce((sum, value) => sum + value, 0) / baselineValues.length : null
    const digits = key === 'calories' ? 0 : 1
    const round = (value: number) => Math.round(value * (digits ? 10 : 1)) / (digits ? 10 : 1)
    const baselineDisplay = baselineAvg === null ? '未记录' : round(baselineAvg)
    const delta = currentItem.value !== null && baselineAvg !== null ? round(currentItem.value - baselineAvg) : null
    items.push({
      label: meta.label,
      current: currentItem.value ?? '未记录',
      baseline: baselineDisplay,
      delta,
      unit: ` ${meta.unit}`,
      baselineLabel: baselineLabel === '近4周均值' && baselineValues.length ? `近4周有记录均值` : baselineLabel,
      inverse: key === 'alcohol',
      source: currentItem.source,
    })
  })

  return items
}

function summary(entry: WeekEntry, data: AppData) {
  return { score: overallScore(data.domains, entry), actionRate: actionStats(entry).rate, mood: entry.overall.mood, expenses: entry.expenses.reduce((sum, expense) => sum + expense.amount, 0) }
}

function goalProgress(goal: FutureGoal, weekKey: string, entry: WeekEntry, data: AppData) {
  const life = summarizeLifestyleWeek(data.diary, weekKey, entry.health, data.healthDaily)
  const values: Record<GoalMetric, number | null> = {
    score: overallScore(data.domains, entry),
    actionRate: actionStats(entry).rate,
    sleep: entry.health?.averageSleepMinutes ? entry.health.averageSleepMinutes / 60 : entry.values.sleep?.duration ?? 0,
    strength: entry.health?.strengthSessions ?? entry.values.fitness?.strength ?? 0,
    expenses: entry.expenses.reduce((sum, expense) => sum + expense.amount, 0),
    workouts: life.workout.value,
    calories: life.calories.value,
    alcohol: life.alcohol.value,
  }
  const current = values[goal.metric]
  if (current === null) return null
  const limit = Boolean(metricMeta[goal.metric].limit)
  const percent = limit ? (current <= goal.target ? 100 : goal.target <= 0 ? 0 : Math.max(0, Math.round((goal.target / Math.max(current, 0.01)) * 100))) : Math.min(100, Math.round((current / Math.max(goal.target, 0.01)) * 100))
  return { current, percent, remaining: limit ? goal.target - current : Math.max(0, goal.target - current), source: goal.metric === 'workouts' || goal.metric === 'calories' || goal.metric === 'alcohol' ? life[goal.metric === 'workouts' ? 'workout' : goal.metric === 'calories' ? 'calories' : 'alcohol'].source : undefined }
}

function formatGoal(value: number) {
  return Number.isInteger(value) ? String(value) : value.toFixed(1)
}
