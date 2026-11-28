// 六爻 · 背景音乐引擎：中国传统五声大调（宫调式：宫商角徵羽）+ Karplus–Strong 拨弦。
// 架构约定：DSP 全部是无副作用的纯函数（Float32Array 采样，Node 可直接测试），
// AudioContext 只做薄封装（懒创建、预渲染 Buffer、按 ctx 时钟调度）。

export type TuningMethod = 'sanfen' | 'equal'

/** 音名（度数顺序，与 pentatonic 返回数组下标对应） */
export const DEGREES = ['gong', 'shang', 'jue', 'zhi', 'yu', 'biangong', 'bianzhi'] as const

// ─────────────────────────────────────────────────────────────
// 1. 律制
// ─────────────────────────────────────────────────────────────
//
// sanfen：三分损益法，出处：《管子·地员篇》。
// 频率比：宫 1、商 9/8、角 81/64、徵 3/2、羽 27/16；色彩音 变宫 243/128、变徵 729/512。
// equal：十二平均律，半音数 k = [0, 2, 4, 7, 9]（宫商角徵羽）。
// 返回按度数顺序 [宫, 商, 角, 徵, 羽, (变宫, 变徵)] 的频率数组（sanfen 7 个，equal 5 个）。
export function pentatonic(baseHz: number, method: TuningMethod): number[] {
  if (!Number.isFinite(baseHz) || baseHz <= 0) {
    throw new RangeError(`baseHz 必须为正有限数，收到 ${baseHz}`)
  }
  if (method === 'sanfen') {
    const ratios = [1, 9 / 8, 81 / 64, 3 / 2, 27 / 16, 243 / 128, 729 / 512]
    return ratios.map((r) => baseHz * r)
  }
  if (method === 'equal') {
    const semitones = [0, 2, 4, 7, 9]
    return semitones.map((k) => baseHz * 2 ** (k / 12))
  }
  throw new Error(`未知律制：${method as string}`)
}

// ─────────────────────────────────────────────────────────────
// 2. 音色：Karplus–Strong 拨弦（纯函数）
// ─────────────────────────────────────────────────────────────
export function generatePluck(freq: number, sampleRate: number, seconds: number): Float32Array {
  if (!Number.isFinite(freq) || freq <= 0) {
    throw new RangeError(`freq 必须为正有限数，收到 ${freq}`)
  }
  if (!Number.isFinite(sampleRate) || sampleRate <= 0) {
    throw new RangeError(`sampleRate 必须为正有限数，收到 ${sampleRate}`)
  }
  if (!Number.isFinite(seconds) || seconds <= 0) {
    throw new RangeError(`seconds 必须为正有限数，收到 ${seconds}`)
  }
  const length = Math.max(1, Math.round(seconds * sampleRate))
  const N = Math.max(2, Math.round(sampleRate / Math.min(freq, sampleRate / 2)))
  const out = new Float32Array(length)
  const line = new Float32Array(N)

  let mean = 0
  for (let i = 0; i < N; i++) {
    const v = Math.random() * 2 - 1
    line[i] = v
    mean += v
  }
  mean /= N
  for (let i = 0; i < N; i++) line[i] -= mean

  const cycles = Math.max(1, seconds * freq)
  const decay = 0.001 ** (1 / cycles)

  let p = 0
  for (let n = 0; n < length; n++) {
    const cur = line[p]
    out[n] = cur
    line[p] = decay * 0.5 * (cur + line[p + 1 === N ? 0 : p + 1])
    p = p + 1 === N ? 0 : p + 1
  }
  return out
}

// ─────────────────────────────────────────────────────────────
// 3. 宫调式五声大调生成式编配（纯函数）：起承转合四段式明朗短句
// ─────────────────────────────────────────────────────────────
// 以宫音（1）为中心主音、强调 宫(1)-角(3)-徵(5) 大三和弦骨架的传统宫调式乐句，
// 避免落于羽(6)形成小调感；按 起 → 承 → 转 → 合 四段推进。

export interface PhraseEvent {
  /** 相对句首的偏移秒数 */
  offset: number
  /** 音池中的频率 */
  freq: number
  /** 事件增益，(0, 1] */
  gain: number
}

