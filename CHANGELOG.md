# Changelog

本项目的版本号遵循 [Semantic Versioning](https://semver.org/lang/zh-CN/)，条目格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)。

## [3.1.0] - 2026-11-29

### Added

- 旧地址跳转页：新增 `public/iching.html`，访问旧版 `iching.html` 时自动跳转至新版主页并保留查询参数与锚点
- 六十四卦多维解卦：新增 `src/data/hexagram-guides.json`，在结果卡与卦库详情中按「事业、求职、感情、财运、建议」五个维度展开解读，随问事类别高亮对应维度，并在存在变卦时显示变卦走势

### Changed

- 高对比度卦纸与结果卡：提高宣纸签亮度（`#fbf8f0`），将静态爻线调为纯黑（`#000000`）、动爻调为朱砂（`#c21f14`），加粗爻条高度并同步提亮结果卡纸底
- 五声大调背景音乐：将 `src/lib/music.ts` 默认基准调升至 C4（261.63 Hz）纯正五声大调宫调式，改用起承转合动机编曲与低通润色，消除原本偏小调的听感
- 数据校验：在 `scripts/verify-hexagrams.mjs` 纳入 64 卦多维解卦完整性与去模板检查

## [3.0.0] - 2026-11-29

### Added

- 真六爻装卦体系：在 `src/lib/domain/` 实装京房八宫、纳甲干支、世应、六亲、六兽、旬空与问事用神旺衰简断（[ADR-0002](docs/adr/0002-full-najia-domain.md)）
- 节气月建推算：在 `src/lib/domain/ganzhi.ts` 新增太阳视黄经算法（`solarLongitudeDeg`、`monthBranchOfDate`）与北京时间解析
- 手动录入模式：支持逐爻录入 6、7、8、9 并撤销上一爻，同步联动铜钱动画与 SVG 卦纸
- 问事用神交互：结果卡支持切换 10 类问事与婚姻男女占，即时刷新用神标注与旺衰断语
- 四时主题切换：右上角新增主题切换按钮，可在晴昼、烟雨、暮夜、雪夜之间即时切换
- 五声音律背景音乐：WebAudio Karplus-Strong 拨弦合成五声音阶，支持三分损益与十二平均律，默认静音
- 端到端与随机性验收：新增 `tests/e2e.py` 桌面/移动端 Playwright 验收，新增 100,000 次 CSPRNG 卡方检验，将 `npm test` 与 `npm run verify:e2e` 接入 CI 门禁
- 全流程工程文档：补充 [开发日志](docs/DEVLOG.md) 与 [项目复盘](docs/RETRO.md)，重写 v3 [PRD](docs/PRD.md) 与 [技术架构](docs/ARCHITECTURE.md)

### Changed

- 渲染层重构：放弃 Three.js 3D 庭院，改用 Canvas2D 与 SVG 程序化水墨场景，保留四时氛围并升级铜钱 2.5D 重力回弹、翻转厚度边与台面投影（[ADR-0001](docs/adr/0001-replace-3d-with-2d-ink.md)）
- 随机源修复：将掷币逻辑由 `Math.random()` 替换为 `crypto.getRandomValues`
- 历史记录修复：按原起卦时间戳的北京时间干支与节气月建重装卦象，消除跨日回看漂移；移除列表渲染中的 `innerHTML` 拼接
- 分享链接扩展：支持 `?hex=` 配合 `&date=`、`&topic=`、`&male=` 在无痕窗口完整还原

### Removed

- Three.js 依赖与全部 3D 资产（HDRI 与 PBR 贴图），并将 v2 遗留文档归档至 `docs/archive/`

## [2.5.0] - 2026-10-18

### Added

- 桌面铜钱起卦流程、本卦/互卦/变卦推演、本地占卜记录与 64 卦检索面板
- 64 卦数据校验脚本（`npm run verify`）与 WebAudio 环境音（风声、起卦钟、成卦磬）

## [2.4.0] - 2026-10-18

### Changed

- 3D 庭院皴擦墙面、近景坡岸、香炉烟与程序化道具升级

## [2.3.1] - 2026-10-18

### Changed

- 替换为开源思源宋体子集字体

## [2.3.0] - 2026-10-18

### Added

- 水墨庭院氛围与青绿借景调整

## [2.2.0] - 2026-10-18

### Changed

- 中文展示字体子集化、香炉细节与卦线对比度调整

## [2.1.0] - 2026-10-18

### Changed

- 桌面起卦构图与纸面卦签结果面板

## [2.0.0] - 2026-10-18

### Added

- Astro 5 + TypeScript + Three.js 3D 庭院初版上线及 GitHub Actions 部署链路

## [1.0.0] - 2026-10-17

### Added

- 初版单文件六爻起卦网页（2026-05-24 上传，10 月整理为首个正式版本标签）

[3.1.0]: https://github.com/Karry-2026/Six-Yao/compare/v3.0.0...v3.1.0
[3.0.0]: https://github.com/Karry-2026/Six-Yao/compare/v2.5.0...v3.0.0
[2.5.0]: https://github.com/Karry-2026/Six-Yao/compare/v2.4.0...v2.5.0
[2.4.0]: https://github.com/Karry-2026/Six-Yao/compare/v2.3.1...v2.4.0
[2.3.1]: https://github.com/Karry-2026/Six-Yao/compare/v2.3.0...v2.3.1
[2.3.0]: https://github.com/Karry-2026/Six-Yao/compare/v2.2.0...v2.3.0
[2.2.0]: https://github.com/Karry-2026/Six-Yao/compare/v2.1.0...v2.2.0
[2.1.0]: https://github.com/Karry-2026/Six-Yao/compare/v2.0.0...v2.1.0
[2.0.0]: https://github.com/Karry-2026/Six-Yao/compare/v1.0.0...v2.0.0
[1.0.0]: https://github.com/Karry-2026/Six-Yao/releases/tag/v1.0.0
