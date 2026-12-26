import { useEffect, useRef, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { Download, History, Pencil, Plus, RotateCcw, ShieldCheck, Trash2, Upload, X } from 'lucide-react'
import type { AppData, AppSettings, Domain, Metric } from '../types'
import { normalizeAppData } from '../lib/week'
import { listSnapshots, saveSnapshot, type DataSnapshot } from '../lib/storage'
import { DomainIcon } from './DomainIcon'

const LAST_BACKUP_KEY = 'huanloop-last-backup-at'

type ImportCandidate = {
  fileName: string
  incoming: AppData
}

function computeBackupDiff(current: AppData, incoming: AppData) {
  const currentWeekKeys = new Set(Object.keys(current.entries))
  const incomingWeekKeys = new Set(Object.keys(incoming.entries))
  const currentDiaryKeys = new Set(Object.keys(current.diary))
  const incomingDiaryKeys = new Set(Object.keys(incoming.diary))
  const weeks = [...incomingWeekKeys]
  const diaries = [...incomingDiaryKeys]
  return {
    incomingWeeks: weeks.length,
    newWeeks: weeks.filter((key) => !currentWeekKeys.has(key)).length,
    overwriteWeeks: weeks.filter((key) => currentWeekKeys.has(key)).length,
    currentOnlyWeeks: [...currentWeekKeys].filter((key) => !incomingWeekKeys.has(key)).length,
    incomingDiary: diaries.length,
    newDiary: diaries.filter((key) => !currentDiaryKeys.has(key)).length,
    overwriteDiary: diaries.filter((key) => currentDiaryKeys.has(key)).length,
    currentOnlyDiary: [...currentDiaryKeys].filter((key) => !incomingDiaryKeys.has(key)).length,
  }
}

type Props = {
  data: AppData
  onSaveDomain: (domain: Domain, isNew: boolean) => void
  onDeleteDomain: (id: string) => void
  onImport: (data: AppData) => void
  onSettingsChange: (settings: AppSettings) => void
  onResetRecords: () => void
  onRestoreTrash: (trashId: string) => void
  notify: (message: string) => void
}

export function FrameworkView({ data, onSaveDomain, onDeleteDomain, onImport, onSettingsChange, onResetRecords, onRestoreTrash, notify }: Props) {
  const [editing, setEditing] = useState<Domain | null>(null)
  const [isNew, setIsNew] = useState(false)
  const [lastBackupAt, setLastBackupAt] = useState(() => localStorage.getItem(LAST_BACKUP_KEY) ?? '')
  const [importCandidate, setImportCandidate] = useState<ImportCandidate | null>(null)
  const [snapshots, setSnapshots] = useState<DataSnapshot[]>([])
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let active = true
    void listSnapshots().then((items) => { if (active) setSnapshots(items) }).catch(() => {})
    return () => { active = false }
  }, [])

  const openNew = () => {
    setIsNew(true)
    setEditing({
      id: `custom-${Date.now()}`, name: '', code: 'CUSTOM', description: '定义这个领域对你意味着什么',
      metrics: [{ id: `metric-${Date.now()}`, label: '关键行动', target: 1, unit: '次' }],
      prompts: { win: '本周最值得记录的成就是什么？', reflection: '哪里卡住了，原因是什么？', next: '下周最重要的一个动作是什么？' },
    })
  }

  const backup = () => {
    const now = new Date().toISOString()
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `回环-数据备份-${now.slice(0, 10)}.json`
    anchor.click()
    URL.revokeObjectURL(url)
    localStorage.setItem(LAST_BACKUP_KEY, now)
    setLastBackupAt(now)
    notify('完整 JSON 数据备份已下载')
  }

  const importBackup = async (file?: File) => {
    if (!file) return
    try {
      const parsed = normalizeAppData(JSON.parse(await file.text()))
      if (!parsed) throw new Error('invalid')
      setImportCandidate({ fileName: file.name, incoming: { ...parsed, isDemo: false } })
    } catch {
      notify('无法读取：请选择回环导出的 JSON 备份')
    } finally {
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const diff = importCandidate ? computeBackupDiff(data, importCandidate.incoming) : null
  const lastBackupDate = lastBackupAt ? new Date(lastBackupAt) : null
  const daysSinceBackup = lastBackupDate && !Number.isNaN(lastBackupDate.getTime()) ? Math.floor((Date.now() - lastBackupDate.getTime()) / 86400000) : null
  const hasPersonalData = !data.isDemo || Object.keys(data.diary).length > 0
  const backupOverdue = daysSinceBackup === null ? hasPersonalData : daysSinceBackup > 14

  return (
    <div className="view framework-view">
      <div className="view-intro framework-intro">
        <span className="eyebrow">YOUR PERSONAL OPERATING SYSTEM</span>
        <h1>框架服务于你，<span className="serif-accent">不是反过来。</span></h1>
        <p>指标贵精不贵多。只保留那些能帮助你做决定的数字和问题。</p>
        <button className="primary-button" onClick={openNew}><Plus size={18} />添加领域</button>
      </div>

      <section className="framework-list" aria-label="我的周检框架">
        {data.domains.map((domain, index) => (
          <article className="framework-row" key={domain.id}>
            <div className="framework-number">{String(index + 1).padStart(2, '0')}</div>
            <DomainIcon id={domain.id} size={26} />
            <div className="framework-copy"><span className="domain-code">{domain.code}</span><h2>{domain.name}</h2><p>{domain.description}</p></div>
            <div className="framework-metrics">
              {domain.metrics.map((metric) => <span key={metric.id}>{metric.label}<strong>{metric.target} {metric.unit}</strong></span>)}
            </div>
            <button className="icon-text-button" onClick={() => { setIsNew(false); setEditing(structuredClone(domain)) }}><Pencil size={16} />编辑</button>
          </article>
        ))}
      </section>

      <section className="rhythm-section" aria-labelledby="rhythm-title">
        <div><span className="section-index">WEEKLY RHYTHM</span><h2 id="rhythm-title">把周检放进固定节奏</h2><p>在右上角「导出」中下载日历提醒。提醒由你的系统日历执行，不依赖这个网页一直打开。</p></div>
        <div className="rhythm-fields"><label>每周复盘日<select value={data.settings.reviewDay} onChange={(event) => onSettingsChange({ ...data.settings, reviewDay: Number(event.target.value) })}><option value={0}>周日</option><option value={1}>周一</option><option value={2}>周二</option><option value={3}>周三</option><option value={4}>周四</option><option value={5}>周五</option><option value={6}>周六</option></select></label><label>提醒时间<input type="time" value={data.settings.reviewTime} onChange={(event) => onSettingsChange({ ...data.settings, reviewTime: event.target.value })} /></label></div>
      </section>

      <section className="data-section" aria-labelledby="data-title">
        <div className="data-copy">
          <span className="section-index">LOCAL FIRST</span>
          <h2 id="data-title">你的记录，归你所有</h2>
          <p>日记、周检和消费主要保存在当前浏览器的 IndexedDB（并同步保留 localStorage 镜像），不上传服务器。清理浏览器网站数据仍可能丢失，建议每两周导出一次完整 JSON 备份。</p>
          <p className={backupOverdue ? 'backup-status overdue' : 'backup-status'}><ShieldCheck size={15} />{lastBackupAt ? `上次备份：${lastBackupAt.slice(0, 10)}（${daysSinceBackup} 天前）${backupOverdue ? '，建议现在备份一次' : ''}` : hasPersonalData ? '还没有导出过备份，建议今天下载一份 JSON' : '下载首次备份后，这里会显示备份时间'}</p>
        </div>
        <div className="data-actions">
          <button className="secondary-button" onClick={backup}><Download size={17} />下载完整 JSON 备份</button>
          <button className="secondary-button" onClick={() => fileRef.current?.click()}><Upload size={17} />导入备份</button>
          <input ref={fileRef} className="visually-hidden" type="file" accept="application/json,.json" aria-label="导入回环数据备份" onChange={(event) => importBackup(event.target.files?.[0])} />
          <button className="text-button danger" onClick={onResetRecords}>清空全部记录</button>
        </div>
      </section>

      {importCandidate && diff && (
        <section className="import-diff-panel" aria-labelledby="import-diff-title">
          <div className="section-heading compact"><div><span className="section-index">BACKUP DIFF</span><h2 id="import-diff-title">导入前差异预览 · {importCandidate.fileName}</h2></div></div>
          <div className="diff-grid">
            <div><span>备份内周检</span><strong>{diff.incomingWeeks}</strong><small>新增 {diff.newWeeks} 周 · 覆盖同名周 {diff.overwriteWeeks} 周</small></div>
            <div><span>备份内日记</span><strong>{diff.incomingDiary}</strong><small>新增 {diff.newDiary} 篇 · 覆盖同日 {diff.overwriteDiary} 篇</small></div>
            <div><span>仅当前浏览器有的记录</span><strong>{diff.currentOnlyWeeks} 周 / {diff.currentOnlyDiary} 篇</strong><small>合并导入会保留；整体替换会移除</small></div>
          </div>
          <p>框架领域与设置将使用备份中的版本；演示标记在导入后会关闭。</p>
          <div className="import-panel-actions">
            <button className="primary-button" onClick={() => { onImport({ ...importCandidate.incoming, entries: { ...data.entries, ...importCandidate.incoming.entries }, diary: { ...data.diary, ...importCandidate.incoming.diary }, healthDaily: { ...(data.healthDaily ?? {}), ...(importCandidate.incoming.healthDaily ?? {}) } }); setImportCandidate(null); notify('备份已合并导入，当前独有的记录已保留') }}>合并导入（推荐）</button>
            <button className="secondary-button" onClick={() => { if (window.confirm('整体替换会用备份完全替换当前浏览器的全部周检与日记，包括上面列出的当前独有记录。确定继续吗？')) { onImport({ ...importCandidate.incoming, isDemo: false }); setImportCandidate(null); notify('备份已整体替换导入') } }}>整体替换导入</button>
            <button className="text-button" onClick={() => setImportCandidate(null)}>取消</button>
          </div>
        </section>
      )}

      <section className="snapshot-section" aria-labelledby="snapshot-title">
        <div className="section-heading">
          <div><span className="section-index">LOCAL SNAPSHOTS</span><h2 id="snapshot-title">本地快照与回收站</h2><p>每次数据变更都会实时自动保存到 IndexedDB；此外系统按小时和关键操作（导入备份、清理、清空前）留存整库快照，最多保留最近 15 份。</p></div>
          <button className="secondary-button" onClick={() => { void saveSnapshot(data, '手动快照').then(() => listSnapshots()).then((items) => { setSnapshots(items); notify('已创建一份本地快照') }).catch(() => notify('快照保存失败，请改用下载 JSON 备份')) }}><History size={16} />立即存一份快照</button>
        </div>
        <div className="snapshot-list">
          {snapshots.length ? snapshots.slice(0, 8).map((item) => (
            <div className="snapshot-row" key={item.id}>
              <span><strong>{item.label}</strong><small>{new Date(item.createdAt).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })} · {Object.keys(item.data.diary).length} 篇日记</small></span>
              <button className="text-button" onClick={() => { if (window.confirm(`恢复到 ${new Date(item.createdAt).toLocaleString('zh-CN')} 的快照？当前状态会先自动另存一份快照。`)) { onImport(structuredClone(item.data)); notify('已恢复到所选快照') } }}><RotateCcw size={14} />恢复</button>
            </div>
          )) : <p className="empty-inline">还没有本地快照。你的每次编辑都会自动保存到 IndexedDB；整库历史快照按小时或关键操作留存，也可以点上方「立即存一份快照」手动创建。</p>}
        </div>

        <div className="trash-block">
          <h3><Trash2 size={16} />日记回收站（保留最近 20 篇删除记录）</h3>
          {(data.trash ?? []).length ? (
            <div className="snapshot-list">
              {(data.trash ?? []).map((item) => (
                <div className="snapshot-row" key={item.id}>
                  <span><strong>{item.label}</strong><small>{item.diary.content.slice(0, 40)} · 删除于 {new Date(item.deletedAt).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</small></span>
                  <button className="text-button" onClick={() => onRestoreTrash(item.id)}>恢复日记</button>
                </div>
              ))}
            </div>
          ) : <p className="empty-inline">回收站是空的。之后删除日记会先移到这里，不会立刻永久消失。</p>}
        </div>
      </section>

      <Dialog.Root open={!!editing} onOpenChange={(open) => { if (!open) setEditing(null) }}>
        <Dialog.Portal>
          <Dialog.Overlay className="dialog-overlay" />
          <Dialog.Content className="dialog-content">
            {editing && (
              <form onSubmit={(event) => { event.preventDefault(); onSaveDomain(editing, isNew); setEditing(null) }}>
                <div className="dialog-head"><div><span className="section-index">FRAMEWORK EDITOR</span><Dialog.Title>{isNew ? '添加一个领域' : `编辑「${editing.name}」`}</Dialog.Title><Dialog.Description>设置每周要检查的指标与反思问题。</Dialog.Description></div><Dialog.Close className="dialog-close" aria-label="关闭编辑"><X size={20} /></Dialog.Close></div>
                <div className="dialog-body">
                  <div className="field-grid">
                    <label>领域名称<input required maxLength={12} value={editing.name} onChange={(event) => setEditing({ ...editing, name: event.target.value })} placeholder="例如：关系" /></label>
                    <label>一句话定义<input required maxLength={40} value={editing.description} onChange={(event) => setEditing({ ...editing, description: event.target.value })} /></label>
                  </div>
                  <div className="editor-section"><div className="editor-section-head"><h3>进度指标</h3><button type="button" className="text-link" onClick={() => setEditing({ ...editing, metrics: [...editing.metrics, { id: `metric-${Date.now()}`, label: '新指标', target: 1, unit: '次' }] })}><Plus size={15} />添加指标</button></div>
                    {editing.metrics.map((metric, metricIndex) => (
                      <div className="metric-editor" key={metric.id}>
                        <label>指标<input required value={metric.label} onChange={(event) => setEditing(updateMetric(editing, metricIndex, { label: event.target.value }))} /></label>
                        <label>周目标<input required type="number" min="0.1" step="0.1" value={metric.target} onChange={(event) => setEditing(updateMetric(editing, metricIndex, { target: Math.max(0.1, Number(event.target.value) || 1) }))} /></label>
                        <label>单位<input required maxLength={6} value={metric.unit} onChange={(event) => setEditing(updateMetric(editing, metricIndex, { unit: event.target.value }))} /></label>
                        <button type="button" className="remove-metric" disabled={editing.metrics.length === 1} aria-label={`删除${metric.label}`} onClick={() => setEditing({ ...editing, metrics: editing.metrics.filter((_, index) => index !== metricIndex) })}><Trash2 size={17} /></button>
                      </div>
                    ))}
                  </div>
                  <div className="editor-section"><h3>反思问题</h3><label>成就<input required value={editing.prompts.win} onChange={(event) => setEditing({ ...editing, prompts: { ...editing.prompts, win: event.target.value } })} /></label><label>反思<input required value={editing.prompts.reflection} onChange={(event) => setEditing({ ...editing, prompts: { ...editing.prompts, reflection: event.target.value } })} /></label><label>下周动作<input required value={editing.prompts.next} onChange={(event) => setEditing({ ...editing, prompts: { ...editing.prompts, next: event.target.value } })} /></label></div>
                </div>
                <div className="dialog-footer">
                  {!isNew && <button type="button" className="text-button danger" disabled={data.domains.length === 1} onClick={() => { if (window.confirm(`确定删除「${editing.name}」领域吗？历史记录中的该领域也将不再显示。`)) { onDeleteDomain(editing.id); setEditing(null) } }}>删除领域</button>}
                  <button className="primary-button" type="submit">保存框架</button>
                </div>
              </form>
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  )
}

function updateMetric(domain: Domain, index: number, patch: Partial<Metric>): Domain {
  return { ...domain, metrics: domain.metrics.map((metric, metricIndex) => metricIndex === index ? { ...metric, ...patch } : metric) }
}

