import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent, FormEvent } from 'react'
import { ArrowLeft, ArrowRight, CalendarDays, Compass, Download, FileUp, MoonStar, PenLine, Plus, Trash2, TriangleAlert } from 'lucide-react'
import { addDays, format } from 'date-fns'
import type { AppData, DiaryEntry } from '../types'
import { appendUniqueBlocks, computeDiaryImport, createDiaryMarkdown, diaryEntriesForWeek, diaryStats, diaryWeekday, inferYearFromFilename, parseDiaryMarkdownDetailed, todayKey } from '../lib/diary'
import type { UnassignedDiaryChunk } from '../lib/diary'
import { ensureEntry, weekLabel } from '../lib/week'

type ImportPreviewState = {
  name: string
  entries: DiaryEntry[]
  unassigned: UnassignedDiaryChunk[]
  frontmatterRemoved: boolean
  assignments: Record<string, string>
}

const UNSAVED_CONFIRM = '有未保存修改，离开将丢失，确定继续吗？'

type Props = {
  data: AppData
  weekKey: string
  selectedDate: string
  onSelectDate: (date: string) => void
  onDirtyChange: (dirty: boolean) => void
  onSave: (entry: DiaryEntry) => void
  onDelete: (date: string) => void
  onImport: (entries: DiaryEntry[]) => void
  onOpenWeek: () => void
  notify: (message: string) => void
}

