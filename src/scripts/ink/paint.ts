// 程序化水墨笔触：纸、山、月、地、案、炉、印、铜钱
// 全部 Canvas2D 绘制，无外部素材（ADR-0001）。

import type { ThemeConfig } from './themes'

export interface SceneDims {
  w: number
  h: number
}

/** 构图锚点（占视口比例），CSS 卦纸定位与此对齐 */
export const ANCHORS = {
  horizon: 0.36,
  tableY: 0.61,
  boardX: 0.5,
  boardY: 0.34,
} as const

/** 案桌纵向锚点：竖屏（高明显大于宽）时桌落在画幅中段，为底部控制台与铜钱留出充足呼吸空间 */
export function tableYFrac({ w, h }: SceneDims): number {
  return h > w * 1.15 ? 0.51 : ANCHORS.tableY
}

/** 地平线锚点：竖屏山整体上移，把中部留给地面与案桌 */
export function horizonFrac({ w, h }: SceneDims): number {
  return h > w * 1.15 ? 0.27 : ANCHORS.horizon
}

/** 稳定伪随机：同一主题/尺寸下重绘不变 */
function mulberry32(seed: number): () => number {
  return function () {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** 宣纸底：色、纤维、斑点、四角晕 */
function paintPaper(ctx: CanvasRenderingContext2D, { w, h }: SceneDims, theme: ThemeConfig): void {
  ctx.fillStyle = theme.paper
  ctx.fillRect(0, 0, w, h)

  const rand = mulberry32(theme.isDay ? 1105 : 9207)
  for (let i = 0; i < 2000; i++) {
    const x = rand() * w
    const y = rand() * h
    const a = 0.015 + rand() * 0.035
    const s = 0.6 + rand() * 1.5
    ctx.fillStyle = rand() > 0.42 ? `rgba(0,0,0,${a})` : `rgba(255,255,255,${a * 1.4})`
    ctx.fillRect(x, y, s, s)
  }
  // 长纤维
  ctx.lineWidth = 0.7
  for (let i = 0; i < 26; i++) {
    const y = rand() * h
    const x = rand() * w
    const len = 40 + rand() * 130
    ctx.strokeStyle = `rgba(0,0,0,${0.012 + rand() * 0.02})`
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x + len, y + (rand() - 0.5) * 6)
    ctx.stroke()
  }
  // 四角岁月晕
  const corners: [number, number][] = [
    [0, 0],
    [w, 0],
    [0, h],
    [w, h],
  ]
  for (const [cx, cy] of corners) {
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.min(w, h) * 0.38)
    g.addColorStop(0, theme.isDay ? 'rgba(94,80,58,0.05)' : 'rgba(0,0,0,0.14)')
    g.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, w, h)
  }
}

/** 远山：四层淡墨，边沿晕染与山脚烟岚；山脚贴着地平线随画幅走 */
function paintMountains(ctx: CanvasRenderingContext2D, { w, h }: SceneDims, theme: ThemeConfig): void {
  const horizon = horizonFrac({ w, h })
  const layers = [
    { base: horizon - 0.032, amp: 0.125, alpha: 0.18, seed: 19 },
    { base: horizon - 0.016, amp: 0.095, alpha: 0.3, seed: 31 },
    { base: horizon - 0.002, amp: 0.07, alpha: 0.44, seed: 77 },
    { base: horizon + 0.014, amp: 0.045, alpha: 0.6, seed: 123 },
  ]
  for (const layer of layers) {
    const baseY = h * layer.base
    const amp = h * layer.amp
    const rand = mulberry32(theme.isDay ? layer.seed : layer.seed * 3 + 5)
    const n = 10
    const pts: [number, number][] = []
    for (let i = 0; i <= n; i++) {
      const x = (-0.08 + (1.24 * i) / n) * w
      const y = baseY - amp * (0.22 + 0.78 * rand())
      pts.push([x, y])
    }
    const path = new Path2D()
    path.moveTo(pts[0][0], baseY)
    path.lineTo(pts[0][0], pts[0][1])
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = (pts[i][0] + pts[i + 1][0]) / 2
      const my = (pts[i][1] + pts[i + 1][1]) / 2
      path.quadraticCurveTo(pts[i][0], pts[i][1], mx, my)
    }
    path.lineTo(pts[pts.length - 1][0], baseY)
    path.closePath()

    ctx.strokeStyle = withAlpha(theme.inkSoft, layer.alpha * 0.28)
    ctx.lineWidth = 10
    ctx.stroke(path)
    const g = ctx.createLinearGradient(0, baseY - amp, 0, baseY + h * 0.008)
    g.addColorStop(0, withAlpha(theme.inkSoft, layer.alpha))
    g.addColorStop(0.72, withAlpha(theme.inkSoft, layer.alpha * 0.28))
    g.addColorStop(1, withAlpha(theme.inkSoft, 0))
    ctx.fillStyle = g
    ctx.fill(path)
  }
}

