// 2D 水墨氛围渲染：静层成画 + 炉烟/粒子/铜钱三个动态层（ADR-0001）
// 起卦流程在 ritual.ts，这里只听事件做视觉。

import { THEMES, isThemeId, resolveTheme, type ThemeConfig } from './ink/themes'
import { paintStatic, makeCoinSprites, tableYFrac } from './ink/paint'

interface Puff {
  x: number
  y: number
  r: number
  a: number
  seed: number
}

interface Particle {
  x: number
  y: number
  phase: number
}

interface CoinAnim {
  active: boolean
  start: number
  faces: boolean[]
}

function qualityTier(): 'high' | 'medium' | 'low' {
  const cores = navigator.hardwareConcurrency ?? 4
  if (window.innerWidth < 640 || cores <= 4) return 'low'
  if (window.innerWidth < 1280 || cores <= 8) return 'medium'
  return 'high'
}

export function boot(): void {
  performance.mark('scene:boot')
  const canvas = document.getElementById('scene') as HTMLCanvasElement | null
  if (!canvas) return

  let ctx: CanvasRenderingContext2D | null = null
  try {
    ctx = canvas.getContext('2d')
  } catch {
    ctx = null
  }
  if (!ctx) {
    document.body.classList.add('no-canvas')
    return
  }

  try {
    start(ctx)
  } catch (error) {
    console.warn('[six-yao] 2D 初始化失败，回退纯 DOM 模式', error)
    document.body.classList.add('no-canvas')
    canvas.remove()
  }
}

