# 技术架构 · 六爻 v3.0

| 项 | 内容 |
| :--- | :--- |
| 版本 | v3.0.0 |
| 关联 | [PRD](PRD.md) · [ADR-0001](adr/0001-replace-3d-with-2d-ink.md) · [ADR-0002](adr/0002-full-najia-domain.md) |

## 1. 技术选型

| 层级 | 技术选择 | 取舍说明 |
| :--- | :--- | :--- |
| 站点框架 | Astro 5（静态输出） | 零后端部署到 GitHub Pages，首屏 HTML 直出，脚本按需加载 |
| 脚本语言 | TypeScript | 领域模型使用严格类型约束与可擦除语法，兼容 Node 原生执行与 Vite 打包 |
| 场景渲染 | Canvas2D + SVG | 静层预渲染水墨纸山案炉，动态层驱动铜钱 2.5D 物理动画、炉烟与气象粒子 |
| 音频合成 | WebAudio API | 实时合成 Karplus-Strong 五声音律拨弦与钟磬音，无外部音频文件 |
| 验证体系 | Node 脚本 + Vitest + Playwright | 文献独立对账、纯函数单测、10 万次分布检验与真机浏览器端到端检查 |

## 2. 目录结构

```text
Six-Yao/
├── src/
│   ├── data/
│   │   ├── hexagrams.json        # 六十四卦卦名、卦画、卦辞、象辞与白话
│   │   └── install.json          # 脚本生成的 64 卦全量装卦查找表
│   ├── lib/
│   │   ├── domain/
│   │   │   ├── ganzhi.ts         # 儒略日干支、六甲旬空、太阳黄经节气月建
│   │   │   ├── najia.ts          # 八经卦纳甲干支与京房八宫归属
│   │   │   ├── install.ts        # 装卦入口（六亲、六兽、世应、旬空）
│   │   │   ├── analyze.ts        # 问事用神选取与月建日辰旺衰简断
│   │   │   ├── domain.test.ts    # 干支、旬空、装卦黄金用例与月建单测
│   │   │   └── analyze.test.ts   # 用神取舍与旺衰简断单测
│   │   ├── hexagram.ts           # CSPRNG 掷币、本/互/变推演与 reading 组装
│   │   ├── hexagram.test.ts      # 10 万次掷币卡方检验与推演单测
│   │   ├── reading-view.ts       # 结果卡渲染、问事切换、装卦表与 URL 编解码
│   │   ├── archive.ts            # 本地历史记录与 64 卦检索抽屉
│   │   ├── ambient.ts            # WebAudio 环境风声与起卦钟磬
│   │   ├── music.ts              # 五声音律拨弦背景音乐
│   │   └── music.test.ts         # 音阶频率与拨弦合成单测
│   ├── pages/
│   │   └── index.astro           # 单页静态入口、海报、SVG 卦纸、抽屉与样式
│   └── scripts/
│       ├── ink/
│       │   ├── themes.ts         # 四时水墨主题配置与北京时间默认解析
│       │   └── paint.ts          # 宣纸、远山、木案、香炉、朱印与铜钱精灵绘制
│       ├── scene.ts              # 2D 画布主循环、主题热切换与 2.5D 铜钱物理动画
│       └── ritual.ts             # 自动/手动起卦状态机与 SVG 爻线写入
├── scripts/
│   ├── generate-install-table.mjs # 从 najia.ts 规则生成 install.json
│   └── verify-hexagrams.mjs       # 独立文献表交叉校验 64 卦与装卦数据
├── tests/
│   └── e2e.py                    # Playwright 桌面端与移动端端到端验收脚本
└── .github/workflows/
    ├── ci.yml                    # verify + test + check + build + e2e 门禁
    └── deploy.yml                # 构建并发布到 GitHub Pages
```

## 3. 数据流

```mermaid
flowchart LR
  Auto["自动掷币 (crypto.getRandomValues)"] --> Ritual["ritual.ts 状态机"]
  Manual["手动录入 (6/7/8/9 + 撤销)"] --> Ritual
  Share["分享链接 (?hex=&date=&topic=)"] --> View["reading-view.ts"]
  History["历史记录 (localStorage + 时间戳)"] --> View
  Library["卦库检索 (64 卦)"] --> View
  Ritual -->|sy:toss 事件| Scene["scene.ts (Canvas2D 铜钱物理)"]
  Ritual -->|写入六爻| Hex["hexagram.ts + domain/"]
  Hex -->|Reading + Installed| View
  View -->|月建 + 日干支 + Topic| Analyze["domain/analyze.ts"]
  Analyze -->|用神 + 旺衰简断| View
```

## 4. 关键工程边界

### 4.1 领域层纯函数约束

`src/lib/domain/` 下的所有文件禁止引用 `window`、`document` 或前端静态资源，且只使用可擦除的 TypeScript 类型语法。`scripts/` 下的校验和生成脚本可以在 Node.js 22 中直接引用同一份 TypeScript 源码，消除代码与数据脚本的双份实现差异。

### 4.2 Canvas 分层与降级

1. 首屏由 `index.astro` 直接输出海报与核心按钮，待浏览器空闲后异步加载 `ritual.ts` 与 `scene.ts`。
2. `scene.ts` 将宣纸纹理、远山、木案、香炉与朱印绘制到离屏 `staticLayer`，主循环只做贴图合成、雾带漂移、气象粒子、炉烟与铜钱动画，主题切换或窗口缩放时再重绘静态层。
3. 当浏览器无法获取 Canvas 2D 上下文时，`scene.ts` 为 `body` 添加 `.no-canvas`，用户仍可通过纯 DOM 与 SVG 卦纸完成自动或手动起卦。

### 4.3 输入安全与状态隔离

1. 所有 URL 参数（`?hex=`、`&date=`、`&topic=`、`&male=`、`?theme=`）均按白名单正则或枚举校验，非法输入直接忽略并回退默认值。
2. `reading-view.ts` 与 `archive.ts` 全部通过 `document.createElement` 与 `textContent` 构建节点，不使用 `innerHTML` 拼接动态文本。
3. 历史记录保存起卦时的毫秒级时间戳 `t` 与可选问事参数，回看记录时按原起卦日期的北京时间重算日干支与节气月建，避免装卦表随浏览日期变化。

## 5. 验证分层

| 验证层 | 命令 | 覆盖对象 | 门禁位置 |
| :--- | :--- | :--- | :--- |
| 独立文献对账 | `npm run verify` | 64 卦唯一定位、互/变推演、独立抄录的八宫/纳甲/世应全表 | 本地 + CI |
| 领域与数值单测 | `npm test` | 干支历、节气月建、经典卦例、用神旺衰、10 万次掷币卡方检验、音频合成 | 本地 + CI |
| 类型与静态构建 | `npm run check && npm run build` | Astro 模板、TypeScript 类型与静态产物 | 本地 + CI |
| 浏览器端到端 | `npm run verify:e2e` | 桌面与手机双视口交互、零溢出、无报错、分享与历史还原 | 本地 + CI |
