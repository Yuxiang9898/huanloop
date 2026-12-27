/**
 * 回环回归 E2E 脚本
 * 用法：
 *   本地预览（默认自动启动 vite preview 于 4176 端口）：
 *     PLAYWRIGHT_CORE_PATH=/path/to/playwright-core/index.mjs CHROME_PATH=/path/to/chrome node tests/e2e-regression.mjs
 *   线上验收：
 *     BASE_URL="https://yuxiang9898.github.io/huanloop/?e2e=1" SKIP_SERVER=1 node tests/e2e-regression.mjs
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { pathToFileURL, fileURLToPath } from 'node:url'
import { buildSync } from 'esbuild'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const externalUrl = process.env.BASE_URL || ''
const baseUrl = externalUrl || 'http://127.0.0.1:4176/'
const skipServer = process.env.SKIP_SERVER === '1' || Boolean(externalUrl)

const normalizeWinPath = (p) => p.replace(/^\/([A-Za-z])\//, '$1:/')
const playwrightModule = process.env.PLAYWRIGHT_CORE_PATH ? pathToFileURL(normalizeWinPath(process.env.PLAYWRIGHT_CORE_PATH)).href : 'playwright-core'
const { chromium } = await import(playwrightModule)

// Bundle seed helpers from real source for exact demo data fixtures
const seedBundle = path.join(os.tmpdir(), 'huanloop-seed-lib.cjs')
buildSync({
  entryPoints: [path.join(repoRoot, 'src/lib/week.ts')],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  outfile: seedBundle,
})
const { createRequire } = await import('node:module')
const { createDemoData, createBlankAppData } = createRequire(import.meta.url)(seedBundle)

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'huanloop-regression-'))
const pad = (n) => String(n).padStart(2, '0')
const fmt = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const today = fmt(new Date())
const mondayDate = (() => { const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d })()
const shiftDays = (offset) => { const d = new Date(mondayDate); d.setDate(d.getDate() + offset); return fmt(d) }
const prevMonday = (() => { const d = new Date(mondayDate); d.setDate(d.getDate() - 7); return fmt(d) })()

let serverProcess = null
if (!skipServer) {
  serverProcess = spawn(process.execPath, [path.join(repoRoot, 'node_modules/vite/bin/vite.js'), 'preview', '--host', '127.0.0.1', '--port', '4176', '--strictPort'], { cwd: repoRoot, stdio: 'pipe' })
  for (let i = 0; i < 30; i += 1) {
    try {
      const res = await fetch('http://127.0.0.1:4176/')
      if (res.ok) break
    } catch {}
    await new Promise((r) => setTimeout(r, 500))
  }
}

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--no-proxy-server'],
})

const results = []
const allErrors = []
const assert = (cond, message) => {
  if (!cond) throw new Error(`断言失败: ${message}`)
  results.push(`PASS: ${message}`)
  console.log(`PASS: ${message}`)
}

async function makeContext(options = {}) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, acceptDownloads: true, locale: 'zh-CN' })
  if (options.seedData) {
    const seedJson = JSON.stringify(options.seedData)
    await context.addInitScript((json) => {
      localStorage.setItem('huanloop-weekly-v1', json)
    }, seedJson)
  }
  const page = await context.newPage()
  const errs = []
  page.on('pageerror', (e) => errs.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('ERR_INTERNET_DISCONNECTED')) errs.push(m.text())
  })
  await page.goto(baseUrl, { waitUntil: 'networkidle' })
  return { context, page, errs }
}

const readStore = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('huanloop-weekly-v1')))
const nav = async (page, label) => {
  await page.locator('nav.bottom-nav button').filter({ hasText: label }).first().click()
  await page.waitForTimeout(300)
}

try {
  // ===== 1. 新用户无演示污染 + 草稿保留与脏保护 + 切周一致 =====
  {
    const { context, page } = await makeContext()
    const stats0 = await page.locator('.diary-stats > div').first().innerText()
    assert(stats0.includes('0'), `全新用户初始日记统计为 0 天而非演示 2 天：${stats0.split('\n').join(' ')}`)

    // Save a base diary for today
    await page.locator('.diary-editor-card textarea').fill('已保存的原始第一段')
    await page.getByRole('button', { name: '保存日记' }).click()
    await page.waitForTimeout(200)

    // Quick capture merges into unsaved draft
    await page.locator('.diary-editor-card textarea').fill('已保存的原始第一段\n用户未保存草稿AAA')
    await page.getByRole('textbox', { name: '快速记一句内容' }).fill('速记新追加BBB')
    await page.getByRole('button', { name: /记入/ }).click()
    await page.waitForTimeout(200)
    const afterQuick = await page.locator('.diary-editor-card textarea').inputValue()
    assert(afterQuick.includes('用户未保存草稿AAA') && afterQuick.includes('速记新追加BBB'), '未保存草稿 + 快速记一句合并保留在大文本框中')
    assert(await page.locator('.diary-editor-footer').innerText().then((t) => t.includes('未保存')), '合并速记后草稿仍保持未保存标记')

    // Dirty tab switch cancel then accept
    await page.once('dialog', (d) => { void d.dismiss() })
    await nav(page, '本周')
    assert(await page.locator('.diary-editor-card textarea').count() === 1, 'dirty 切底部 Tab 弹出确认，取消后仍停留在日记页')
    assert((await page.locator('.diary-editor-card textarea').inputValue()).includes('用户未保存草稿AAA'), 'dirty 取消离开日记页后草稿未丢')

    // Dirty date switch cancel
    await page.once('dialog', (d) => { void d.dismiss() })
    await page.getByRole('button', { name: '前一天' }).click()
    assert((await page.locator('#diary-editor-title').innerText()).includes(String(Number(today.slice(8, 10)))), 'dirty 切前一天取消后日期不变')

    // Dirty topbar prev week cancel
    const weekTextBefore = await page.locator('.week-switcher').innerText()
    await page.once('dialog', (d) => { void d.dismiss() })
    await page.getByRole('button', { name: '上一周' }).click()
    assert((await page.locator('.week-switcher').innerText()) === weekTextBefore, 'dirty 切上一周取消后周区间不变')

    // Save draft then leave cleanly, verify persistence
    await page.getByRole('button', { name: '保存修改' }).click()
    await page.waitForTimeout(250)
    const storedAfterSave = await readStore(page)
    assert(storedAfterSave.diary[today].content.includes('用户未保存草稿AAA') && storedAfterSave.diary[today].content.includes('速记新追加BBB'), '点击保存修改后草稿与速记一起完整保存，速记只出现一次')
    assert(storedAfterSave.diary[today].content.split('速记新追加BBB').length - 1 === 1, '速记内容不重复')

    // Switch prev week clean -> editor date & quick capture target sync to previous week
    await page.getByRole('button', { name: '上一周' }).click()
    await page.waitForTimeout(200)
    const expectedPrevText = `${Number(prevMonday.slice(5, 7))}月${Number(prevMonday.slice(8, 10))}日`
    assert((await page.locator('#diary-editor-title').innerText()).includes(expectedPrevText), `日记页切上一周后编辑器日期同步到上周（期望含 ${expectedPrevText}）`)
    assert((await page.locator('.quick-journal-card').innerText()).includes(prevMonday), '快速记一句目标日期同步到新周范围内')

    // Cross-week boundary via 后一天 from Sunday syncs topbar week
    await page.getByRole('button', { name: '下一周' }).click()
    await page.waitForTimeout(200)
    await context.close()
  }

  // ===== 2. 导入未归属追加不覆盖 + 导出全部往返无未归属不叠字 =====
  {
    const d22 = '2026-12-22'
    const d23 = '2026-12-23'
    const seed = createBlankAppData()
    seed.diary[d22] = { date: d22, content: '原有正文甲不能丢', updatedAt: '2026-12-22T08:00:00' }
    seed.diary[d23] = { date: d23, content: '原有正文乙保持不动', updatedAt: '2026-12-23T08:00:00' }
    const { context, page } = await makeContext({ seedData: seed })

    const orphanFile = path.join(tmpDir, 'orphan-only.md')
    fs.writeFileSync(orphanFile, '孤儿段落第一段P1\n\n孤儿段落第二段P2\n', 'utf-8')
    await page.locator('input[type="file"][accept*=".md"]').first().setInputFiles(orphanFile)
    await page.locator('.diary-import-panel').waitFor({ state: 'visible' })
    assert(await page.locator('.unassigned-item').count() === 2, '纯无日期文件识别出 2 段未归属内容')
    await page.locator('.unassigned-item').nth(0).locator('input[type="date"]').fill(d22)
    const summaryText = await page.locator('.import-summary').innerText()
    assert(summaryText.includes('其中 1 天已有日记'), `未归属指定到已有日期计入 overwriteCount：${summaryText}`)
    assert((await page.locator('.import-entry-row').innerText()).includes('追加合并到已有日记'), '预览行显示追加合并而非替换')
    await page.getByRole('button', { name: /确认导入 .* 篇日记/ }).click()
    await page.waitForTimeout(300)
    let store = await readStore(page)
    assert(store.diary[d22].content.includes('原有正文甲不能丢') && store.diary[d22].content.includes('孤儿段落第一段P1') && !store.diary[d22].content.includes('孤儿段落第二段P2'), '未归属并入已有日期后原正文保留，未指定日期的段落不强行导入')
    assert(store.diary[d23].content === '原有正文乙保持不动', '其它日期日记未被改动')

    const mixedFile = path.join(tmpDir, 'mixed.md')
    fs.writeFileSync(mixedFile, `【${d22}】\n文件同日正文Q1\n\n孤儿段Q2\n`, 'utf-8')
    // Give 孤儿段Q2 no date (it follows heading so belongs to 12-22 already) -> use separate orphan file with two sections
    fs.writeFileSync(mixedFile, `【${d22}】\n文件同日正文Q1\n\n单独无日期尾段R1\n`, 'utf-8')
    await page.locator('input[type="file"][accept*=".md"]').first().setInputFiles(mixedFile)
    await page.locator('.diary-import-panel').waitFor({ state: 'visible' })
    // Same file single date + extra chunk before second date to create real unassigned + file content on same date:
    fs.writeFileSync(mixedFile, `孤儿前置段U\n\n2026-12-22\n文件同日正文Q1\n`, 'utf-8')
    await page.locator('input[type="file"][accept*=".md"]').first().setInputFiles(mixedFile)
    await page.locator('.diary-import-panel').waitFor({ state: 'visible' })
    await page.locator('.unassigned-item input[type="date"]').first().fill(d22)
    await page.getByRole('button', { name: /确认导入 .* 篇日记/ }).click()
    await page.waitForTimeout(300)
    store = await readStore(page)
    const c = store.diary[d22].content
    const i0 = c.indexOf('原有正文甲不能丢')
    const i1 = c.indexOf('孤儿前置段U')
    const i2 = c.indexOf('文件同日正文Q1')
    assert(i0 >= 0 && i2 > i0 && i1 > i2, `同日「原有正文（含历史已合并段）→ 文件正文 → 未归属段」顺序稳定且不丢：${c}`)

    // Roundtrip export all -> reimport
    const before = (await readStore(page)).diary
    const downloadPromise = page.waitForEvent('download')
    await page.getByRole('button', { name: '导出全部' }).click()
    const dl = await downloadPromise
    const exportedPath = path.join(tmpDir, 'exported-all.md')
    await dl.saveAs(exportedPath)
    await page.locator('input[type="file"][accept*=".md"]').first().setInputFiles(exportedPath)
    await page.locator('.diary-import-panel').waitFor({ state: 'visible' })
    assert(await page.locator('.unassigned-block').count() === 0, '导出全部再导入时 0 条未归属内容误报')
    await page.getByRole('button', { name: /确认导入 .* 篇日记/ }).click()
    await page.waitForTimeout(300)
    const after = (await readStore(page)).diary
    assert(Object.keys(before).every((k) => after[k] && after[k].content === before[k].content), '导出全部 → 再导入后每一天正文与导出前完全一致，无叠字')

    // 真实文件 2026-12日记.md 的 **12.01周二** 无年份月日标题导入
    const yearlessFile = path.join(tmpDir, '2026-12日记.md')
    fs.writeFileSync(yearlessFile, '**12.01周二**\n12月1日的正文内容\n\n**12.02周三**\n12月2日的正文内容', 'utf-8')
    await page.locator('input[type="file"][accept*=".md"]').first().setInputFiles(yearlessFile)
    await page.locator('.diary-import-panel').waitFor({ state: 'visible' })
    const yearlessSummary = await page.locator('.import-summary').innerText()
    const unassignedCount = await page.locator('.unassigned-block').count()
    assert(yearlessSummary.includes('文件识别到 2 天') && yearlessSummary.includes('2026-12-01 — 2026-12-02') && unassignedCount === 0, `文件名 2026-12日记.md 导入识别 2 天 0 未归属：${yearlessSummary}`)
    await page.getByRole('button', { name: /确认导入 .* 篇日记/ }).click()
    await page.waitForTimeout(300)
    const yearlessStore = await readStore(page)
    assert(yearlessStore.diary['2026-12-01']?.content.includes('12月1日的正文内容') && yearlessStore.diary['2026-12-02']?.content.includes('12月2日的正文内容'), '2026-12-01 与 2026-12-02 日记正文已入库')
    assert(!yearlessStore.diary['2026-12-01'].content.includes('周二') && !yearlessStore.diary['2026-12-01'].content.includes('**') && !yearlessStore.diary['2026-12-01'].content.includes('12.01'), '正文不含标题、星期或星号残留')
    await context.close()
  }

  // ===== 3. 老用户演示数据迁移（先快照）+ 手动清理 + 演示预览隔离 =====
  {
    const legacy = createDemoData()
    const demoDiaryDate = Object.keys(legacy.diary)[0]
    legacy.diary[demoDiaryDate] = { date: demoDiaryDate, content: '用户亲手改过的演示日期内容 88 元打车', updatedAt: '2026-12-25T10:00:00' }
    legacy.diary['2026-12-25'] = { date: '2026-12-25', content: '用户纯手写真实日记 42 元咖啡', updatedAt: '2026-12-25T11:00:00' }
    const demoWeeks = Object.keys(legacy.entries)
    const editedDemoWeek = demoWeeks[1]
    legacy.entries[editedDemoWeek] = { ...legacy.entries[editedDemoWeek], isDemo: false }
    legacy.isDemo = false

    const { context, page } = await makeContext({ seedData: legacy })
    await page.waitForTimeout(900)
    const store = await readStore(page)
    assert(!Object.values(store.entries).some((e) => e.isDemo), '一次性迁移清除了 isDemo 演示周')
    assert(!store.diary[demoDiaryDate] || !store.diary[demoDiaryDate].content.includes('今天把轨迹超时问题重新收敛'), '逐字演示日记在迁移中被清理')
    assert(store.diary[demoDiaryDate].content.includes('用户亲手改过的演示日期内容'), '用户改过的日记未被迁移删除')
    assert(store.diary['2026-12-25'].content.includes('42 元咖啡'), '用户真实日记未被迁移删除')
    assert(!store.goals.some((g) => g.id.startsWith('goal-sleep-demo') || g.id === 'goal-training-demo'), '演示 goals 已移除')
    assert(Boolean(store.entries[editedDemoWeek]), '不能 100% 确认的已编辑演示周默认保留')

    const snapshotCount = await page.evaluate(async () => {
      const openReq = indexedDB.open('huanloop-db')
      const db = await new Promise((resolve, reject) => {
        openReq.onsuccess = () => resolve(openReq.result)
        openReq.onerror = () => reject(openReq.error)
      })
      try {
        const req = db.transaction('snapshots', 'readonly').objectStore('snapshots').getAll()
        const rows = await new Promise((resolve, reject) => {
          req.onsuccess = () => resolve(req.result)
          req.onerror = () => reject(req.error)
        })
        return rows.filter((s) => String(s.label).includes('迁移前')).length
      } finally {
        db.close()
      }
    })
    assert(Number(snapshotCount) >= 1, '迁移前已自动调用 saveSnapshot 留存 IndexedDB 快照')

    // Diary stats excludes demo
    const statsText = await page.locator('.diary-stats').innerText()
    const expectedDays = Object.keys(store.diary).length
    assert(statsText.includes(`${expectedDays}`) && !statsText.includes('99'), `日记统计只统计真实日记（${expectedDays} 篇）`)

    // Expense extract from saved diary excludes demo items
    await nav(page, '消费')
    await page.getByRole('button', { name: /从本周已存日记提取/ }).click()
    await page.waitForTimeout(200)
    const previewText = await page.locator('.diary-import').innerText()
    assert(!previewText.includes('练后蛋白饮 ¥18.4') && !previewText.includes('午餐 36.8 元'), '消费提取不再读出演示日记的 36.8 午餐和 ¥18.4')
    const cancelBtn = page.getByRole('button', { name: '取消预览' })
    if (await cancelBtn.count()) await cancelBtn.click()

    // Week manual clear incl uncertain confirm
    await nav(page, '本周')
    page.removeAllListeners('dialog')
    page.on('dialog', (d) => { void d.accept() })
    await page.getByRole('button', { name: '清理演示数据' }).click()
    await page.waitForTimeout(400)
    const afterClear = await readStore(page)
    assert(!afterClear.entries[editedDemoWeek], '手动确认清理后不确定演示残留周被清除')
    assert(afterClear.diary['2026-12-25'], '手动清理演示数据后用户日记仍在')

    // Isolated demo preview does not persist
    await page.getByRole('button', { name: '看看演示预览' }).click()
    await page.locator('.demo-preview-banner').waitFor({ state: 'visible' })
    await page.waitForTimeout(500)
    const duringPreview = await readStore(page)
    assert(!Object.values(duringPreview.entries).some((e) => e.isDemo) && Object.keys(duringPreview.diary).length === Object.keys(afterClear.diary).length, '隔离演示预览期间真实存储不被演示数据写入')
    await page.getByRole('button', { name: '退出演示预览' }).click()
    assert(await page.locator('.demo-preview-banner').count() === 0, '可退出隔离演示预览')
    await context.close()
  }

  // ===== 4. 消费切周日期钳制 + 预览清空 + 手动分类不被覆盖 + 文案 =====
  {
    const { context, page } = await makeContext()
    await nav(page, '消费')
    await page.locator('.paste-expense-details summary').click()
    const wk1 = shiftDays(0)
    await page.locator('.paste-expense-details textarea').fill(`${wk1}\n测试粘贴 12 元\n`)
    await page.getByRole('button', { name: '解析粘贴文本' }).click()
    await page.locator('.expense-preview-row').first().waitFor({ state: 'visible' })
    await page.getByRole('button', { name: '上一周' }).click()
    await page.waitForTimeout(250)
    const range = await page.locator('.expense-add-form input[type="date"]').evaluate((el) => ({ value: el.value, min: el.min, max: el.max, valid: el.checkValidity() }))
    assert(range.value >= range.min && range.value <= range.max && range.valid, `切上一周后消费日期落在该周范围内且原生校验通过：${JSON.stringify(range)}`)
    assert(await page.locator('.expense-preview-row').count() === 0, '切换周后上一周的提取预览被清空')

    await page.locator('label').filter({ hasText: '金额' }).locator('input').fill('42.5')
    await page.locator('label').filter({ hasText: '分类' }).locator('select').selectOption('home')
    await page.locator('label').filter({ hasText: '备注' }).locator('input').fill('咖啡')
    assert(await page.locator('label').filter({ hasText: '分类' }).locator('select').inputValue() === 'home', '手动改选分类后输入备注不会覆盖手动分类')
    await page.getByRole('button', { name: '保存消费' }).click()
    await page.waitForTimeout(300)
    const store = await readStore(page)
    assert(store.entries[prevMonday].expenses.some((e) => e.amount === 42.5 && e.category === 'home' && e.date >= range.min && e.date <= range.max), '上一周保存消费成功写入上周 entry 且日期正确')

    await page.locator('label').filter({ hasText: '备注' }).locator('input').fill('地铁通勤')
    assert(await page.locator('label').filter({ hasText: '分类' }).locator('select').inputValue() === 'transport', '新一笔未手动改分类时备注自动归类恢复生效')

    // Export toast dynamic weekday
    await nav(page, '框架')
    await page.locator('.rhythm-fields select').first().selectOption('3')
    await page.locator('.export-button').click()
    const dlP = page.waitForEvent('download')
    await page.getByRole('menuitem', { name: /下载每周提醒/ }).click()
    await dlP
    assert((await page.locator('.toast').innerText()).includes('周三提醒已下载'), '日历提醒下载 toast 按设置的复盘日显示周三')
    assert((await page.locator('.data-section').innerText()).includes('IndexedDB'), '框架页存储描述已更新为 IndexedDB 主库口径')
    await context.close()
  }

  // ===== 5. PWA 离线：首次加载后断网刷新 + 懒加载页可开 =====
  {
    const { context, page, errs } = await makeContext()
    await page.evaluate(() => navigator.serviceWorker.ready)
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller), null, { timeout: 20000 })

    // Inspect Cache Storage huanloop-v7 has HTML and main JS + lazy chunks
    const cacheInfo = await page.evaluate(async () => {
      const cache = await caches.open('huanloop-v7')
      const keys = (await cache.keys()).map((r) => r.url)
      return {
        keys,
        hasHtml: keys.some((u) => u.endsWith('/huanloop/') || u.endsWith('/') || u.endsWith('/index.html')),
        hasMainJs: keys.some((u) => u.includes('/assets/index-') && u.endsWith('.js')),
        hasDiaryChunk: keys.some((u) => u.includes('DiaryView-') && u.endsWith('.js')),
      }
    })
    assert(cacheInfo.hasHtml && cacheInfo.hasMainJs && cacheInfo.hasDiaryChunk, `Cache Storage huanloop-v7 含 HTML、主 JS 与懒加载分包（共 ${cacheInfo.keys.length} 项）`)

    const offlineFailed = []
    const onReqFail = (req) => offlineFailed.push(`${req.url()} :: ${req.failure()?.errorText}`)
    page.on('requestfailed', onReqFail)
    await context.setOffline(true)
    const offlineResp = await page.reload({ waitUntil: 'domcontentloaded', timeout: 20000 })
    assert(offlineResp && offlineResp.status() === 200, 'context.setOffline(true) 后刷新返回 200 缓存页面，无 ERR_FAILED')
    await page.locator('.quick-journal-card').waitFor({ state: 'visible', timeout: 10000 })
    assert(true, '断网刷新后首屏（快速记一句/日记）正常渲染')
    await nav(page, '趋势')
    await page.locator('.lifestyle-section').waitFor({ state: 'visible', timeout: 10000 })
    assert(true, '断网状态下切换趋势懒加载 Tab 也能从缓存渲染')
    await context.setOffline(false)
    assert(offlineFailed.length === 0, `断网刷新全过程无失败资源请求（失败列表：${offlineFailed.join('; ') || '无'}）`)
    assert(errs.filter((e) => e.includes('ERR_FAILED')).length === 0, `无页面脚本/ERR_FAILED 错误（记录错误数 ${errs.length}）`)
    await context.close()
  }

  console.log(`\nALL E2E PASS: ${results.length} 条断言通过`)
} finally {
  await browser.close()
  if (serverProcess) serverProcess.kill('SIGTERM')
}