export interface Phrase {
  events: PhraseEvent[]
  /** 乐句时值：最后一个主音 onset + 收拍；句间留白从此刻起算 */
  duration: number
  /** 句间留白秒数，[1.2, 2.6) */
  gap: number
  /** 乐段位置（供下一句衔接起承转合） */
  pos: number
}

/**
 * 宫调式五声大调动机表（对应双八度升序音池下标：0=宫1, 1=商2, 2=角3, 3=徵5, 4=羽6, 5=高宫i, 6=高商2̇, 7=高角3̇, 8=高徵5̇）。
 * 按 起(0) / 承(1) / 转(2) / 合(3) 分组，每句皆收于宫、角、徵大调骨干音。
 */
export const GONG_MAJOR_MOTIFS: readonly (readonly (readonly number[])[])[] = [
  // 起：明亮上行大调引子
  [
    [0, 1, 2, 3, 5],
    [0, 2, 3, 5, 3],
    [3, 5, 6, 5, 2],
  ],
  // 承：舒展流动，围绕宫角徵舒缓起伏
  [
    [5, 6, 7, 5, 3, 2],
    [2, 3, 5, 3, 2, 1, 2],
    [3, 4, 5, 6, 5, 3],
  ],
  // 转：高音区明快扬起
  [
    [5, 7, 8, 7, 5, 3],
    [6, 7, 5, 3, 4, 3],
    [3, 5, 7, 6, 5, 2],
  ],
  // 合：温暖落回宫音主调
  [
    [3, 2, 1, 2, 0],
    [5, 3, 2, 1, 0],
    [6, 5, 3, 2, 0],
  ],
]

const FIFTH = 3 / 2
const FOURTH = 4 / 3
const MAIN_GAIN = 0.5
const ACCOMP_GAIN = 0.28
const ECHO_GAIN = 0.26

function pickInPool(pool: number[], freq: number, multipliers: number[]): number | null {
  for (const m of multipliers) {
    const cand = freq * m
    if (pool.includes(cand)) return cand
  }
  return null
}

function mapDegreeToCore(core: number[], deg: number): number {
  if (deg < core.length) return core[deg]
  return core[deg % core.length]
}

export function composePhrase(
  core: number[],
  color: number[],
  pos: number,
  rand: () => number = Math.random,
): Phrase {
  if (core.length === 0) throw new Error('core 音池不能为空')
  const pool = color.length > 0 ? [...core, ...color] : core
  const section = Math.abs(Math.round(pos)) % GONG_MAJOR_MOTIFS.length
  const variants = GONG_MAJOR_MOTIFS[section]
  const motif = variants[Math.floor(rand() * variants.length) % variants.length]

  const bpm = 72 + rand() * 6 // 72–78 BPM 舒朗明快节奏
  const beat = 60 / bpm
  const events: PhraseEvent[] = []
  let t = 0
  let lastFreq = core[0]

  for (let i = 0; i < motif.length; i++) {
    const deg = motif[i]
    const freq = mapDegreeToCore(core, deg)
    lastFreq = freq
    events.push({ offset: t, freq, gain: MAIN_GAIN })

    // 句首或句尾落拍配低音宫音（core[0]）或纯五度/纯四度和音，突出宫调式大调稳定感
    if (i === 0 || i === motif.length - 1) {
      const root = core[0]
      if (root !== freq) {
        events.push({ offset: t + rand() * 0.025, freq: root, gain: ACCOMP_GAIN })
      } else {
        const fifth = pickInPool(core, freq, [FIFTH, FOURTH, 2])
        if (fifth !== null && fifth !== freq) {
          events.push({ offset: t + rand() * 0.025, freq: fifth, gain: ACCOMP_GAIN })
        }
      }
    } else if (i % 2 === 1 && rand() < 0.35) {
      const harmony = pickInPool(pool, freq, [0.5, FIFTH, 2])
      if (harmony !== null && harmony !== freq) {
        events.push({ offset: t + rand() * 0.025, freq: harmony, gain: ACCOMP_GAIN * 0.85 })
      }
    }

    // 节奏呼吸：结尾音拉长，中段半拍与整拍交替
    const stepBeats = i === motif.length - 1 ? 1.5 : i % 2 === 1 && rand() < 0.4 ? 0.5 : 1
    t += beat * stepBeats
  }

  // 合段与高潮句尾加轻柔八度余韵（严格落在核心五声池内）
  if (section === 0 || section === 3 || rand() < 0.45) {
    const echo = pickInPool(core, lastFreq, [2, 0.5])
    if (echo !== null && echo !== lastFreq) {
      events.push({ offset: t + beat * 0.25, freq: echo, gain: ECHO_GAIN })
    }
  }

  const nextSection = (section + 1) % GONG_MAJOR_MOTIFS.length
  return {
    events,
    duration: t + beat * 0.8,
    gap: 1.2 + rand() * 1.4,
    pos: nextSection,
  }
}

