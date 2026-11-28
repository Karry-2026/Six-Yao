import { read, type Yao } from './hexagram'
import type { Hexagram } from './hexagram'
import { beijingDateParts, ganzhiIndexOfDate } from './domain/ganzhi'
import type { Topic } from './domain/analyze'
import { showReading, showHexDetail, closeReading, isTopic } from './reading-view'

const KEY = 'sy-history-v1'
const MAX = 30

export type Record = {
  t: number
  values: number[]
  topic?: Topic
  male?: boolean
}

export function loadRecords(): Record[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    if (!Array.isArray(raw)) return []
    return raw.filter(
      (r): r is Record =>
        r &&
        typeof r.t === 'number' &&
        Array.isArray(r.values) &&
        r.values.length === 6 &&
        r.values.every((v: unknown) => typeof v === 'number' && v >= 6 && v <= 9),
    )
  } catch {
    return []
  }
}

export function saveRecord(record: Record): void {
  const list = loadRecords()
  list.unshift(record)
  if (list.length > MAX) list.length = MAX
  localStorage.setItem(KEY, JSON.stringify(list))
}

export function clearRecords(): void {
  localStorage.removeItem(KEY)
}

function fmtTime(t: number): string {
  const d = new Date(t)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function renderHistory(onSelect: (record: Record) => void): void {
  const list = document.getElementById('historyList')
  const empty = document.getElementById('historyEmpty')
  const actions = document.getElementById('historyActions')
  if (!list || !empty) return
  const records = loadRecords()
  list.replaceChildren()
  if (records.length === 0) {
    empty.style.display = 'block'
    if (actions) actions.style.display = 'none'
    return
  }
  empty.style.display = 'none'
  if (actions) actions.style.display = ''
  for (const record of records) {
    const dateParts = beijingDateParts(record.t)
    const dayIndex = ganzhiIndexOfDate(dateParts.year, dateParts.month, dateParts.day)
    const reading = read(record.values as Yao[], dayIndex)
    const hex = reading.primaryHex

    const li = document.createElement('li')
    li.className = 'history-item'
    li.tabIndex = 0
    li.setAttribute('role', 'button')

    const timeSpan = document.createElement('span')
    timeSpan.className = 'history-time'
    timeSpan.textContent = fmtTime(record.t)

    const nameSpan = document.createElement('span')
    nameSpan.className = 'history-name'
    nameSpan.textContent = record.topic ? `${hex.name} · ${record.topic}` : hex.name

    const fortuneSpan = document.createElement('span')
    fortuneSpan.className = 'history-fortune'
    fortuneSpan.textContent = reading.moving.length ? `动 ${reading.moving.length}` : '静卦'

    li.append(timeSpan, nameSpan, fortuneSpan)

    const openRecord = () => {
      showReading(reading, {
        source: `来源：历史记录 · ${fmtTime(record.t)}`,
        dateIso: dateParts.iso,
        topic: record.topic && isTopic(record.topic) ? record.topic : '自占吉凶',
        male: record.male,
      })
      onSelect(record)
    }

    li.addEventListener('click', openRecord)
    li.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault()
        openRecord()
      }
    })
    list.appendChild(li)
  }
}

export function renderBrowse(hexagrams: Hexagram[], filter: string, onSelect: (hex: Hexagram) => void): void {
  const grid = document.getElementById('browseGrid')
  if (!grid) return
  const q = filter.trim().toLowerCase()
  const items: HTMLButtonElement[] = []
  for (const hex of hexagrams) {
    if (q && !(hex.name.includes(q) || hex.pinyin.toLowerCase().includes(q) || String(hex.number) === q)) continue
    const item = document.createElement('button')
    item.type = 'button'
    item.className = 'browse-item'

    const numSpan = document.createElement('span')
    numSpan.className = 'b-num'
    numSpan.textContent = String(hex.number)

    const nameSpan = document.createElement('span')
    nameSpan.className = 'b-name'
    nameSpan.textContent = hex.name

    const subSpan = document.createElement('span')
    subSpan.className = 'b-sub'
    subSpan.textContent = hex.pinyin

    item.append(numSpan, nameSpan, subSpan)
    item.addEventListener('click', () => {
      showHexDetail(hex)
      onSelect(hex)
    })
    items.push(item)
  }
  grid.replaceChildren(...items)
}

export function bindPanels(options: { hexagrams: Hexagram[]; onOpenReading?: () => void }): void {
  const historyPanel = document.getElementById('historyPanel')
  const browsePanel = document.getElementById('browsePanel')
  const historyBtn = document.getElementById('historyBtn')
  const browseBtn = document.getElementById('browseBtn')
  const search = document.getElementById('searchHex') as HTMLInputElement | null

  const closeAll = () => {
    historyPanel?.classList.remove('open')
    browsePanel?.classList.remove('open')
  }

  historyBtn?.addEventListener('click', () => {
    const willOpen = !historyPanel?.classList.contains('open')
    closeAll()
    if (willOpen) {
      renderHistory(() => closeAll())
      historyPanel?.classList.add('open')
    }
  })

  browseBtn?.addEventListener('click', () => {
    const willOpen = !browsePanel?.classList.contains('open')
    closeAll()
    if (willOpen) {
      if (search) search.value = ''
      renderBrowse(options.hexagrams, '', () => closeAll())
      browsePanel?.classList.add('open')
    }
  })

  search?.addEventListener('input', () => {
    renderBrowse(options.hexagrams, search.value, () => closeAll())
  })

  document.getElementById('closeHistory')?.addEventListener('click', () => closeAll())
  document.getElementById('closeBrowse')?.addEventListener('click', () => closeAll())
  document.getElementById('clearHistory')?.addEventListener('click', () => {
    if (!confirm('确定清除全部占卜记录？')) return
    clearRecords()
    renderHistory(() => undefined)
  })

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      closeAll()
      closeReading()
    }
  })

  document.getElementById('againBtn')?.addEventListener('click', () => closeAll())
}
