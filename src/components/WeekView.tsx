import { ArrowRight, Check, ChevronRight, Clock3, HeartPulse, Lightbulb, Plus, Sparkles, Trash2, TriangleAlert, Trophy } from 'lucide-react'
import type { ActionItem, ActionMissReason, ActionStatus, AppData, WeekEntry } from '../types'
import { actionStats, domainScore, metricText, overallScore, reviewProgress, weekLabel, weekNumber } from '../lib/week'
import { DomainIcon } from './DomainIcon'
import { ProgressRing } from './ProgressRing'
import { ActionList } from './ActionList'

const noteKind = {
  win: { label: '成就', icon: Trophy },
  blocker: { label: '卡点', icon: TriangleAlert },
  idea: { label: '想法', icon: Lightbulb },
}

type Props = {
  data: AppData
  weekKey: string
  entry: WeekEntry
  isCurrent: boolean
  onReview: (domainId?: string) => void
  onTrends: () => void
  onClearDemo: () => void
  onPreviewDemo: () => void
  uncertainDemoCount: number
  onActionStatus: (actionId: string, status: ActionStatus) => void
  onMissReason: (actionId: string, reason: ActionMissReason | undefined) => void
  onCarryAction: (action: ActionItem) => void
  onQuickCapture: () => void
  onDeleteNote: (noteId: string) => void
}

