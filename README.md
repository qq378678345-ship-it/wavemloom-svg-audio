# 声纹织锦 WaveLoom · 音频波形四联审听台

> 一道「Visual Coding SVG 与动画 · 音频波形 · 专家」级题目的完整交付：**固定种子合成的 12 s 真实 PCM → 独立金值（O(N²) 定义式 DFT）→ 手写 radix-2 FFT + 64 对数频带 + 800 列逐样本峰值 / RMS → 四联手写 SVG（峰值 + RMS 能量带 / 总览缩略条 / 64 根频谱柱 / 258×64 声谱热力图）→ 走带播放、选区缩放、标记循环、键盘与触屏、reduced-motion 降级**；四个视图的每一个像素都由同一段 PCM 精确算出，并与不共享任何源码的独立工具逐项对账。
>
> 运行时零第三方依赖（Vite 6 + TypeScript 5.6 + 原生 DOM/SVG + Web Audio 仅播放）｜Apache-2.0（代码）+ CC BY 4.0（文档、合成音频、金值、rubric）｜全部音频、金值、线框、风格稿、文案均为原创，不含任何第三方录音、采样、图表库或字体。

![首屏 1280×900：走带面板 + 波形（峰值包络 + RMS 能量带）+ 总览条 + 频谱柱 + 声谱热力图](reference/evidence/screens/initial-desktop-1280.png)

- 仓库地址：<https://github.com/qq378678345-ship-it/wavemloom-svg-audio>
- 在线演示：无托管地址，本地 `cd reference && npm ci && npm run build && npm run preview` 后打开 <http://127.0.0.1:4177/>（`reference/dist/` 已随仓提交，也可用任意静态服务器直接托管）
- 选题唯一标识：`WaveLoom-SVGAudio-v1`（见 `reference/index.html` 的 `<meta name="topic-id">`）
- 更多截图：`reference/evidence/screens/`（播放暂停、3–9 s 缩放、标记与循环、频谱帧 120、移动端 390×844）

## 1. 交付物总览（四件套在一个仓库）

```
brief/            原始需求三轮演进：v1 静态波形（真实 PCM、800 列不丢峰、1-2-5 刻度、悬停读数、金值对账）
                  → v2 加 RMS 能量带 + 走带播放（时钟兜底）+ 手写 FFT 频谱柱
                  → v3 加总览条选区缩放、声谱热力图、标记循环、键盘 / 触屏、reduced-motion、24 条 rubric（每轮含变更单与验收口径）
inputs/           输入素材：sample.wav（合成测试音 12 s / 44.1 kHz / 16-bit 单声道）、pcm-golden.json（独立金值 158,353 B）、
                  design-tokens.json（WaveLoom Ink 22 色 + 热力 6 锚点 + 26 组对比度）、rules.md（数值 / 交互 / 验收接口完整契约）、
                  wireframe.svg（1280×1178 线框）、style-panel.svg（1000×520 风格稿：波形样例 + 色带 + 色板 + 控件）
reference/        参考成品：Vite 6 + TypeScript 5.6 工程（src/、tests/、e2e/、tools/、scripts/、public/、dist/、evidence/）
rubric/           rubric.md + rubric.yaml：视觉 6 + 功能 10 + 定量 8 = 24 条是 / 否判定，每条附检查命令与证据文件
README.md / SOURCES.md / NOTICE / LICENSE
```

### 参考成品内部结构

```
reference/src/dsp/
  wav.ts          parseWav(ArrayBuffer) → WavData{sampleRate, channels, bits, samples}；WavError；校验 RIFF/WAVE/fmt /data，仅接受 16-bit PCM 单声道，x[n]=int16/32768
  fft.ts          hannWindow(n) 对称 Hann 0.5(1−cos(2πn/(N−1)))；hannSum(n)=(n−1)/2=511.5；fft(re,im) 原地 radix-2 Cooley–Tukey；frameMagnitudes(samples,offset,n) 去直流归一 ×1/W，返回 513 点幅度
  waveform.ts     columnStats(samples,start,end,columns) → {columns,min,max,rms} 逐样本逐列不抽样丢峰；rmsFrames(samples,frame,hop)；frameCount(length,frame,hop)
  bands.ts        BANDS=64 / F_MIN=40 / F_MAX=16000 / DB_FLOOR=−72 / FFT_N=1024 / LIVE_HOP=512 / SPECTRO_HOP=2048 / EPS=1e-12；bandEdges()、bandBins(sr,n)、dbToV(db)、bandValues(mag)、bandMatrix(samples,sr,hop,n)、liveFrameAt(time,…)
reference/src/svg/
  color.ts        HEAT_STOPS 6 锚点；colorFor(v) 分段线性 RGB 插值，NaN/±∞ → 0 号色 #0b1226
  waveformView.ts WF_W=1000,WF_H=300,WF_X0=56,WF_X1=988,WF_Y0=18,WF_Y1=252；el() createElementNS 工厂；createWaveformView(mount,duration)：振幅参考线 ±1.0/±0.5/0、RMS 带（下层）、800 列峰值多边形 wf-peak[data-columns="800"]（上层）、可重算刻度、标记 M1…、循环区 wf-loop[data-range]、悬停线 wf-hover、播放头 wf-playhead（竖线 + 顶部三角）；setStats / setDecor / setHover / colOfClientX / timeOfClientX
  overviewView.ts OV_W=1000,OV_H=96,OV_X0=14,OV_X1=986,OV_Y0=10,OV_Y1=78,OV_HANDLE_W=12；400 列缩略峰值、ov-dim-left/right 遮罩、ov-selection[data-range]、左右把手 ov-handle-left/right[data-handle]、ov-playhead、ov-marker、0–12 s 刻度；hitTest(target,clientX) 把手命中 ±8 px；is-zoomed 类
  spectrumView.ts SP_W=1000,SP_H=300,SP_X0=56,SP_X1=986,SP_Y0=18,SP_Y1=252；64 根 sp-bar[data-band][data-v 4 位] fill=colorFor(v)，柱高 max(2,v·234) 底对齐 y=252；0/−18/−36/−54/−72 dB 参考线；freqAxisLabels 9 个频率标（40…16k，末带特判）
  spectrogramView.ts SG_W=1000,SG_H=300,SG_X0=56,SG_X1=914,SG_Y0=16,SG_Y1=252；258×64=16 512 个 sg-cell[data-col][data-band][data-v 4 位] fill=colorFor(v)，band 0 画最下；右侧 8 个频率标（100 Hz…16 kHz）；底部每秒刻度、每 2 s 标字；sg-playhead 竖线
reference/src/
  timeline.ts     niceStep(span,target=8) 1/2/5×10^k 上界；stepDecimals；timeTicks(t0,t1,target)；formatTime mm:ss.mmm；sampleAt
  transport.ts    Transport 纯逻辑类：time / playing / loopEnabled / markers；loopRegion()（≥2 标记且跨度>1e-6）、activeLoop()、seek / step / play / pause / toggle / setLoopEnabled / addMarker（1 ms 容差去重、被忽略不消耗 id）/ removeNearest(t,1)（≤1 s 含边界）/ clearMarkers / advance(dt)（越界取模回绕，否则末尾停表）
  main.ts         编排：fetch('./sample.wav') → parseWav → 一次算 fullStats(800) + ovStats(400) + live 矩阵(1032×64 Float32) + 声谱矩阵(258×64 Float32) → 四个视图装配；Web Audio 仅 createBuffer + AudioBufferSourceNode（循环 loopStart/loopEnd）；时钟优先 ctx.currentTime，0.15 s 内未推进则停源切 performance.now()（clock='perf-fallback'）；wrappedNow() 统一取模；rAF 帧循环（reduced-motion 下 setInterval 250 ms 4 Hz）；setZoom / 指针框选 / 把手 / 双击复位；键盘 Space ← → Shift Home End M Delete Backspace L；announce() 写 #sr-status；window.__wavem 验收接口
  styles.css      22 色令牌变量落地、.btn 三态（hover 变色 / focus-visible 3px focus 环 offset 2px / disabled opacity .42 not-allowed）、min 44×44、响应式 1080 / 700 断点、prefers-reduced-motion 取消过渡
index.html        语义结构：lang=zh-CN、skip-link → #waveform、h1、HUD 5 格（hud-time / hud-range / hud-cursor / hud-markers / hud-state）、5 枚原生 button、sr-status role=status aria-live=polite、四个视图挂载点、#fatal[role=alert]、键位提示与素材声明、内联 SVG favicon
tools/golden.mjs  独立金值工具（仅 Node 标准库，不 import src/）：内联 parseWav + O(N²) 定义式 DFT + 逐样本统计；CLI：无参重生 pcm-golden.json / --verify 重算并逐项对账
scripts/          make-wav.mjs（固定种子合成 WAV）、size-budget.mjs（gzip 体积预算）、startup-probe.mjs（3 次冷载：computeMs / bootMs / readyAt / 零报错）
tests/            Vitest 9 个文件 76 条（node 环境）
e2e/wavem.spec.ts Playwright 12 条（msedge headless，1280×900 + reduced-motion 上下文 + 移动端 390×844）
evidence/         unit.txt / e2e.txt / size.txt / startup.txt / golden-verify.txt / screens/*.png（6 张）/ SHA256SUMS（20 个文件）
```

