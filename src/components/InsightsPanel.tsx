import { useState } from 'react'
import { Download, Lightbulb, ShieldCheck, Sparkles } from 'lucide-react'
import type { ActionMissReason, AppData } from '../types'
import { buildMonthlySummary, computeInsights, computeTopicFrequency, createMonthlyMarkdown, missReasonLabels } from '../lib/insights'
import { todayKey } from '../lib/diary'

export function InsightsPanel({ data }: { data: AppData }) {
  const report = computeInsights(data)
  const today = todayKey()
  const month = today.slice(0, 7)
  const [selectedMonth, setSelectedMonth] = useState(month)

  const start28 = shiftKey(today, -27)
  const topics = computeTopicFrequency(data.diary, start28, today).slice(0, 4)
  const monthly = buildMonthlySummary(data, selectedMonth)

  const downloadMonthly = () => {
    const blob = new Blob([createMonthlyMarkdown(monthly)], { type: 'text/markdown;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `回环-月度一页纸-${monthly.month}.md`
    anchor.click()
    URL.revokeObjectURL(url)
  }

  return (
    <>
      <section className="insights-section" aria-labelledby="insights-title">
        <div className="section-heading">
          <div>
            <span className="section-index">CLEAR-SIGHTED SIGNAL</span>
            <h2 id="insights-title">清醒洞察</h2>
            <p>完全在你的手机本地计算，只用日记和本地导入的 Apple 健康数据。只呈现「同时出现」的统计关系，不硬凑因果、不灌鸡汤；样本不足时如实显示观察进度。</p>
          </div>
        </div>

        {report.insights.length > 0 ? (
          <div className="insight-cards">
            {report.insights.map((item) => (
              <article className="insight-card" key={item.id}>
                <span className="insight-badge"><Lightbulb size={15} />{item.title}</span>
                <p>{item.body}</p>
                <small>{item.sample}</small>
              </article>
            ))}
          </div>
        ) : null}

        {report.observing.length > 0 && (
          <div className="insight-notes">
            {report.observing.map((note) => <p key={note.id}><ShieldCheck size={15} /><span>{note.text}</span></p>)}
          </div>
        )}

        <div className="topic-focus-block">
          <div className="section-heading compact"><div><span className="section-index">ATTENTION</span><h3>近 4 周日记里的高频话题</h3></div></div>
          {topics.length ? (
            <div className="topic-bars">
              {topics.map((topic) => (
                <div className="topic-bar-row" key={topic.topic}>
                  <div><span>{topic.topic}</span><small>{topic.daysMentioned} 天提到 · 占 {topic.percent}%</small></div>
                  <div className="linear-progress"><span style={{ width: `${topic.percent}%` }} /></div>
                </div>
              ))}
            </div>
          ) : <p className="topic-empty">近 4 周写下几篇日记后，这里会显示你注意力实际放在哪里。</p>}
          <small className="source-note">口径：本地话题词典匹配有日记的天数占比，只反映提及频率，不评价好坏。</small>
        </div>
      </section>

      <section className="monthly-section" aria-labelledby="monthly-title">
        <div className="section-heading">
          <div><span className="section-index">MONTHLY BRIEF</span><h2 id="monthly-title">月度一页纸</h2><p>把一个月的记录摊平看一眼：不是 KPI 考核，而是看精力、归因和注意力流向。</p></div>
          <label className="month-picker">选择月份<input type="month" value={selectedMonth} onChange={(e) => { if (e.target.value) setSelectedMonth(e.target.value) }} /></label>
        </div>

        <div className="monthly-grid">
          <div><span>写日记天数</span><strong>{monthly.diaryDays}<small> 天</small></strong><small>{monthly.totalChars} 字</small></div>
          <div><span>训练线索</span><strong>{monthly.workouts}<small> 次</small></strong><small>日记识别 · 未提及不计 0</small></div>
          <div><span>睡眠均值</span><strong>{monthly.sleepAverageHours ?? '未导入'}{monthly.sleepAverageHours !== null && <small> h</small>}</strong><small>{monthly.sleepDaysCount ? `${monthly.sleepDaysCount} 晚导入记录` : 'Apple 健康本地导入'}</small></div>
          <div><span>HRV 均值</span><strong>{monthly.hrvAverage ?? '未导入'}{monthly.hrvAverage !== null && <small> ms</small>}</strong><small>{monthly.hrvDaysCount ? `${monthly.hrvDaysCount} 天记录` : 'Apple 健康本地导入'}</small></div>
          <div><span>情绪 / 精力</span><strong>{monthly.moodAverage ?? '—'}<small> / {monthly.energyAverage ?? '—'}</small></strong><small>来自各周整体回顾</small></div>
          <div><span>饮酒记录</span><strong>{monthly.alcohol}<small> 次</small></strong><small>仅来自日记提及统计</small></div>
        </div>

        <div className="monthly-detail-grid">
          <div className="miss-reason-summary">
            <h3>行动兑现与归因</h3>
            <p>完成 {monthly.statuses.done} · 部分 {monthly.statuses.partial} · 未做 {monthly.statuses.missed} · 待定 {monthly.statuses.pending}</p>
            <p className="muted-line">主动暂停领域 {monthly.pausedDomains} 次（主动暂停不计失败）</p>
            {monthly.reasonTotal > 0 && (
              <ul className="reason-list">
                {(Object.entries(monthly.reasons) as [ActionMissReason, number][]).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).map(([key, value]) => (
                  <li key={key}><span>{missReasonLabels[key]}</span><div className="linear-progress"><span style={{ width: `${Math.round((value / monthly.reasonTotal) * 100)}%` }} /></div><strong>{value}</strong></li>
                ))}
              </ul>
            )}
          </div>
          <div className="monthly-suggestion">
            <span><Sparkles size={15} />给自己的校准提示</span>
            <p>{monthly.suggestion}</p>
          </div>
        </div>

        <button className="secondary-button monthly-download" onClick={downloadMonthly}><Download size={17} />下载月度一页纸 Markdown</button>
      </section>
    </>
  )
}

function shiftKey(key: string, days: number) {
  const date = new Date(`${key}T12:00:00`)
  date.setDate(date.getDate() + days)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}
