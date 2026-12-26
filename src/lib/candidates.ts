import type { DiaryEntry, Domain } from '../types'
import { diaryEntriesForWeek } from './diary'

export type FactCandidateField = 'win' | 'reflection' | 'next'

export type FactCandidate = {
  id: string
  date: string
  text: string
  domainId: string
  field: FactCandidateField
}

const domainKeywords: Record<string, RegExp> = {
  learning: /学习|笔记|书|课程|论文|Agent|评测|阅读|输出|理解|知识/,
  fitness: /训练|健身|练腿|练背|练胸|练肩|卧推|深蹲|硬拉|蛋白|跑步|有氧|游泳|力量/,
  sleep: /睡眠|睡了|失眠|觉醒|夜醒|醒来|熬夜|就寝|早睡|入睡|深睡/,
  work: /工作|需求|项目|上线|会议|评审|测试|bug|排障|产出|复盘|方案|加班/,
}

const winPattern = /完成|输出|搞定|通过|上线|突破|学会|整理成|沉淀|顺利|达成|跑完|练完|收敛|解决/
const blockerPattern = /卡点|卡住|问题|超时|失败|没完成|拖延|加班|失眠|夜醒|醒了|睡不好|焦虑|阻塞|延期|没来得及|反复|内耗|疲惫|中断/

function hashText(text: string) {
  let hash = 0
  for (let i = 0; i < text.length; i += 1) hash = (hash * 31 + text.charCodeAt(i)) >>> 0
  return hash.toString(36)
}

function inferField(text: string): FactCandidateField | null {
  const win = winPattern.test(text)
  const blocker = blockerPattern.test(text)
  if (win && !blocker) return 'win'
  if (blocker) return 'reflection'
  if (win) return 'win'
  return null
}

function inferDomainId(text: string, domains: Domain[]): string {
  let bestId = domains[0]?.id ?? ''
  let bestScore = 0
  domains.forEach((domain) => {
    const pattern = domainKeywords[domain.id]
    const keywordScore = pattern ? (text.match(new RegExp(pattern.source, 'g'))?.length ?? 0) * 2 : 0
    const nameScore = domain.name && text.includes(domain.name) ? 3 : 0
    const score = keywordScore + nameScore
    if (score > bestScore) {
      bestScore = score
      bestId = domain.id
    }
  })
  return bestId
}

export function extractWeekCandidates(
  diary: Record<string, DiaryEntry>,
  domains: Domain[],
  weekKey: string,
  existingReviewText = '',
): FactCandidate[] {
  if (!domains.length) return []
  const seen = new Set<string>()
  const candidates: FactCandidate[] = []
  const entries = diaryEntriesForWeek(diary, weekKey)

  entries.forEach((entry) => {
    entry.content.split(/\r?\n/).forEach((rawLine) => {
      const text = rawLine.replace(/^[-*+>\s\d.、]+/, '').trim()
      if (text.length < 8 || text.length > 200) return
      const field = inferField(text)
      if (!field) return
      const id = `${entry.date}-${hashText(text)}`
      if (seen.has(id) || existingReviewText.includes(text.slice(0, 16))) return
      seen.add(id)
      candidates.push({
        id,
        date: entry.date,
        text,
        domainId: inferDomainId(text, domains),
        field,
      })
    })
  })

  return candidates.slice(0, 16)
}