// ─────────────────────────────────────────────────────────────
// 4. MusicPlayer：AudioContext 薄封装
// ─────────────────────────────────────────────────────────────

export interface MusicPlayerOptions {
  /** 宫音基准频率，默认 261.63（C4 中音宫调，明亮舒朗） */
  baseHz?: number
  /** 律制，默认 'sanfen' */
  method?: TuningMethod
  /** 是否允许偏音色彩音（默认 false，保持纯正五声大调宫调式） */
  useColorNotes?: boolean
  /** master gain，默认 0.22 */
  masterLevel?: number
  /** 核心音跨越的八度数（音池 = 五声 × octaves），默认 2 */
  octaves?: number
  /** 随机源，默认 Math.random */
  rng?: () => number
  /** AudioContext 工厂，默认 () => new AudioContext() */
  ctxFactory?: () => AudioContext
}

const PLUCK_SECONDS = 4.6
const LOOKAHEAD = 1.2
const TICK_MS = 400

export class MusicPlayer {
  readonly masterLevel: number
  private readonly rng: () => number
  private readonly ctxFactory: () => AudioContext
  private readonly core: number[]
  private readonly color: number[]

  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private toneOut: AudioNode | null = null
  private readonly buffers = new Map<number, AudioBuffer>()
  private readonly sources = new Set<AudioBufferSourceNode>()
  private timer: ReturnType<typeof setInterval> | null = null
  private nextPhraseAt = 0
  private walkPos = 0
  private visibilityBound = false
  private playing = false

  constructor(options: MusicPlayerOptions = {}) {
    const {
      baseHz = 261.63,
      method = 'sanfen',
      useColorNotes = false,
      masterLevel = 0.22,
      octaves = 2,
      rng = Math.random,
      ctxFactory = () => new AudioContext(),
    } = options
    this.masterLevel = masterLevel
    this.rng = rng
    this.ctxFactory = ctxFactory

    const scale = pentatonic(baseHz, method)
    this.core = []
    for (let oct = 0; oct < octaves; oct++) {
      for (let i = 0; i < 5; i++) this.core.push(scale[i] * 2 ** oct)
    }
    this.core.sort((a, b) => a - b)
    this.color = []
    if (useColorNotes) {
      for (let i = 5; i < scale.length; i++) this.color.push(scale[i] * 2)
      this.color.sort((a, b) => a - b)
    }
  }

  get isPlaying(): boolean {
    return this.playing
  }

  /** 开始播放。首次调用必须在用户手势（click/tap/keydown）的调用栈里。幂等。 */
  async start(): Promise<void> {
    if (this.playing) return
    const ctx = this.ensureContext()
    if (ctx.state === 'suspended') {
      try {
        await ctx.resume()
      } catch {
        /* 手势外 resume 被拒绝时保持 suspended，用户下次手势再试 */
      }
    }
    this.prerender()
    const now = ctx.currentTime
    this.master!.gain.cancelScheduledValues(now)
    this.master!.gain.setValueAtTime(0.0001, now)
    this.master!.gain.exponentialRampToValueAtTime(this.masterLevel, now + 1.1)
    this.nextPhraseAt = now + 0.15
    this.bindVisibility()
    if (this.timer === null) this.timer = setInterval(() => this.tick(), TICK_MS)
    this.playing = true
    this.tick()
  }