export function DiaryView({ data, weekKey, selectedDate, onSelectDate, onDirtyChange, onSave, onDelete, onImport, onOpenWeek, notify }: Props) {
  const selectedEntry = data.diary[selectedDate]
  const [draftState, setDraftState] = useState({ date: selectedDate, text: selectedEntry?.content ?? '' })
  const draft = draftState.date === selectedDate ? draftState.text : (selectedEntry?.content ?? '')
  const dirty = draft.trim() !== (selectedEntry?.content ?? '').trim()

  const [quickLine, setQuickLine] = useState('')
  const [evening, setEvening] = useState({ highlight: '', drift: '', tomorrow: '' })
  const [importPreview, setImportPreview] = useState<ImportPreviewState | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const weekEntries = diaryEntriesForWeek(data.diary, weekKey)
  const recentEntries = Object.values(data.diary).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 10)
  const stats = diaryStats(data.diary)
  const currentWeekEntry = ensureEntry(data.entries[weekKey], data.domains)
  const focusDomains = data.domains.filter((domain) => currentWeekEntry.reviews[domain.id]?.next?.trim())

  useEffect(() => { onDirtyChange(dirty) }, [dirty, onDirtyChange])
  useEffect(() => () => onDirtyChange(false), [onDirtyChange])
  useEffect(() => {
    if (!dirty) return
    const handler = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [dirty])

  const confirmDiscard = () => !dirty || window.confirm(UNSAVED_CONFIRM)

  const changeDate = (nextDate: string): boolean => {
    if (nextDate === selectedDate) return true
    if (!confirmDiscard()) return false
    setDraftState({ date: nextDate, text: data.diary[nextDate]?.content ?? '' })
    onSelectDate(nextDate)
    return true
  }

  const appendToDiary = (date: string, block: string, message: string) => {
    const existingSaved = data.diary[date]?.content ?? ''
    const mergedSaved = appendUniqueBlocks(existingSaved, [block])
    onSave({ date, content: mergedSaved, updatedAt: new Date().toISOString() })
    if (date === selectedDate) {
      setDraftState({ date: selectedDate, text: appendUniqueBlocks(draft, [block]) })
    }
    notify(message)
  }

  const submitQuickLine = (event: FormEvent) => {
    event.preventDefault()
    const text = quickLine.trim()
    if (!text) return
    const time = format(new Date(), 'HH:mm')
    appendToDiary(selectedDate, `- ${time} ${text}`, `已按 ${time} 时间戳追加到日记`)
    setQuickLine('')
  }

  const submitEvening = (event: FormEvent) => {
    event.preventDefault()
    const lines = [
      evening.highlight.trim() && `- 记住的一件事：${evening.highlight.trim()}`,
      evening.drift.trim() && `- 偏离节奏的地方：${evening.drift.trim()}`,
      evening.tomorrow.trim() && `- 明天第一个动作：${evening.tomorrow.trim()}`,
    ].filter(Boolean) as string[]
    if (!lines.length) {
      notify('三句里至少写一句再保存，空白也是一种诚实')
      return
    }
    appendToDiary(todayKey(), `晚间收口：\n${lines.join('\n')}`, '晚间收口已写入今天的日记')
    setEvening({ highlight: '', drift: '', tomorrow: '' })
  }

  const moveDate = (amount: number) => {
    changeDate(format(addDays(new Date(`${selectedDate}T12:00:00`), amount), 'yyyy-MM-dd'))
  }

  const openEditor = (date: string) => {
    if (!changeDate(date)) return
    window.requestAnimationFrame(() => document.querySelector('.diary-editor-card')?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  }

  const handleFile = async (file: File) => {
    const isImage = file.type.startsWith('image/') || /\.(png|jpe?g|gif|webp|heic|bmp)$/i.test(file.name)
    if (isImage) {
      notify('目前只支持文本 Markdown／TXT 文件，暂不支持图片导入或 OCR 识别')
      return
    }
    if (!/\.(md|markdown|txt)$/i.test(file.name) && file.type && !file.type.startsWith('text/')) {
      notify('目前只支持文本 Markdown（.md／.markdown）或 .txt 文件')
      return
    }
    const result = parseDiaryMarkdownDetailed(await file.text(), { defaultYear: inferYearFromFilename(file.name) ?? new Date().getFullYear(), today: new Date() })
    if (!result.entries.length && !result.unassigned.length) {
      notify('文件里没有可识别的日记正文或日期内容')
      return
    }
    setImportPreview({ name: file.name, entries: result.entries, unassigned: result.unassigned, frontmatterRemoved: result.frontmatterRemoved, assignments: {} })
  }

  const { items: importComputed, overwriteCount } = importPreview
    ? computeDiaryImport(importPreview.entries, importPreview.unassigned, importPreview.assignments, data.diary)
    : { items: [] as DiaryEntry[], overwriteCount: 0 }

  const exportAll = () => {
    const entries = Object.values(data.diary).sort((a, b) => a.date.localeCompare(b.date))
    if (!entries.length) {
      notify('还没有日记可以导出')
      return
    }
    download(`回环日记-全部-${todayKey()}.md`, createDiaryMarkdown(entries, '回环日记 · 全部'))
    notify('全部日记已导出')
  }

  const exportWeek = () => {
    if (!weekEntries.length) {
      notify('本周还没有日记可以导出')
      return
    }
    download(`回环日记-${weekKey}.md`, createDiaryMarkdown(weekEntries, `回环日记 · ${weekLabel(weekKey)}`))
    notify('本周日记已导出')
  }

  return (
    <div className="view diary-view">
      <section className="diary-hero" aria-labelledby="diary-title">
        <div>
          <span className="eyebrow">DAILY SOURCE · MARKDOWN FIRST</span>
          <h1 id="diary-title">先写日记，<span className="serif-accent">再做周检。</span></h1>
          <p>日记是这个系统的原始记录：可以直接写、导入 Markdown 文件，也可以随时导出。周检、消费和 Kimi 总结都从事实开始。</p>
        </div>
        <div className="diary-hero-panel">
          <span><PenLine size={18} />今天</span>
          <strong>{format(new Date(), 'M月d日')}<small>{diaryWeekday(todayKey())}</small></strong>
          <div>
            <button className="primary-button" onClick={() => openEditor(todayKey())}>写今天的日记</button>
            <button className="diary-import-button" onClick={() => fileInputRef.current?.click()}><FileUp size={17} />导入 Markdown 日记</button>
          </div>
        </div>
      </section>

      <input ref={fileInputRef} className="visually-hidden" type="file" accept=".md,.markdown,.txt,text/markdown,text/plain,image/*" onChange={(event: ChangeEvent<HTMLInputElement>) => { const file = event.target.files?.[0]; if (file) void handleFile(file); event.target.value = '' }} />

      {importPreview && (
        <section className="diary-import-panel" aria-labelledby="import-preview-title">
          <div className="section-heading compact">
            <div><span className="section-index">IMPORT PREVIEW</span><h2 id="import-preview-title">导入预览 · {importPreview.name}</h2></div>
            <span className="chart-unit">确认后才会写入本地</span>
          </div>
          <p className="import-summary">
            最终合并 {importComputed.length} 天日记（文件识别到 {importPreview.entries.length} 天{importPreview.entries.length ? `：${importPreview.entries[0].date} — ${importPreview.entries[importPreview.entries.length - 1].date}` : ''}）
            {overwriteCount > 0 ? `，其中 ${overwriteCount} 天已有日记，将在原正文后追加合并、不覆盖旧内容` : ''}
            {importPreview.frontmatterRemoved ? '，文件顶部 frontmatter 已忽略' : ''}。
          </p>
          {importComputed.length > 0 && (
            <div className="import-entry-list">
              {importComputed.map((entry) => (
                <div key={entry.date} className="import-entry-row">
                  <strong>{entry.date}<small>{diaryWeekday(entry.date)}</small></strong>
                  <p>{entry.content.slice(0, 70)}{entry.content.length > 70 ? '…' : ''}</p>
                  <small>{data.diary[entry.date] ? '追加合并到已有日记' : '新增日记'} · {entry.content.length} 字</small>
                </div>
              ))}
            </div>
          )}
          {importPreview.unassigned.length > 0 && (
            <div className="unassigned-block" role="note">
              <strong><TriangleAlert size={17} />有未归属内容（{importPreview.unassigned.length} 段）</strong>
              <p>以下文字没有对应的日期标题，默认不会导入，也不会静默丢失：你可以为每一段指定归属日期后并入本次导入。若目标日期已有日记，会在保留原正文的基础上追加。</p>
              {importPreview.unassigned.map((chunk) => (
                <div className="unassigned-item" key={chunk.id}>
                  <p>{chunk.text}</p>
                  <label>归属日期<input type="date" value={importPreview.assignments[chunk.id] ?? ''} onChange={(event) => setImportPreview({ ...importPreview, assignments: { ...importPreview.assignments, [chunk.id]: event.target.value } })} /></label>
                </div>
              ))}
            </div>
          )}
          <div className="import-panel-actions">
            <button className="primary-button" disabled={!importComputed.length} onClick={() => { onImport(importComputed); setImportPreview(null) }}>确认导入 {importComputed.length} 篇日记（追加合并）</button>
            <button className="text-button" onClick={() => setImportPreview(null)}>取消导入</button>
          </div>
        </section>
      )}

      <section className="quick-journal-card" aria-labelledby="quick-journal-title">
        <div className="section-heading compact"><div><span className="section-index">QUICK CAPTURE</span><h2 id="quick-journal-title">快速记一句</h2></div><span className="chart-unit">追加到 {selectedDate === todayKey() ? '今天' : selectedDate}</span></div>
        <form onSubmit={submitQuickLine} className="quick-journal-form">
          <input value={quickLine} onChange={(event) => setQuickLine(event.target.value)} maxLength={300} enterKeyHint="send" placeholder="此刻发生了什么？一句话就够，自动带上时间戳……" aria-label="快速记一句内容" />
          <button className="primary-button" type="submit" disabled={!quickLine.trim()}><Plus size={18} />记入</button>
        </form>
      </section>

      <section className="today-focus-card" aria-labelledby="today-focus-title">
        <div className="today-focus-head"><Compass size={18} /><span id="today-focus-title">来自上次周检的整周重点</span></div>
        {currentWeekEntry.overall.focus.trim() ? <strong className="today-focus-text">{currentWeekEntry.overall.focus}</strong> : <p className="today-focus-empty">还没有写下整周唯一重点。只守一件事，比同时守十件事更容易做到。</p>}
        {focusDomains.length > 0 && (
          <ul className="today-focus-actions">
            {focusDomains.slice(0, 3).map((domain) => {
              const review = currentWeekEntry.reviews[domain.id]
              return <li key={domain.id}><span>{domain.name}</span><div>{review.next}{review.nextTrigger && <small>触发：{review.nextTrigger}</small>}</div></li>
            })}
          </ul>
        )}
        <button className="text-button" onClick={onOpenWeek}>{currentWeekEntry.overall.focus || focusDomains.length ? '去「本周」调整焦点与行动' : '去写下本周焦点'}<ArrowRight size={15} /></button>
      </section>

      <details className="evening-wrap-card">
        <summary><MoonStar size={18} /><span>晚间 60 秒收口（三句短答，可只填一句）</span></summary>
        <form onSubmit={submitEvening} className="evening-wrap-form">
          <label>今天最值得记住的一件事<input value={evening.highlight} maxLength={120} onChange={(e) => setEvening({ ...evening, highlight: e.target.value })} placeholder="不论大小……" /></label>
          <label>哪里偏离了节奏<input value={evening.drift} maxLength={120} onChange={(e) => setEvening({ ...evening, drift: e.target.value })} placeholder="比如睡前又刷了半小时手机……" /></label>
          <label>明天第一个动作<input value={evening.tomorrow} maxLength={120} onChange={(e) => setEvening({ ...evening, tomorrow: e.target.value })} placeholder="明天起床/上班后先做什么……" /></label>
          <button className="secondary-button" type="submit">写入今天的日记</button>
        </form>
      </details>

      <section className="diary-stats" aria-label="日记统计">
        <div><CalendarDays size={21} /><span>已记录</span><strong>{stats.total}<small>天</small></strong></div>
        <div><PenLine size={21} /><span>累计字数</span><strong>{stats.characters}<small>字</small></strong></div>
        <div><FileUp size={21} /><span>本周日记</span><strong>{weekEntries.length}<small>篇</small></strong></div>
        <div><Download size={21} /><span>最近记录</span><strong>{stats.latest ? format(new Date(`${stats.latest}T12:00:00`), 'M.d') : '—'}<small>{stats.latest ? diaryWeekday(stats.latest) : ''}</small></strong></div>
      </section>

      <div className="diary-layout">
        <DiaryEditor
          key={selectedDate}
          date={selectedDate}
          entry={selectedEntry}
          draft={draft}
          dirty={dirty}
          onDraftChange={(text) => setDraftState({ date: selectedDate, text })}
          onMoveDate={moveDate}
          onSave={onSave}
          onDelete={onDelete}
        />

        <aside className="diary-side" aria-label="导入导出与日记列表">
          <section className="diary-tool-card">
            <div className="section-heading compact"><div><span className="section-index">IMPORT / EXPORT</span><h2>Markdown 进出</h2></div></div>
            <p>支持宽松日期格式：<code>2026-12-18</code>、<code>2026.12.18</code>、<code>2026/12/18</code>、<code>2026年12月18日</code>、全角数字，以及 <code>【】</code>、<code>**加粗**</code>、<code>- 列表</code>、<code>Day </code> 等装饰；不强制 <code>##</code> 标题，可带或不带星期。</p>
            <p>也支持 <code>**12.01周二**</code>、<code>12月1日</code>、<code>12-01</code> 等无年份月日标题：年份优先取文件名（如 <code>2026-12日记.md</code> 取 2026），否则取当前年并按跨年规则校正。自动忽略 YAML frontmatter 和本应用导出的前言行；同日重复内容按段落去重追加，不覆盖已有正文。仅支持文本，暂不支持图片 OCR。</p>
            <div className="diary-tool-actions">
              <button className="secondary-button" onClick={() => fileInputRef.current?.click()}><FileUp size={16} />选择 .md／.txt 文件</button>
              <button className="secondary-button" onClick={exportWeek}><Download size={16} />导出本周</button>
              <button className="secondary-button" onClick={exportAll}><Download size={16} />导出全部</button>
            </div>
          </section>

          <section className="diary-list-card">
            <div className="section-heading compact"><div><span className="section-index">RECENT</span><h2>最近日记</h2></div><span className="chart-unit">{recentEntries.length} 篇</span></div>
            <div className="diary-list">
              {recentEntries.map((entry) => (
                <button key={entry.date} className={entry.date === selectedDate ? 'diary-row active' : 'diary-row'} onClick={() => openEditor(entry.date)}>
                  <span><strong>{format(new Date(`${entry.date}T12:00:00`), 'M月d日')}</strong><small>{diaryWeekday(entry.date)}</small></span>
                  <p>{entry.content.trim().slice(0, 44) || '空白日记'}{entry.content.trim().length > 44 ? '…' : ''}</p>
                  <small>{entry.content.trim().length} 字</small>
                </button>
              ))}
              {!recentEntries.length && <div className="empty-state">写下第一篇日记后，这里会形成你的原始记录。</div>}
            </div>
          </section>
        </aside>
      </div>
    </div>
  )
}

function DiaryEditor({ date, entry, draft, dirty, onDraftChange, onMoveDate, onSave, onDelete }: {
  date: string
  entry?: DiaryEntry
  draft: string
  dirty: boolean
  onDraftChange: (text: string) => void
  onMoveDate: (amount: number) => void
  onSave: (entry: DiaryEntry) => void
  onDelete: (date: string) => void
}) {
  const trimmed = draft.trim()

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!trimmed && !entry) return
    if (!trimmed && entry) {
      if (window.confirm('这一天内容为空，要删除这篇日记吗？')) {
        onDraftChange('')
        onDelete(date)
      }
      return
    }
    onSave({ date, content: trimmed, updatedAt: new Date().toISOString() })
  }

  return (
    <section className="diary-editor-card" aria-labelledby="diary-editor-title">
      <div className="diary-date-bar">
        <button type="button" aria-label="前一天" onClick={() => onMoveDate(-1)}><ArrowLeft size={18} /></button>
        <div><span className="section-index">{date === todayKey() ? 'TODAY' : 'DIARY DATE'}</span><h2 id="diary-editor-title">{format(new Date(`${date}T12:00:00`), 'yyyy年M月d日')}<small>{diaryWeekday(date)}</small></h2></div>
        <button type="button" aria-label="后一天" onClick={() => onMoveDate(1)}><ArrowRight size={18} /></button>
      </div>
      <form onSubmit={submit}>
        <textarea value={draft} onChange={(event) => onDraftChange(event.target.value)} rows={14} placeholder={'今天发生了什么？\n\n可以随手写事实、消费、睡眠、训练、工作卡点。之后导出 Markdown，或让周检从这里提取。'} />
        <div className="diary-editor-footer">
          <span>{trimmed.length} 字{entry?.updatedAt ? ` · 上次保存 ${format(new Date(entry.updatedAt), 'M月d日 HH:mm')}` : ''}{dirty ? ' · 未保存' : ''}</span>
          <div>
            {entry && <button type="button" className="diary-delete" onClick={() => { if (window.confirm(`删除 ${date} 的日记吗？`)) { onDraftChange(''); onDelete(date) } }}><Trash2 size={16} />删除</button>}
            <button className="primary-button" type="submit" disabled={!dirty}>{entry ? '保存修改' : '保存日记'}</button>
          </div>
        </div>
      </form>
    </section>
  )
}

function download(filename: string, content: string) {
  const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  URL.revokeObjectURL(url)
}
