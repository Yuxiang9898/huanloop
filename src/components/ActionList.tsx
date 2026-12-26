import { ArrowRight, Check, CircleDashed, CircleX, Minus } from 'lucide-react'
import type { ActionItem, ActionMissReason, ActionStatus, Domain, WeekEntry } from '../types'
import { DomainIcon } from './DomainIcon'

const statuses: { id: ActionStatus; label: string; icon: typeof Check }[] = [
  { id: 'done', label: '完成', icon: Check },
  { id: 'partial', label: '部分', icon: Minus },
  { id: 'missed', label: '未做', icon: CircleX },
  { id: 'pending', label: '待定', icon: CircleDashed },
]

const missReasons: { id: ActionMissReason; label: string }[] = [
  { id: 'no_time', label: '没时间' },
  { id: 'low_energy', label: '状态差' },
  { id: 'too_big', label: '目标太大' },
  { id: 'forgot', label: '忘了' },
  { id: 'gave_up', label: '主动放弃' },
]

export function ActionList({ domains, entry, domainId, onStatus, onCarry, onMissReason }: {
  domains: Domain[]
  entry: WeekEntry
  domainId?: string
  onStatus: (actionId: string, status: ActionStatus) => void
  onCarry?: (action: ActionItem) => void
  onMissReason?: (actionId: string, reason: ActionMissReason | undefined) => void
}) {
  const actions = entry.actions.filter((action) => !domainId || action.domainId === domainId)
  if (!actions.length) return <div className="action-empty">上周没有为这一域留下行动。没有结转，也是一种清晰。</div>
  return (
    <div className="action-list">
      {actions.map((action) => {
        const domain = domains.find((item) => item.id === action.domainId)
        return (
          <div className={`action-item action-${action.status}`} key={action.id}>
            <div className="action-copy">
              <span>{domain && <DomainIcon id={domain.id} size={18} />}{domain?.name ?? '其他'}</span>
              <div>
                <p>{action.text}</p>
                {action.trigger && <small className="action-trigger">触发场景：{action.trigger}</small>}
              </div>
            </div>
            <div className="action-status-group" aria-label={`${action.text}的完成状态`}>
              {statuses.map((status) => {
                const Icon = status.icon
                return <button key={status.id} className={action.status === status.id ? 'active' : ''} aria-pressed={action.status === status.id} onClick={() => onStatus(action.id, status.id)}><Icon size={14} />{status.label}</button>
              })}
            </div>
            {action.status === 'missed' && onMissReason && (
              <div className="miss-reason-row" aria-label="未完成原因（可选）">
                <small>原因（可选，不评分）：</small>
                {missReasons.map((item) => (
                  <button key={item.id} className={action.missReason === item.id ? 'active' : ''} aria-pressed={action.missReason === item.id} onClick={() => onMissReason(action.id, action.missReason === item.id ? undefined : item.id)}>{item.label}</button>
                ))}
              </div>
            )}
            {onCarry && ['partial', 'missed'].includes(action.status) && <button className="carry-action" onClick={() => onCarry(action)}>转为下一次周检的候选动作<ArrowRight size={14} /></button>}
          </div>
        )
      })}
    </div>
  )
}
