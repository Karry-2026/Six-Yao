import { isFullInstall, lookupGuide, type Hexagram, type HexagramGuide, type Reading } from './hexagram'
import { install, installLines, type InstalledHexagramBase } from './domain/install'
import {
  beijingDateParts,
  ganzhiIndexOfDate,
  monthBranchOfDate,
  parseIsoDate,
  type Branch,
} from './domain/ganzhi'
import { analyzeReading, TOPIC_YONGSHEN, type Topic } from './domain/analyze'

const POSITIONS = ['初', '二', '三', '四', '五', '上']

export const TOPICS = Object.keys(TOPIC_YONGSHEN) as Topic[]

export function isTopic(value: string | null): value is Topic {
  return value !== null && Object.prototype.hasOwnProperty.call(TOPIC_YONGSHEN, value)
}

const INSTALL_HEADS = ['爻位', '六亲·干支', '六兽', '世应', '旬空'] as const

let selectedTopic: Topic = '自占吉凶'
let selectedMale = true

export function getSelectedTopic(): Topic {
  return selectedTopic
}

export function getSelectedMale(): boolean {
  return selectedMale
}

interface ActiveReadingContext {
  reading: Reading
  installed: InstalledHexagramBase
  dateIso: string
  monthBranch: Branch
  source: string
  syncUrl: boolean
}

let activeContext: ActiveReadingContext | null = null
let currentShareQuery: { hex: string; date?: string; topic?: Topic; male?: boolean } | null = null

export interface ShowReadingOptions {
  source?: string
  dateIso?: string
  topic?: Topic
  male?: boolean
  syncUrl?: boolean
}

function resolveDateAndInstall(reading: Reading, dateIso?: string): {
  dateIso: string
  monthBranch: Branch
  installed: InstalledHexagramBase
} {
  const parsed = dateIso ? parseIsoDate(dateIso) : null
  const dateParts = parsed ?? beijingDateParts()
  const monthBranch = monthBranchOfDate(dateParts.year, dateParts.month, dateParts.day)
  const dayIndex = ganzhiIndexOfDate(dateParts.year, dateParts.month, dateParts.day)
  if (reading.installed && isFullInstall(reading.installed) && !parsed) {
    return { dateIso: dateParts.iso, monthBranch, installed: reading.installed }
  }
  try {
    return { dateIso: dateParts.iso, monthBranch, installed: install(reading.values, dayIndex) }
  } catch {
    return {
      dateIso: dateParts.iso,
      monthBranch,
      installed: reading.installed ?? installLines(reading.primary),
    }
  }
}

/** 紧凑装卦表：自上爻到初爻六行；动爻整行朱砂，世应/旬空与用神以小字标记 */
function renderInstallTable(
  installed: InstalledHexagramBase,
  moving: readonly number[],
  yongshenIndex: number | null = null,
): void {
  const host = document.getElementById('resultInstall')
  if (!host) return
  const fullYaos = isFullInstall(installed) ? installed.yaos : null
  const table = document.createElement('table')
  const thead = document.createElement('thead')
  const headRow = document.createElement('tr')
  for (const label of INSTALL_HEADS) {
    const th = document.createElement('th')
    th.setAttribute('scope', 'col')
    th.textContent = label
    headRow.appendChild(th)
  }
  thead.appendChild(headRow)
  table.appendChild(thead)
  const tbody = document.createElement('tbody')
  for (let i = 5; i >= 0; i--) {
    const yao = installed.yaos[i]
    const fullYao = fullYaos ? fullYaos[i] : null
    const tr = document.createElement('tr')
    if (moving.includes(i)) tr.className = 'inst-moving'
    if (yongshenIndex === i) tr.classList.add('inst-yongshen')

    const cells = [
      POSITIONS[i],
      `${yao.liuqin} ${yao.ganzhi}`,
      fullYao ? fullYao.liushou : '',
      yao.shi ? '世' : yao.ying ? '应' : '',
      fullYao?.xunkong ? '空' : '',
    ]
    for (let c = 0; c < cells.length; c++) {
      const td = document.createElement('td')
      if (c === 1 && yongshenIndex === i) {
        const textSpan = document.createElement('span')
        textSpan.textContent = cells[c]
        const badge = document.createElement('span')
        badge.className = 'inst-use'
        badge.textContent = '用'
        td.append(textSpan, badge)
      } else {
        td.textContent = cells[c]
      }
      if (c >= 3 && cells[c]) td.className = 'inst-mark'
      tr.appendChild(td)
    }
    tbody.appendChild(tr)
  }
  table.appendChild(tbody)
  host.replaceChildren(table)
}