## 2. 快速开始（Node 22）

```bash
cd reference
npm ci                # 按 package-lock.json 安装（仅开发依赖）
npm run build         # tsc --noEmit && vite build → dist/
npm test              # Vitest：9 文件 76 条
npm run test:e2e      # Playwright：12 条（自动起 vite preview 127.0.0.1:4177）
npm run size          # gzip JS ≤ 60 KB、CSS ≤ 16 KB、HTML 仅记录
npm run preview       # 另开终端常驻 127.0.0.1:4177；随后：
npm run startup       # 3 次冷载：计算耗时、首屏就绪与零报错
npm run golden:verify # 独立金值工具重算并逐项对账 → SUMMARY 20/20 MATCH（等价于 node tools/golden.mjs --verify）
npm run golden        # 重新生成 inputs/pcm-golden.json（幂等）
```

干净环境复现：本机未安装 Docker，未做容器内实测；等价做法是删除 `reference/node_modules` 后重新 `npm ci && npm run build && npm test`（lockfile 锁定 vite 6.4.6 / typescript 5.6 / vitest 2.1.9 / playwright 1.49 / vite 内置 esbuild）。Playwright 使用系统 Edge（`channel: 'msedge'`），无需下载浏览器；Linux 容器内跑 e2e 请改 `channel: 'chromium'` 并 `npx playwright install chromium`。

不装任何依赖也能核对金值（在仓库根目录执行）：

```bash
node reference/tools/golden.mjs --verify     # 20/20 MATCH，退出码 0，约 5 s
```

## 3. 这道题目在考什么（场景与题型自检表）

| 维度 | 本交付的做法 |
| --- | --- |
| 题型 | Visual Coding · SVG 与动画 · 音频波形 · 专家；唯一标识 `topic-id = WaveLoom-SVGAudio-v1`（`reference/index.html` 的 `<meta>`） |
| 给定条件 | 参考图（`inputs/wireframe.svg` 线框 + `inputs/style-panel.svg` 风格稿）+ 自然语言需求（`brief/v1→v2→v3` + `inputs/rules.md`）+ 数据（`inputs/sample.wav` 真实 PCM 与 `inputs/pcm-golden.json` 金值） |
| 可运行 · 可交互 · 可渲染 | `npm run preview` 即开；播放 / 暂停 / 定位 / 步进 / 悬停 / 点击定标 / 拖拽框选 / 把手调界 / 双击复位 / 加删清标记 / 循环开关 / 键盘全表 / 触屏点按全部可用；纯静态站点，无后端、无账号、无环境变量 |
| 真实复杂度来源 | ① **数值必须真**：800 列逐样本极值（每列 661–662 样本，禁抽样）、1032 帧 live STFT、258 帧声谱 STFT、1030 帧 RMS，全部与独立 O(N²) 工具逐项对账；② **手写 DSP**：radix-2 FFT 与朴素 DFT 双实现对拍（N=1024 误差 < 1e-8），对称 Hann 窗和是 511.5 而非 512，带 bin 闭区间在 64 带无缺口；③ **渲染规模**：一次渲染 16 512 个 SVG rect + 64 根柱 + 800 列峰值 / RMS 双多边形，仍要 224 ms 内算完、593 ms 内就绪；④ **时间语义**：播放头、HUD、三处竖线、频谱帧、`data-time` 同步；无头浏览器 `AudioContext.currentTime` 停走时自动切墙上时钟且循环回绕仍正确；⑤ **可用性**：reduced-motion 不启动 rAF 仍能播、4 Hz 离散刷新；键盘可达、aria-live 播报、三态按钮、390 px 单列触屏 |
| 省什么 | 不做后端、上传、云存储、账号；不做音频编辑（不改样本）；不引入任何图表库、DSP 库、UI 框架或字体文件；声谱图不随缩放变化（按题面约定） |
| 为什么难 | 「数值 → 视图 → 时间 → 可访问」四层同时自洽：同一段 PCM 既要被独立工具算出金值，又要被浏览器内另一套算法复现到 1e-4 以内，还要在真实指针 / 键盘 / 触屏事件下保持缩放重采样逐位一致、循环回绕不越界、降级模式仍可播 |

