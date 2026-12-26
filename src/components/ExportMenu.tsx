import * as DropdownMenu from '@radix-ui/react-dropdown-menu'
import { CalendarPlus, ChevronDown, Download, FileDown, Sparkles } from 'lucide-react'
import type { AppData } from '../types'
import { createCalendar, createKimiPrompt, createMarkdown, weekKeyFor, weekNumber, mondayFromKey } from '../lib/week'

export function ExportMenu({ data, weekKey, notify }: { data: AppData; weekKey: string; notify: (message: string) => void }) {
  const markdown = () => {
    download(`回环周检-${weekKeyFor(mondayFromKey(weekKey))}-W${weekNumber(weekKey)}.md`, createMarkdown(data, weekKey), 'text/markdown;charset=utf-8')
    notify('Markdown 周检已导出')
  }
  const copyKimi = async () => {
    try {
      await navigator.clipboard.writeText(createKimiPrompt(data, weekKey))
      notify('Kimi 周总结包已复制，直接粘贴即可')
    } catch {
      notify('复制失败，请改用 Markdown 导出后发给 Kimi')
    }
  }
  const calendar = () => {
    download('回环-每周复盘提醒.ics', createCalendar(data.settings), 'text/calendar;charset=utf-8')
    const dayLabels = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
    notify(`${dayLabels[data.settings.reviewDay] ?? '周日'}提醒已下载，可导入系统日历`)
  }
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger className="export-button"><Download size={17} /><span>导出</span><ChevronDown size={14} /></DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content className="export-menu" align="end" sideOffset={8}>
          <DropdownMenu.Item onSelect={markdown}><FileDown size={17} /><span><strong>导出 Markdown</strong><small>保存到 Obsidian 或本地归档</small></span></DropdownMenu.Item>
          <DropdownMenu.Item onSelect={() => { void copyKimi() }}><Sparkles size={17} /><span><strong>复制 Kimi 周总结包</strong><small>包含原始记录与分析要求</small></span></DropdownMenu.Item>
          <DropdownMenu.Separator />
          <DropdownMenu.Item onSelect={calendar}><CalendarPlus size={17} /><span><strong>下载每周提醒</strong><small>导入系统日历后按周重复</small></span></DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  )
}

function download(filename: string, content: string, type: string) {
  const blob = new Blob([content], { type })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  URL.revokeObjectURL(url)
}