export function yaoLabel(index: number, yang: boolean): string {
  if (index === 0) return yang ? '初九' : '初六'
  if (index === 5) return yang ? '上九' : '上六'
  return (yang ? '九' : '六') + POSITIONS[index]
}

function renderGlyph(lines: number[], moving: number[] = []): void {
  const glyphEl = document.getElementById('resultGlyph')
  if (!glyphEl) return
  const rows: HTMLDivElement[] = []
  for (let i = 5; i >= 0; i--) {
    const row = document.createElement('div')
    row.className = 'glyph-row' + (moving.includes(i) ? ' moving' : '')
    const bars = lines[i] === 1 ? 1 : 2
    for (let b = 0; b < bars; b++) {
      const bar = document.createElement('div')
      bar.className = 'glyph-bar'
      row.appendChild(bar)
    }
    rows.push(row)
  }
  glyphEl.replaceChildren(...rows)
}

const DIMENSION_FIELDS: { key: keyof Omit<HexagramGuide, 'number'>; label: string }[] = [
  { key: 'career', label: '事业' },
  { key: 'job', label: '求职' },
  { key: 'love', label: '感情' },
  { key: 'wealth', label: '财运' },
  { key: 'advice', label: '建议' },
]

function focusKeysForTopic(topic: Topic | null): Set<keyof Omit<HexagramGuide, 'number'>> {
  if (!topic) return new Set()
  if (topic === '事业功名') return new Set(['career', 'job'])
  if (topic === '考试文书') return new Set(['job', 'career'])
  if (topic === '婚姻') return new Set(['love'])
  if (topic === '求财') return new Set(['wealth'])
  return new Set(['advice'])
}

function renderDimensions(
  hex: Hexagram,
  topic: Topic | null,
  changedHex: Hexagram | null = null,
): void {
  const host = document.getElementById('resultDimensions')
  const changedEl = document.getElementById('resultChangedAdvice')
  if (!host) return
  const guide = lookupGuide(hex.number)
  const focus = focusKeysForTopic(topic)
  const nodes: HTMLDivElement[] = []
  for (const field of DIMENSION_FIELDS) {
    const row = document.createElement('div')
    row.className = 'dim-item' + (focus.has(field.key) ? ' is-focus' : '')
    const label = document.createElement('span')
    label.className = 'dim-label'
    label.textContent = field.label
    const text = document.createElement('span')
    text.textContent = guide[field.key]
    row.append(label, text)
    nodes.push(row)
  }
  host.replaceChildren(...nodes)
  if (changedEl) {
    if (changedHex) {
      const changedGuide = lookupGuide(changedHex.number)
      changedEl.textContent = `变卦 ${changedHex.name} 走势：${changedGuide.advice}`
    } else {
      changedEl.textContent = ''
    }
  }
}

function setText(id: string, text: string): void {
  const el = document.getElementById(id)
  if (el) el.textContent = text
}

function syncTopicControls(): void {
  const select = document.getElementById('topicSelect') as HTMLSelectElement | null
  if (select && select.value !== selectedTopic) select.value = selectedTopic
  const genderBtn = document.getElementById('genderToggle') as HTMLButtonElement | null
  if (genderBtn) {
    genderBtn.hidden = selectedTopic !== '婚姻'
    genderBtn.textContent = selectedMale ? '男占' : '女占'
    genderBtn.setAttribute('aria-pressed', String(!selectedMale))
  }
}