## 4. 需求 ↔ 实现 ↔ 断言 对照表

### 4.1 v1 静态波形（真实 PCM、不丢峰、悬停读数）

| 需求 | 实现（文件 / 函数） | 断言 |
| --- | --- | --- |
| REQ-101 读取真实 PCM，`x[n]=int16/32768`，不用占位数据 | `src/dsp/wav.ts parseWav`；`main.ts` fetch `./sample.wav` → `parseWav(await res.arrayBuffer())`；`public/sample.wav` 与 `inputs/sample.wav` 同字节；`scripts/make-wav.mjs` 固定种子重生 | unit `wav.test.ts` 6 条（44100/16-bit/单声道/529200 样本；首 8 / 中 4 / 末 4 对金值 < 1e-9 且 ×32768 为整数；过短 / 非 RIFF / 非 PCM / 立体声 / 8-bit / 缺块抛 `WavError`；尾部附加块不影响样本数）；golden `spawnSync node tools/golden.mjs --verify`；e2e 01/02 |
| REQ-102 800 列峰值包络，逐样本求 min/max，不抽样丢峰 | `src/dsp/waveform.ts columnStats`：每列 `A_i=s0+⌊i·(s1−s0)/800⌋`、`B_i=s0+⌊(i+1)·(s1−s0)/800⌋`，对 `[A_i,B_i)` 全部样本求 `min/max/rms` | unit `waveform.test.ts` 9 条：全段 800 列 min/max/rms 对金值 < 1e-9；合成窄峰（10 000 样本 / 100 列：`x[5000]=0.9` 与 `x[5099]=−0.7` 落在第 50 列首尾，`x[37]=0.2` 在第 0 列）→ `max[50]=0.9`、`min[50]=−0.7`、`max[0]=0.2`、相邻列 `max[49]=max[51]=0`（按列中点抽样会全部丢峰）；全局峰所在列 max = 全局 max、每列至少 1 个样本；`0 ≤ rms ≤ max(\|min\|,\|max\|)`；缩放重采样逐位相等（见 REQ-301）；常量 / 静音列；非法参数抛错 |
| REQ-103 手写 SVG 波形：800 列上下沿闭合多边形 + 纵轴 ±1.0/±0.5/0 五条参考线与文字 | `src/svg/waveformView.ts createWaveformView`：`wf-peak` 多边形沿 `(x_i,max_i)` 左→右再接 `(x_i,min_i)` 右→左闭合，`x_i=X0+(i+0.5)/800·(X1−X0)`，`y=125−v·117`；fill `#2bb8ac` / stroke `#4fd1c5` | unit `contrast.test.ts` 视图模块（`WF_W=1000`、`WF_H=300`、`OV_H=96`、`SP_H=300`、`SG_H=300`、`sg-cell` / `sp-bar` 测试标识）；e2e 01（`wf-peak` 的 `d` 长度 > 10 000、`data-columns="800"`、`wf-rms` 存在且 `d` 非空；振幅五条参考线文字恰为 `+1.0 / +0.5 / 0 / −0.5 / −1.0`）；目检 `initial-desktop-1280.png` |
| REQ-104 时间刻度 1-2-5 规则（全段 → 0,2,4,6,8,10,12，带 ` s` 后缀） | `src/timeline.ts niceStep / stepDecimals / timeTicks / formatTime`；`waveformView.setStats(stats,z0,z1)` 每次缩放重算刻度 | unit `timeline.test.ts` 9 条（12→2、6→1、3→0.5、1.5→0.2、0.3→0.05 等 9 组；对数扫描 400 个跨度尾数只可能 1/2/5；刻度数稳定 5–10；全段步长 2 共 7 个刻度 0/2/4/6/8/10/12；3–9 s 步长 1、6–6.5 s 步长 0.1；刻度全落区间且等距；`stepDecimals`；`formatTime` 00:00.000 … 02:05.250、负值夹 0；`sampleAt` 四舍五入并钳制）；e2e 01（刻度 0..12）、06（3–9 s 步长 1） |
| REQ-105 悬停读数 `"{t} s · min {m} max {M} · rms {r}"`，移出恢复 `—` | `waveformView` pointermove → `colOfClientX` → `setHover(col)`；`main.ts` 写 `#hud-cursor`（列中心时刻、min/max/rms 各 3 位小数） | e2e 05（移到 3.0 s：`wf-hover` 可见、`hud-cursor` 匹配正则、t∈(2.96,3.04)、rms 等于金值第 199/200/201 列之一四舍五入 3 位、`hoverCol∈[199,200]`；移出 → `—` 且隐藏） |
| REQ-106 深色演播室主题令牌，对比度 WCAG AA | `inputs/design-tokens.json`（22 色 / 26 组）；`src/styles.css` 全部以 CSS 变量落地；可见焦点环 `#7fe7dc` | unit `contrast.test.ts` 10 条（26 组配色对重算 ≥ 各自阈值；主文字 ink/ink2/accentInk ≥ 6.5、最低为 ink3 on panel2 = 6.23；焦点环 / 触控 / 动效：44px、`outline: 3px solid var(--focus)`、offset 2px、`:hover:not(:disabled)`、`:disabled` opacity .42 + not-allowed、`setInterval(…, 250)`；22 色令牌字面量逐一在 styles.css；热力色带与令牌一致且声谱 / 频谱柱走 `colorFor`；index.html 的 lang / meta / skip-link / 16 个控件 id / 12 个 data-testid；main.ts 四视图装配、键盘 case、`fetch`、`setPointerCapture`、`__wavem`、`dataset.ready='1'`、不 import 任何图表 / 框架库；视图模块尺寸；频带常量；零 `dependencies` 且 devDependencies 恰 5 个）；e2e 11（hover 变色、焦点环、disabled 两态、aria-live） |
| REQ-107 数值对账：金值由独立脚本生成，包络与金值逐列一致 | `tools/golden.mjs`（不 import `src/`）；`inputs/pcm-golden.json` 含 `meta/pcm/envelope/rmsFrames/fftFrame/liveBands/spectrogram`，`wavSha256` 绑定样本字节 | unit `golden.test.ts` 7 条（结构：800 列包络 / 1030 帧 RMS / 513 点 FFT 帧 / 258×64 声谱 / 6 个 live 抽样帧；取值域：包络 ∈ [−1,1]、RMS ≥ 0、频带 ∈ [0,1] 且 6 位小数；`wavSha256` 与 inputs 及 public 的 sample.wav 字节一致；meta 常量与契约一致；`spawnSync node tools/golden.mjs --verify` 退出码 0；独立工具源码不 import src；音频内容自检：非静音、无削波 \|x\|<1、11.5 s 后为较小幅度的和弦尾音）；e2e 02（浏览器内包络 / RMS 对金值 < 1e-9）；`evidence/golden-verify.txt` |
| REQ-108 可运行：构建、单测、预览无报错无外链 | `package.json`（无 dependencies）；`vite.config.ts base:'./'`；`index.html` 内联 favicon；无外部字体 | `npm run build` 通过；`evidence/size.txt` PASS；`evidence/e2e.txt` 12 passed；`evidence/startup.txt` PASS（0 error） |

