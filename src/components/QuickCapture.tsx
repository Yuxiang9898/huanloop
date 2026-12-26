import { useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { Lightbulb, Trophy, TriangleAlert, X } from 'lucide-react'
import type { Domain, QuickNote, QuickNoteKind } from '../types'

const kinds: { id: QuickNoteKind; label: string; icon: typeof Trophy }[] = [
  { id: 'win', label: '成就', icon: Trophy },
  { id: 'blocker', label: '卡点', icon: TriangleAlert },
  { id: 'idea', label: '想法', icon: Lightbulb },
]

export function QuickCapture({ open, onOpenChange, domains, onSave }: { open: boolean; onOpenChange: (open: boolean) => void; domains: Domain[]; onSave: (note: QuickNote) => void }) {
  const [kind, setKind] = useState<QuickNoteKind>('win')
  const [domainId, setDomainId] = useState(domains[0]?.id ?? '')
  const [text, setText] = useState('')


  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className="dialog-content quick-dialog">
          <form onSubmit={(event) => {
            event.preventDefault()
            onSave({ id: `note-${Date.now()}`, domainId, kind, text: text.trim(), createdAt: new Date().toISOString() })
            onOpenChange(false)
          }}>
            <div className="dialog-head"><div><span className="section-index">CAPTURE NOW, REVIEW LATER</span><Dialog.Title>先记下来，周检再整理。</Dialog.Title><Dialog.Description>不用组织语言，也不用马上反思。几秒钟留住事实就够。</Dialog.Description></div><Dialog.Close className="dialog-close" aria-label="关闭速记"><X size={20} /></Dialog.Close></div>
            <div className="dialog-body">
              <div className="capture-kinds" aria-label="速记类型">
                {kinds.map((item) => { const Icon = item.icon; return <button type="button" key={item.id} className={kind === item.id ? 'active' : ''} aria-pressed={kind === item.id} onClick={() => setKind(item.id)}><Icon size={18} />{item.label}</button> })}
              </div>
              <label className="capture-domain">归入领域<select value={domainId} onChange={(event) => setDomainId(event.target.value)}>{domains.map((domain) => <option key={domain.id} value={domain.id}>{domain.name}</option>)}</select></label>
              <label className="capture-text">发生了什么？<textarea required autoFocus maxLength={300} rows={5} value={text} onChange={(event) => setText(event.target.value)} placeholder={kind === 'win' ? '例如：今天练后记得补了蛋白饮……' : kind === 'blocker' ? '例如：加班到十点，睡前仍然很兴奋……' : '例如：也许可以把学习固定在周日午后……'} /></label>
              <div className="capture-meta"><span>{text.length} / 300</span><span>将保存到当前选中的那一周</span></div>
            </div>
            <div className="dialog-footer"><button className="primary-button" type="submit" disabled={!text.trim()}>保存速记</button></div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
