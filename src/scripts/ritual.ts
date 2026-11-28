// 起卦流程：自动掷币 / 手动录入状态机 + 卦纸（SVG）渲染
// 独立于渲染后端：无 Canvas 也能完整走通（body.no-canvas 降级路径）。

import { read, isYang, isMoving, tossCoins, type Yao } from '../lib/hexagram'
import { beijingDateParts, ganzhiIndexOfDate, parseIsoDate } from '../lib/domain/ganzhi'
import {
  showReading,
  closeReading,
  writeHexParam,
  getSelectedTopic,
  getSelectedMale,
  isTopic,
} from '../lib/reading-view'
import { ambient } from '../lib/ambient'
import { music } from '../lib/music'

const TOSS_MS = 850
const ORDINAL = ['一', '二', '三', '四', '五', '六']

const COIN_LABELS: Record<Yao, string> = {
  6: '三字 · 老阴（动）',
  7: '一背两字 · 少阳',
  8: '两背一字 · 少阴',
  9: '三背 · 老阳（动）',
}

type RitualMode = 'auto' | 'manual'

const ritualState = {
  mode: 'auto' as RitualMode,
  active: false,
  index: 0,
  values: [] as Yao[],
  busy: false,
}

const sleep = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms))

/** value(6-9) → 三枚铜钱阴阳面（true=背=阳） */
function facesForValue(value: number): boolean[] {
  const backs = value - 6
  const faces = [backs >= 1, backs >= 2, backs >= 3]
  for (let i = faces.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[faces[i], faces[j]] = [faces[j], faces[i]]
  }
  return faces
}

function buildBoard(): SVGGElement[] {
  const root = document.getElementById('boardRows') as SVGGElement | null
  if (!root) return []
  root.replaceChildren()
  const rows: SVGGElement[] = []
  for (let j = 0; j < 6; j++) {
    const g = document.createElementNS('http://www.w3.org/2000/svg', 'g')
    g.setAttribute('transform', `translate(0, ${11 + j * 21.5})`)
    root.appendChild(g)
    rows.push(g)
  }
  return rows
}

let boardRows: SVGGElement[] = []

/** 在卦纸上亮出一条爻（index 0 = 初爻，画在下起第 6 行） */
function revealLine(index: number, yang: boolean, moving: boolean): void {
  const row = boardRows[5 - index]
  if (!row) return
  document.getElementById('board')?.classList.add('writing')
  row.replaceChildren()
  const bar = (x: number, width: number) => {
    const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect')
    rect.setAttribute('x', String(x))
    rect.setAttribute('y', '0')
    rect.setAttribute('width', String(width))
    rect.setAttribute('height', '10.5')
    rect.setAttribute('rx', '1.2')
    rect.classList.add('bar')
    if (moving) rect.classList.add('moving')
    row.appendChild(rect)
  }
  if (yang) {
    bar(9, 110)
  } else {
    bar(9, 48)
    bar(71, 48)
  }
  requestAnimationFrame(() => {
    for (const rect of row.querySelectorAll('rect')) rect.classList.add('shown')
  })
}

function clearLine(index: number): void {
  const row = boardRows[5 - index]
  if (row) row.replaceChildren()
  if (index === 0) document.getElementById('board')?.classList.remove('writing')
}

function setCoinCaption(text: string): void {
  const el = document.getElementById('coinCaption')
  if (el) el.textContent = text
}