### 4.2 v2 RMS 能量带、走带与频谱柱

| 需求 | 实现 | 断言 |
| --- | --- | --- |
| REQ-201 RMS 能量带叠在波形内，画在峰值之下 | `waveformView` 的 `wf-rms`：同 800 列 ±rms 的闭合多边形，fill `#38bdf8` 透明度 .36，插入在 `wf-peak` 之前 | e2e 01（`wf-rms` 存在且 `d` 非空、`wf-peak` 的 `d` 长度 > 10 000）；目检 `initial-desktop-1280.png`（蓝色 RMS 带被青色峰值包络覆盖在下层） |
| REQ-202 `rmsFrames(samples, 2048, 512)` → 1030 帧，对金值 < 1e-9 | `waveform.ts rmsFrames / frameCount` | unit `waveform.test.ts`：`rmsFrames` 1030 帧对 `pcm-golden.rmsFrames.values` < 1e-9；常量信号列 RMS = \|c\|、静音帧 = 0；`frameCount(529200,2048,512)=1030` |
| REQ-203 走带控件：▶ 播放 ↔ ⏸ 暂停，`data-state`、可访问名称同步，按钮 ≥ 44×44；Web Audio 仅用于播放，不用 `decodeAudioData` | `main.ts`：`ctx.createBuffer(1,L,sr)` + `copyToChannel(samples)` + `source.start(0,offset)`；`#btn-play` `data-state` / `aria-label` / 文案三同步；`styles.css .btn.primary min-height/min-width 44px` | unit `contrast.test.ts`（`main.ts` 装配关键词；触控令牌 44px、styles.css `min-height/min-width: 44px`）；e2e 03（按钮文案 ▶/⏸ 与 `data-state` 切换）、e2e 12（移动端 5 按钮 ≥ 44px）；`main.ts` 实读：`ctx.createBuffer(1, L, sr)` → `audioBuf.copyToChannel(f32, 0)` → `ctx.createBufferSource()`，全仓不调用 `decodeAudioData` |
| REQ-204 播放时钟：优先 `AudioContext.currentTime`，无声卡 0.15 s 未推进自动切墙上时钟（`clock='perf-fallback'`），有音频设备时误差 < 50 ms | `main.ts`：`audioStartCtx / audioStartOffset / audioStartWall`；`tick()` 中判定落后 → `stopSource()` + `perfOffset=rawT; perfStart=now`；`getState().clock` 报告 `'ctx' \| 'perf-fallback' \| 'idle'` | e2e 03（0.8 s 后 `playing`、`time>0.3`、`rafActive`；`clock==='ctx'` 时 `\|time−(startOffset+audioNow−startCtx)\|<0.05`，否则断言为 `'perf-fallback'`；`hud-time` 非零、`data-time` 与 `time` 一致、`wf-playhead` 右移）；`evidence/startup.txt`、`e2e.txt` 实测 `perf-fallback` 下时间正常推进 |
| REQ-205 暂停冻结、播到 12.000 s 自动停并回「▶ 播放」、末尾重播从 0；`Space` 播停且焦点在按钮上不双触发 | `Transport`：`seek / step / play / pause / advance`；`main.ts` `tick()` 末尾判定 + `announce('播放结束…')`；`keydown` 中按钮焦点交给原生 click | unit `transport.test.ts` 12 条（play/pause 取消 rAF、到末尾自停、末尾再 play 从 0、step 钳制、advance 0.25 s 等）；e2e 03（暂停后 350 ms `time` 不变、按钮回 ▶、`sr-status` 含 播放结束、再按空格 `time<0.5`）、e2e 04 |
| REQ-206 手写 radix-2 FFT + 对称 Hann 窗（窗和 511.5）；对定义式 DFT < 1e-8，对金值第 120 帧 < 1e-6 | `src/dsp/fft.ts fft / hannWindow / hannSum / frameMagnitudes`；`bands.ts bandMatrix(samples,sr,512)` 得 1032 帧 | unit `fft.test.ts` 8 条（`naiveDft` 独立实现；N=256 对拍 < 1e-9；N=1024 对拍 < 1e-8；δ[0] 变换全 1；对称 Hann 长 1024、两端 0、轴对称、窗和 = 511.5；满幅整数 bin 正弦峰值 bin 幅度 = 0.5（±1e-3）、其余能量集中相邻 bin；帧内居中单位冲激幅度谱为常数 `w[512]/W`；真实第 120 帧 513 点对金值 < 1e-6；长度非 2 的幂 / re-im 不等长 / 帧越界抛错） |
| REQ-207 64 对数频带 `40·(16000/40)^(b/64)`，闭区间 bin，`p_b=mean(mag²)`，`dB=10log10(p+1e-12)`，`v=clamp((dB+72)/72,0,1)`，非有限→0；柱高 max(2,v·234)；`colorFor` 6 锚点；仅在帧号变化时重绘 | `bands.ts bandEdges / bandBins / dbToV / bandValues / bandMatrix / liveFrameAt`；`color.ts HEAT_STOPS / colorFor`；`spectrumView.ts` | unit `bands.test.ts` 9 条（65 边界首 40 Hz 末 16 kHz、严格递增、相邻比恒定；每带非空、覆盖连续不越 Nyquist、末带 hi = ⌊16000·1024/44100⌋ = 371；`dbToV(−72)=0,(0)=1,(−36)=0.5`、越界钳制、NaN/±∞→0；1 kHz 纯音最大能量落覆盖 1 kHz 的带、静音帧全 0；幅度翻倍 v 增 6.02/72；live 1032×64 对金值 6 抽样行 < 1e-5；声谱 258×64 对金值 < 1e-5；声谱图具低频 / 高频与时间结构（非常数）；`liveFrameAt` t=0→0、t=1.0→86、负值与超界钳制）；unit `color.test.ts` 6 条（锚点精确、v=0.1 → `#101d42`、越界 / NaN / ±∞、亮度随 v 单调不减、`HEAT_STOPS` 与令牌逐项相等、输出小写 `#rrggbb`）；e2e 08（1.4 s → 帧 120：64 柱 `data-v` 对金值 row 120 < 1e-3、柱高 < 0.06、柱底 252、抽样柱 fill = `__wavem.colorFor(v)`、最高柱 > 120、带 63 < 60、带 0 > 80） |
| REQ-208 布局四块（走带 → 波形 → 总览 → 两列并排），令牌增补至 22 色 26 组 | `index.html` 结构；`styles.css` `.grid2{grid-template-columns:0.86fr 1.14fr}` + `≤1080px` 单列；`design-tokens.json` | unit `contrast.test.ts`（22 令牌 / 26 组 / 最低 6.23）；e2e 01（`#overflowX=0`、四视图同屏）、e2e 12（390 px 下 `.grid2` 1 列、HUD 2 列） |

