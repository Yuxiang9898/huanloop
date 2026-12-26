import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Activity, Check, ClipboardCopy, ClipboardPaste, Dumbbell, FileUp, Footprints, HeartPulse, MoonStar, RefreshCw, ShieldCheck, Smartphone, Watch } from 'lucide-react'
import { Bar, BarChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { DailyHealthRecord, HealthSnapshot, WeekEntry } from '../types'
import { createDemoHealth, isNativeHealthAvailable, syncAppleHealth } from '../lib/health'
import {
  SHORTCUT_SAMPLE_TEMPLATE, SHORTCUT_SETUP_STEPS,
  buildWeekHealthSnapshot, parseAppleHealthXmlFile, parseHealthShortcutText, summarizeWeekHealthExtras,
} from '../lib/health-import'
import { weekLabel } from '../lib/week'
import { chartTooltipStyle, forestPalette } from '../lib/palette'

const colors = { deep: forestPalette.deepPine, rem: forestPalette.fern, light: forestPalette.sage, awake: forestPalette.amber, steps: forestPalette.pine }

type Props = {
  weekKey: string
  entry: WeekEntry
  healthDaily: Record<string, DailyHealthRecord>
  onImportHealthDaily: (records: DailyHealthRecord[]) => void
  onSnapshot: (health: HealthSnapshot) => void
  onApply: (health: HealthSnapshot) => void
  notify: (message: string) => void
}

export function HealthView({ weekKey, entry, healthDaily, onImportHealthDaily, onSnapshot, onApply, notify }: Props) {
  const native = isNativeHealthAvailable()
  const demo = useMemo(() => createDemoHealth(weekKey), [weekKey])
  const importedHealth = useMemo(() => buildWeekHealthSnapshot(healthDaily, weekKey), [healthDaily, weekKey])
  const nativeSnapshot = entry.health?.source === 'Apple Health' ? entry.health : null
  const realHealth = native ? entry.health ?? importedHealth ?? nativeSnapshot : importedHealth ?? nativeSnapshot
  const extras = useMemo(() => summarizeWeekHealthExtras(healthDaily, weekKey), [healthDaily, weekKey])

  const [showDemo, setShowDemo] = useState(false)
  const [importing, setImporting] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const [error, setError] = useState('')
  const [shortcutText, setShortcutText] = useState('')
  const xmlInputRef = useRef<HTMLInputElement>(null)
  const attemptedWeek = useRef('')

  const health = showDemo ? demo : realHealth

  const sync = useCallback(async () => {
    if (!native) return
    setSyncing(true)
    setError('')
    try {
      const snapshot = await syncAppleHealth(weekKey)
      localStorage.setItem('huanloop-health-connected', 'true')
      onSnapshot(snapshot)
      notify(snapshot.sleepNights.length || snapshot.workouts.length ? '苹果健康已同步到本周' : '同步完成，本周暂未读到健康记录')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '同步失败，请检查苹果健康权限后重试。')
    } finally {
      setSyncing(false)
    }
  }, [native, weekKey, onSnapshot, notify])

  useEffect(() => {
    const connected = localStorage.getItem('huanloop-health-connected') === 'true'
    if (native && connected && attemptedWeek.current !== weekKey) {
      attemptedWeek.current = weekKey
      void sync()
    }
  }, [native, weekKey, sync])

  const handleXmlFile = async (file?: File) => {
    if (!file) return
    if (!/\.xml$/i.test(file.name) && !file.type.includes('xml')) {
      notify('请选择 export.xml 文件（在「文件」App 长按导出的 zip 解压后取得）')
      return
    }
    setImporting(true)
    await new Promise((resolve) => window.setTimeout(resolve, 60))
    try {
      const records = await parseAppleHealthXmlFile(file)
      if (!records.length) notify('没有解析到有效健康记录，请确认选择了解压后的 export.xml')
      else {
        onImportHealthDaily(records)
        setShowDemo(false)
        notify(`已在本地导入 ${records.length} 天的 Apple 健康数据，不会上传任何服务器`)
      }
    } catch {
      notify('解析失败：请确认文件是完整的 export.xml（不要直接选未解压的 zip）')
    } finally {
      setImporting(false)
      if (xmlInputRef.current) xmlInputRef.current.value = ''
    }
  }

  const saveShortcutData = (raw: string) => {
    const records = parseHealthShortcutText(raw)
    if (!records.length) {
      notify('没有识别到有效数据，请按下方模板格式（如「睡眠分钟：450」）粘贴')
      return
    }
    onImportHealthDaily(records)
    setShortcutText('')
    setShowDemo(false)
    notify(`已保存 ${records.length} 天的健康数据到本机`)
  }

  const readClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText()
      if (!text.trim()) notify('剪贴板目前是空的')
      else setShortcutText(text)
    } catch {
      notify('浏览器未允许直接读取剪贴板，请在输入框里长按「粘贴」')
    }
  }

  const copyTemplate = async () => {
    try {
      await navigator.clipboard.writeText(SHORTCUT_SAMPLE_TEMPLATE)
      notify('格式模板已复制')
    } catch {
      notify('复制失败，可直接长按模板文字复制')
    }
  }

  return (
    <div className="view health-view">
      <div className="view-intro health-intro">
        <span className="eyebrow">APPLE HEALTH · ON-DEVICE ONLY</span>
        <h1>手表的事实，<span className="serif-accent">本地流进来。</span></h1>
        <p>{weekLabel(weekKey)}。Apple Watch 的数据由苹果健康汇总，回环只读取你主动导入或粘贴的部分，100% 保存在本机、不上传，也不写入苹果健康。</p>
      </div>

      {native ? (
        <section className="health-connect native">
          <div className="health-connect-icon"><Watch size={31} /></div>
          <div><span className="section-index">NATIVE HEALTHKIT</span><h2>{entry.health ? '苹果健康已连接' : '授权后，直接读取本周数据'}</h2><p>只读取睡眠、步数和体能训练，不写入苹果健康，也不上传服务器。</p></div>
          <button className="primary-button" disabled={syncing} onClick={() => { void sync() }}><RefreshCw size={17} className={syncing ? 'spin' : ''} />{syncing ? '正在读取…' : '立即同步'}</button>
        </section>
      ) : (
        <section className="health-import-hub" aria-labelledby="health-import-title">
          <div className="health-import-primary">
            <div className="health-hub-icon"><Smartphone size={24} /></div>
            <h2 id="health-import-title">方式一：导入「健康」App 导出文件</h2>
            <p>适合一次把过去几周甚至几个月的手表数据导进来。全程在手机本地解析，大文件可能需要十几秒。</p>
            <ol className="health-steps">
              <li>iPhone 打开「健康」App → 右上角头像 → 滑到底部点「导出所有健康数据」。</li>
              <li>导出完成后把 zip 存到「文件」App（可存 iCloud Drive），在「文件」App <strong>长按 zip → 解压缩</strong>。</li>
              <li>进入解压出的 <code>apple_health_export</code> 文件夹，选择 <code>export.xml</code>（不要选 export_cda.xml）。</li>
            </ol>
            <input ref={xmlInputRef} className="visually-hidden" type="file" accept=".xml,text/xml,application/xml" onChange={(e) => { void handleXmlFile(e.target.files?.[0]) }} />
            <button className="primary-button" disabled={importing} onClick={() => xmlInputRef.current?.click()}><FileUp size={18} />{importing ? '正在本地解析，请稍候…' : '选择 export.xml 导入'}</button>
          </div>

          <details className="shortcut-details">
            <summary>方式二：快捷指令每日快同步（日常轻量）</summary>
            <p>网页版不能自动读 HealthKit，但 iOS 自带的「快捷指令」可以。按下面步骤配一次，以后每天点一下快捷指令再回这里读取即可，全程不上传。</p>
            <ol className="health-steps">{SHORTCUT_SETUP_STEPS.map((step, index) => <li key={index}>{step}</li>)}</ol>
            <div className="shortcut-template"><pre>{SHORTCUT_SAMPLE_TEMPLATE}</pre><button className="text-button" onClick={() => { void copyTemplate() }}><ClipboardCopy size={15} />复制格式模板</button></div>
            <label className="shortcut-paste-label">粘贴快捷指令生成的健康摘要<textarea rows={6} value={shortcutText} onChange={(e) => setShortcutText(e.target.value)} placeholder={'日期：2026-12-26\n睡眠分钟：432\n步数：8640\n…'} /></label>
            <div className="import-panel-actions">
              <button className="secondary-button" onClick={() => { void readClipboard() }}><ClipboardPaste size={16} />从剪贴板读取</button>
              <button className="primary-button" disabled={!shortcutText.trim()} onClick={() => saveShortcutData(shortcutText)}>解析并保存</button>
            </div>
          </details>
        </section>
      )}
      {error && <div className="health-error" role="alert">{error}<button onClick={() => { void sync() }}>重试</button></div>}

      {health ? (
        <>
          {showDemo ? (
            <div className="demo-health-banner" role="note"><strong>当前查看的是界面演示（不是你的真实健康记录）</strong><span>演示数据不会写入趋势、生活方式指标或你的本地健康库。</span><button className="text-button" onClick={() => setShowDemo(false)}>返回真实数据视图</button></div>
          ) : (
            <div className="real-health-source"><ShieldCheck size={16} /><span>来源：Apple 健康 · 本地导入数据（只存本机） · 最近导入 {new Date(health.syncedAt).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</span></div>
          )}

          <section className="health-stats" aria-label="苹果健康周汇总">
            <div><MoonStar size={22} /><span>平均睡眠<small>{health.sleepNights.length} 晚有效记录</small></span><strong>{health.sleepNights.length ? hours(health.averageSleepMinutes) : '未记录'}</strong></div>
            <div><Activity size={22} /><span>连续睡眠<small>觉醒 ≤ 1 次</small></span><strong>{health.sleepNights.length ? health.continuousNights : '—'}<small>{health.sleepNights.length ? '晚' : ''}</small></strong></div>
            <div><Dumbbell size={22} /><span>训练次数<small>力量 {health.strengthSessions} 次</small></span><strong>{health.workouts.length || '未记录'}<small>{health.workouts.length ? '次' : ''}</small></strong></div>
            <div><Footprints size={22} /><span>日均步数<small>{health.steps.length ? `${health.daysOver8000} 天 ≥ 8000 步` : '暂无步数数据'}</small></span><strong>{health.steps.length ? health.averageSteps.toLocaleString() : '未记录'}</strong></div>
          </section>

          {!showDemo && (
            <div className="health-extra-chips" aria-label="恢复与活动指标">
              <span><strong>HRV</strong>{extras.hrvAverage !== null ? `${extras.hrvAverage} ms` : '未记录'}<small>{extras.hrvDays ? ` · ${extras.hrvDays} 天` : ''}</small></span>
              <span><strong>静息心率</strong>{extras.restingHrAverage !== null ? `${extras.restingHrAverage} 次/分` : '未记录'}</span>
              <span><strong>活动千卡</strong>{extras.activeCaloriesTotal !== null ? `${extras.activeCaloriesTotal} 千卡` : '未记录'}<small>{extras.activeCaloriesDays ? ` · ${extras.activeCaloriesDays} 天` : ''}</small></span>
              <span><strong>锻炼分钟</strong>{extras.exerciseMinutesTotal !== null ? `${extras.exerciseMinutesTotal} 分钟` : '未记录'}</span>
              <span><strong>正念</strong>{extras.mindfulnessMinutesTotal !== null ? `${extras.mindfulnessMinutesTotal} 分钟` : '未记录'}</span>
            </div>
          )}

          {!showDemo && (native || health.source === 'Apple Health') && (
            <div className="apply-health"><div><ShieldCheck size={21} /><p><strong>先确认，再写入。</strong>将本周睡眠与训练数值更新到周检对应指标；蛋白和文字复盘保持不动。</p></div><button className="primary-button" onClick={() => onApply(health)}><Check size={17} />写入本周周检</button></div>
          )}

          <div className="health-chart-grid">
            <section className="health-chart sleep-chart" aria-labelledby="sleep-chart-title">
              <div className="section-heading compact"><div><span className="section-index">SLEEP STAGES</span><h2 id="sleep-chart-title">每晚睡眠结构</h2></div><span className="chart-unit">小时</span></div>
              {health.sleepNights.length ? <><div className="health-chart-canvas"><ResponsiveContainer width="100%" height="100%"><BarChart data={health.sleepNights.map((night) => ({ ...night, deep: +(night.deepMinutes / 60).toFixed(2), rem: +(night.remMinutes / 60).toFixed(2), light: +(night.lightMinutes / 60).toFixed(2), awake: +(night.awakeMinutes / 60).toFixed(2) }))} margin={{ top: 16, right: 4, left: -22, bottom: 0 }}><CartesianGrid vertical={false} stroke={forestPalette.grid} /><XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fill: forestPalette.stone, fontSize: 12 }} /><YAxis axisLine={false} tickLine={false} tick={{ fill: forestPalette.stone, fontSize: 12 }} /><Tooltip contentStyle={chartTooltipStyle} formatter={(value, name) => [`${value} 小时`, { deep: '深睡', rem: 'REM', light: '核心／浅睡', awake: '清醒' }[String(name)] ?? name]} /><Bar dataKey="deep" stackId="sleep" fill={colors.deep} /><Bar dataKey="rem" stackId="sleep" fill={colors.rem} /><Bar dataKey="light" stackId="sleep" fill={colors.light} /><Bar dataKey="awake" stackId="sleep" fill={colors.awake} radius={[3, 3, 0, 0]} /></BarChart></ResponsiveContainer></div><div className="sleep-legend"><span><i className="deep" />深睡</span><span><i className="rem" />REM</span><span><i className="light" />核心／浅睡</span><span><i className="awake" />清醒</span></div><div className="night-table">{health.sleepNights.map((night) => <div key={night.id}><span>{night.label}<small>{night.source}</small></span><strong>{hours(night.totalMinutes)}</strong><span>觉醒 {night.awakenings} 次</span></div>)}</div></> : <EmptyHealth text="本周还没有导入有效夜间睡眠。" />}
            </section>

            <section className="health-chart steps-chart" aria-labelledby="steps-chart-title"><div className="section-heading compact"><div><span className="section-index">DAILY STEPS</span><h2 id="steps-chart-title">每日步数</h2></div><span className="chart-unit">步</span></div>{health.steps.length ? <div className="health-chart-canvas"><ResponsiveContainer width="100%" height="100%"><BarChart data={health.steps} margin={{ top: 16, right: 4, left: -12, bottom: 0 }}><CartesianGrid vertical={false} stroke={forestPalette.grid} /><XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fill: forestPalette.stone, fontSize: 12 }} /><YAxis axisLine={false} tickLine={false} tick={{ fill: forestPalette.stone, fontSize: 11 }} tickFormatter={(value) => `${Math.round(value / 1000)}k`} /><Tooltip contentStyle={chartTooltipStyle} formatter={(value) => [`${Number(value).toLocaleString()} 步`, '步数']} /><ReferenceLine y={8000} stroke={forestPalette.amber} strokeDasharray="4 4" label={{ value: '8000', fill: forestPalette.stone, fontSize: 11, position: 'insideTopLeft' }} /><Bar dataKey="value" fill={colors.steps} radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer></div> : <EmptyHealth text="本周还没有导入步数记录。" />}</section>
          </div>

          <section className="workout-section" aria-labelledby="workout-title"><div className="section-heading"><div><span className="section-index">WORKOUTS</span><h2 id="workout-title">训练记录</h2></div><span className="chart-unit">{health.workouts.length} 次 · {health.workouts.reduce((sum, workout) => sum + workout.durationMinutes, 0)} 分钟</span></div>{health.workouts.length ? <div className="workout-list">{health.workouts.map((workout) => <div className="workout-row" key={workout.id}><Dumbbell size={19} /><span><strong>{workout.typeLabel}</strong><small>{new Date(workout.startDate).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', weekday: 'short', hour: '2-digit', minute: '2-digit' })} · {workout.sourceName}</small></span><strong>{workout.durationMinutes}<small>分钟{workout.caloriesKcal ? ` · ${workout.caloriesKcal} 千卡` : ''}</small></strong></div>)}</div> : <EmptyHealth text="本周没有读到体能训练记录。" />}</section>
          <div className="health-method"><ShieldCheck size={19} /><p><strong>数据口径</strong>同一夜多来源睡眠优先保留含睡眠分期且总时长完整的来源；同一天多来源步数取最大值避免 iPhone 与手表重复累加。热量只用原始记录中的千卡字段，不按步数或时长估算。</p></div>
        </>
      ) : (
        <section className="health-empty"><HeartPulse size={38} /><h2>本周还没有导入 Apple 健康数据</h2><p>用上方「方式一」导入 export.xml 或「方式二」粘贴快捷指令摘要后，这里会展示你的真实手表数据。</p><button className="text-button" onClick={() => setShowDemo(true)}>先看看界面演示效果（非真实数据）</button></section>
      )}
      {showDemo && !health && <button className="text-button" onClick={() => setShowDemo(false)}>返回真实数据</button>}
    </div>
  )
}

function hours(minutes: number) {
  const hour = Math.floor(minutes / 60)
  const rest = Math.round(minutes % 60)
  return hour ? `${hour}h ${rest}m` : `${rest}m`
}

function EmptyHealth({ text }: { text: string }) {
  return <div className="empty-health">{text}</div>
}