function updateRitualUI(): void {
  const ritualBtn = document.getElementById('ritualBtn') as HTMLButtonElement | null
  const progressEl = document.getElementById('ritualProgress')
  const modeAutoBtn = document.getElementById('modeAutoBtn')
  const modeManualBtn = document.getElementById('modeManualBtn')
  const manualControls = document.getElementById('manualControls')
  const manualPrompt = document.getElementById('manualPrompt')
  const manualUndoBtn = document.getElementById('manualUndoBtn') as HTMLButtonElement | null

  const isManual = ritualState.mode === 'manual'
  modeAutoBtn?.classList.toggle('is-active', !isManual)
  modeManualBtn?.classList.toggle('is-active', isManual)
  modeAutoBtn?.setAttribute('aria-pressed', String(!isManual))
  modeManualBtn?.setAttribute('aria-pressed', String(isManual))

  if (ritualBtn) {
    ritualBtn.hidden = isManual
    ritualBtn.disabled = ritualState.busy
    if (!ritualState.active) ritualBtn.textContent = '抽 取 一 卦'
    else if (ritualState.index >= 6) ritualBtn.textContent = '再 占 一 卦'
    else ritualBtn.textContent = `第 ${ORDINAL[ritualState.index]} 爻 · 掷 币`
  }

  if (manualControls) {
    manualControls.hidden = !isManual
  }
  if (manualPrompt) {
    manualPrompt.textContent =
      ritualState.index < 6
        ? `第 ${ORDINAL[ritualState.index]} 爻 · 录入三枚铜钱结果`
        : '六爻已满 · 可重录或查看结果'
  }
  if (manualUndoBtn) {
    manualUndoBtn.disabled = ritualState.index === 0 || ritualState.busy
  }

  if (progressEl) {
    progressEl.textContent =
      ritualState.active || ritualState.index > 0
        ? Array.from({ length: 6 }, (_, i) => (i < ritualState.index ? '●' : '○')).join(' ')
        : ''
  }
}

function beginRitual(resetCaption = true): void {
  boardRows = buildBoard()
  document.getElementById('board')?.classList.remove('writing')
  closeReading()
  window.dispatchEvent(new CustomEvent('sy:reset'))
  ritualState.active = true
  ritualState.index = 0
  ritualState.values = []
  ritualState.busy = false
  if (resetCaption) setCoinCaption('')
  ambient.enable()
  ambient.bell('start')
  music.start()
  updateRitualUI()
}

function setMode(mode: RitualMode): void {
  if (ritualState.mode === mode || ritualState.busy) return
  ritualState.mode = mode
  if (!ritualState.active || ritualState.index >= 6) {
    boardRows = buildBoard()
    document.getElementById('board')?.classList.remove('writing')
    closeReading()
    window.dispatchEvent(new CustomEvent('sy:reset'))
    ritualState.active = mode === 'manual'
    ritualState.index = 0
    ritualState.values = []
    setCoinCaption('')
  }
  updateRitualUI()
}

async function tossOne(forced?: boolean[]): Promise<void> {
  if (!ritualState.active || ritualState.busy) return
  ritualState.busy = true
  updateRitualUI()
  const faces = forced ?? tossCoins()
  window.dispatchEvent(new CustomEvent('sy:toss', { detail: faces }))
  await sleep(TOSS_MS)
  const value = (6 + faces.filter(Boolean).length) as Yao
  ritualState.values.push(value)
  setCoinCaption(`第${ORDINAL[ritualState.index]}爻：${COIN_LABELS[value]}`)
  revealLine(ritualState.index, isYang(value), isMoving(value))
  ritualState.index++
  updateRitualUI()
  if (ritualState.index >= 6) finishRitual()
  else {
    await sleep(240)
    ritualState.busy = false
    updateRitualUI()
  }
}

function submitManualValue(value: Yao): void {
  if (ritualState.busy) return
  if (!ritualState.active || ritualState.index >= 6) {
    beginRitual(false)
  }
  const faces = facesForValue(value)
  window.dispatchEvent(new CustomEvent('sy:toss', { detail: faces }))
  ritualState.values.push(value)
  setCoinCaption(`第${ORDINAL[ritualState.index]}爻：${COIN_LABELS[value]}`)
  revealLine(ritualState.index, isYang(value), isMoving(value))
  ritualState.index++
  updateRitualUI()
  if (ritualState.index >= 6) finishRitual()
}

function undoManualLine(): void {
  if (ritualState.busy || ritualState.index <= 0) return
  if (ritualState.index >= 6) closeReading()
  ritualState.active = true
  ritualState.index--
  ritualState.values.pop()
  clearLine(ritualState.index)
  if (ritualState.index > 0) {
    const prev = ritualState.values[ritualState.index - 1]
    setCoinCaption(`第${ORDINAL[ritualState.index - 1]}爻：${COIN_LABELS[prev]}`)
  } else {
    setCoinCaption('')
  }
  updateRitualUI()
}