function start(ctx: CanvasRenderingContext2D): void {
  let theme: ThemeConfig = THEMES[resolveTheme()]
  const tier = qualityTier()
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches

  const dprCap = tier === 'high' ? 2 : tier === 'medium' ? 1.5 : 1
  const dpr = Math.min(window.devicePixelRatio || 1, dprCap)
  const particleScale = tier === 'low' ? 0.45 : tier === 'medium' ? 0.75 : 1

  // 静层：只在主题/尺寸变化时重绘
  const staticLayer = document.createElement('canvas')
  const staticCtx = staticLayer.getContext('2d')!
  let dims = { w: 0, h: 0 }
  let smokeSource = { x: 0, y: 0 }

  const repaint = () => {
    dims = { w: window.innerWidth, h: window.innerHeight }
    for (const c of [ctx, staticCtx]) {
      c.canvas.width = Math.round(dims.w * dpr)
      c.canvas.height = Math.round(dims.h * dpr)
    }
    staticCtx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    smokeSource = paintStatic(staticCtx, dims, theme)
  }

  let resizeTimer = 0
  const onResize = () => {
    window.clearTimeout(resizeTimer)
    resizeTimer = window.setTimeout(() => {
      repaint()
      initParticles()
    }, 120)
  }

  // ---------- 动态元素 ----------
  const puffs: Puff[] = []
  let nextPuffAt = 0

  const particles: Particle[] = []
  const initParticles = () => {
    particles.length = 0
    const count = Math.round(theme.particle.count * particleScale)
    for (let i = 0; i < count; i++) {
      particles.push({
        x: Math.random() * dims.w,
        y: theme.falls ? Math.random() * dims.h : dims.h * (0.1 + Math.random() * 0.75),
        phase: Math.random() * Math.PI * 2,
      })
    }
  }

  const coinSprites = makeCoinSprites(Math.min(dpr, 2))
  const coinAnim: CoinAnim = { active: false, start: 0, faces: [false, false, false] }

  const coinLayout = () => {
    // 铜钱平置于木案台面中心偏右处，避开左侧香炉
    const tableY = dims.h * tableYFrac(dims)
    const scale = Math.max(Math.min(dims.w / 920, 1.1), 0.54)
    const size = (coinSprites.size / dpr) * scale
    const gap = size * 1.15
    const cy = tableY - size * 0.14
    return { cy, scale, size, gap }
  }

  window.addEventListener('sy:toss', (event) => {
    const faces = (event as CustomEvent<boolean[]>).detail
    if (!Array.isArray(faces)) return
    coinAnim.faces = faces
    coinAnim.start = performance.now()
    coinAnim.active = true
  })
  window.addEventListener('sy:reset', () => {
    coinAnim.active = false
    puffs.length = 0
  })
  window.addEventListener('sy:theme', (event) => {
    const id = (event as CustomEvent<string>).detail
    if (!isThemeId(id)) return
    theme = THEMES[id]
    puffs.length = 0
    repaint()
    initParticles()
  })

  // ---------- 主循环 ----------
  const clock = new MiniClock()
  let paused = document.hidden

  const coinAltitude = (u: number, scale: number): number => {
    if (u >= 0.94) return 0
    if (u < 0.52) {
      const k = u / 0.52
      return 150 * scale * (1 - k * k)
    }
    if (u < 0.78) {
      const k = (u - 0.52) / 0.26
      return 34 * scale * 4 * k * (1 - k)
    }
    const k = (u - 0.78) / 0.16
    return 9 * scale * 4 * k * (1 - k)
  }

  const drawCoin = (now: number) => {
    const { cy, scale, size, gap } = coinLayout()
    const baseCx = dims.w / 2 - gap + size * 0.18
    const totalMs = reduceMotion ? 160 : 820
    const restingTilt = [-0.14, 0.05, 0.12]

    for (let i = 0; i < 3; i++) {
      const elapsed = coinAnim.active ? Math.max(0, now - coinAnim.start - i * (reduceMotion ? 0 : 55)) : totalMs
      const u = coinAnim.active ? Math.min(elapsed / (totalMs - i * 40), 1) : 1
      const alt = coinAnim.active && !reduceMotion ? coinAltitude(u, scale) : 0
      const spinPhase = coinAnim.active && !reduceMotion && u < 0.94
        ? (1 - u / 0.94) * Math.PI * (6 + i * 2)
        : 0
      const cosTilt = Math.cos(spinPhase)
      const showTarget = cosTilt >= 0
      const targetBack = Boolean(coinAnim.faces[i])
      const isBack = showTarget ? targetBack : !targetBack
      const sprite = isBack ? coinSprites.back : coinSprites.front

      // 落地俯视透视压扁（桌面视角约 0.76 纵横比）
      const foreshorten = 0.76
      const scaleY = Math.max(Math.abs(cosTilt) * foreshorten, 0.14)
      const x = baseCx + i * gap
      const y = cy - alt
      const shadowScale = Math.max(0.45, 1 - alt / (220 * scale))

      // 台面椭圆投影
      ctx.save()
      ctx.fillStyle = `rgba(18,12,6,${(0.32 * shadowScale).toFixed(3)})`
      ctx.beginPath()
      ctx.ellipse(x + 2, cy + size * 0.22, size * 0.44 * shadowScale, size * 0.16 * shadowScale, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()

      // 铜钱本体与侧面厚度
      ctx.save()
      ctx.translate(x, y)
      const planarRot = coinAnim.active && !reduceMotion && u < 0.94
        ? restingTilt[i] + (1 - u / 0.94) * (i - 1) * 0.65
        : restingTilt[i]
      ctx.rotate(planarRot)

      // 翻转至接近水平面时绘制铜钱厚度边
      const absCos = Math.abs(cosTilt)
      if (absCos < 0.42) {
        const edgeH = (1 - absCos / 0.42) * size * 0.095
        ctx.fillStyle = '#6f5425'
        ctx.beginPath()
        ctx.ellipse(0, edgeH * 0.6, size * 0.45, (size * scaleY) / 2, 0, 0, Math.PI)
        ctx.fill()
      }

      ctx.scale(1, scaleY)
      ctx.drawImage(sprite, -size / 2, -size / 2, size, size)
      ctx.restore()
    }
  }

  const drawSmoke = (t: number, now: number) => {
    if (!reduceMotion && now >= nextPuffAt && puffs.length < 22) {
      puffs.push({
        x: smokeSource.x + (Math.random() - 0.5) * 3,
        y: smokeSource.y,
        r: Math.max(dims.h * 0.005, 2.4),
        a: 1,
        seed: Math.random() * Math.PI * 2,
      })
      nextPuffAt = now + (theme.isDay ? 300 : 340) + Math.random() * 160
    }
    const col = theme.isDay ? '82,74,62' : '196,190,176'
    for (let i = puffs.length - 1; i >= 0; i--) {
      const puff = puffs[i]
      puff.y -= 0.5 + Math.sin(t * 0.9 + puff.seed) * 0.16
      puff.x += Math.sin(t * 0.7 + puff.seed) * 0.34
      puff.r += 0.075
      puff.a -= 0.0042
      if (puff.a <= 0) {
        puffs.splice(i, 1)
        continue
      }
      ctx.fillStyle = `rgba(${col},${(puff.a * 0.075).toFixed(3)})`
      ctx.beginPath()
      ctx.arc(puff.x, puff.y, puff.r, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  const drawParticles = (t: number) => {
    ctx.fillStyle = theme.particle.color
    ctx.strokeStyle = theme.particle.color
    for (const p of particles) {
      if (theme.falls) {
        if (theme.id === 'rain') {
          // 雨丝
          ctx.lineWidth = 1
          ctx.globalAlpha = theme.particle.opacity * 0.7
          ctx.beginPath()
          ctx.moveTo(p.x, p.y)
          ctx.lineTo(p.x - 1.2, p.y + 11)
          ctx.stroke()
        } else {
          // 雪
          ctx.globalAlpha = theme.particle.opacity
          ctx.beginPath()
          ctx.arc(p.x, p.y, theme.particle.size, 0, Math.PI * 2)
          ctx.fill()
        }
      } else {
        ctx.globalAlpha = theme.particle.opacity * (0.5 + 0.5 * Math.sin(t * 0.8 + p.phase))
        ctx.beginPath()
        ctx.arc(p.x, p.y, theme.particle.size, 0, Math.PI * 2)
        ctx.fill()
      }
    }
    ctx.globalAlpha = 1
  }

  const stepParticles = (t: number) => {
    const sp = theme.particle.speed
    for (const p of particles) {
      if (theme.falls) {
        p.y += sp
        p.x -= theme.id === 'rain' ? sp * 0.08 : Math.sin(p.y * 0.01) * 0.3
        if (p.y > dims.h) {
          p.y = -8
          p.x = Math.random() * dims.w
        }
      } else {
        p.y -= sp * 0.5
        p.x += Math.sin(t + p.phase) * theme.particle.drift * 0.05
        if (p.y < dims.h * 0.05) {
          p.y = dims.h * 0.85
          p.x = Math.random() * dims.w
        }
      }
    }
  }

  function frame() {
    requestAnimationFrame(frame)
    if (paused) return
    const t = clock.getElapsedTime()
    const now = performance.now()

    ctx.drawImage(staticLayer, 0, 0, dims.w, dims.h)
    if (theme.fog > 0) drawFog(t)
    if (!reduceMotion) {
      stepParticles(t)
      drawParticles(t)
      drawSmoke(t, now)
    }
    drawCoin(now)

    if (!document.body.classList.contains('scene-live')) {
      document.body.classList.add('scene-live')
      performance.mark('scene:first-frame')
    }
  }

  // 雨/雾横带：垂直羽化 + 缓慢漂移
  const drawFog = (t: number) => {
    const strength = 0.05 + theme.fog * 0.05
    const col = theme.isDay ? '232,226,210' : '150,160,175'
    for (const [yFrac, heightFrac, speed] of [
      [0.36, 0.05, 0.6],
      [0.43, 0.08, -0.4],
    ] as const) {
      const y = dims.h * yFrac
      const hgt = dims.h * heightFrac
      const shift = Math.sin(t * 0.05 * speed) * dims.w * 0.04
      ctx.save()
      ctx.translate(shift, 0)
      const g = ctx.createLinearGradient(0, y - hgt / 2, 0, y + hgt / 2)
      g.addColorStop(0, `rgba(${col},0)`)
      g.addColorStop(0.5, `rgba(${col},${strength})`)
      g.addColorStop(1, `rgba(${col},0)`)
      ctx.fillStyle = g
      ctx.fillRect(-dims.w * 0.1, y - hgt / 2, dims.w * 1.2, hgt)
      ctx.restore()
    }
  }

  document.addEventListener('visibilitychange', () => {
    paused = document.hidden
  })
  window.addEventListener('resize', onResize)

  repaint()
  initParticles()
  frame()
}

/** 极简时钟 */
class MiniClock {
  private start = performance.now()
  getElapsedTime(): number {
    return (performance.now() - this.start) / 1000
  }
}
