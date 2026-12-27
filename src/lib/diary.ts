import { addDays, format, startOfWeek } from 'date-fns'
import type { DiaryEntry } from '../types'
import { mondayFromKey } from './week'

const weekdayNames = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

export type UnassignedDiaryChunk = {
  id: string
  text: string
  lineNumber: number
}

export type DiaryParseResult = {
  entries: DiaryEntry[]
  unassigned: UnassignedDiaryChunk[]
  frontmatterRemoved: boolean
}

export function diaryWeekday(date: string) {
  return weekdayNames[new Date(`${date}T12:00:00`).getDay()]
}

export function mondayKeyForDate(date: string) {
  return format(startOfWeek(new Date(`${date}T12:00:00`), { weekStartsOn: 1 }), 'yyyy-MM-dd')
}

export function appendUniqueBlocks(base: string, additions: string[]): string {
  const blocks = base.trim() ? base.trim().split(/\n{2,}/).map((item) => item.trim()).filter(Boolean) : []
  const seen = new Set(blocks)
  additions.forEach((raw) => {
    raw.trim().split(/\n{2,}/).map((item) => item.trim()).filter(Boolean).forEach((part) => {
      if (!seen.has(part)) {
        seen.add(part)
        blocks.push(part)
      }
    })
  })
  return blocks.join('\n\n')
}

export function todayKey() {
  return format(new Date(), 'yyyy-MM-dd')
}

function toHalfWidth(text: string) {
  return text
    .replace(/[０-９．／－]/g, (char) => String.fromCharCode(char.charCodeAt(0) - 0xfee0))
    .split(String.fromCharCode(0x3000)).join(' ')

}

