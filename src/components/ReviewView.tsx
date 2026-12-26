import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, BookOpen, Check, CircleGauge, Minus, NotebookPen, Pause, Play, Plus } from 'lucide-react'
import type { ActionItem, ActionMissReason, ActionStatus, AppData, DomainReview, OverallReview, QuickNote, WeekEntry } from '../types'
import { domainScore, metricText, weekLabel } from '../lib/week'
import { extractWeekCandidates } from '../lib/candidates'
import type { FactCandidate } from '../lib/candidates'
import { DomainIcon } from './DomainIcon'
import { ActionList } from './ActionList'

type Props = {
  data: AppData
  weekKey: string
  entry: WeekEntry
  activeDomainId: string
  onDomainChange: (id: string) => void
  onMetricChange: (domainId: string, metricId: string, value: number) => void
  onReviewChange: (domainId: string, field: keyof DomainReview, value: string | boolean) => void
  onOverallChange: (field: keyof OverallReview, value: string | number | boolean) => void
  onActionStatus: (actionId: string, status: ActionStatus) => void
  onMissReason: (actionId: string, reason: ActionMissReason | undefined) => void
  onCarryAction: (action: ActionItem) => void
  onUseNote: (note: QuickNote) => void
  onUseCandidate: (candidate: FactCandidate, domainId: string, field: 'win' | 'reflection') => void
  onSave: (domainId: string) => void
  onSaveOverall: () => void
  onBack: () => void
}

export function ReviewView(props: Props) {
  const { data, weekKey, entry, activeDomainId, onDomainChange, onBack } = props
  const isOverall = activeDomainId === 'overall'
  const domain = data.domains.find((item) => item.id === activeDomainId) ?? data.domains[0]
  if (!domain) return null
  const index = isOverall ? data.domains.length : data.domains.findIndex((item) => item.id === domain.id)

  return (
    <div className="view review-view">
      <div className="view-intro">
        <button className="back-button" onClick={onBack}><ArrowLeft size={18} />返回本周</button>
        <span className="eyebrow">WEEKLY CHECK · {weekLabel(weekKey)}</span>
        <h1>诚实记录，<span className="serif-accent">不带审判。</span></h1>
        <p>先检查承诺，再填事实与感受。你可以主动暂停一个领域，也可以只做整体回顾。</p>
      </div>
      <div className="review-layout">
        <Steps data={data} entry={entry} activeId={activeDomainId} index={index} onChange={onDomainChange} />
        {isOverall ? <OverallForm {...props} /> : <DomainForm {...props} domainId={domain.id} />}
      </div>
    </div>
  )
}