  /** 停止：清调度器、master 淡出 0.35s、掐掉已排的源。可重复调用。 */
  stop(): void {
    this.playing = false
    if (this.timer !== null) {
      clearInterval(this.timer)
      this.timer = null
    }
    const ctx = this.ctx
    const master = this.master
    if (!ctx || !master) return
    const now = ctx.currentTime
    master.gain.cancelScheduledValues(now)
    master.gain.setValueAtTime(master.gain.value, now)
    master.gain.linearRampToValueAtTime(0, now + 0.35)
    for (const src of this.sources) {
      try {
        src.stop(now + 0.4)
      } catch {
        /* 已停止的源忽略 */
      }
    }
  }

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      this.ctx = this.ctxFactory()
      this.master = this.ctx.createGain()
      this.master.gain.value = 0
      this.master.connect(this.ctx.destination)
      if (typeof this.ctx.createBiquadFilter === 'function') {
        const lpf = this.ctx.createBiquadFilter()
        lpf.type = 'lowpass'
        lpf.frequency.value = 3200
        lpf.Q.value = 0.7
        lpf.connect(this.master)
        this.toneOut = lpf
      } else {
        this.toneOut = this.master
      }
    }
    return this.ctx
  }

  private prerender(): void {
    const ctx = this.ctx!
    for (const freq of [...this.core, ...this.color]) {
      if (this.buffers.has(freq)) continue
      const buffer = ctx.createBuffer(1, Math.round(PLUCK_SECONDS * ctx.sampleRate), ctx.sampleRate)
      buffer.getChannelData(0).set(generatePluck(freq, ctx.sampleRate, PLUCK_SECONDS))
      this.buffers.set(freq, buffer)
    }
  }

  private scheduleNote(ev: PhraseEvent, when: number): void {
    const ctx = this.ctx!
    let buffer = this.buffers.get(ev.freq)
    if (!buffer) {
      buffer = ctx.createBuffer(1, Math.round(PLUCK_SECONDS * ctx.sampleRate), ctx.sampleRate)
      buffer.getChannelData(0).set(generatePluck(ev.freq, ctx.sampleRate, PLUCK_SECONDS))
      this.buffers.set(ev.freq, buffer)
    }
    const src = ctx.createBufferSource()
    src.buffer = buffer
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0, when)
    gain.gain.linearRampToValueAtTime(ev.gain, when + 0.005)
    src.connect(gain).connect(this.toneOut ?? this.master!)
    src.onended = () => this.sources.delete(src)
    this.sources.add(src)
    src.start(when)
  }

  private tick(): void {
    const ctx = this.ctx
    if (!ctx || !this.playing) return
    const horizon = ctx.currentTime + LOOKAHEAD
    for (let guard = 0; guard < 8 && this.nextPhraseAt < horizon; guard++) {
      const phrase = composePhrase(this.core, this.color, this.walkPos, this.rng)
      this.walkPos = phrase.pos
      for (const ev of phrase.events) {
        this.scheduleNote(ev, this.nextPhraseAt + ev.offset)
      }
      this.nextPhraseAt += phrase.duration + phrase.gap
    }
  }

  private bindVisibility(): void {
    if (this.visibilityBound || typeof document === 'undefined') return
    this.visibilityBound = true
    document.addEventListener('visibilitychange', () => {
      const ctx = this.ctx
      if (!ctx) return
      if (document.hidden) {
        void ctx.suspend().catch(() => {})
      } else if (this.playing) {
        void ctx.resume().catch(() => {})
      }
    })
  }
}

// ─────────────────────────────────────────────────────────────
// 5. 单例 music（默认静音、仅用户手势后播放）
// ─────────────────────────────────────────────────────────────

const MUTED_KEY = 'sy-music-muted'

function readMuted(): boolean {
  try {
    return localStorage.getItem(MUTED_KEY) !== '0'
  } catch {
    return true
  }
}

function persistMuted(muted: boolean): void {
  try {
    localStorage.setItem(MUTED_KEY, muted ? '1' : '0')
  } catch {
    /* 隐私模式下忽略 */
  }
}

const player = new MusicPlayer()
let muted = readMuted()

export const music = {
  /** 是否静音（默认 true） */
  get muted(): boolean {
    return muted
  },
  get isPlaying(): boolean {
    return player.isPlaying
  },
  /** 开播；静音时是 no-op */
  start(): void {
    if (muted) return
    void player.start()
  },
  stop(): void {
    player.stop()
  },
  /** 切换静音并持久化；返回切换后的开声状态 */
  toggle(): boolean {
    muted = !muted
    persistMuted(muted)
    if (muted) {
      player.stop()
    } else {
      void player.start()
    }
    return !muted
  },
}
