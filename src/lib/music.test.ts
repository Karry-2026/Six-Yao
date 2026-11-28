import { describe, expect, it } from 'vitest'
import { GONG_MAJOR_MOTIFS, composePhrase, generatePluck, music, pentatonic } from './music'

/** 线性同余随机源：测试可复现（Numerical Recipes 参数） */
function lcg(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

/** 与 MusicPlayer 构造器同构的五声大调音池（宫商角徵羽 × 2 八度） */
function buildPool(base: number) {
  const scale = pentatonic(base, 'sanfen')
  const core: number[] = []
  for (let oct = 0; oct < 2; oct++) {
    for (let i = 0; i < 5; i++) core.push(scale[i] * 2 ** oct)
  }
  core.sort((a, b) => a - b)
  const color = scale.slice(5).map((f) => f * 2).sort((a, b) => a - b)
  return { scale, core, color, pool: [...core, ...color] }
}

describe('pentatonic · sanfen（三分损益）', () => {
  const base = 261.63
  const s = pentatonic(base, 'sanfen')

  it('返回 7 个音：五声正音与变宫、变徵', () => {
    expect(s).toHaveLength(7)
  })

  it('徵/宫 = 1.5 ± 1e-9', () => {
    expect(Math.abs(s[3] / s[0] - 1.5)).toBeLessThanOrEqual(1e-9)
  })

  it('角/宫 = 81/64', () => {
    expect(Math.abs(s[2] / s[0] - 81 / 64)).toBeLessThanOrEqual(1e-9)
  })

  it('羽/宫 = 27/16', () => {
    expect(Math.abs(s[4] / s[0] - 27 / 16)).toBeLessThanOrEqual(1e-9)
  })

  it('商/宫 = 9/8，变宫/宫 = 243/128，变徵/宫 = 729/512', () => {
    expect(Math.abs(s[1] / s[0] - 9 / 8)).toBeLessThanOrEqual(1e-9)
    expect(Math.abs(s[5] / s[0] - 243 / 128)).toBeLessThanOrEqual(1e-9)
    expect(Math.abs(s[6] / s[0] - 729 / 512)).toBeLessThanOrEqual(1e-9)
  })

  it('八度归一：所有比率都落在 [1, 2) 内', () => {
    for (const f of s) {
      const ratio = f / s[0]
      expect(ratio).toBeGreaterThanOrEqual(1)
      expect(ratio).toBeLessThan(2)
    }
  })

  it('宫音即 baseHz', () => {
    expect(s[0]).toBe(base)
  })

  it('非法输入抛 RangeError', () => {
    expect(() => pentatonic(0, 'sanfen')).toThrow(RangeError)
    expect(() => pentatonic(-440, 'equal')).toThrow(RangeError)
  })
})

describe('pentatonic · equal（十二平均律）', () => {
  const base = 261.63
  const e = pentatonic(base, 'equal')

  it('返回 5 个音（五声正音）', () => {
    expect(e).toHaveLength(5)
  })

  it('徵/宫 = 2^(7/12) ± 1e-9', () => {
    expect(Math.abs(e[3] / e[0] - 2 ** (7 / 12))).toBeLessThanOrEqual(1e-9)
  })

  it('商/宫 = 2^(2/12)，角/宫 = 2^(4/12)，羽/宫 = 2^(9/12)', () => {
    expect(Math.abs(e[1] / e[0] - 2 ** (2 / 12))).toBeLessThanOrEqual(1e-9)
    expect(Math.abs(e[2] / e[0] - 2 ** (4 / 12))).toBeLessThanOrEqual(1e-9)
    expect(Math.abs(e[4] / e[0] - 2 ** (9 / 12))).toBeLessThanOrEqual(1e-9)
  })
})

describe('generatePluck · Karplus–Strong 拨弦', () => {
  it('缓冲长度 = seconds × sampleRate', () => {
    expect(generatePluck(261.63, 44100, 2)).toHaveLength(2 * 44100)
    expect(generatePluck(440, 48000, 0.5)).toHaveLength(Math.round(0.5 * 48000))
    expect(generatePluck(110, 22050, 3)).toHaveLength(3 * 22050)
  })

  it('样本全部有限且峰值大于 0.1', () => {
    const data = generatePluck(330, 44100, 1)
    let peak = 0
    for (const v of data) {
      expect(Number.isFinite(v)).toBe(true)
      peak = Math.max(peak, Math.abs(v))
    }
    expect(peak).toBeGreaterThan(0.1)
  })

  it('自然衰减：末段能量比起音段低 40dB 以上', () => {
    const data = generatePluck(261.63, 44100, 2)
    const head = data.subarray(0, 4410)
    const tail = data.subarray(data.length - 4410)
    const energy = (x: Float32Array) => {
      let sum = 0
      for (const v of x) sum += v * v
      return sum
    }
    expect(energy(tail) * 1e4).toBeLessThan(energy(head))
  })

  it('非法输入抛 RangeError', () => {
    expect(() => generatePluck(0, 44100, 1)).toThrow(RangeError)
    expect(() => generatePluck(261.63, 0, 1)).toThrow(RangeError)
    expect(() => generatePluck(261.63, 44100, -1)).toThrow(RangeError)
  })
})

describe('composePhrase · 宫调式五声大调编配', () => {
  const { core } = buildPool(261.63)

  it('所有动机尾音皆落于宫(0/5)、角(2)、徵(3)大调骨干音，不落羽(4)小调主音', () => {
    const majorBackbone = new Set([0, 2, 3, 5])
    for (const section of GONG_MAJOR_MOTIFS) {
      for (const motif of section) {
        const endDeg = motif[motif.length - 1]
        expect(majorBackbone.has(endDeg)).toBe(true)
      }
    }
    // 合段全部归回宫音 0
    for (const endingMotif of GONG_MAJOR_MOTIFS[3]) {
      expect(endingMotif[endingMotif.length - 1]).toBe(0)
    }
  })

  it('纯五声大调模式下全部事件严格落在宫商角徵羽音池内', () => {
    const rand = lcg(42)
    let pos = 0
    for (let i = 0; i < 100; i++) {
      const phrase = composePhrase(core, [], pos, rand)
      const mains = phrase.events.filter((e) => e.gain === 0.5)
      expect(mains.length).toBeGreaterThanOrEqual(5)
      for (const ev of phrase.events) {
        expect(core).toContain(ev.freq)
        expect(ev.offset).toBeGreaterThanOrEqual(0)
        expect(ev.offset).toBeLessThanOrEqual(phrase.duration)
        expect(ev.gain).toBeGreaterThan(0)
        expect(ev.gain).toBeLessThanOrEqual(0.5)
      }
      expect(phrase.duration).toBeGreaterThan(0)
      pos = phrase.pos
    }
  })

  it('句间留白 1.2–2.6 秒且起承转合循环推进', () => {
    const rand = lcg(7)
    let pos = 0
    const seen: number[] = []
    for (let i = 0; i < 8; i++) {
      const phrase = composePhrase(core, [], pos, rand)
      expect(phrase.gap).toBeGreaterThanOrEqual(1.2)
      expect(phrase.gap).toBeLessThan(2.6)
      seen.push(phrase.pos)
      pos = phrase.pos
    }
    expect(seen).toEqual([1, 2, 3, 0, 1, 2, 3, 0])
  })

  it('同种子可复现（确定性）', () => {
    const a = composePhrase(core, [], 2, lcg(2026))
    const b = composePhrase(core, [], 2, lcg(2026))
    expect(a).toEqual(b)
  })

  it('equal 律制（无色彩音）同样可用', () => {
    const equalCore = [...pentatonic(261.63, 'equal'), ...pentatonic(523.26, 'equal')].sort(
      (a, b) => a - b,
    )
    const phrase = composePhrase(equalCore, [], 0, lcg(1))
    for (const ev of phrase.events) expect(equalCore).toContain(ev.freq)
  })
})

describe('music 单例（默认静音、不自动播）', () => {
  it('模块可在 Node 纯导入且不依赖浏览器全局', () => {
    expect(typeof music.start).toBe('function')
    expect(typeof music.stop).toBe('function')
    expect(typeof music.toggle).toBe('function')
  })

  it('默认静音且未在播放，静音下 start() 不出声', () => {
    expect(music.muted).toBe(true)
    expect(music.isPlaying).toBe(false)
    music.start()
    expect(music.isPlaying).toBe(false)
    music.stop()
    expect(music.isPlaying).toBe(false)
  })
})