function Steps({ data, entry, activeId, index, onChange }: { data: AppData; entry: WeekEntry; activeId: string; index: number; onChange: (id: string) => void }) {
  const containerRef = useRef<HTMLElement>(null)
  useEffect(() => {
    const container = containerRef.current
    const active = container?.querySelector('.step-button.active') as HTMLElement | undefined
    if (!container || !active || container.scrollWidth <= container.clientWidth) return
    const left = active.offsetLeft - (container.clientWidth - active.clientWidth) / 2
    container.scrollTo({ left, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  }, [activeId])
  return (
    <aside ref={containerRef} className="review-steps" aria-label="选择复盘领域">
      <div className="steps-caption"><span>本周周检</span><strong>{String(index + 1).padStart(2, '0')} / {String(data.domains.length + 1).padStart(2, '0')}</strong></div>
      {data.domains.map((item, itemIndex) => (
        <button key={item.id} className={item.id === activeId ? 'step-button active' : 'step-button'} onClick={() => onChange(item.id)}>
          <span className="step-number">{entry.reviews[item.id]?.done ? <Check size={15} /> : String(itemIndex + 1).padStart(2, '0')}</span>
          <span>{item.name}<small>{entry.reviews[item.id]?.paused ? '本周主动暂停' : item.description}</small></span><ArrowRight size={16} />
        </button>
      ))}
      <button className={activeId === 'overall' ? 'step-button active overall-step' : 'step-button overall-step'} onClick={() => onChange('overall')}>
        <span className="step-number">{entry.overall.done ? <Check size={15} /> : <CircleGauge size={16} />}</span><span>整体回顾<small>情绪、精力与下周唯一重点</small></span><ArrowRight size={16} />
      </button>
      <p className="autosave-note">所有内容会自动保存在此浏览器中。</p>
    </aside>
  )
}

function DomainForm(props: Props & { domainId: string }) {
  const { data, entry, domainId, onMetricChange, onReviewChange, onActionStatus, onMissReason, onCarryAction, onUseNote, onSave } = props
  const domain = data.domains.find((item) => item.id === domainId)!
  const index = data.domains.findIndex((item) => item.id === domain.id)
  const review = entry.reviews[domain.id]
  const nextDomain = data.domains[index + 1]
  const notes = entry.notes.filter((note) => note.domainId === domain.id)
  const [showOtherCandidates, setShowOtherCandidates] = useState(false)
  const allCandidates = useMemo(() => extractWeekCandidates(data.diary, data.domains, props.weekKey), [data.diary, data.domains, props.weekKey])
  const usedIds = new Set(entry.usedCandidates ?? [])
  const unused = allCandidates.filter((candidate) => !usedIds.has(candidate.id) && !review.win.includes(candidate.text.slice(0, 12)) && !review.reflection.includes(candidate.text.slice(0, 12)))
  const domainCandidates = unused.filter((candidate) => candidate.domainId === domain.id)
  const otherCount = unused.length - domainCandidates.length
  const visibleCandidates = showOtherCandidates || domainCandidates.length === 0 ? unused : domainCandidates
  const adjust = (metricId: string, current: number, delta: number) => onMetricChange(domain.id, metricId, Math.max(0, Math.round((current + delta) * 10) / 10))

  return (
    <section className="review-form" aria-labelledby="review-domain-title">
      <div className="review-domain-head">
        <div className="review-domain-title"><DomainIcon id={domain.id} size={28} /><div><span className="domain-code">{domain.code}</span><h2 id="review-domain-title">{domain.name}</h2></div></div>
        <div className="review-head-actions"><div className="domain-score"><strong>{review.paused ? '暂停' : `${domainScore(domain, entry)}%`}</strong><span>{review.paused ? '不计入总览' : '目标推进'}</span></div><button className="pause-button" onClick={() => onReviewChange(domain.id, 'paused', !review.paused)}>{review.paused ? <Play size={16} /> : <Pause size={16} />}{review.paused ? '恢复记录' : '本周暂停'}</button></div>
      </div>

      {review.paused && <div className="pause-banner"><Pause size={20} /><div><strong>主动暂停，不等于失败。</strong><p>这一域不会计入本周整体完成度。说明原因，帮助你区分“有意恢复”和“无意识中断”。</p><label>暂停原因<input value={review.pauseReason} maxLength={120} onChange={(event) => onReviewChange(domain.id, 'pauseReason', event.target.value)} placeholder="例如：出差、身体恢复、本周已有更重要安排……" /></label></div></div>}

      <div className="form-section action-review-section">
        <div className="form-section-title"><span>00</span><div><h3>上周行动兑现</h3><p>先标记结果，再写本周反思。部分完成也值得被看见。</p></div></div>
        <ActionList domains={data.domains} entry={entry} domainId={domain.id} onStatus={onActionStatus} onCarry={onCarryAction} onMissReason={onMissReason} />
      </div>

      {notes.length > 0 && <div className="form-section review-notes"><div className="form-section-title"><span>＋</span><div><h3>这一域的本周速记</h3><p>把原始事实收入对应位置，避免周日重新组织记忆。</p></div></div>{notes.map((note) => <div className={note.used ? 'review-note used' : 'review-note'} key={note.id}><NotebookPen size={16} /><p>{note.text}</p><button disabled={note.used} onClick={() => onUseNote(note)}>{note.used ? '已收录' : note.kind === 'win' ? '收入成就' : note.kind === 'blocker' ? '收入反思' : '用作下周动作'}</button></div>)}</div>}

      {(visibleCandidates.length > 0 || (otherCount > 0 && !showOtherCandidates)) && (
        <div className="form-section review-candidates">
          <div className="form-section-title"><span>材</span><div><h3>本周日记事实候选</h3><p>本地从本周日记筛出的线索，只作素材、不替你做结论。确认后才会写入复盘。</p></div></div>
          <div className="candidate-list">
            {visibleCandidates.map((candidate) => <CandidateRow key={candidate.id} candidate={candidate} domains={data.domains} fallbackDomainId={domain.id} onUse={props.onUseCandidate} />)}
          </div>
          {otherCount > 0 && <button className="text-button candidate-toggle" onClick={() => setShowOtherCandidates(!showOtherCandidates)}>{showOtherCandidates ? '只显示与本域相关的候选' : `查看其他领域候选（${otherCount} 条）`}</button>}
        </div>
      )}

      <div className="form-section metrics-section">
        <div className="form-section-title"><span>01</span><div><h3>本周进度</h3><p>填实际发生的数量，不需要凑满目标。</p></div></div>
        <div className="metric-input-list">{domain.metrics.map((metric) => {
          const value = entry.values[domain.id]?.[metric.id] ?? 0
          const step = metric.step ?? 1
          return <div className="metric-input-row" key={metric.id}><label htmlFor={`${domain.id}-${metric.id}`}>{metric.label}<small>目标 {metric.target} {metric.unit}</small></label><div className="number-control"><button aria-label={`减少${metric.label}`} disabled={value <= 0} onClick={() => adjust(metric.id, value, -step)}><Minus size={17} /></button><div className="number-value"><input id={`${domain.id}-${metric.id}`} aria-label={`${metric.label}实际值`} type="number" min="0" step={step} value={metricText(value)} onChange={(event) => onMetricChange(domain.id, metric.id, Math.max(0, Number(event.target.value) || 0))} /><span>{metric.unit}</span></div><button aria-label={`增加${metric.label}`} onClick={() => adjust(metric.id, value, step)}><Plus size={17} /></button></div></div>
        })}</div>
      </div>
      <ReflectionField number="02" title="本周成就" question={domain.prompts.win} value={review.win} onChange={(value) => onReviewChange(domain.id, 'win', value)} placeholder="写一件具体完成的事，不论大小……" />
      <ReflectionField number="03" title="反思与卡点" question={domain.prompts.reflection} value={review.reflection} onChange={(value) => onReviewChange(domain.id, 'reflection', value)} placeholder="事实是什么？下次可以调整哪个条件……" />
      <ReflectionField number="04" title="下周一个动作" question={domain.prompts.next} value={review.next} onChange={(value) => onReviewChange(domain.id, 'next', value)} placeholder="只写一个清晰、可执行、能检查的动作……" />
      <label className="trigger-field">触发场景（可选，If–Then 计划）<input value={review.nextTrigger ?? ''} maxLength={60} onChange={(event) => onReviewChange(domain.id, 'nextTrigger', event.target.value)} placeholder="例如：晚饭后关掉电脑时 / 周二早上通勤后" /></label>
      <p className="next-explain">保存后，动作与触发场景会自动进入下一周，等待你下次检查兑现情况。</p>
      <div className="review-submit-row"><span>{review.done ? '这一域已完成，可继续修改。' : '写完后，把这一域标记为已复盘。'}</span><button className="primary-button" onClick={() => onSave(domain.id)}>{nextDomain ? '保存并下一项' : '保存，做整体回顾'}<ArrowRight size={18} /></button></div>
    </section>
  )
}

function CandidateRow({ candidate, domains, fallbackDomainId, onUse }: {
  candidate: FactCandidate
  domains: AppData['domains']
  fallbackDomainId: string
  onUse: (candidate: FactCandidate, domainId: string, field: 'win' | 'reflection') => void
}) {
  const [domainId, setDomainId] = useState(candidate.domainId || fallbackDomainId)
  const [field, setField] = useState<'win' | 'reflection'>(candidate.field === 'reflection' ? 'reflection' : 'win')
  const validDomainId = domains.some((domain) => domain.id === domainId) ? domainId : fallbackDomainId
  return (
    <div className="candidate-row">
      <div className="candidate-copy"><span><BookOpen size={13} />{candidate.date.slice(5).replace('-', '.')}</span><p>{candidate.text.length > 80 ? `${candidate.text.slice(0, 80)}…` : candidate.text}</p></div>
      <div className="candidate-actions">
        <select aria-label="归入领域" value={validDomainId} onChange={(event) => setDomainId(event.target.value)}>{domains.map((domain) => <option key={domain.id} value={domain.id}>{domain.name}</option>)}</select>
        <select aria-label="归入位置" value={field} onChange={(event) => setField(event.target.value as 'win' | 'reflection')}><option value="win">收入成就</option><option value="reflection">收入反思</option></select>
        <button type="button" onClick={() => onUse(candidate, validDomainId, field)}>收录</button>
      </div>
    </div>
  )
}

function OverallForm({ data, entry, onOverallChange, onSaveOverall }: Props) {
  const unfinished = data.domains.filter((domain) => !entry.reviews[domain.id]?.done).length
  return (
    <section className="review-form overall-form" aria-labelledby="overall-title">
      <div className="review-domain-head"><div className="review-domain-title"><CircleGauge size={29} /><div><span className="domain-code">OVERVIEW</span><h2 id="overall-title">整体回顾</h2></div></div><div className="domain-score"><strong>{unfinished}</strong><span>领域尚未复盘</span></div></div>
      <div className="overall-intro"><strong>最后，从任务清单里退后一步。</strong><p>四个领域只是切面。这里记录你真实的感受，以及下周不再被琐碎目标挤掉的唯一重点。</p></div>
      <div className="form-section"><div className="form-section-title"><span>01</span><div><h3>本周状态</h3><p>情绪和行动分开看。低分不是失败，只是这周的真实背景。</p></div></div><RangeField label="情绪" value={entry.overall.mood} onChange={(value) => onOverallChange('mood', value)} /><RangeField label="精力" value={entry.overall.energy} onChange={(value) => onOverallChange('energy', value)} /></div>
      <ReflectionField number="02" title="一句话概括这一周" question="不用总结所有事。哪句话最能描述这周的真实状态？" value={entry.overall.summary} onChange={(value) => onOverallChange('summary', value)} placeholder="例如：工作推进不错，但睡眠连续性和训练节奏被加班打乱了……" />
      <ReflectionField number="03" title="下周唯一重点" question="如果下周只能守住一件事，什么最值得？" value={entry.overall.focus} onChange={(value) => onOverallChange('focus', value)} placeholder="例如：22:00 停止工作，把睡眠连续性先稳住……" />
      {unfinished > 0 && <p className="unfinished-note">还有 {unfinished} 个领域没有复盘。你可以返回补全，也可以只保留整体回顾，不为“完成率”勉强自己。</p>}
      <div className="review-submit-row"><span>{entry.overall.done ? '整体回顾已完成，可继续修改。' : '完成后，本周会留下完整存档。'}</span><button className="primary-button" onClick={onSaveOverall}>完成本周周检<Check size={18} /></button></div>
    </section>
  )
}

function RangeField({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) {
  return <div className="range-field"><div><label htmlFor={`range-${label}`}>{label}</label><span>1 很低 · 10 很好</span><output htmlFor={`range-${label}`}>{value || '—'}<small> / 10</small></output></div><input id={`range-${label}`} aria-label={`${label}评分`} type="range" min="1" max="10" step="1" value={value || 5} onChange={(event) => onChange(Number(event.target.value))} /><div className="range-ticks">{[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((tick) => <span key={tick}>{tick}</span>)}</div></div>
}

function ReflectionField({ number, title, question, value, onChange, placeholder }: { number: string; title: string; question: string; value: string; onChange: (value: string) => void; placeholder: string }) {
  return <div className="form-section reflection-section"><div className="form-section-title"><span>{number}</span><div><h3>{title}</h3><p>{question}</p></div></div><textarea aria-label={title} value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} rows={4} maxLength={800} /><div className="character-count">{value.length} / 800</div></div>
}