/** 月：夜主题独有，右上留白处 */
function paintMoon(ctx: CanvasRenderingContext2D, { w, h }: SceneDims): void {
  const x = w * 0.78
  const y = h * 0.15
  const r = Math.min(w, h) * 0.045
  const halo = ctx.createRadialGradient(x, y, r * 0.6, x, y, r * 3.4)
  halo.addColorStop(0, 'rgba(226,214,182,0.22)')
  halo.addColorStop(1, 'rgba(226,214,182,0)')
  ctx.fillStyle = halo
  ctx.fillRect(x - r * 3.4, y - r * 3.4, r * 6.8, r * 6.8)
  ctx.fillStyle = 'rgba(232,223,200,0.92)'
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = 'rgba(0,0,0,0.05)'
  ctx.beginPath()
  ctx.arc(x - r * 0.25, y - r * 0.2, r * 0.82, 0, Math.PI * 2)
  ctx.fill()
}

/** 地：纸面暗部渐变与几道皴，柔化山脚过渡 */
function paintGround(ctx: CanvasRenderingContext2D, { w, h }: SceneDims, theme: ThemeConfig): void {
  const y0 = h * horizonFrac({ w, h })
  const fadeStart = Math.max(0, y0 - h * 0.03)
  const g = ctx.createLinearGradient(0, fadeStart, 0, h)
  g.addColorStop(0, withAlpha(theme.paperDeep, 0))
  g.addColorStop(0.18, withAlpha(theme.paperDeep, 0.42))
  g.addColorStop(0.6, withAlpha(theme.paperDeep, 0.88))
  g.addColorStop(1, theme.paperDeep)
  ctx.fillStyle = g
  ctx.fillRect(0, fadeStart, w, h - fadeStart)

  const rand = mulberry32(theme.isDay ? 55 : 56)
  ctx.lineWidth = 1
  for (let i = 0; i < 14; i++) {
    const y = y0 + h * 0.03 + rand() * (h - y0 - h * 0.05)
    const x = rand() * w * 0.7
    const len = 60 + rand() * w * 0.3
    ctx.strokeStyle = withAlpha(theme.ink, 0.025 + rand() * 0.028)
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x + len, y + (rand() - 0.5) * 4)
    ctx.stroke()
  }
}