### 4.3 v3 缩放选区、声谱热力图、标记循环与无障碍

| 需求 | 实现 | 断言 |
| --- | --- | --- |
| REQ-301 总览条（400 列缩略、遮罩、选区、把手、标记点、播放头、刻度）与框选 / 把手 / 单击 / 双击复位 / 重算 | `overviewView.ts createOverviewView / hitTest / selectionRect / handleRects`；`main.ts setZoom(a,b)`（`MIN_SPAN=0.05`，子区间 `[round(a·sr), round(b·sr))` 重算 800 列） | unit `waveform.test.ts › 缩放重采样`（对子区间 `[s0,s1)` 求列统计 === 对切片后的数组从头求列统计，逐位相等）；unit `contrast.test.ts`（`OV_H = 96` 等视图尺寸；`createOverviewView` 出现在 main.ts 装配断言）；e2e 06（拖 3→9 s：`zoom≈[3,9]±0.07`、刻度 5–8 个整数标签步长 1、`getEnvelope()` 与 Node `expectedColumns(round(z0·44100), round(z1·44100), 800)` < 1e-9 且第 1 列与全段不同、`hud-range` 前缀、`ov-selection[data-range]`、遮罩宽 > 100、`overview.is-zoomed`、复位按钮启用、`.wf-tick-label` 匹配 `/^\d s$/`；右把手左拖 2 s → `zoom[1]≈z1−2±0.15`、跨度 > 3.5；点复位 → `[0,12]`、刻度 0..12、按钮禁用、无 `is-zoomed`、包络恢复金值、`dim-left width '0'`、`sr-status` 含 缩放已复位） |
| REQ-302 声谱热力图：STFT 窗 1024 跳距 2048 → 258 列 × 64 带 = 16 512 个 `<rect>`，band 0 最下，不随缩放；右侧 8 频率标（16 kHz 必落最高带）、底部每秒刻度每 2 s 标字；竖线播放头 | `bands.ts bandMatrix(samples,sr,SPECTRO_HOP)`；`spectrogramView.ts createSpectrogramView`（`freqAxisLabels` 末带特判 `i===BANDS−1`）；`colorFor` 着色 | unit `contrast.test.ts`（`SG_H = 300`、`sg-cell` / `sp-bar` 测试标识）；unit `bands.test.ts`（声谱 258×64 对金值 < 1e-5、非常数结构）；e2e 01（`sg-cell` 恰 16 512 个、258 个不同 `data-col`、64 根 `sp-bar`；右侧 8 个频率标文字为 `100 Hz / 250 Hz / 500 Hz / 1 kHz / 2 kHz / 4 kHz / 8 kHz / 16 kHz`，y 随频率升高严格递减，且 `16 kHz` 的 y 等于 band 63 中心 `252−63.5·(236/64)+3.5`（±0.1）；底部时间标 `0 s … 12 s` 共 7 个）；e2e 02（`getSpectrogram()` 16 512 值对金值逐格 < 1e-4）；e2e 08（`sg-playhead` x1 与 `56+(t/12)·(914−56)` 差 < 0.4） |
| REQ-303 标记：加 / 删最近（≤1 s）/ 清空 / 1 ms 内重复忽略且不消耗 id / 升序；主波形虚线 + `M1…`、总览竖条、`hud-markers` | `transport.ts addMarker / removeNearest / clearMarkers`；`waveformView.setDecor(markers,loop)`；`overviewView.setDecor` | unit `transport.test.ts`（添加后按时间排序并分配递增 id、同一毫秒内重复添加返回 null 且不消耗 id；`removeNearest` 删除 1 s 内最近者并返回它、超出窗口或空列表返回 null；恰 1 s 可删、超过 1 s 不可删）；e2e 07（Home+→×10 → 1.0 s 按 M：`markers[0]≈1.0`、`hud-markers` 以 `1（` 开头、`wf-markers line` 1 条、`.ov-marker` 1 个、`sr-status` 含 已添加标记 M1；1.2 s 再按 M → 2 个；1.15 s 处 Delete 删 1.2 而非 1.0；清除 → `markers []`、按钮禁用、`.ov-marker` 0）；e2e 11（`sr-status` 含 `已添加标记 M1 于 0.100 秒`） |
| REQ-304 循环：≥2 标记且跨度 > 1e-6；`L` 或按钮切换（`aria-pressed`、文案）；`wf-loop` 半透明区；播放越 `loopEnd` 取模回绕且显示时刻恒 `< loopEnd`；时钟与墙上时钟路径统一 | `transport.ts loopRegion / activeLoop / setLoopEnabled / advance`；`main.ts wrappedNow()` 在所有时钟路径统一取模；改标记 / 切循环重同步音频源 `loopStart/loopEnd` | unit `transport.test.ts`（`loopRegion` 至少 2 个标记取首尾、不足 2 个为 null、`activeLoop` 受开关控制；`advance` 越过 `loopEnd` 绕回含取模跨多圈；区间之前 / 之外不绕回；只开循环但标记不足 2 个按普通播放到末尾停止；播放中开循环 `time` 不变；到 duration 自动停止并钳制）；e2e 07（L → `loopEnabled true`、`loop≈[1.0,1.2]`、按钮「⟲ 循环：开」`aria-pressed true`、`wf-loop` 可见且宽 > 5、`hud-state` 含 `循环 1.00–1.20 s`；点波形 1.05 s 起播每 90 ms 采 6 次：始终 `playing`、`1.0≤t<1.2`、末次 ≠ 首次；L 关 → `aria-pressed false`、`sr-status` 含 循环关闭） |
| REQ-305 键盘全表：Space / ←→（Shift ±1 s）/ Home End / M / Delete Backspace / L；播放中 seek 从新时刻续播 | `main.ts` window keydown（忽略输入控件、Ctrl/Meta/Alt 组合不拦截；焦点在按钮上 Space 交给原生 click） | e2e 04（Space 播停；Home→0；→×3→0.3 且 HUD `00:00.300`；←→0.2；Shift+→→1.2；Shift+←→0.2；End→12 `00:12.000`；←→11.9 播放 700 ms 自动停 `time=12` 且按钮回 ▶）；e2e 07（←→ M L Delete） |
| REQ-306 无障碍与控件三态：lang=zh-CN、h1/h2、skip-link → #waveform、sr-status aria-live、waveform role=img + aria-label 随状态更新、btn-loop aria-pressed、Tab 顺序；hover / focus-visible / disabled | `index.html`；`styles.css .btn`；`main.ts` 的 `announce()` 与每次状态变化时重写 `wave.svg` / `btnPlay` 的 `aria-label` | unit `contrast.test.ts`（`outline: 3px solid var(--focus)`、`outline-offset: 2px`、`.btn:focus-visible` / `.btn:hover:not(:disabled)` / `.btn:disabled`、`opacity: 0.42`、`cursor: not-allowed`、`min-height/min-width: 44px`、`matchMedia('(prefers-reduced-motion: reduce)')`、`setInterval(() => tick(), 250)`）；e2e 11（初始 `btn-reset-zoom` / `btn-clear-markers` disabled、computed opacity `0.42`、cursor `not-allowed`；`btn-loop` hover 前后背景不同且 cursor pointer；点 body 后 Tab → skip-link，再 Tab → `btn-play`，outline `solid 3px rgb(127, 231, 220)`、offset `2px`；`aria-label` 含 `播放头 0.000 秒` → 加标记后 `0.100 秒`） |
| REQ-307 `prefers-reduced-motion: reduce`：不启动 rAF（`rafActive` 恒 false），`setInterval(250)` 4 Hz 刷新，CSS 过渡全取消，`html[data-reduced-motion="1"]` | `main.ts matchMedia` 分支；`styles.css @media (prefers-reduced-motion: reduce)` | e2e 10（专用 `newContext({reducedMotion:'reduce'})`：`reducedMotion true`、`data-reduced-motion '1'`、`btn-play` 与波形 `transitionDuration '0s'`；点播放 200 ms 后 `playing true / rafActive false`；再 700 ms 仍 `playing`、`rafActive false`、`time>0.3`；暂停成功） |
| REQ-308 响应式：≤1080 单列 + HUD 3 列；≤700 HUD 2 列、按钮两枚一行主按钮整行；390×844 无横溢、按钮 ≥44、波形 330–390、点按可播 | `styles.css` 两个断点；总览条 `touch-action: none`；按钮 `tap()` 走原生 click | e2e 12（`{viewport:390×844, hasTouch, isMobile}`：`overflowX≤0`、`.grid2` 1 列、HUD 2 列、5 按钮 height ≥ 44 且 `0≤left`、`right≤390`、`width≥44`、波形宽 ≤ 390 且 > 330；`btn-play.tap()` → `playing`、900 ms 后 `time>0.25`、`rafActive`；再 tap 暂停） |
| REQ-309 验收接口 `window.__wavem`（`getState / getEnvelope / getLiveBands / getSpectrogram / getTicks / seek / play / pause / colorFor / stats{computeMs,bootMs} / waveformBox / overviewBox / sampleIndexAt`）与就绪标志 `html[data-ready="1"]` | `main.ts` 末尾挂载；失败写 `#fatal` 并 `data-ready='error'` | e2e 01（`version '1.0'`、`topicId`、`sr 44100`、`samples 529200`、`duration 12`、`columns 800`、`bands 64`、`liveFrames 1032`、`spectroCols 258`、`stats` 数值）；其余 11 条均经该接口取值对账 |
| REQ-310 可复现证据链 | `evidence/` 5 份日志 + 6 张截图 + `SHA256SUMS`（20 文件）；`tools/golden.mjs --verify` | `sha256sum -c reference/evidence/SHA256SUMS` 20/20 OK（仓库根）；`golden-verify.txt` 20/20 MATCH；`unit.txt` 76 passed；`e2e.txt` 12 passed |

