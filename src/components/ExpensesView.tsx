import { useState } from 'react'
import type { FormEvent } from 'react'
import { BookOpenCheck, CalendarDays, ClipboardPaste, Plus, ReceiptText, Trash2, TrendingUp, Wallet } from 'lucide-react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { addDays, format } from 'date-fns'
import type { AppSettings, DiaryEntry, ExpenseCategory, ExpenseItem, WeekEntry } from '../types'
import { defaultExpenseDate, expenseCategories, expenseDateRange, expenseDuplicateKey, inferExpenseCategory, parseDiaryExpenses } from '../lib/expenses'
import { createDiaryMarkdown, diaryEntriesForWeek } from '../lib/diary'
import { expenseCategoryLabel, mondayFromKey, weekLabel } from '../lib/week'
import { categoryPalette, chartTooltipStyle, forestPalette } from '../lib/palette'

type Props = {
  weekKey: string
  entry: WeekEntry
  diary: Record<string, DiaryEntry>
  settings: AppSettings
  onAddExpense: (expense: ExpenseItem) => void
  onDeleteExpense: (id: string) => void
  onImportExpenses: (items: ExpenseItem[]) => void
  onSettingsChange: (settings: AppSettings) => void
  notify: (message: string) => void
}

type PreviewState = {
  source: string
  items: ExpenseItem[]
  ignored: number
  selected: Record<string, boolean>
}