/** 案：带俯视台面的木案，供香炉与三枚铜钱落位；返回值供炉烟定位 */
function paintTable(ctx: CanvasRenderingContext2D, { w, h }: SceneDims, theme: ThemeConfig): { x: number; y: number } {
  const tw = Math.min(w * 0.58, 680)
  const th = Math.max(Math.min(h * 0.044, 42), 26)
  const topDepth = Math.max(Math.round(th * 0.62), 16)
  const inset = Math.round(tw * 0.04)
  const x0 = (w - tw) / 2
  const y0 = h * tableYFrac({ w, h })
  const yTop = y0 - topDepth

  // 地面接触阴影
  ctx.fillStyle = withAlpha(theme.ink, 0.12)
  ctx.beginPath()
  ctx.ellipse(w / 2, y0 + th * 3.15, tw * 0.6, th * 0.68, 0, 0, Math.PI * 2)
  ctx.fill()

  // 案腿（含牙板）
  ctx.fillStyle = theme.woodDark
  const legW = Math.max(th * 0.32, 9)
  for (const lx of [x0 + tw * 0.07, x0 + tw * 0.93 - legW]) {
    ctx.fillRect(lx, y0 + th - 1, legW, th * 2.05)
    ctx.fillStyle = 'rgba(0,0,0,0.18)'
    ctx.fillRect(lx, y0 + th - 1, legW, 4)
    ctx.fillStyle = theme.woodDark
  }
  ctx.fillStyle = withAlpha(theme.woodDark, 0.85)
  ctx.fillRect(x0 + tw * 0.07, y0 + th, tw * 0.86, Math.max(th * 0.22, 6))

  // 俯视案台面（梯形透视，受光面稍亮）
  const topGrad = ctx.createLinearGradient(0, yTop, 0, y0)
  topGrad.addColorStop(0, theme.woodDark)
  topGrad.addColorStop(0.25, theme.wood)
  topGrad.addColorStop(1, theme.wood)
  ctx.fillStyle = topGrad
  ctx.beginPath()
  ctx.moveTo(x0 + inset, yTop)
  ctx.lineTo(x0 + tw - inset, yTop)
  ctx.lineTo(x0 + tw, y0)
  ctx.lineTo(x0, y0)
  ctx.closePath()
  ctx.fill()
  ctx.strokeStyle = 'rgba(28,20,12,0.45)'
  ctx.lineWidth = 1.1
  ctx.stroke()

  // 案面前缘立面
  const frontGrad = ctx.createLinearGradient(0, y0, 0, y0 + th)
  frontGrad.addColorStop(0, theme.wood)
  frontGrad.addColorStop(1, theme.woodDark)
  ctx.fillStyle = frontGrad
  roundRect(ctx, x0, y0, tw, th, 2)
  ctx.fill()

  // 木纹
  const rand = mulberry32(theme.isDay ? 311 : 312)
  ctx.save()
  roundRect(ctx, x0, y0, tw, th, 2)
  ctx.clip()
  ctx.lineWidth = 0.8
  for (let i = 0; i < 30; i++) {
    const y = y0 + rand() * th
    ctx.strokeStyle = `rgba(24,16,8,${0.05 + rand() * 0.08})`
    ctx.beginPath()
    ctx.moveTo(x0, y)
    for (let x = x0; x <= x0 + tw; x += 26) {
      ctx.lineTo(x, y + Math.sin(x * 0.02 + i * 2.7) * 1.4)
    }
    ctx.stroke()
  }
  ctx.restore()

  // 案面棱线受光与外轮廓墨线
  ctx.fillStyle = 'rgba(255,244,214,0.18)'
  ctx.fillRect(x0 + 1, y0, tw - 2, 1.5)
  ctx.strokeStyle = 'rgba(28,20,12,0.62)'
  ctx.lineWidth = 1.3
  roundRect(ctx, x0, y0, tw, th, 2)
  ctx.stroke()

  return censerAnchor({ w, h }, tw)
}

function censerAnchor({ w, h }: SceneDims, tw: number): { x: number; y: number } {
  const s = Math.max(h * 0.024, 12)
  return { x: w / 2 - tw * 0.34, y: h * tableYFrac({ w, h }) - s * 0.48 }
}