### 4.4 标书验收点落点

| 标书口径 | 落点 | 证据 |
| --- | --- | --- |
| 点 1 四件套完整（原始需求 / 输入素材 / 参考成品 / rubric） | `brief/v1–v3.md`；`inputs/` 6 个文件；`reference/`；`rubric/` 24 条 | 本 README §1、`rubric/rubric.md` |
| 点 2 需求↔源文件↔断言可追溯，干净环境可构建可测 | 本 README §4；`npm ci && npm run build && npm test && npm run test:e2e && npm run size && npm run startup` | `unit.txt`、`e2e.txt`、`size.txt`、`startup.txt` |
| 点 3 rubric 三档示例（视觉 / 功能 / 定量） | V-02 双编码 · V-03 网格 16 512 格 · V-05 热力色带 · F-04 FFT 对拍 · F-07 缩放重采样 · F-08 循环回绕 · Q-01 金值逐列 · Q-03 全矩阵 | `rubric/rubric.md`、`evidence/screens/*.png` |
| 点 4 权利与合规：原创合成、可追溯、覆盖训练与改写、无第三方素材 / 隐私 | `inputs/sample.wav` 由 `make-wav.mjs` 固定种子合成；`SOURCES.md`、`NOTICE`、`LICENSE`；零外链零请求（除同源 `./sample.wav`） | `SOURCES.md`、`NOTICE`、e2e 01 的请求监听 |
| 点 5 属指定场景与题型、不重复 | `topic-id = WaveLoom-SVGAudio-v1`；平台目录「音频波形」33 条中专家档 `12178`；差异点见 `SOURCES.md §5` | `SOURCES.md`、`rubric/rubric.md` 附对照 |
| 数值必须真：视觉像素由真实 PCM 算出 | 手写 FFT / 频带 / 包络 / RMS / 色带；独立金值 20 项对账 | `golden-verify.txt`、`unit.txt`、`e2e.txt` |
| 离线可用、零运行时依赖、无外链 | `package.json` 无 `dependencies`；`dist/` 仅 HTML + CSS + JS + 同源 sample.wav | `size.txt`、e2e 01 |
| 定量：JS gzip ≤ 60 KB | 实测 **11,248 B**（28,399 raw） | `size.txt` |
| 定量：首屏就绪 / 计算耗时 | computeMs 中位 **224.4 ms**（阈值 500）· bootMs 中位 **593 ms**（阈值 1 500）· readyAt 中位 868 ms · 0 报错 | `startup.txt` |
| dist 产物 SHA-256 | `SHA256SUMS` 含 `reference/dist/index.html`、`assets/index-*.css`、`assets/index-*.js` | `evidence/SHA256SUMS` |

