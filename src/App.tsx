import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { CalendarDays, ChartNoAxesCombined, Check, ChevronLeft, ChevronRight, ClipboardCheck, Download, HeartPulse, LayoutGrid, NotebookPen, Plus, ReceiptText, RefreshCw, Settings2 } from 'lucide-react'
import { WeekView } from './components/WeekView'
import { ReviewView } from './components/ReviewView'
import { FrameworkView } from './components/FrameworkView'
import { QuickCapture } from './components/QuickCapture'
import { ExportMenu } from './components/ExportMenu'
import { useWeeklyStore } from './hooks/useWeeklyStore'
import { createDemoData, currentMonday, ensureEntry, mondayFromKey, moveWeek, weekKeyFor, weekLabel, weekNumber } from './lib/week'
import { clearDemoData, findUncertainDemoWeeks } from './lib/demo-cleanup'
import { mondayKeyForDate, todayKey } from './lib/diary'
import { addDays, format } from 'date-fns'
import { expenseDuplicateKey } from './lib/expenses'
import { mergeDailyHealthRecords } from './lib/health-import'
import { saveSnapshot } from './lib/storage'
import type { FactCandidate } from './lib/candidates'
import type { ActionItem, ActionMissReason, ActionStatus, AppData, AppSettings, DailyHealthRecord, DiaryEntry, DomainReview, ExpenseItem, FutureGoal, HealthSnapshot, OverallReview, QuickNote, View, WeekEntry } from './types'

const DiaryView = lazy(() => import('./components/DiaryView').then((module) => ({ default: module.DiaryView })))
const TrendsView = lazy(() => import('./components/TrendsView').then((module) => ({ default: module.TrendsView })))
const HealthView = lazy(() => import('./components/HealthView').then((module) => ({ default: module.HealthView })))
const ExpensesView = lazy(() => import('./components/ExpensesView').then((module) => ({ default: module.ExpensesView })))
type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }

const navItems = [
  { id: 'diary' as View, label: '日记', icon: NotebookPen },
  { id: 'week' as View, label: '本周', icon: LayoutGrid },
  { id: 'review' as View, label: '周检', icon: ClipboardCheck },
  { id: 'trends' as View, label: '趋势', icon: ChartNoAxesCombined },
  { id: 'health' as View, label: '健康', icon: HeartPulse },
  { id: 'expenses' as View, label: '消费', icon: ReceiptText },
  { id: 'framework' as View, label: '框架', icon: Settings2 },
]