export function ExpensesView({ weekKey, entry, diary, settings, onAddExpense, onDeleteExpense, onImportExpenses, onSettingsChange, notify }: Props) {
  const range = expenseDateRange(weekKey)
  const [amount, setAmount] = useState('')
  const [category, setCategory] = useState<ExpenseCategory>('food')
  const [categoryManual, setCategoryManual] = useState(false)
  const [note, setNote] = useState('')
  const [date, setDate] = useState(() => defaultExpenseDate(weekKey))
  const [diaryText, setDiaryText] = useState('')
  const [preview, setPreview] = useState<PreviewState | null>(null)
  const expenses = [...entry.expenses].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
  const total = expenses.reduce((sum, expense) => sum + expense.amount, 0)
  const remaining = settings.expenseBudget - total
  const top = expenseCategories.map((item, index) => ({ ...item, color: categoryPalette[index], value: expenses.filter((expense) => expense.category === item.id).reduce((sum, expense) => sum + expense.amount, 0) })).filter((item) => item.value > 0).sort((a, b) => b.value - a.value)[0]
  const monday = mondayFromKey(weekKey)
  const daily = Array.from({ length: 7 }, (_, index) => {
    const day = format(addDays(monday, index), 'yyyy-MM-dd')
    return { label: format(addDays(monday, index), 'M.d'), value: Math.round(expenses.filter((expense) => expense.date === day).reduce((sum, expense) => sum + expense.amount, 0) * 100) / 100 }
  })
  const categoryChart = expenseCategories.map((item, index) => ({ label: item.label, value: Math.round(expenses.filter((expense) => expense.category === item.id).reduce((sum, expense) => sum + expense.amount, 0) * 100) / 100, fill: categoryPalette[index] })).filter((item) => item.value > 0)
  const weekDiary = diaryEntriesForWeek(diary, weekKey)
  const existingKeys = new Set(expenses.map(expenseDuplicateKey))

  const buildPreview = (result: { items: ExpenseItem[]; ignored: number }, source: string): PreviewState => {
    const selected: Record<string, boolean> = {}
    result.items.forEach((item) => { selected[item.id] = !existingKeys.has(expenseDuplicateKey(item)) })
    return { source, items: result.items, ignored: result.ignored, selected }
  }

  const extractSavedDiary = () => {
    if (!weekDiary.length) {
      notify('本周还没有已保存的日记，可以先写一篇或粘贴文本')
      return
    }
    const result = parseDiaryExpenses(createDiaryMarkdown(weekDiary, '本周日记'), weekKey)
    const nextPreview = buildPreview(result, `本周已保存的 ${weekDiary.length} 篇日记`)
    setPreview(nextPreview)
    const freshCount = nextPreview.items.filter((item) => nextPreview.selected[item.id]).length
    notify(freshCount ? `识别到 ${freshCount} 条新消费，请确认后写入` : '日记里没有识别到新的消费条目')
  }

  const parsePastePreview = () => {
    const result = parseDiaryExpenses(diaryText, weekKey)
    setPreview(buildPreview(result, '粘贴的日记文本'))
    if (!result.items.length) notify('没有识别到本周消费，请检查日期标题和金额单位')
  }

  const selectedItems = preview ? preview.items.filter((item) => preview.selected[item.id] && !existingKeys.has(expenseDuplicateKey(item))) : []

  const addExpense = (event: FormEvent) => {
    event.preventDefault()
    const value = Number(amount)
    if (!Number.isFinite(value) || value <= 0 || !note.trim()) return
    onAddExpense({ id: `expense-${Date.now()}`, date, amount: Math.round(value * 100) / 100, category, note: note.trim(), createdAt: new Date().toISOString() })
    setAmount('')
    setNote('')
    setCategory('food')
    setCategoryManual(false)
  }

  return (
    <div className="view expenses-view">
      <div className="view-intro expense-intro"><span className="eyebrow">MONEY FLOW · WEEKLY</span><h1>看见钱去了哪里，<span className="serif-accent">不审判每一笔。</span></h1><p>{weekLabel(weekKey)}。消费只回答三个问题：本周花了多少、主要流向哪里、和预算差多少。</p></div>
      <section className="expense-stats" aria-label="本周消费统计">
        <div><Wallet size={22} /><span>本周总消费</span><strong>¥{total.toFixed(2)}</strong></div>
        <div><CalendarDays size={22} /><span>日均消费</span><strong>¥{(total / 7).toFixed(2)}</strong></div>
        <div><TrendingUp size={22} /><span>{remaining >= 0 ? '预算剩余' : '超出预算'}</span><strong>¥{Math.abs(remaining).toFixed(2)}</strong></div>
        <div><ReceiptText size={22} /><span>最大流向</span><strong>{top?.label ?? '—'}<small>{top ? ` ¥${top.value.toFixed(0)}` : ''}</small></strong></div>
      </section>

      <div className="expense-layout">
        <section className="expense-form-card" aria-labelledby="add-expense-title">
          <div className="section-heading compact"><div><span className="section-index">ADD</span><h2 id="add-expense-title">记一笔</h2></div></div>
          <form onSubmit={addExpense} className="expense-add-form">
            <label>金额<input required inputMode="decimal" type="number" min="0.01" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="36.8" /></label>
            <label>日期<input required type="date" min={range.min} max={range.max} value={date} onChange={(event) => setDate(event.target.value)} /></label>
            <label>分类<select value={category} onChange={(event) => { setCategory(event.target.value as ExpenseCategory); setCategoryManual(true) }}>{expenseCategories.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
            <label>备注<input required maxLength={80} value={note} onChange={(event) => { const value = event.target.value; setNote(value); if (!categoryManual) setCategory(inferExpenseCategory(value)) }} placeholder="例如：练后蛋白饮" /></label>
            <button className="primary-button" type="submit"><Plus size={17} />保存消费</button>
          </form>
          <div className="budget-editor"><label>本周预算<input type="number" min="0" step="50" value={settings.expenseBudget} onChange={(event) => onSettingsChange({ ...settings, expenseBudget: Math.max(0, Number(event.target.value) || 0) })} /></label><span>预算用于提醒，不会阻止记录。</span></div>
        </section>

        <section className="diary-import" aria-labelledby="diary-import-title">
          <div className="section-heading compact"><div><span className="section-index">IMPORT FROM DIARY</span><h2 id="diary-import-title">从日记提取消费</h2></div><ClipboardPaste size={22} /></div>
          <p>直接读取本周已保存的 {weekDiary.length} 篇日记，识别含「¥／元／块」的条目；提取前先在下方勾选确认，已存在的条目会自动标出。</p>
          <div className="import-actions saved-diary-actions">
            <button className="secondary-button" onClick={extractSavedDiary}><BookOpenCheck size={16} />从本周已存日记提取</button>
          </div>
          <details className="paste-expense-details">
            <summary>或粘贴其他周/外部日记文本</summary>
            <textarea value={diaryText} onChange={(event) => { setDiaryText(event.target.value); setPreview(null) }} rows={6} placeholder={'2026-12-18 周五\n午餐 36.8 元\n蛋白饮 ¥18.4'} />
            <div className="import-actions"><button className="secondary-button" onClick={parsePastePreview}>解析粘贴文本</button></div>
          </details>
          {preview && (
            <div className="import-preview">
              <small className="preview-source">来源：{preview.source} · 共识别 {preview.items.length} 条，勾选 {selectedItems.length} 条待导入</small>
              {preview.items.length ? preview.items.map((item) => {
                const duplicate = existingKeys.has(expenseDuplicateKey(item))
                return (
                  <div className={duplicate ? 'expense-preview-row duplicate' : 'expense-preview-row'} key={item.id}>
                    <label>
                      <input type="checkbox" checked={!duplicate && Boolean(preview.selected[item.id])} disabled={duplicate} onChange={(event) => setPreview({ ...preview, selected: { ...preview.selected, [item.id]: event.target.checked } })} />
                      <span>{item.date} · {expenseCategoryLabel(item.category)}{duplicate ? ' · 已存在' : ''}</span>
                    </label>
                    <strong>¥{item.amount.toFixed(2)}</strong>
                    <p>{item.note}</p>
                  </div>
                )
              }) : <p>没有识别到本周消费。请确认日记包含日期标题和金额单位。</p>}
              {preview.ignored > 0 && <small>已跳过 {preview.ignored} 条不属于本周或文本内重复的条目。</small>}
              <div className="import-actions">
                <button className="primary-button" disabled={!selectedItems.length} onClick={() => { onImportExpenses(selectedItems); setPreview(null); setDiaryText('') }}>确认导入 {selectedItems.length} 条</button>
                <button className="text-button" onClick={() => setPreview(null)}>取消预览</button>
              </div>
            </div>
          )}
        </section>
      </div>

      <div className="expense-chart-grid">
        <section className="health-chart" aria-labelledby="daily-expense-title"><div className="section-heading compact"><div><span className="section-index">DAILY FLOW</span><h2 id="daily-expense-title">每日消费</h2></div><span className="chart-unit">元</span></div><div className="health-chart-canvas"><ResponsiveContainer width="100%" height="100%"><BarChart data={daily} margin={{ top: 16, right: 4, left: -18, bottom: 0 }}><CartesianGrid vertical={false} stroke={forestPalette.grid} /><XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fill: forestPalette.stone, fontSize: 12 }} /><YAxis axisLine={false} tickLine={false} tick={{ fill: forestPalette.stone, fontSize: 11 }} /><Tooltip contentStyle={chartTooltipStyle} formatter={(value) => [`¥${Number(value).toFixed(2)}`, '消费']} /><Bar dataKey="value" fill={forestPalette.pine} radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer></div></section>
        <section className="health-chart" aria-labelledby="category-expense-title"><div className="section-heading compact"><div><span className="section-index">CATEGORY</span><h2 id="category-expense-title">主要流向</h2></div><span className="chart-unit">元</span></div>{categoryChart.length ? <div className="health-chart-canvas"><ResponsiveContainer width="100%" height="100%"><BarChart data={categoryChart} layout="vertical" margin={{ top: 8, right: 24, left: 34, bottom: 8 }}><CartesianGrid horizontal={false} stroke={forestPalette.grid} /><XAxis type="number" axisLine={false} tickLine={false} tick={{ fill: forestPalette.stone, fontSize: 11 }} /><YAxis type="category" dataKey="label" width={64} axisLine={false} tickLine={false} tick={{ fill: forestPalette.deepPine, fontSize: 12 }} /><Tooltip contentStyle={chartTooltipStyle} formatter={(value) => [`¥${Number(value).toFixed(2)}`, '消费']} /><Bar dataKey="value" fill={forestPalette.pine} radius={[0, 4, 4, 0]} /></BarChart></ResponsiveContainer></div> : <div className="empty-health">本周还没有消费记录。</div>}</section>
      </div>

      <section className="expense-list-section" aria-labelledby="expense-list-title"><div className="section-heading"><div><span className="section-index">LEDGER</span><h2 id="expense-list-title">本周明细</h2></div><span className="chart-unit">{expenses.length} 条</span></div>{expenses.length ? <div className="expense-list">{expenses.map((expense) => <div className="expense-row" key={expense.id}><span className={`expense-category category-${expense.category}`}>{expenseCategoryLabel(expense.category)}</span><div><strong>{expense.note}</strong><small>{new Date(`${expense.date}T12:00:00`).toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric', weekday: 'short' })}</small></div><strong>¥{expense.amount.toFixed(2)}</strong><button aria-label={`删除${expense.note}`} onClick={() => { if (window.confirm(`删除「${expense.note}」这笔消费吗？`)) onDeleteExpense(expense.id) }}><Trash2 size={16} /></button></div>)}</div> : <button className="notes-empty" onClick={() => document.getElementById('add-expense-title')?.scrollIntoView({ behavior: 'smooth' })}><Plus size={20} />记下本周第一笔消费</button>}</section>
    </div>
  )
}