function renderAnalysisSection(): void {
  if (!activeContext) return
  const { reading, installed, dateIso, monthBranch, syncUrl } = activeContext
  syncTopicControls()

  if (!isFullInstall(installed)) {
    setText('resultCalendar', '')
    setText('resultAnalysisMeta', '')
    setText('resultAnalysisSummary', '')
    renderInstallTable(installed, reading.moving, null)
    renderDimensions(reading.primaryHex, null, reading.changedHex)
    return
  }

  setText(
    'resultCalendar',
    `${dateIso} · 月建${monthBranch} · 日辰${installed.dayGanzhi} · 旬空${installed.xunkongBranches.join('')}`,
  )

  const analysis = analyzeReading(
    { installed, moving: reading.moving },
    { topic: selectedTopic, male: selectedMale, month: monthBranch, day: installed.dayGanzhi },
  )

  const yongshenIdx = analysis.yongshen ? analysis.yongshen.yaoIndex : null
  renderInstallTable(installed, reading.moving, yongshenIdx)
  renderDimensions(reading.primaryHex, selectedTopic, reading.changedHex)

  if (analysis.yongshen && analysis.wangshui) {
    setText(
      'resultAnalysisMeta',
      `用神 ${analysis.yongshen.liuqin}（${analysis.yongshen.label}）· ${analysis.yongshen.yaoName} ${analysis.yongshen.ganzhi}${analysis.yongshen.wuxing} · ${analysis.wangshui.level}`,
    )
  } else {
    setText('resultAnalysisMeta', `用神 ${analysis.spec.primary.liuqin}（${analysis.spec.primary.label}）· 不上卦`)
  }
  setText('resultAnalysisSummary', analysis.summary)

  currentShareQuery = {
    hex: reading.values.join(''),
    date: dateIso,
    topic: selectedTopic,
    male: selectedMale,
  }
  if (syncUrl) {
    writeHexParam(reading.values, { dateIso, topic: selectedTopic, male: selectedMale })
  }
}

export function writeHexParam(
  values: readonly number[],
  meta?: { dateIso?: string; topic?: Topic; male?: boolean },
): void {
  const param = values.join('')
  const url = new URL(location.href)
  url.searchParams.set('hex', param)
  if (meta?.dateIso) url.searchParams.set('date', meta.dateIso)
  else url.searchParams.delete('date')
  if (meta?.topic && meta.topic !== '自占吉凶') url.searchParams.set('topic', meta.topic)
  else url.searchParams.delete('topic')
  if (meta?.topic === '婚姻') url.searchParams.set('male', meta.male === false ? '0' : '1')
  else url.searchParams.delete('male')
  history.replaceState(null, '', url)
}

function clearHexParam(): void {
  const url = new URL(location.href)
  let changed = false
  for (const key of ['hex', 'date', 'topic', 'male']) {
    if (url.searchParams.has(key)) {
      url.searchParams.delete(key)
      changed = true
    }
  }
  if (changed) history.replaceState(null, '', url)
}

function legacyCopy(text: string): boolean {
  try {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.setAttribute('readonly', '')
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.select()
    const docRecord = document as unknown as { execCommand?: (cmd: string) => boolean }
    const ok = typeof docRecord.execCommand === 'function' ? docRecord.execCommand('copy') : false
    ta.remove()
    return ok
  } catch {
    return false
  }
}

async function copyShareLink(button: HTMLButtonElement): Promise<void> {
  if (!currentShareQuery) return
  const url = new URL(location.href)
  url.search = ''
  url.hash = ''
  url.searchParams.set('hex', currentShareQuery.hex)
  if (currentShareQuery.date) url.searchParams.set('date', currentShareQuery.date)
  if (currentShareQuery.topic && currentShareQuery.topic !== '自占吉凶') {
    url.searchParams.set('topic', currentShareQuery.topic)
    if (currentShareQuery.topic === '婚姻') {
      url.searchParams.set('male', currentShareQuery.male === false ? '0' : '1')
    }
  }
  const link = url.toString()
  const restore = button.textContent
  const flash = (label: string) => {
    button.textContent = label
    window.setTimeout(() => {
      button.textContent = restore
    }, 1600)
  }
  try {
    if (!navigator.clipboard) throw new Error('clipboard API 不可用')
    await navigator.clipboard.writeText(link)
    flash('已 复 制')
  } catch {
    if (legacyCopy(link)) {
      flash('已 复 制')
    } else {
      window.prompt('复制失败，请手动复制链接：', link)
    }
  }
}