> 注 1：标书文案写「Web Audio 用于解码与播放」；实现改为页面自带 `parseWav` 直接解析 PCM（确保与金值同源），**Web Audio 仅用于播放**（`AudioContext.createBuffer` + `AudioBufferSourceNode`，循环 `loopStart/loopEnd`），不用 `decodeAudioData`。见 `inputs/rules.md §5`。
> 注 2：标书示例「2000 个采样点内流畅」是下限描述；本实现全程处理 529 200 个真实样本（800 列每列 661–662 样本逐样本求极值），未做任何降采样近似。
> 注 3：频谱柱与声谱热力图共用同一 64 带映射但 hop 不同（512 vs 2048），以同时满足「播放头逐帧跟手」与「声谱 258 列覆盖全段」。

## 5. 规格速查（与 `inputs/rules.md` 一致）

- **素材**：`sample.wav` RIFF/WAVE PCM 单声道 44 100 Hz 16-bit 12.000 s，L = 529 200，文件 1 058 444 B；`x[n]=int16/32768`；软限幅 `tanh(1.1x)/tanh(1.1)` 后量化 `round(y·32767)`，峰值 −1.37 dBFS 无削波。
- **DSP 常数**：`FFT_N=1024`、`LIVE_HOP=512`、`SPECTRO_HOP=2048`、`BANDS=64`、`F_MIN=40`、`F_MAX=16000`、`DB_FLOOR=−72`、`ENV_COLS=800`、`RMS_FRAME=2048`、`RMS_HOP=512`、`EPS=1e-12`。
- **窗与帧谱**：对称 Hann `w[n]=0.5(1−cos(2πn/(N−1)))`，窗和 `W=(N−1)/2=511.5`；`X[k]=(1/W)Σ x[f0+n]w[n]e^{−j2πkn/N}`，`mag=|X|` 513 点；满幅整数 bin 正弦峰 ≈0.5、邻 bin ≈0.25。
- **频带**：`edge[b]=40·(16000/40)^(b/64)`；带 `b` 取 bin 闭区间 `[⌊edge[b]·N/sr⌋, ⌊edge[b+1]·N/sr⌋]` 钳到 `[0,512]`、`kHi<kLo` 退化为 `kLo`；带 0=`[0,1]`、带 63=`[338,371]`；`p_b=mean(mag²)`；`dB=10log10(p_b+EPS)`；`v=clamp((dB+72)/72,0,1)`，非有限 → 0。
- **矩阵**：live `⌊(529200−1024)/512⌋+1=1032` 帧 × 64；声谱 `⌊(529200−1024)/2048⌋+1=258` 列 × 64；`frame(t)=clamp(⌊t·sr/512⌋,0,1031)`（t=1.0 → 86，t=1.4 → 120）；`rmsFrames` 1030 帧。
- **包络**：对 `[s0,s1)` 取 800 列，`A_i=s0+⌊i·(s1−s0)/800⌋`、`B_i=s0+⌊(i+1)·(s1−s0)/800⌋`；`min/max/rms` 覆盖列内全部样本；`x_i=X0+(i+0.5)/800·(X1−X0)`，`y=125−v·117`。
- **色彩**：热力 6 锚点 `0 #0b1226 → .2 #14285e → .4 #3b3f9e → .6 #9c3f96 → .8 #f07a4b → 1 #ffe08a` 分段线性 RGB；柱高 `max(2, v·234)` 底对齐 252。
- **刻度**：`niceStep(span)` 取 `span/8` 的 1/2/5×10^k 上界；12 → 2（0,2,4,6,8,10,12），3–9 s → 1，5–6 s → 0.1；波形标签带 ` s`。
- **缩放**：框选位移 `<4 px` 视为单击定位；`≥4 px` 应用选区；`MIN_SPAN=0.05`；左把手 `a'=clamp(t,0,b−0.05)`、右把手 `b'=clamp(t,a+0.05,12)`；`doubleclick` 或「⤢ 复位缩放」→ `[0,12]`；遮罩宽 `xa−14` / `986−xb`；`overview.is-zoomed` 时缩略峰值降亮 `#2a7d93`。
- **标记 / 循环**：`M` 加标记（1 ms 内忽略、id 不跳号、按时间升序）；`Delete/Backspace` 删 `|m.t−time|≤1 s` 最近一个；循环区 `[首标记, 末标记]` 且需 ≥2 标记、跨度 >1e-6；越界 `loopStart+((t−loopStart) mod len)`。
- **键盘**：`Space` 播停 · `←/→` ±0.1 s（`Shift` ±1 s） · `Home/End` 0/12 · `M` · `Delete/Backspace` · `L`；输入控件内与 Ctrl/Meta/Alt 组合不拦截。
- **验收接口**：`window.__wavem`（见 §4.3 REQ-309）；就绪 `html[data-ready="1"]`。`getState()`：`time, playing, loopEnabled, loop, zoom[2], markers[], spectrumFrame, spectrogramCols, rafActive, reducedMotion, clock, audioNow, audioStartCtx, audioStartOffset, audioState, hoverCol`。
- **主题令牌**：22 色（bg `#070b17`、panel `#0f1628`、panel2 `#16203a`、inset `#0a1122`、ink `#eef3fb`、ink2 `#b4c2da`、ink3 `#90a2c0`、accent `#4fd1c5`、accentStrong `#2bb8ac`、accentInk `#04201d`、focus `#7fe7dc`、warn `#ffb86b`、danger `#ff8f8f`、dangerBg `#3a1520`、dangerInk `#ffe1e1`、axis `#93a4c2`、grid `#24324f`、rms `#38bdf8`、head `#ffd166`、btnTop `#1c3a52`、btnBottom `#12283c`、btnHover `#234a66`）。