function finishRitual(): void {
  const now = Date.now()
  const dateParts = beijingDateParts(now)
  const dayIndex = ganzhiIndexOfDate(dateParts.year, dateParts.month, dateParts.day)
  const topic = getSelectedTopic()
  const male = getSelectedMale()
  const reading = read(ritualState.values, dayIndex)

  showReading(reading, {
    source: '',
    dateIso: dateParts.iso,
    topic,
    male,
    syncUrl: true,
  })
  writeHexParam(reading.values, { dateIso: dateParts.iso, topic, male })
  ambient.bell('end')
  ritualState.active = false
  ritualState.busy = false
  updateRitualUI()
  window.dispatchEvent(
    new CustomEvent('ritual:complete', {
      detail: { t: now, values: [...ritualState.values], topic, male },
    }),
  )
}

/** ?hex=六位爻值 → Yao[]（自下而上）；每位须为 6-9，否则返回 null */
function parseHexParam(raw: string | null): Yao[] | null {
  if (!raw || !/^[6-9]{6}$/.test(raw)) return null
  return Array.from(raw, (ch) => Number(ch) as Yao)
}

/** 分享链接落地：六爻一次性亮出（跳过逐次掷币动画），直接开卡。不写记录、不动地址栏。 */
function showSharedReading(
  values: Yao[],
  params: { dateIso?: string; topic?: string | null; maleParam?: string | null },
): void {
  ritualState.active = false
  ritualState.busy = false
  ritualState.index = 6
  ritualState.values = [...values]
  const parsedDate = parseIsoDate(params.dateIso ?? null) ?? beijingDateParts()
  const dayIndex = ganzhiIndexOfDate(parsedDate.year, parsedDate.month, parsedDate.day)
  for (let i = 0; i < 6; i++) revealLine(i, isYang(values[i]), isMoving(values[i]))
  showReading(read(values, dayIndex), {
    source: '来源：分享链接',
    dateIso: parsedDate.iso,
    topic: isTopic(params.topic ?? null) ? (params.topic as ReturnType<typeof getSelectedTopic>) : undefined,
    male: params.maleParam === '0' ? false : params.maleParam === '1' ? true : undefined,
    syncUrl: false,
  })
}

export function bootRitual(): void {
  performance.mark('ritual:boot')
  boardRows = buildBoard()

  document.getElementById('ritualBtn')?.addEventListener('click', () => {
    if (!ritualState.active) beginRitual()
    void tossOne()
  })
  document.getElementById('modeAutoBtn')?.addEventListener('click', () => setMode('auto'))
  document.getElementById('modeManualBtn')?.addEventListener('click', () => setMode('manual'))
  document.querySelectorAll<HTMLButtonElement>('#manualControls [data-yao]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const val = Number(btn.dataset.yao)
      if (val >= 6 && val <= 9) submitManualValue(val as Yao)
    })
  })
  document.getElementById('manualUndoBtn')?.addEventListener('click', () => undoManualLine())
  document.getElementById('againBtn')?.addEventListener('click', () => beginRitual())
  document.getElementById('begin')?.addEventListener('click', () => beginRitual())

  document.body.classList.add('ready')
  updateRitualUI()

  const search = new URLSearchParams(location.search)
  const sharedValues = parseHexParam(search.get('hex'))
  if (sharedValues) {
    showSharedReading(sharedValues, {
      dateIso: search.get('date') ?? undefined,
      topic: search.get('topic'),
      maleParam: search.get('male'),
    })
    return
  }

  // QA 参数：?ritual=1 自动掷满六爻；?values=7,8,... 固定结果
  if (search.get('ritual') === '1') {
    window.setTimeout(async () => {
      beginRitual()
      const forcedRaw = search.get('values')
      const forcedValues = forcedRaw
        ? forcedRaw
            .split(',')
            .map((v) => Number(v.trim()))
            .filter((v) => v >= 6 && v <= 9)
        : []
      for (let i = 0; i < 6; i++) {
        const forced = forcedValues.length === 6 ? facesForValue(forcedValues[i]) : undefined
        ritualState.busy = false
        await tossOne(forced)
        await sleep(1100)
      }
    }, 900)
  }
}
