import { addDays, format } from 'date-fns'
import { mondayFromKey } from './week'
import { matchDateHeading } from './diary'
import type { ExpenseCategory, ExpenseItem } from '../types'

export const expenseCategories: { id: ExpenseCategory; label: string }[] = [
  { id: 'food', label: '餐饮' },
  { id: 'transport', label: '交通' },
  { id: 'social', label: '社交' },
  { id: 'health', label: '健康' },
  { id: 'home', label: '居住' },
  { id: 'shopping', label: '购物' },
  { id: 'work', label: '工作学习' },
  { id: 'other', label: '其他' },
]

export function inferExpenseCategory(text: string): ExpenseCategory {
  if (/饭|餐|吃|咖啡|茶|饮|早餐|午餐|晚餐|外卖|沙县|酸奶|豆浆|鸡蛋/.test(text)) return 'food'
  if (/地铁|公交|打车|滴滴|高铁|火车|机票|骑车|单车|加油/.test(text)) return 'transport'
  if (/酒|应酬|聚会|电影|游戏|娱乐|请|礼物|社交/.test(text)) return 'social'
  if (/医|药|医院|健身|训练|蛋白|肌酸|补剂|瑜伽|按摩/.test(text)) return 'health'
  if (/房租|水电|物业|网费|燃气|清洁/.test(text)) return 'home'
  if (/淘宝|京东|拼多多|衣服|鞋|买|购物|耳机|数码/.test(text)) return 'shopping'
  if (/书|课|课程|学习|工作|软件|工具|会员|资料/.test(text)) return 'work'
  return 'other'
}

export function parseDiaryExpenses(text: string, weekKey: string): { items: ExpenseItem[]; ignored: number } {
  const monday = mondayFromKey(weekKey)
  const sunday = addDays(monday, 6)
  const items: ExpenseItem[] = []
  let ignored = 0
  let currentDate = ''
  text.split(/\r?\n/).forEach((rawLine, index) => {
    const line = rawLine.trim()
    const heading = matchDateHeading(line)
    if (heading) {
      currentDate = heading.date
      return
    }
    const amountMatch = line.match(/(?:¥|￥)\s*(\d+(?:\.\d{1,2})?)|(\d+(?:\.\d{1,2})?)\s*(?:元|块)/)
    if (!line || !amountMatch || !currentDate) return
    const amount = Number(amountMatch[1] ?? amountMatch[2])
    const date = new Date(`${currentDate}T12:00:00`)
    if (!Number.isFinite(amount) || amount <= 0 || amount > 100000 || date < monday || date > sunday) {
      ignored += 1
      return
    }
    const note = line.replace(/^[-*>\s]+/, '').replace(amountMatch[0], '').replace(/[：:|｜]+/g, ' ').trim() || '日记消费'
    items.push({ id: `diary-${currentDate}-${index}-${Math.round(amount * 100)}`, date: currentDate, amount, category: inferExpenseCategory(`${line} ${note}`), note: note.slice(0, 80), createdAt: new Date().toISOString() })
  })
  const unique = [...new Map(items.map((item) => [`${item.date}-${item.amount}-${item.note}`, item])).values()]
  return { items: unique, ignored: ignored + Math.max(0, items.length - unique.length) }
}

export function expenseDateRange(weekKey: string) {
  const monday = mondayFromKey(weekKey)
  return { min: format(monday, 'yyyy-MM-dd'), max: format(addDays(monday, 6), 'yyyy-MM-dd') }
}

export function expenseDuplicateKey(item: Pick<ExpenseItem, 'date' | 'amount' | 'note'>) {
  return `${item.date}-${item.amount}-${item.note}`
}

export function clampDateToRange(date: string, min: string, max: string) {
  return date >= min && date <= max ? date : min
}

export function defaultExpenseDate(weekKey: string) {
  const range = expenseDateRange(weekKey)
  return clampDateToRange(format(new Date(), 'yyyy-MM-dd'), range.min, range.max)
}