/** 香炉：三足青铜小炉，坐于案左 */
function paintCenser(ctx: CanvasRenderingContext2D, dims: SceneDims, theme: ThemeConfig): { x: number; y: number } {
  const anchor = censerAnchor(dims, Math.min(dims.w * 0.58, 680))
  const s = Math.max(dims.h * 0.024, 12) // 比例尺
  const { x, y } = anchor

  ctx.save()
  ctx.translate(x, y)
  // 炉身
  const body = ctx.createLinearGradient(0, -s, 0, s * 0.2)
  body.addColorStop(0, theme.isDay ? '#7d6844' : '#5a4a30')
  body.addColorStop(1, theme.isDay ? '#4e3f28' : '#33291a')
  ctx.fillStyle = body
  ctx.beginPath()
  ctx.ellipse(0, -s * 0.28, s * 0.86, s * 0.66, 0, Math.PI, 0)
  ctx.fill()
  ctx.fillRect(-s * 0.86, -s * 0.3, s * 1.72, s * 0.3)
  // 口沿
  ctx.strokeStyle = withAlpha(theme.ink, 0.6)
  ctx.lineWidth = 1.2
  ctx.beginPath()
  ctx.ellipse(0, -s * 0.94, s * 0.9, s * 0.22, 0, 0, Math.PI * 2)
  ctx.stroke()
  // 双耳：侧贴环
  for (const side of [-1, 1]) {
    ctx.beginPath()
    ctx.arc(side * s * 0.88, -s * 0.52, s * 0.16, -Math.PI * 0.5, Math.PI * 0.5)
    ctx.stroke()
  }
  // 三足
  ctx.fillStyle = theme.isDay ? '#3e3220' : '#2a2216'
  for (const dx of [-s * 0.5, 0, s * 0.5]) {
    ctx.beginPath()
    ctx.moveTo(dx - s * 0.09, 0)
    ctx.lineTo(dx + s * 0.09, 0)
    ctx.lineTo(dx + s * 0.03, s * 0.42)
    ctx.lineTo(dx - s * 0.03, s * 0.42)
    ctx.closePath()
    ctx.fill()
  }
  // 炉灰与香头
  ctx.fillStyle = 'rgba(120,110,96,0.9)'
  ctx.beginPath()
  ctx.ellipse(0, -s * 0.9, s * 0.72, s * 0.14, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = theme.isDay ? '#b0511f' : '#e06a2c'
  ctx.beginPath()
  ctx.arc(s * 0.14, -s * 0.94, Math.max(s * 0.07, 1.6), 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()

  // 香头发光（夜）
  if (!theme.isDay) {
    const glow = ctx.createRadialGradient(x + s * 0.14, y - s * 0.94, 0, x + s * 0.14, y - s * 0.94, s * 3)
    glow.addColorStop(0, 'rgba(224,116,54,0.2)')
    glow.addColorStop(1, 'rgba(224,116,54,0)')
    ctx.fillStyle = glow
    ctx.fillRect(x - s * 3, y - s * 4, s * 6.4, s * 6)
  }
  // 返回烟的喷口
  return { x: x + s * 0.14, y: y - s }
}

/** 落款朱印：桌面置于右下角，窄屏置于左上角以避开底部控制台 */
function paintSeal(ctx: CanvasRenderingContext2D, { w, h }: SceneDims, theme: ThemeConfig): void {
  const isNarrow = w <= 640
  const size = Math.max(Math.min(Math.min(w, h) * 0.05, 44), 30)
  const x = isNarrow ? 16 : w - size - Math.max(w * 0.035, 26)
  const y = isNarrow ? 14 : h - size - Math.max(h * 0.055, 28)
  ctx.save()
  ctx.translate(x + size / 2, y + size / 2)
  ctx.rotate((2 * Math.PI) / 180)
  ctx.fillStyle = withAlpha(theme.accent, 0.88)
  roundRect(ctx, -size / 2, -size / 2, size, size, 3)
  ctx.fill()
  ctx.strokeStyle = 'rgba(243,234,216,0.5)'
  ctx.lineWidth = 1.2
  roundRect(ctx, -size / 2 + 3, -size / 2 + 3, size - 6, size - 6, 2)
  ctx.stroke()
  ctx.fillStyle = '#f3ead8'
  ctx.font = `600 ${Math.round(size * 0.32)}px "Noto Serif SC", "Songti SC", serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('六', 0, -size * 0.19)
  ctx.fillText('爻', 0, size * 0.22)
  ctx.restore()
}

/** 静层总绘制：一帧成画，只在主题/尺寸变化时重绘；返回炉烟喷口位置 */
export function paintStatic(
  ctx: CanvasRenderingContext2D,
  dims: SceneDims,
  theme: ThemeConfig,
): { x: number; y: number } {
  paintPaper(ctx, dims, theme)
  paintMountains(ctx, dims, theme)
  if (theme.moon) paintMoon(ctx, dims)
  paintGround(ctx, dims, theme)
  const smokeSource = paintTable(ctx, dims, theme)
  paintCenser(ctx, dims, theme)
  paintSeal(ctx, dims, theme)
  return smokeSource
}

/** 铜钱精灵：高精仿古铜钱，字面（阴）与背面（阳） */
export function makeCoinSprites(scale = 2): { front: HTMLCanvasElement; back: HTMLCanvasElement; size: number } {
  const size = Math.round(64 * scale)
  const make = (front: boolean) => {
    const c = document.createElement('canvas')
    c.width = c.height = size
    const ctx = c.getContext('2d')!
    const r = size * 0.45
    const cx = size / 2

    // 铜钱底盘：仿古青黄铜径向高光
    const g = ctx.createRadialGradient(cx - r * 0.28, cx - r * 0.3, r * 0.12, cx, cx, r)
    g.addColorStop(0, '#e6ca86')
    g.addColorStop(0.45, '#bf9c55')
    g.addColorStop(0.85, '#8c6d35')
    g.addColorStop(1, '#5d4620')
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(cx, cx, r, 0, Math.PI * 2)
    ctx.fill()

    // 铜锈斑点（稳定伪随机）
    const rand = mulberry32(front ? 701 : 709)
    ctx.save()
    ctx.beginPath()
    ctx.arc(cx, cx, r * 0.94, 0, Math.PI * 2)
    ctx.clip()
    for (let i = 0; i < 48; i++) {
      const a = rand() * Math.PI * 2
      const dist = r * (0.25 + rand() * 0.68)
      const px = cx + Math.cos(a) * dist
      const py = cx + Math.sin(a) * dist
      ctx.fillStyle = rand() > 0.45 ? 'rgba(64,84,62,0.16)' : 'rgba(54,38,16,0.18)'
      ctx.beginPath()
      ctx.arc(px, py, size * (0.012 + rand() * 0.025), 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.restore()

    // 凸起外廓（外郭暗边 + 内斜坡受光）
    ctx.strokeStyle = '#473416'
    ctx.lineWidth = size * 0.032
    ctx.beginPath()
    ctx.arc(cx, cx, r * 0.97, 0, Math.PI * 2)
    ctx.stroke()

    ctx.strokeStyle = 'rgba(252,232,178,0.42)'
    ctx.lineWidth = size * 0.018
    ctx.beginPath()
    ctx.arc(cx, cx, r * 0.89, Math.PI * 0.85, Math.PI * 1.75)
    ctx.stroke()

    // 内凹钱肉环
    ctx.strokeStyle = 'rgba(58,41,16,0.48)'
    ctx.lineWidth = size * 0.016
    ctx.beginPath()
    ctx.arc(cx, cx, r * 0.82, 0, Math.PI * 2)
    ctx.stroke()

    if (front) {
      // 字面（阴）：「乾隆通宝」四字直读（上乾、下隆、右通、左宝）
      ctx.font = `600 ${Math.round(size * 0.165)}px "Noto Serif SC", "Songti SC", serif`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      const chars: [string, number, number][] = [
        ['乾', cx, cx - r * 0.54],
        ['隆', cx, cx + r * 0.56],
        ['通', cx + r * 0.54, cx],
        ['宝', cx - r * 0.54, cx],
      ]
      for (const [ch, tx, ty] of chars) {
        ctx.fillStyle = 'rgba(248,228,176,0.45)'
        ctx.fillText(ch, tx - size * 0.008, ty - size * 0.008)
        ctx.fillStyle = '#3b2b13'
        ctx.fillText(ch, tx, ty)
      }
    } else {
      // 背面（阳）：左右满文宝泉铸纹 + 上下星月纹
      ctx.strokeStyle = 'rgba(56,40,16,0.68)'
      ctx.lineCap = 'round'
      ctx.lineWidth = size * 0.024
      for (const side of [-1, 1]) {
        const mx = cx + side * r * 0.52
        ctx.beginPath()
        ctx.moveTo(mx, cx - r * 0.24)
        ctx.quadraticCurveTo(mx + side * r * 0.12, cx - r * 0.05, mx - side * r * 0.04, cx + r * 0.06)
        ctx.quadraticCurveTo(mx + side * r * 0.1, cx + r * 0.18, mx, cx + r * 0.28)
        ctx.stroke()
        ctx.beginPath()
        ctx.moveTo(mx - r * 0.08, cx - r * 0.12)
        ctx.lineTo(mx + r * 0.08, cx - r * 0.12)
        ctx.stroke()
      }
      ctx.strokeStyle = 'rgba(248,228,176,0.3)'
      ctx.lineWidth = size * 0.015
      for (const dy of [-r * 0.52, r * 0.52]) {
        ctx.beginPath()
        ctx.arc(cx, cx + dy * 0.25, r * 0.45, dy < 0 ? Math.PI * 1.2 : Math.PI * 0.2, dy < 0 ? Math.PI * 1.8 : Math.PI * 0.8)
        ctx.stroke()
      }
    }

    // 中央方孔（穿郭）
    const hole = size * 0.165
    const rim = size * 0.032
    ctx.strokeStyle = 'rgba(248,228,176,0.38)'
    ctx.lineWidth = size * 0.014
    ctx.strokeRect(cx - hole / 2 - rim, cx - hole / 2 - rim, hole + rim * 2, hole + rim * 2)

    ctx.clearRect(cx - hole / 2, cx - hole / 2, hole, hole)
    ctx.strokeStyle = '#3b2a12'
    ctx.lineWidth = size * 0.022
    ctx.strokeRect(cx - hole / 2, cx - hole / 2, hole, hole)
    return c
  }
  return { front: make(true), back: make(false), size }
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

function withAlpha(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16)
  const r = (n >> 16) & 255
  const g = (n >> 8) & 255
  const b = n & 255
  return `rgba(${r},${g},${b},${alpha})`
}