const fullYearDatePattern = /(\d{4})\s*[-./年]\s*(\d{1,2})\s*[-./月]\s*(\d{1,2})\s*(?:日|号)?/
const monthDayNumPattern = /(?<![\d/.-])(\d{1,2})[-/.](\d{1,2})(?![\d/.-])/
const monthDayCnPattern = /(?<!\d)(\d{1,2})\s*月\s*(\d{1,2})\s*(?:日|号)?(?!\d)/
const weekdayPattern = /(?:星期[一二三四五六日天]|周[一二三四五六日天])/g
const decorationPattern = /[\][\s#>*_~`\-+=—–【】《》〈〉「」『』（）(){}〔〕·•,，、|:：/\\]+/g

export type DiaryParseOptions = {
  defaultYear?: number
  today?: Date
}

export function inferYearFromFilename(filename: string): number | undefined {
  const match = /(19\d{2}|20\d{2})/.exec(filename)
  return match ? Number(match[1]) : undefined
}

function isValidDateParts(year: number, month: number, day: number) {
  if (month < 1 || month > 12 || day < 1 || day > 31) return false
  const date = new Date(year, month - 1, day)
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
}

function stripLineDecoration(text: string) {
  return text.replace(decorationPattern, '')
}

function stripLineLabel(text: string) {
  return stripLineDecoration(text).replace(/^(?:(?:day|date)\s*#?\d*|日记|日志|日期)/i, '').replace(decorationPattern, '')
}

export type DateHeadingMatch = {
  date: string
  remainder: string
}

function resolveInferredYear(month: number, day: number, options?: DiaryParseOptions) {
  const today = options?.today ?? new Date()
  const baseYear = options?.defaultYear ?? today.getFullYear()
  const todayMidnight = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()
  const candidateMidnight = new Date(baseYear, month - 1, day).getTime()
  return candidateMidnight - todayMidnight > 7 * 24 * 60 * 60 * 1000 ? baseYear - 1 : baseYear
}

export function matchDateHeading(rawLine: string, options?: DiaryParseOptions): DateHeadingMatch | null {
  const line = toHalfWidth(rawLine.trim())
  if (!line || line.length > 64) return null

  const fullMatch = fullYearDatePattern.exec(line)
  if (fullMatch && fullMatch.index !== undefined) {
    const year = Number(fullMatch[1])
    const month = Number(fullMatch[2])
    const day = Number(fullMatch[3])
    if (!isValidDateParts(year, month, day)) return null
    const before = line.slice(0, fullMatch.index)
    const after = line.slice(fullMatch.index + fullMatch[0].length)
    const beforeCore = stripLineLabel(before)
    if (beforeCore.length > 0) return null

    const afterNoWeekday = after.replace(weekdayPattern, '')
    const afterCore = stripLineDecoration(afterNoWeekday)
    if (afterCore.length > 8 && line.length > 28) return null

    const remainder = afterNoWeekday
      .replace(/^[\s*_#【】[\]（）()《》:：\-—]+/, '')
      .replace(/[\s*_#【】[\]（）()《》:：\-—]+$/, '')
      .trim()

    return {
      date: `${String(year)}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
      remainder,
    }
  }

  const numMatch = monthDayNumPattern.exec(line)
  const cnMatch = monthDayCnPattern.exec(line)
  const mdMatch = numMatch && cnMatch ? (numMatch.index <= cnMatch.index ? numMatch : cnMatch) : (numMatch ?? cnMatch)
  if (!mdMatch || mdMatch.index === undefined) return null

  const month = Number(mdMatch[1])
  const day = Number(mdMatch[2])
  if (month < 1 || month > 12 || day < 1 || day > 31) return null

  const beforeCore = stripLineLabel(line.slice(0, mdMatch.index))
  if (beforeCore.length > 0) return null

  const after = line.slice(mdMatch.index + mdMatch[0].length)
  const afterCore = stripLineDecoration(after.replace(weekdayPattern, ''))
  if (afterCore.length !== 0) return null

  const year = resolveInferredYear(month, day, options)
  if (!isValidDateParts(year, month, day)) return null

  return {
    date: `${String(year)}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
    remainder: '',
  }
}

export function parseDiaryMarkdownDetailed(text: string, options?: DiaryParseOptions): DiaryParseResult {
  const normalizedText = text.replace(/^\uFEFF/, '')
  const rawLines = normalizedText.split(/\r?\n/)
  let startIndex = 0
  let frontmatterRemoved = false
  if (rawLines[0]?.trim() === '---') {
    const endIndex = rawLines.findIndex((line, index) => index > 0 && (line.trim() === '---' || line.trim() === '...'))
    if (endIndex > 0) {
      startIndex = endIndex + 1
      frontmatterRemoved = true
    }
  }

  const byDate = new Map<string, DiaryEntry>()
  const unassigned: UnassignedDiaryChunk[] = []
  let current: { date: string; lines: string[] } | null = null
  let orphanLines: { text: string; lineNumber: number }[] = []

  const flushUnassigned = () => {
    let buffer: { text: string; lineNumber: number }[] = []
    const pushBlock = () => {
      const content = buffer.map((item) => item.text).join('\n').trim()
      if (content) unassigned.push({ id: `unassigned-${unassigned.length + 1}`, text: content, lineNumber: buffer[0].lineNumber })
      buffer = []
    }
    orphanLines.forEach((item) => {
      if (!item.text.trim()) pushBlock()
      else buffer.push(item)
    })
    pushBlock()
    orphanLines = []
  }

  const flushCurrent = () => {
    if (!current) return
    const content = current.lines.join('\n').replace(/\n{3,}/g, '\n\n').trim()
    if (content) {
      const existing = byDate.get(current.date)
      if (existing) {
        existing.content = appendUniqueBlocks(existing.content, [content])
      } else {
        byDate.set(current.date, { date: current.date, content, updatedAt: new Date().toISOString() })
      }
    }
  }

  rawLines.slice(startIndex).forEach((rawLine, offset) => {
    const lineNumber = startIndex + offset + 1
    const heading = matchDateHeading(rawLine, options)
    if (heading) {
      if (!current && orphanLines.length) flushUnassigned()
      flushCurrent()
      current = { date: heading.date, lines: heading.remainder ? [heading.remainder] : [] }
      return
    }
    if (current) current.lines.push(rawLine)
    else {
      const trimmed = rawLine.trim()
      if (/^#\s+回环日记/.test(trimmed) || /^>\s*导出时间[：:]/.test(trimmed)) return
      orphanLines.push({ text: rawLine, lineNumber })
    }
  })

  flushUnassigned()
  flushCurrent()

  return {
    entries: [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date)),
    unassigned,
    frontmatterRemoved,
  }
}

export function parseDiaryMarkdown(text: string): DiaryEntry[] {
  return parseDiaryMarkdownDetailed(text).entries
}

export function computeDiaryImport(
  entries: DiaryEntry[],
  unassigned: UnassignedDiaryChunk[],
  assignments: Record<string, string>,
  existingDiary: Record<string, DiaryEntry>,
): { items: DiaryEntry[]; overwriteCount: number } {
  const dates = new Set<string>()
  const fileByDate = new Map<string, string>()
  entries.forEach((entry) => {
    dates.add(entry.date)
    fileByDate.set(entry.date, entry.content.trim())
  })

  const chunksByDate = new Map<string, string[]>()
  unassigned.forEach((chunk) => {
    const date = assignments[chunk.id]
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return
    dates.add(date)
    const list = chunksByDate.get(date) ?? []
    list.push(chunk.text.trim())
    chunksByDate.set(date, list)
  })

  const nowIso = new Date().toISOString()
  const items = [...dates].sort((a, b) => a.localeCompare(b)).map((date): DiaryEntry => {
    const additions = [fileByDate.get(date) ?? '', ...(chunksByDate.get(date) ?? [])].filter(Boolean)
    const content = appendUniqueBlocks(existingDiary[date]?.content ?? '', additions)
    const changed = content !== (existingDiary[date]?.content ?? '').trim()
    return { date, content, updatedAt: changed ? nowIso : existingDiary[date]?.updatedAt ?? nowIso }
  })
  const overwriteCount = items.filter((item) => Boolean(existingDiary[item.date])).length
  return { items, overwriteCount }
}

export function createDiaryMarkdown(entries: DiaryEntry[], title = '回环日记') {
  const lines = [`# ${title}`, '', `> 导出时间：${format(new Date(), 'yyyy-MM-dd HH:mm')}`, '']
  entries
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date))
    .forEach((entry) => {
      lines.push(`## ${entry.date} ${diaryWeekday(entry.date)}`, '', entry.content.trim(), '')
    })
  return lines.join('\n')
}

export function diaryEntriesForWeek(diary: Record<string, DiaryEntry>, weekKey: string) {
  const monday = mondayFromKey(weekKey)
  const sunday = format(addDays(monday, 6), 'yyyy-MM-dd')
  return Object.values(diary)
    .filter((entry) => entry.date >= weekKey && entry.date <= sunday)
    .sort((a, b) => a.date.localeCompare(b.date))
}

export function diaryStats(diary: Record<string, DiaryEntry>) {
  const entries = Object.values(diary).sort((a, b) => b.date.localeCompare(a.date))
  return {
    total: entries.length,
    characters: entries.reduce((sum, entry) => sum + entry.content.trim().length, 0),
    latest: entries[0]?.date ?? '',
  }
}