export function WeekView({ data, weekKey, entry, isCurrent, onReview, onTrends, onClearDemo, onPreviewDemo, uncertainDemoCount, onActionStatus, onMissReason, onCarryAction, onQuickCapture, onDeleteNote }: Props) {
  const score = overallScore(data.domains, entry)
  const reviewed = data.domains.filter((domain) => entry.reviews[domain.id]?.done).length
  const actions = actionStats(entry)
  const activeDomains = data.domains.filter((domain) => !entry.reviews[domain.id]?.paused)
  const lowest = [...activeDomains].sort((a, b) => domainScore(a, entry) - domainScore(b, entry))[0]

  return (
    <div className="view week-view">
      <section className="week-hero" aria-labelledby="week-title">
        <div className="hero-copy">
          <div className="eyebrow-row"><span className="eyebrow">WEEK {String(weekNumber(weekKey)).padStart(2, '0')} · {weekLabel(weekKey)}</span>{(data.isDemo || entry.isDemo) && <span className="demo-badge">演示数据</span>}</div>
          <h1 id="week-title">这一周，<br />不是打分，是<span className="serif-accent">校准。</span></h1>
          <p className="hero-description">先检查上周留下的承诺，再看事实与状态。未完成不等于失败，它只是在提醒你重新设计下一步。</p>
          <div className="hero-actions">
            <button className="primary-button" onClick={() => onReview()}>{entry.overall.done ? '重新打开周检' : reviewed ? '继续本周周检' : '开始本周周检'}<ArrowRight size={18} /></button>
            {(data.isDemo || Object.values(data.entries).some((item) => item.isDemo) || uncertainDemoCount > 0) && <button className="text-button" onClick={onClearDemo}>清理演示数据</button>}
            <button className="text-button" onClick={onPreviewDemo}>看看演示预览</button>
          </div>
          <div className="hero-footnote"><span className="pulse-dot" />建议{['周日', '周一', '周二', '周三', '周四', '周五', '周六'][data.settings.reviewDay]} {data.settings.reviewTime} 留出 10—15 分钟{!isCurrent && ' · 正在查看历史周'}</div>
        </div>
        <div className="score-panel">
          <div className="score-panel-top"><span>本周目标推进</span><span className="mono">YZ / LOOP</span></div>
          <ProgressRing value={score} dark />
          <div className="score-caption">{activeDomains.length < data.domains.length ? `已主动暂停 ${data.domains.length - activeDomains.length} 个领域，不计入总览。` : score >= 80 ? '节奏很好，保持系统运转。' : score >= 60 ? '有进展，也还有校准空间。' : '先守住一个小动作，不求满分。'}</div>
          <div className="review-count"><span>周检进度</span><strong>{reviewed} / {data.domains.length} 领域{entry.overall.done ? '＋整体' : ''}</strong></div>
          <div className="segmented-progress" aria-label={`周检进度 ${reviewProgress(data.domains, entry)}%`}>{data.domains.map((domain) => <span key={domain.id} className={entry.reviews[domain.id]?.done ? 'complete' : ''} />)}<span className={entry.overall.done ? 'complete' : ''} /></div>
          <button className="score-overall-link" onClick={() => onReview('overall')}>{entry.overall.done ? '查看整体回顾' : '补充情绪、精力与整周重点'}<ArrowRight size={15} /></button>
        </div>
      </section>

      <section className="action-section" aria-labelledby="actions-title">
        <div className="section-heading">
          <div><span className="section-index">00 / FOLLOW THROUGH</span><h2 id="actions-title">先检查承诺，再安排新计划</h2><p>这些行动来自上一次周检。标记真实结果，未完成的部分会在复盘时成为重要线索。</p></div>
          <div className="action-rate"><strong>{actions.rate}<small>%</small></strong><span>行动兑现<br />{actions.done + actions.partial} / {actions.total} 有进展</span></div>
        </div>
        <ActionList domains={data.domains} entry={entry} onStatus={onActionStatus} onCarry={onCarryAction} onMissReason={onMissReason} />
      </section>

      <section className="domain-section" aria-labelledby="snapshot-title">
        <div className="section-heading"><div><span className="section-index">01 / SNAPSHOT</span><h2 id="snapshot-title">{data.domains.length} 个领域，一张本周快照</h2></div><button className="text-link" onClick={onTrends}>查看连续趋势<ArrowRight size={16} /></button></div>
        <div className="domain-grid">
          {data.domains.map((domain, index) => {
            const domainEntry = entry.values[domain.id] ?? {}
            const review = entry.reviews[domain.id]
            const progress = domainScore(domain, entry)
            return (
              <article className={`domain-card domain-${index % 4}${review?.paused ? ' paused' : ''}`} key={domain.id}>
                <div className="domain-card-head"><DomainIcon id={domain.id} /><span className="domain-code">{domain.code}</span><span className={review?.paused ? 'status paused' : review?.done ? 'status done' : 'status'}>{review?.paused ? '主动暂停' : review?.done ? '已复盘' : '待复盘'}</span></div>
                <div className="domain-title-row"><h3>{domain.name}</h3><strong>{review?.paused ? '—' : <>{progress}<small>%</small></>}</strong></div>
                <p>{review?.paused ? review.pauseReason || '本周有意降低负荷，不把暂停算作失败。' : domain.description}</p>
                <div className="linear-progress" aria-label={`${domain.name}完成度${progress}%`}><span style={{ width: review?.paused ? '0%' : `${progress}%` }} /></div>
                <div className="metric-snapshot">{domain.metrics.slice(0, 3).map((metric) => <div key={metric.id}><span>{metric.label}</span><strong>{metricText(domainEntry[metric.id] ?? 0)}<small> / {metric.target} {metric.unit}</small></strong></div>)}</div>
                {entry.health && ['fitness', 'sleep'].includes(domain.id) && <div className="domain-health-source"><HeartPulse size={14} />{entry.health.source} · 已同步到本周</div>}
                <button className="domain-action" onClick={() => onReview(domain.id)}>{review?.done ? '查看并修改' : '记录这一域'}<ChevronRight size={17} /></button>
              </article>
            )
          })}
        </div>
      </section>

      <section className="closing-grid" aria-label="成就与下周动作">
        <div className="wins-panel">
          <div className="section-heading compact"><div><span className="section-index">02 / WINS</span><h2>别跳过你的成就</h2></div><Sparkles size={24} strokeWidth={1.5} /></div>
          <div className="win-list">{data.domains.map((domain) => <button key={domain.id} className="win-row" onClick={() => onReview(domain.id)}><span className="win-check"><Check size={15} /></span><span><small>{domain.name}</small>{entry.reviews[domain.id]?.win || '还没有记录，写下一个具体的小成就。'}</span></button>)}</div>
        </div>
        <div className="next-panel">
          <span className="section-index">03 / NEXT</span><h2>下周，只做<br />关键的调整。</h2>
          {entry.overall.focus && <div className="weekly-focus"><span>整周唯一重点</span><strong>{entry.overall.focus}</strong></div>}
          {!entry.overall.focus && lowest && <p>目前最需要校准的是「{lowest.name}」。不补一堆计划，只选一个能执行的动作。</p>}
          <ul className="next-list">{data.domains.filter((domain) => entry.reviews[domain.id]?.next).slice(0, 3).map((domain) => <li key={domain.id}><span>{domain.name}</span>{entry.reviews[domain.id].next}</li>)}</ul>
          {!data.domains.some((domain) => entry.reviews[domain.id]?.next) && <button className="text-link light" onClick={() => onReview()}>写下下周动作<ArrowRight size={16} /></button>}
        </div>
      </section>

      <section className="notes-section" aria-labelledby="notes-title">
        <div className="section-heading"><div><span className="section-index">04 / CAPTURE</span><h2 id="notes-title">平时留事实，周检少回忆</h2><p>速记不会自动变成结论。你可以在周检时决定，它应该进入成就、反思还是下周动作。</p></div><button className="secondary-button" onClick={onQuickCapture}><Plus size={17} />新增速记</button></div>
        <div className="notes-grid">
          {entry.notes.map((note) => {
            const meta = noteKind[note.kind]
            const Icon = meta.icon
            const domain = data.domains.find((item) => item.id === note.domainId)
            return <article className={`note-item${note.used ? ' used' : ''}`} key={note.id}><div><Icon size={18} /><span>{domain?.name ?? '其他'} · {meta.label}</span><time><Clock3 size={12} />{new Date(note.createdAt).toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' })}</time><button aria-label="删除速记" onClick={() => onDeleteNote(note.id)}><Trash2 size={15} /></button></div><p>{note.text}</p>{note.used && <small>已收录到周检</small>}</article>
          })}
          {!entry.notes.length && <button className="notes-empty" onClick={onQuickCapture}><Plus size={20} />记下本周第一个事实</button>}
        </div>
      </section>
    </div>
  )
}
