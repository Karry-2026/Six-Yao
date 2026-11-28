import { describe, expect, it } from 'vitest'
import { changedLines, cryptoRng, mutualLines, read, tossCoins, tossLine, type Yao } from './hexagram.ts'

describe('掷币随机源与分布校验（hexagram.ts）', () => {
  it('cryptoRng 输出范围落在 [0, 1)', () => {
    for (let i = 0; i < 1000; i++) {
      const value = cryptoRng()
      expect(value).toBeGreaterThanOrEqual(0)
      expect(value).toBeLessThan(1)
    }
  })

  it('tossCoins 与 tossLine 的爻值一一对应', () => {
    expect(tossLine(() => 0.9)).toBe(6) // 三反
    expect(tossLine(() => 0.1)).toBe(9) // 三正
    let toggle = 0
    const coins = tossCoins(() => (toggle++ === 0 ? 0.1 : 0.9))
    expect(coins).toEqual([true, false, false])
  })

  it('100,000 次 CSPRNG 掷币满足 1:3:3:1 卡方分布检验', () => {
    const counts: Record<Yao, number> = { 6: 0, 7: 0, 8: 0, 9: 0 }
    const trials = 100_000
    for (let i = 0; i < trials; i++) {
      counts[tossLine()]++
    }
    const expected: Record<Yao, number> = {
      6: trials / 8,
      7: (trials * 3) / 8,
      8: (trials * 3) / 8,
      9: trials / 8,
    }
    let chi2 = 0
    for (const k of [6, 7, 8, 9] as Yao[]) {
      const diff = counts[k] - expected[k]
      chi2 += (diff * diff) / expected[k]
    }
    // 自由度 df = 3 时，alpha = 0.001 临界值为 16.266
    expect(chi2).toBeLessThan(16.27)
  })
})

describe('本卦、互卦与变卦推演（hexagram.ts）', () => {
  it('九五与上九双动爻推演准确', () => {
    const r = read([7, 7, 7, 7, 9, 9], '甲子')
    expect(r.primaryHex.name).toBe('乾为天')
    expect(r.mutual).toEqual([1, 1, 1, 1, 1, 1])
    expect(r.moving).toEqual([4, 5])
    expect(changedLines(r.primary, r.moving)).toEqual([1, 1, 1, 1, 0, 0])
    expect(r.changedHex?.name).toBe('雷天大壮')
  })

  it('静卦无变卦，互卦取二三四与三四五爻', () => {
    const r = read([7, 8, 8, 8, 7, 8], '甲子') // 水雷屯
    expect(r.primaryHex.name).toBe('水雷屯')
    expect(r.changedHex).toBeNull()
    expect(mutualLines(r.primary)).toEqual([0, 0, 0, 0, 0, 1])
    expect(r.mutualHex.name).toBe('山地剥')
  })
})