## 6. 实测结果（本机 Windows 11 · Node v22.23.4 · Edge headless；均为本次提交 `evidence/` 内最终采集值）

| 项目 | 结果 | 证据 |
| --- | --- | --- |
| 单元测试 | 9 文件 **76 / 76** 通过（transport 12、fft 8、contrast 10、timeline 9、wav 6、bands 9、waveform 9、color 6、golden 7；约 7.3 s） | `reference/evidence/unit.txt` |
| 端到端 | **12 / 12** 通过（28.4 s；msedge headless） | `reference/evidence/e2e.txt` |
| 独立金值 | `--verify` 退出码 0：**20 / 20 MATCH**，5 096 ms；`wavSha256 764edb75…` | `reference/evidence/golden-verify.txt` |
| 金值内容 | 包络 800×3、帧 RMS 1 030、FFT 帧 120 幅度谱 513 点、live 6 抽样帧 ×64、声谱 258×64=16 512 值 | `inputs/pcm-golden.json` |
| gzip 体积 | JS **11,248 B**（28,399 raw，预算 61,440 B）· CSS **2,359 B**（7,396 raw，预算 16,384 B）· HTML 2,363 B（5,815 raw） | `reference/evidence/size.txt` |
| 首屏与计算 | 3 次冷载 computeMs 241.2 / **217.8** / 224.4 → 中位 **224.4 ms**（阈值 ≤ 500）；bootMs 600 / **429** / 593 → 中位 **593 ms**（阈值 ≤ 1 500）；readyAt 928 / 868 / 805 ms；每次 16 512 格 + 64 柱；console error 0 / pageerror 0 | `reference/evidence/startup.txt` |
| 对比度 | 26 组全部达标，最低 **6.23:1**（ink3 on panel2）；主文字 ink/ink2/accentInk 均 ≥ 6.5；焦点环对 panel/bg/panel2 为 12.32/13.44/11.04 | `reference/evidence/unit.txt` |
| 浏览器内对账 | 包络 / RMS 对金值 < 1e-9；live 6 帧 < 1e-4；声谱 16 512 值 < 1e-4；帧 120 柱值 < 1e-3；缩放 3–9 s 重算与 Node 独立实现 < 1e-9 | `reference/evidence/e2e.txt` |
| 走带时钟 | 无头 Edge（无声卡）自动 `clock='perf-fallback'`，0.8 s 内 time > 0.3；`ctx` 路径断言 \|time−(offset+Δctx)\| < 50 ms；循环 1.0–1.2 s 内 6 次采样全部落在区间且持续运动 | `reference/evidence/e2e.txt` |
| 截图证据 | `initial-desktop-1280` / `playback-paused` / `zoomed-3-9s` / `markers-loop` / `spectrum-frame120`（桌面 1280×900 fullPage）· `mobile-390`（390×844） | `reference/evidence/screens/` |
| 产物哈希 | inputs 6 + dist 3 + 日志 5 + 截图 6 = **20** 个文件 SHA-256；仓库根执行 `sha256sum -c reference/evidence/SHA256SUMS` 得 **20/20 OK**（路径相对仓库根） | `reference/evidence/SHA256SUMS` |

## 7. 验收自检（24 条）

| 类别 | 条数 | 条目 | 结果 |
| --- | --- | --- | --- |
| 视觉 | 6 | V-01 四联手写 SVG 几何 · V-02 峰值 + RMS 双编码层次 · V-03 声谱 16 512 格完整无缝 · V-04 1-2-5 刻度与三套轴标 · V-05 热力色带 6 锚点与亮度单调 · V-06 22 令牌 / 26 组对比度 / 控件三态 | 全部「是」 |
| 功能 | 10 | F-01 WAV 解析归一化 · F-02 包络不丢峰 · F-03 帧 RMS 与帧计数 · F-04 手写 FFT 与定义式对拍 · F-05 64 频带与 dB 归一化 · F-06 走带音画同步 / 自动停 / 重播 · F-07 框选缩放与重采样 · F-08 标记与循环回绕 · F-09 键盘 / 悬停 / 点击映射 · F-10 可访问性与 reduced-motion | 全部「是」 |
| 定量 | 8 | Q-01 浏览器内包络 / live 金值 · Q-02 FFT 精度 · Q-03 声谱全矩阵与 `--verify` 20/20 · Q-04 JS gzip 11.0 KB ≤ 60 KB · Q-05 首屏 224.4 ms / 593 ms · Q-06 零外链零报错 · Q-07 金值工具独立可复现 · Q-08 响应式 390×844 与对比度 6.23 | 全部「是」 |

逐条判定标准与检查命令见 `rubric/rubric.md` 与 `rubric/rubric.yaml`。

## 8. 来源、授权与边界

- 全部代码、合成音频、金值、令牌、线框、风格稿、文案与 rubric 为本交付原创；第三方仅出现在构建期工具链（Vite / TypeScript / Vitest / Playwright / `@types/node`），运行时零依赖。详见 `SOURCES.md`。
- 许可：代码 Apache-2.0；文档、合成音频、金值、线框、风格稿与 rubric CC BY 4.0。作者明确授予 AI 模型训练、评测、改写与再分发权（保留署名与本声明即可）。见 `NOTICE`、`LICENSE`。
- 已知边界：纯前端离线工具，不含后端、账号、导入任意音频文件（仅同源 `sample.wav`）、导出图片 / 音频、多轨或实时麦克风输入；声谱图按题面约定不随缩放变化；Web Audio 在无声卡的无头环境不产生实际声音，此时自动退化为墙上时钟走带（`clock='perf-fallback'`），真实桌面 / 移动浏览器走 `ctx` 时钟。`window.__wavem` 是公开的验收 / 调试接口，不属于终端用户功能。
- 可扩展方向（不在本次范围）：拖入本地 WAV、多声道与采样率自适应、频谱柱悬停读数、选区导出 PNG / CSV、视图间联动高亮（悬停声谱格显示对应频带读数）、Web Worker 后台重算超大文件。