/** 绑定结果卡内的「问事」切换与「复制链接」按钮 */
export function initReadingControls(): void {
  const select = document.getElementById('topicSelect') as HTMLSelectElement | null
  if (select && select.options.length === 0) {
    for (const topic of TOPICS) {
      const opt = document.createElement('option')
      opt.value = topic
      opt.textContent = topic
      select.appendChild(opt)
    }
  }
  select?.addEventListener('change', () => {
    if (isTopic(select.value)) {
      selectedTopic = select.value
      syncTopicControls()
      renderAnalysisSection()
    }
  })
  document.getElementById('genderToggle')?.addEventListener('click', () => {
    selectedMale = !selectedMale
    syncTopicControls()
    renderAnalysisSection()
  })
  document.getElementById('copyLinkBtn')?.addEventListener('click', (event) => {
    void copyShareLink(event.currentTarget as HTMLButtonElement)
  })
  syncTopicControls()
}

export function showReading(reading: Reading, options: ShowReadingOptions | string = {}): void {
  const opts: ShowReadingOptions = typeof options === 'string' ? { source: options } : options
  if (opts.topic && isTopic(opts.topic)) selectedTopic = opts.topic
  if (typeof opts.male === 'boolean') selectedMale = opts.male

  const { dateIso, monthBranch, installed } = resolveDateAndInstall(reading, opts.dateIso)
  activeContext = {
    reading,
    installed,
    dateIso,
    monthBranch,
    source: opts.source ?? '',
    syncUrl: Boolean(opts.syncUrl),
  }
  currentShareQuery = {
    hex: reading.values.join(''),
    date: dateIso,
    topic: selectedTopic,
    male: selectedMale,
  }

  const hex = reading.primaryHex
  setText('resultNumber', String(hex.number))
  setText('resultName', hex.name)
  setText('resultSeal', hex.name.slice(-1))
  setText('resultPinyin', hex.pinyin)
  setText('resultJudgment', hex.judgment)
  setText('resultInterp', hex.interpretation)
  setText('resultImage', hex.image ?? '')
  setText(
    'resultHexes',
    `本卦 ${hex.name} · 互卦 ${reading.mutualHex.name}` +
      (reading.changedHex ? ` · 变卦 ${reading.changedHex.name}` : ''),
  )
  setText(
    'resultMoving',
    reading.moving.length
      ? `动爻：${reading.moving.map((i) => yaoLabel(i, reading.primary[i] === 1)).join('、')}`
      : '静卦 · 无动爻',
  )
  setText('resultSource', opts.source ?? '')
  renderGlyph(reading.primary, reading.moving)

  const calEl = document.getElementById('resultCalendar')
  const analysisBox = document.getElementById('resultAnalysisBox')
  if (calEl) calEl.hidden = false
  if (analysisBox) analysisBox.hidden = false

  renderAnalysisSection()
  document.body.classList.add('card-open')
  document.getElementById('result')?.classList.add('open')
}

export function showHexDetail(hex: Hexagram): void {
  activeContext = null
  const values = hex.lines.map((line) => (line === 1 ? 7 : 8))
  currentShareQuery = { hex: values.join('') }

  setText('resultNumber', String(hex.number))
  setText('resultName', hex.name)
  setText('resultSeal', hex.name.slice(-1))
  setText('resultPinyin', hex.pinyin)
  setText('resultJudgment', hex.judgment)
  setText('resultInterp', hex.interpretation)
  setText('resultImage', hex.image ?? '')
  setText('resultHexes', `第 ${hex.number} 卦 · ${hex.name}`)
  setText('resultMoving', `吉凶：${hex.fortune}`)
  setText('resultCalendar', '')
  setText('resultSource', '卦库浏览（无起卦日，仅列纳甲六亲世应）')

  const calEl = document.getElementById('resultCalendar')
  const analysisBox = document.getElementById('resultAnalysisBox')
  if (calEl) calEl.hidden = true
  if (analysisBox) analysisBox.hidden = true

  renderInstallTable(installLines(hex.lines), [], null)
  renderDimensions(hex, null, null)
  renderGlyph(hex.lines)
  document.body.classList.add('card-open')
  document.getElementById('result')?.classList.add('open')
}

export function closeReading(): void {
  const card = document.getElementById('result')
  if (!card?.classList.contains('open')) return
  card.classList.remove('open')
  document.body.classList.remove('card-open')
  activeContext = null
  currentShareQuery = null
  clearHexParam()
}