export default function App() {
  const { data, setData } = useWeeklyStore()
  const currentKey = weekKeyFor(currentMonday())
  const [view, setView] = useState<View>('diary')
  const [selectedWeek, setSelectedWeek] = useState(currentKey)
  const [activeDomainId, setActiveDomainId] = useState(data.domains[0]?.id ?? '')
  const [quickCaptureOpen, setQuickCaptureOpen] = useState(false)
  const [toast, setToast] = useState('')
  const [installPrompt, setInstallPrompt] = useState<InstallPrompt | null>(null)
  const entry = ensureEntry(data.entries[selectedWeek], data.domains)

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(''), 2600)
    return () => window.clearTimeout(timer)
  }, [toast])

  useEffect(() => {
    const handler = (event: Event) => { event.preventDefault(); setInstallPrompt(event as InstallPrompt) }
    window.addEventListener('beforeinstallprompt', handler)
    return () => window.removeEventListener('beforeinstallprompt', handler)
  }, [])

  const [selectedDate, setSelectedDate] = useState(todayKey())
  const [demoPreview, setDemoPreview] = useState<AppData | null>(null)
  const diaryDirtyRef = useRef(false)
  const handleDiaryDirtyChange = useCallback((dirty: boolean) => { diaryDirtyRef.current = dirty }, [])
  const confirmUnsavedDiaryDraft = useCallback(() => {
    if (!diaryDirtyRef.current) return true
    const ok = window.confirm('有未保存修改，离开将丢失，确定继续吗？')
    if (ok) diaryDirtyRef.current = false
    return ok
  }, [])

  const notify = (message: string) => setToast(message)
  const navigate = (next: View) => {
    if (view === 'diary' && next !== 'diary' && !confirmUnsavedDiaryDraft()) return
    setDemoPreview(null)
    setView(next)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const applySelectedWeek = (nextWeek: string) => {
    const sunday = format(addDays(mondayFromKey(nextWeek), 6), 'yyyy-MM-dd')
    const today = todayKey()
    const nextDate = selectedDate >= nextWeek && selectedDate <= sunday ? selectedDate : (today >= nextWeek && today <= sunday ? today : nextWeek)
    setSelectedWeek(nextWeek)
    setSelectedDate(nextDate)
  }

  const changeWeekBy = (amount: number) => {
    if (view === 'diary' && !confirmUnsavedDiaryDraft()) return
    applySelectedWeek(moveWeek(selectedWeek, amount))
    setDemoPreview(null)
  }

  const selectDiaryDate = (date: string) => {
    setSelectedDate(date)
    const monday = mondayKeyForDate(date)
    if (monday !== selectedWeek) setSelectedWeek(monday)
  }
  const scrollReviewTop = () => window.requestAnimationFrame(() => document.querySelector('.review-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' }))

  const updateEntry = (updater: (draft: WeekEntry) => void) => {
    setData((previous) => {
      const draft = ensureEntry(previous.entries[selectedWeek], previous.domains)
      updater(draft)
      draft.isDemo = false
      return { ...previous, isDemo: false, entries: { ...previous.entries, [selectedWeek]: { ...draft, updatedAt: new Date().toISOString() } } }
    })
  }

  const openReview = (domainId?: string) => {
    if (demoPreview) {
      notify('演示预览不会写入真实周检，请先退出预览')
      return
    }
    const nextDomain = domainId ?? data.domains.find((domain) => !entry.reviews[domain.id]?.done)?.id ?? 'overall'
    setActiveDomainId(nextDomain)
    navigate('review')
  }

  const changeReview = (domainId: string, field: keyof DomainReview, value: string | boolean) => {
    setData((previous) => {
      const draft = ensureEntry(previous.entries[selectedWeek], previous.domains)
      draft.isDemo = false
      draft.reviews[domainId] = { ...draft.reviews[domainId], [field]: value }
      const entries = { ...previous.entries, [selectedWeek]: { ...draft, updatedAt: new Date().toISOString() } }
      if (field === 'next' || field === 'nextTrigger') {
        const targetKey = moveWeek(selectedWeek, 1)
        const target = ensureEntry(previous.entries[targetKey], previous.domains)
        const actionId = `${targetKey}-${domainId}`
        const existing = target.actions.find((action) => action.id === actionId)
        target.actions = target.actions.filter((action) => action.id !== actionId)
        const text = (draft.reviews[domainId].next ?? '').trim()
        const trigger = (draft.reviews[domainId].nextTrigger ?? '').trim()
        if (text) {
          target.actions.push({ id: actionId, domainId, text, trigger: trigger || undefined, targetWeek: targetKey, status: existing?.status ?? 'pending', createdAt: existing?.createdAt ?? new Date().toISOString() })
        }
        entries[targetKey] = { ...target, updatedAt: new Date().toISOString() }
      }
      return { ...previous, isDemo: false, entries }
    })
  }

  const saveReview = (domainId: string) => {
    updateEntry((draft) => { draft.reviews[domainId].done = true })
    const index = data.domains.findIndex((domain) => domain.id === domainId)
    const next = data.domains[index + 1]
    notify(next ? `「${data.domains[index].name}」已保存，下周动作已结转` : '领域周检已保存，最后看看整周状态')
    setActiveDomainId(next?.id ?? 'overall')
    scrollReviewTop()
  }

  const saveOverall = () => {
    updateEntry((draft) => { draft.overall.done = true })
    notify('本周周检已完成，记录已归档')
    navigate('week')
  }

  const setActionStatus = (actionId: string, status: ActionStatus) => {
    updateEntry((draft) => {
      const action = draft.actions.find((item) => item.id === actionId)
      if (action) action.status = status
    })
  }

  const setActionMissReason = (actionId: string, reason: ActionMissReason | undefined) => {
    updateEntry((draft) => {
      const action = draft.actions.find((item) => item.id === actionId)
      if (action) action.missReason = reason
    })
  }

  const importHealthDaily = (records: DailyHealthRecord[]) => {
    setData((previous) => {
      const { merged } = mergeDailyHealthRecords(previous.healthDaily ?? {}, records)
      return { ...previous, isDemo: false, healthDaily: merged }
    })
  }

  const carryAction = (action: ActionItem) => {
    if (demoPreview) {
      notify('请先退出演示预览再结转行动')
      return
    }
    const currentNext = entry.reviews[action.domainId]?.next.trim()
    if (currentNext && currentNext !== action.text && !window.confirm(`这一域已有下周动作：\n${currentNext}\n\n要用“${action.text}”替换吗？`)) return
    changeReview(action.domainId, 'next', action.text)
    notify('已写入下一次周检，并结转到下周')
  }

  const addNote = (note: QuickNote) => {
    updateEntry((draft) => { draft.notes.unshift(note) })
    notify('速记已保存，周检时再整理')
  }

  const useNote = (note: QuickNote) => {
    setData((previous) => {
      const draft = ensureEntry(previous.entries[selectedWeek], previous.domains)
      draft.isDemo = false
      const target = draft.notes.find((item) => item.id === note.id)
      if (!target || target.used) return previous
      const field = note.kind === 'win' ? 'win' : note.kind === 'blocker' ? 'reflection' : 'next'
      const previousText = draft.reviews[note.domainId][field]
      const nextText = previousText.trim() ? `${previousText}\n${note.text}` : note.text
      draft.reviews[note.domainId][field] = nextText
      target.used = true
      const entries = { ...previous.entries, [selectedWeek]: { ...draft, updatedAt: new Date().toISOString() } }
      if (field === 'next') {
        const targetKey = moveWeek(selectedWeek, 1)
        const targetWeek = ensureEntry(previous.entries[targetKey], previous.domains)
        const actionId = `${targetKey}-${note.domainId}`
        const existing = targetWeek.actions.find((action) => action.id === actionId)
        targetWeek.actions = targetWeek.actions.filter((action) => action.id !== actionId)
        targetWeek.actions.push({ id: actionId, domainId: note.domainId, text: nextText.trim(), targetWeek: targetKey, status: existing?.status ?? 'pending', createdAt: existing?.createdAt ?? new Date().toISOString() })
        entries[targetKey] = { ...targetWeek, updatedAt: new Date().toISOString() }
      }
      return { ...previous, isDemo: false, entries }
    })
    notify('速记已收录到周检')
  }

  const deleteNote = (noteId: string) => {
    updateEntry((draft) => { draft.notes = draft.notes.filter((note) => note.id !== noteId) })
    notify('速记已删除')
  }

  const saveDiary = (diaryEntry: DiaryEntry) => {
    setData((previous) => ({ ...previous, isDemo: false, diary: { ...previous.diary, [diaryEntry.date]: diaryEntry } }))
    notify('日记已保存')
  }

  const deleteDiary = (date: string) => {
    setData((previous) => {
      const target = previous.diary[date]
      if (!target) return previous
      const diary = { ...previous.diary }
      delete diary[date]
      const trash = [{ id: `trash-${Date.now()}`, kind: 'diary' as const, label: `${date} 的日记`, deletedAt: new Date().toISOString(), diary: target }, ...(previous.trash ?? [])].slice(0, 20)
      return { ...previous, isDemo: false, diary, trash }
    })
    notify('日记已移入回收站，可在「框架 → 回收站」恢复')
  }

  const restoreTrashItem = (trashId: string) => {
    setData((previous) => {
      const item = (previous.trash ?? []).find((entry) => entry.id === trashId)
      if (!item) return previous
      if (previous.diary[item.diary.date] && !window.confirm(`${item.diary.date} 已有新日记，要用回收站里的版本覆盖吗？`)) return previous
      return { ...previous, diary: { ...previous.diary, [item.diary.date]: item.diary }, trash: (previous.trash ?? []).filter((entry) => entry.id !== trashId) }
    })
    notify('日记已从回收站恢复')
  }

  const importDiary = (items: DiaryEntry[]) => {
    setData((previous) => ({
      ...previous,
      isDemo: false,
      diary: { ...previous.diary, ...Object.fromEntries(items.map((item) => [item.date, item])) },
    }))
    notify(`已导入 ${items.length} 篇日记`)
  }

  const applyHealth = (health: HealthSnapshot) => {
    updateEntry((draft) => {
      draft.health = health
      if (draft.values.sleep) {
        draft.values.sleep.duration = Math.round((health.averageSleepMinutes / 60) * 10) / 10
        draft.values.sleep.continuity = health.continuousNights
        draft.values.sleep.winddown = health.earlyBedNights
      }
      if (draft.values.fitness) {
        draft.values.fitness.strength = health.strengthSessions
        draft.values.fitness.movement = health.activeDays
      }
    })
    notify('苹果健康指标已写入本周周检')
  }

  const addExpense = (expense: ExpenseItem) => {
    updateEntry((draft) => { draft.expenses.unshift(expense) })
    notify('消费已记录')
  }

  const deleteExpense = (id: string) => {
    updateEntry((draft) => { draft.expenses = draft.expenses.filter((expense) => expense.id !== id) })
    notify('消费已删除')
  }

  const importExpenses = (items: ExpenseItem[]) => {
    const existing = new Set(entry.expenses.map(expenseDuplicateKey))
    const fresh: ExpenseItem[] = []
    items.forEach((item) => {
      const key = expenseDuplicateKey(item)
      if (!existing.has(key)) {
        existing.add(key)
        fresh.push(item)
      }
    })
    if (fresh.length) updateEntry((draft) => { draft.expenses.push(...fresh) })
    const skipped = items.length - fresh.length
    notify(fresh.length ? `已导入 ${fresh.length} 条消费${skipped ? `，跳过 ${skipped} 条重复` : ''}` : '所选消费已全部存在，未重复导入')
  }

  const useFactCandidate = (candidate: FactCandidate, domainId: string, field: 'win' | 'reflection') => {
    setData((previous) => {
      const draft = ensureEntry(previous.entries[selectedWeek], previous.domains)
      const used = draft.usedCandidates ?? []
      if (used.includes(candidate.id) || !draft.reviews[domainId]) return previous
      const previousText = draft.reviews[domainId][field]
      draft.reviews[domainId] = { ...draft.reviews[domainId], [field]: previousText.trim() ? `${previousText}\n${candidate.text}` : candidate.text }
      draft.usedCandidates = [...used, candidate.id]
      draft.isDemo = false
      return { ...previous, isDemo: false, entries: { ...previous.entries, [selectedWeek]: { ...draft, updatedAt: new Date().toISOString() } } }
    })
    notify('日记素材已收入周检，可继续修改措辞')
  }

  const clearDemo = () => {
    const preview = clearDemoData(data)
    const uncertainWeeks = findUncertainDemoWeeks(data)
    const hasCertain = preview.removedWeeks > 0 || preview.removedDiaryCount > 0 || preview.removedGoalCount > 0
    if (!hasCertain && !uncertainWeeks.length) {
      notify('当前没有可清理的演示数据')
      return
    }
    if (hasCertain && !window.confirm(`将清理 ${preview.removedWeeks} 个演示周、${preview.removedDiaryCount} 篇原版未改动的演示日记和 ${preview.removedGoalCount} 个演示目标。你自己写的日记与修改过的内容都会保留。继续吗？`)) return
    void saveSnapshot(data, '清理演示数据前的自动快照').catch(() => {})
    setData((previous) => clearDemoData(previous).data)
    if (uncertainWeeks.length && window.confirm(`另有 ${uncertainWeeks.length} 个曾被编辑过的周带有演示痕迹，已默认为你保留。若确认是演示残留，点「确定」一并删除这些周（不会删除任何日记）；不确定请点「取消」。`)) {
      setData((previous) => clearDemoData(previous, uncertainWeeks).data)
    }
    applySelectedWeek(currentKey)
    notify('演示数据清理完成，你的真实日记已保留')
  }

  const updatePreviewEntry = (updater: (draft: WeekEntry) => void) => {
    setDemoPreview((previous) => {
      if (!previous) return previous
      const draft = ensureEntry(previous.entries[selectedWeek], previous.domains)
      updater(draft)
      return { ...previous, entries: { ...previous.entries, [selectedWeek]: draft } }
    })
  }

  const resetRecords = () => {
    if (!window.confirm('确定清空全部周检和日记吗？清空前会自动在本地存一份快照，可在「框架」里恢复。')) return
    void saveSnapshot(data, '清空全部记录前的自动快照').catch(() => {})
    setData((previous) => ({ ...previous, entries: {}, diary: {}, healthDaily: {}, trash: [], isDemo: false }))
    setSelectedWeek(currentKey)
    notify('全部记录已清空')
  }

  const saveDomain = (domain: AppData['domains'][number], isNew: boolean) => {
    setData((previous) => ({ ...previous, isDemo: false, domains: isNew ? [...previous.domains, domain] : previous.domains.map((item) => item.id === domain.id ? domain : item) }))
    setActiveDomainId(domain.id)
    notify(isNew ? `已添加「${domain.name}」` : `「${domain.name}」框架已更新`)
  }

  const deleteDomain = (id: string) => {
    setData((previous) => ({ ...previous, isDemo: false, domains: previous.domains.filter((domain) => domain.id !== id) }))
    const remaining = data.domains.filter((domain) => domain.id !== id)
    setActiveDomainId(remaining[0]?.id ?? 'overall')
    notify('领域已删除')
  }

  const saveGoal = (goal: FutureGoal, isNew: boolean) => {
    setData((previous) => ({
      ...previous,
      isDemo: false,
      goals: isNew ? [...previous.goals, goal] : previous.goals.map((item) => item.id === goal.id ? goal : item),
    }))
    notify(isNew ? '未来目标已添加' : '未来目标已更新')
  }

  const deleteGoal = (id: string) => {
    setData((previous) => ({ ...previous, isDemo: false, goals: previous.goals.filter((goal) => goal.id !== id) }))
    notify('未来目标已删除')
  }

  const importData = (incoming: AppData) => {
    void saveSnapshot(data, '导入备份前的自动快照').catch(() => {})
    setData(incoming)
    setSelectedWeek(currentKey)
    setActiveDomainId(incoming.domains[0]?.id ?? 'overall')
  }

  const isStandalone = typeof window !== 'undefined' && (window.matchMedia('(display-mode: standalone)').matches || Boolean((navigator as Navigator & { standalone?: boolean }).standalone))
  const isIOSSafari = typeof navigator !== 'undefined' && /iPhone|iPad|iPod/.test(navigator.userAgent) && /WebKit/.test(navigator.userAgent) && !/CriOS|EdgiOS/.test(navigator.userAgent)
  const [installBannerDismissed, setInstallBannerDismissed] = useState(false)

  const changeSettings = (settings: AppSettings) => {
    setData((previous) => ({ ...previous, settings }))
    notify(settings.expenseBudget !== data.settings.expenseBudget ? '周预算已更新' : '周检节奏已更新')
  }

  const install = async () => {
    if (!installPrompt) return
    await installPrompt.prompt()
    const result = await installPrompt.userChoice
    if (result.outcome === 'accepted') notify('已添加到设备')
    setInstallPrompt(null)
  }

  return (
    <div className="app-shell mobile-pwa-shell">
      <a className="skip-link" href="#main-content">跳到主要内容</a>
      <div className="app-stage">
        <header className="topbar">
          <div className="mobile-brand"><Brand /></div>
          <div className="topbar-actions"><button className="quick-button" onClick={() => setQuickCaptureOpen(true)} aria-label="快速速记"><Plus size={17} /><span>速记</span></button><ExportMenu data={data} weekKey={selectedWeek} notify={notify} /></div>
          <div className="week-switcher" aria-label="切换周"><button aria-label="上一周" onClick={() => changeWeekBy(-1)}><ChevronLeft size={19} /></button><div><CalendarDays size={16} /><span>第 {weekNumber(selectedWeek)} 周</span><small>{weekLabel(selectedWeek)}</small></div><button aria-label="下一周" disabled={selectedWeek >= currentKey} onClick={() => changeWeekBy(1)}><ChevronRight size={19} /></button></div>
        </header>
        {isIOSSafari && !isStandalone && !installBannerDismissed && view === 'diary' && (
          <div className="ios-install-banner" role="note">
            <div><strong>把回环装到主屏幕</strong><span>点 Safari 底部「分享」图标 → 向下滑选「添加到主屏幕」，之后像 App 一样全屏使用。</span></div>
            <button className="text-button" onClick={() => setInstallBannerDismissed(true)}>知道了</button>
          </div>
        )}
        {demoPreview && (
          <div className="demo-preview-banner" role="note">
            <span>正在查看隔离演示预览（内存数据，不写入你的真实日记、指标或消费）</span>
            <button className="text-button" onClick={() => setDemoPreview(null)}>退出演示预览</button>
          </div>
        )}
        <main id="main-content">
          {view === 'diary' && <Suspense fallback={<div className="view loading-state" role="status">正在打开你的日记…</div>}><DiaryView data={data} weekKey={selectedWeek} selectedDate={selectedDate} onSelectDate={selectDiaryDate} onDirtyChange={handleDiaryDirtyChange} onSave={saveDiary} onDelete={deleteDiary} onImport={importDiary} onOpenWeek={() => navigate('week')} notify={notify} /></Suspense>}
          {view === 'week' && <WeekView data={demoPreview ?? data} weekKey={selectedWeek} entry={demoPreview ? ensureEntry(demoPreview.entries[selectedWeek], demoPreview.domains) : entry} isCurrent={selectedWeek === currentKey} onReview={openReview} onTrends={() => navigate('trends')} onClearDemo={demoPreview ? () => setDemoPreview(null) : clearDemo} onPreviewDemo={() => { setDemoPreview(createDemoData()); setView('week') }} uncertainDemoCount={findUncertainDemoWeeks(data).length} onActionStatus={demoPreview ? (id, status) => updatePreviewEntry((d) => { const a = d.actions.find((item) => item.id === id); if (a) a.status = status }) : setActionStatus} onMissReason={demoPreview ? (id, reason) => updatePreviewEntry((d) => { const a = d.actions.find((item) => item.id === id); if (a) a.missReason = reason }) : setActionMissReason} onCarryAction={carryAction} onQuickCapture={() => { if (demoPreview) notify('请先退出演示预览再记录速记'); else setQuickCaptureOpen(true) }} onDeleteNote={demoPreview ? () => notify('请先退出演示预览再删除速记') : deleteNote} />}
          {view === 'review' && <ReviewView data={data} weekKey={selectedWeek} entry={entry} activeDomainId={activeDomainId} onDomainChange={setActiveDomainId} onMetricChange={(domainId, metricId, value) => updateEntry((draft) => { draft.values[domainId][metricId] = value })} onReviewChange={changeReview} onOverallChange={(field: keyof OverallReview, value) => updateEntry((draft) => { draft.overall = { ...draft.overall, [field]: value } })} onActionStatus={setActionStatus} onMissReason={setActionMissReason} onCarryAction={carryAction} onUseNote={useNote} onUseCandidate={useFactCandidate} onSave={saveReview} onSaveOverall={saveOverall} onBack={() => navigate('week')} />}
          {view === 'trends' && <Suspense fallback={<div className="view loading-state" role="status">正在整理你的周检趋势…</div>}><TrendsView data={demoPreview ?? data} onOpenWeek={(key) => { applySelectedWeek(key); navigate('week') }} onSaveGoal={(goal, isNew) => { if (demoPreview) notify('请先退出演示预览再修改真实目标'); else saveGoal(goal, isNew) }} onDeleteGoal={(id) => { if (demoPreview) notify('请先退出演示预览再修改真实目标'); else deleteGoal(id) }} /></Suspense>}
          {view === 'health' && <Suspense fallback={<div className="view loading-state" role="status">正在准备苹果健康数据…</div>}><HealthView weekKey={selectedWeek} entry={entry} healthDaily={data.healthDaily ?? {}} onImportHealthDaily={importHealthDaily} onSnapshot={(health) => updateEntry((draft) => { draft.health = health })} onApply={applyHealth} notify={notify} /></Suspense>}
          {view === 'expenses' && <Suspense fallback={<div className="view loading-state" role="status">正在整理本周消费…</div>}><ExpensesView key={selectedWeek} weekKey={selectedWeek} entry={entry} diary={data.diary} settings={data.settings} onAddExpense={addExpense} onDeleteExpense={deleteExpense} onImportExpenses={importExpenses} onSettingsChange={changeSettings} notify={notify} /></Suspense>}
          {view === 'framework' && <FrameworkView data={data} onSaveDomain={saveDomain} onDeleteDomain={deleteDomain} onImport={importData} onSettingsChange={changeSettings} onResetRecords={resetRecords} onRestoreTrash={restoreTrashItem} notify={notify} />}
        </main>
      </div>
      <nav className="bottom-nav" aria-label="移动端主导航">{navItems.map((item) => <NavButton key={item.id} item={item} active={view === item.id} onClick={() => navigate(item.id)} mobile />)}</nav>
      <QuickCapture key={quickCaptureOpen ? 'capture-open' : 'capture-closed'} open={quickCaptureOpen} onOpenChange={setQuickCaptureOpen} domains={data.domains} onSave={addNote} />
      {installPrompt && <button className="mobile-install" onClick={install} aria-label="安装回环 App"><Download size={18} /></button>}
      <div className={toast ? 'toast visible' : 'toast'} role="status" aria-live="polite"><Check size={17} />{toast}</div>
    </div>
  )
}

function Brand() {
  return <div className="brand"><RefreshCw size={26} strokeWidth={1.8} /><div><strong>回环</strong><span>LOOP / WEEKLY</span></div></div>
}

function NavButton({ item, active, onClick, mobile = false }: { item: typeof navItems[number]; active: boolean; onClick: () => void; mobile?: boolean }) {
  const Icon = item.icon
  return <button className={`${mobile ? 'bottom-nav-button' : 'side-nav-button'}${active ? ' active' : ''}`} onClick={onClick} aria-current={active ? 'page' : undefined}><Icon size={mobile ? 21 : 19} strokeWidth={1.8} /><span>{item.label}</span></button>
}
