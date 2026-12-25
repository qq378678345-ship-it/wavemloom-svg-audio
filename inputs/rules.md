# WaveLoom 输入契约（数值口径 · 交互口径 · 金值结构）

> 本文件是「声纹织锦 WaveLoom」题面的规范附件：参考成品 `reference/src` 与独立金值工具 `reference/tools/golden.mjs` 都以本文件为准。
> 凡标「MUST」的条款均为 rubric 可判定项；`inputs/design-tokens.json` 规定全部颜色 / 尺寸 / 触控令牌。

## 1. 音频素材 `inputs/sample.wav`

- 由 `reference/scripts/make-wav.mjs` 纯代码合成（固定种子 `0x57a9c3`，`mulberry32`），**不含任何第三方录音、采样、歌曲或乐器音色**；重复运行逐字节一致（同机同引擎）。
- 格式：RIFF/WAVE，PCM（format=1），单声道，44 100 Hz，16-bit，时长 12.000 s。
- 样本数：`L = 44100 × 12 = 529200`；文件大小 `44 + L×2 = 1 058 444` 字节。
- 内容：120 BPM（拍 0.5 s，4/4 小节 2 s）六小节：和弦垫（Am–F–C–G–Am–F，每声部 3 个分音 + 微失谐双振荡器）、低音根音（每小节 0 / 1.5 / 2.5 / 3 拍）、底鼓（0 / 1.5 / 2 / 3.5 拍，156→46 Hz 下扫）、军鼓（1 / 3 拍，高通噪声 + 185 Hz 鼓身）、踩镲（八分音符，末小节后半十六分滚奏）、8.0–11.5 s 指数扫频主音（320→2560 Hz 正弦 + 0.3 二次谐波 + 0.1 三次谐波 + 6 Hz 颤音）。
- 输出前经软限幅 `y = tanh(1.1 x) / tanh(1.1)` 并钳制到 ±0.9999，量化 `q = round(y × 32767)`；峰值约 −1.37 dBFS，无削波（`|q| ≤ 32766`）。
- **PCM 归一化**：`x[n] = q[n] / 32768`，`q` 为小端有符号 16 位整数。

## 2. DSP 契约（MUST 与金值一致）

### 2.1 常数

| 名称 | 值 | 说明 |
|---|---|---|
| `FFT_N` | 1024 | STFT 窗长（两种 hop 共用） |
| `LIVE_HOP` | 512 | 频谱柱 STFT 跳距 |
| `SPECTRO_HOP` | 2048 | 声谱图 STFT 跳距 |
| `BANDS` | 64 | 对数频带数 |
| `F_MIN` / `F_MAX` | 40 Hz / 16000 Hz | 频带范围 |
| `DB_FLOOR` | −72 dB | 能量归一化下限（0 dB ↔ v=1，−72 dB ↔ v=0） |
| `ENV_COLS` | 800 | 波形峰值包络列数 |
| `RMS_FRAME` / `RMS_HOP` | 2048 / 512 | 帧 RMS |
| `EPS` | 1e-12 | 功率加性平滑 |

### 2.2 窗与帧谱

- 对称 Hann 窗：`w[n] = 0.5 × (1 − cos(2πn / (N−1)))`，`n = 0..N−1`（`w[0]=w[N−1]=0`，`w[512]=0.99999764…`）。窗和 **`W = Σw[n] = (N−1)/2 = 511.5`**（不是 512）。
- 第 `j` 帧起于 `f0 = j × hop`，只取完整帧：`f0 + N ≤ L`。
- 归一化幅度谱：
  `X[k] = (1/W) · Σ_{n=0}^{N−1} x[f0+n]·w[n]·e^{−j2πkn/N}`，`k = 0..N/2`；`mag[k] = |X[k]|`（513 点）。
  - 满幅整数 bin 正弦 `x[n]=sin(2πk₀n/N)` 在 `k₀` 处 `mag ≈ 0.5`，`k₀±1` 处 `≈ 0.25`。
  - 实现 MUST 为 radix-2 FFT（或数学等价），与定义式 DFT 在 N=1024 时最大误差 `< 1e-8`；与金值（朴素 DFT）最大误差 `< 1e-6`。

### 2.3 对数频带

- 边界（65 个）：`edge[b] = 40 × (16000/40)^(b/64)`，`b = 0..64`；`edge[0]=40`，`edge[64]=16000`，相邻比 `400^(1/64) ≈ 1.09821`。
- 频带 `b` 覆盖 FFT bin 闭区间 `[kLo, kHi]`：
  `kLo = clamp(⌊edge[b]·N/sr⌋, 0, N/2)`，`kHi = clamp(⌊edge[b+1]·N/sr⌋, 0, N/2)`；若 `kHi < kLo` 则 `kHi = kLo`。
  - 全部 64 带非空；相邻带无缺口；带 0 = bin `[0,1]`；带 63 = `[338, 371]`（`⌊16000·1024/44100⌋ = 371`）。
- 带功率：`p_b = mean_{k=kLo..kHi} mag[k]²`（幅度已按 `1/W` 归一化）。
- 分贝：`dB_b = 10·log10(p_b + EPS)`。
- 归一化值：`v_b = clamp((dB_b + 72) / 72, 0, 1)`；非有限数（NaN/±∞）→ 0。
  - 幅度翻倍 ⇒ `v` 增加 `6.0206/72 ≈ 0.0836`；静音带 `v = 0`。

### 2.4 频谱柱（live，hop 512）

- 帧数：`⌊(L − 1024)/512⌋ + 1 = ⌊528176/512⌋ + 1 = 1032`。
- 播放头时刻 `t` 的帧号：`frame(t) = clamp(⌊t·sr/512⌋, 0, 1031)`；`t=1.0 s → 86`，`t=1.4 s → 120`。
- 64 根柱：`v = bandValue(frame, b)`（§2.3）；柱高 `h = max(2, v × 234)`（绘图区高 234），颜色 `colorFor(v)`（§4）。

### 2.5 声谱热力图（hop 2048）

- 列数：`⌊(L − 1024)/2048⌋ + 1 = 258`；`v[col][band]`，`col = 0..257`，`band = 0..63`（band 0 最低频，画在最下方）。
- 258 × 64 = **16 512** 个 `<rect>`（每格一个），横跨 12 s 全段，**不随缩放变化**；播放头另用竖线叠加。

### 2.6 峰值包络与列 RMS（波形视图 800 列）

- 对区间 `[s0, s1)`（`s0 = round(a·sr)`，`s1 = round(b·sr)`；全段 `[0, L)`）取 `C = 800` 列：
  `A_i = s0 + ⌊i·(s1−s0)/C⌋`，`B_i = s0 + ⌊(i+1)·(s1−s0)/C⌋`（`B_i ≤ A_i` 时 `B_i = min(s1, A_i+1)`）。
  `min_i = min x[A_i..B_i)`，`max_i = max x[A_i..B_i)`，`rms_i = sqrt(mean x²)`。
- **不抽样丢峰**：`min_i/max_i` 必须覆盖列内全部样本（不得隔点抽样或取列中心），列宽仅 661–662 样本。
- 缩放（选区 `[a,b]`）后 MUST 对子区间重新按上式求列统计（列数仍 800）；单测以「切片后直接求列统计 === 对子区间求列统计（逐位相等）」守护。
- 绘制：峰值多边形 = 沿 `(x_i, max_i)` 自左向右再接 `(x_i, min_i)` 自右向左闭合；RMS 带 = 上沿 `+rms_i` / 下沿 `−rms_i` 的闭合多边形；`x_i` 取列中心 `X0 + (i+0.5)/C × (X1−X0)`。纵轴 `y = 中间线 − v·半高`，`v∈[−1,1]` 线性。

### 2.7 帧 RMS（独立金值序列）

- `rmsFrames[j] = sqrt(mean x[j·512 .. j·512+2048)²)`，`j = 0..1029`（`⌊(L−2048)/512⌋+1 = 1030` 帧）。

### 2.8 独立金值 `inputs/pcm-golden.json`

- 生成器：`reference/tools/golden.mjs`（仅 Node 标准库，**不 import `src/`**；DFT 用 O(N²) 定义式直译），输出 `wavSha256` 绑定 `inputs/sample.wav` 字节。
- 结构：

| 字段 | 内容 |
|---|---|
| `meta` | 采样率 / 位数 / 声道 / 样本数 / 时长 / 各 hop 与帧数 / 金值算法说明 |
| `pcm` | `peak, sum, sumSq, rmsOverall, first8, mid4, last4` |
| `envelope` | `columns:800, min[800], max[800], rms[800]`（全段） |
| `rmsFrames` | `frame:2048, hop:512, count:1030, values[1030]` |
| `fftFrame` | `n:1024, frameIndex:120, offset:61440, window:'hann-symmetric', windowSum:511.5, magnitudes[513]` |
| `liveBands` | `frames:1032, rows: 帧 0/120/300/600/900/1031 各 64 个 v` |
| `spectrogram` | `cols:258, bands:64, v[258][64]` |

- 每个字段的浮点容差（参考成品实测）：包络 / RMS / FFT 帧 `< 1e-6`（浏览器 Float32 矩阵存储下 `< 1e-4`），小数位：包络与 RMS 9 位、频带 v 6 位。
- `node tools/golden.mjs --verify` 重算并逐项比对，打印 `MATCH/DIFF` 与 `SUMMARY n/n MATCH`，退出码 0/1。

## 3. 视图与交互契约

### 3.1 四联视图（SVG 手写，无图表库）

| 视图 | viewBox | 绘图区（x0,x1 / y0,y1） | 内容 |
|---|---|---|---|
| `#waveform` | 1000×300 | x 56→988，y 18→252 | 振幅参考线 ±1.0/±0.5/0（左标）、时间刻度、RMS 带、峰值包络、循环区、标记（M1…）、悬停线、播放头（+ 顶部三角） |
| `#overview` | 1000×96 | x 14→986，y 10→78 | 400 列缩略峰值、选区外压暗遮罩、选区框、左右把手（宽 12）、标记点、播放头、0–12 s 刻度 |
| `#spectrum` | 1000×300 | x 56→986，y 18→252 | 64 柱（间隙 2.4，圆角 1.5）、0/−18/−36/−54/−72 dB 参考线、9 个频率轴标签（40…16k）、基线 |
| `#spectrogram` | 1000×300 | x 56→914，y 16→252 | 16 512 格（宽 `plotW/258+0.35`，高 `plotH/64+0.35` 防缝）、右侧频率轴（100 Hz…16 kHz）、底部时间轴（每秒刻度、每 2 s 标字）、播放头竖线 |

- 所有 SVG 由 `src/svg/*View.ts` 以 `createElementNS` 创建；图层顺序固定（RMS 在下、峰值在上；遮罩在选区下；播放头在最上且 `pointer-events:none`）。
- 数据属性（供验收）：`wf-peak` 带 `data-columns="800"`；`wf-playhead`、`wf-loop`（`data-range="a-b"`，隐藏时 `visibility=hidden`）、`wf-marker-1/2…`；`ov-selection`（`data-range`）、`ov-dim-left/right`、`ov-handle-left/right`（`data-handle`）；`sp-bar`（`data-band`、`data-v` 4 位小数）；`sg-cell`（`data-col`、`data-band`、`data-v`）；`sg-playhead`；`waveform` 的 `data-time`（3 位小数）与 `#spectrum` 的 `data-frame`。

### 3.2 时间刻度（1-2-5 规则）

- `niceStep(span, target=8)`：`raw = span/8`，取 `10^k × {1,2,5,10}` 中不小于 `raw` 的最小档（即尾数只能 1/2/5）。例：12→2、6→1、3→0.5、1.5→0.2、0.3→0.05。
- 刻度 `t = ceil(t0/step)·step, +step, … ≤ t1`；标签小数位 `max(0, −⌊log10 step⌋)`；波形标签带 ` s` 后缀（`0 s`、`2 s`；缩放后 `3.5 s`）。
- 全段 0–12 s ⇒ `0,2,4,6,8,10,12`（7 个）；3–9 s ⇒ 步长 1；5–6 s ⇒ 步长 0.1。刻度数保持在 5–10。

### 3.3 选区缩放（总览条）

- 指针按下（主键）：命中左右把手（`data-handle` 或距把手中心 ≤ 8 px）→ 调整该侧；否则进入框选。
- 框选：位移 `< 4 px` 视为单击 → 定位播放头到该时刻；`≥ 4 px` → 松手时把 `[min,max]` 设为选区并重算主波形。
- 把手：左把手 `a' = clamp(t, 0, b−0.05)`；右把手 `b' = clamp(t, a+0.05, 12)`；松手应用。
- 最小区间 `MIN_SPAN = 0.05 s`。`doubleclick` 或「复位缩放」→ `[0,12]`。
- 选区外遮罩：左遮罩宽 `xa−14`、右遮罩宽 `986−xb`（viewBox 单位）；`overview` 加类 `is-zoomed`（整体峰值降亮度）。
- 状态变化：主波形 800 列对 `[round(a·sr), round(b·sr))` 重算；刻度重算；`hud-range = "{a.toFixed(3)} – {b.toFixed(3)} s（跨度 {span.toFixed(3)} s）"`；`btn-reset-zoom.disabled = (a≤1e-9 且 b≥12−1e-9)`；`sr-status` 播报「已缩放到 …」/「选区调整为 …」/「缩放已复位」。

### 3.4 走带、播放头与循环

- 状态：`time ∈ [0,12]`、`playing`、`loopEnabled`、`markers[]`（按时间升序）。
- 播放时钟：优先 `AudioContext.currentTime`（`time = startOffset + (ctx.currentTime − startCtx)`）；若 0.15 s 内 `ctx.currentTime` 未推进（无音频输出设备的无头环境），自动退回 `performance.now()` 墙上时钟并从当前时刻接续（`clock='perf-fallback'`），UI 不中断。有音频设备时 `clock='ctx'`，播放头与 `currentTime` 推算值误差 MUST `< 50 ms`。
- 播放帧循环：`requestAnimationFrame`；播放到 `time ≥ 12`（且无有效循环）→ 停表、`time=12`、`playing=false`、按钮回「▶ 播放」、`sr-status` 播报「播放结束…」。在末尾再按播放 → 从 0 重播。
- 循环：`loopRegion = [markers[0].t, markers[last].t]`（需 ≥ 2 个标记且跨度 > 1e-6）；`activeLoop` 仅在 `loopEnabled` 时为该区间。播放中越过 `loopEnd` → `loopStart + ((t − loopStart) mod (loopEnd − loopStart))`；显示时刻 MUST 始终 `< loopEnd`。从区间外起播（如 9 s，区间 4–5 s）同样按该式取模。
- 暂停：先取当前（已取模）时刻写回 `time`，停表停声，读数冻结。
- 播放头：`#wf-playhead`（x1=x2=x(t)）、`#ov-playhead`、`#sg-playhead` 三处同步；`#spectrum` 按 `frame(t)` 刷新柱值（帧号变化才重绘）；`hud-time = formatTime(time)`（`mm:ss.mmm`，四舍五入到毫秒）。

### 3.5 标记

- `M` 或「＋ 添加标记」：在 `time` 处加标记；与已有标记相差 `< 1 ms` 则忽略并播报「该位置已有标记」。id 自增（被忽略的添加不消耗序号）。
- `Delete`/`Backspace`：删除 `|m.t − time| ≤ 1 s` 内最近的一个标记；无则播报「附近没有可删除的标记」。
- 「清除标记」：清空全部；`disabled = markers.length === 0`。
- 标记显示：主波形在缩放窗口内的标记画虚线与 `M1…` 旗标（按时间顺序编号）；总览条画 3 px 小竖条；`hud-markers`：`0` 或 `2（1.000 / 1.200 s）`。
- 循环区可见：`loopEnabled` 且区间有效时主波形显示 `wf-loop` 半透明矩形（`data-range`）。

### 3.6 悬停读数与点击定标

- 波形 `pointermove`：列号 `col = clamp(⌊((vx−56)/(988−56))·800⌋, 0, 799)`，显示 `wf-hover` 竖虚线；`hud-cursor = "{t_mid.toFixed(3)} s · min {min_i.toFixed(3)} max {max_i.toFixed(3)} · rms {rms_i.toFixed(3)}"`，`t_mid` 为该列中心时刻。移出 → `—` 且隐藏。
- 单击波形任意处：`seek(timeOfClientX)`。
- 悬停/点击坐标换算按 SVG `getBoundingClientRect()` 与 viewBox 线性映射（不假设 1:1）。

### 3.7 键盘（window keydown；忽略 INPUT/TEXTAREA/SELECT；带 Ctrl/Meta/Alt 不拦截）

| 键 | 行为 |
|---|---|
| `Space` | 播放 / 暂停（焦点在 `<button>` 上时交给原生 click，避免双触发） |
| `ArrowRight` / `ArrowLeft` | `±0.1 s`（`Shift` 时 `±1.0 s`），夹到 `[0,12]` |
| `Home` / `End` | `0` / `12` |
| `M` | 在播放头处加标记 |
| `Delete` / `Backspace` | 删除最近标记（≤1 s） |
| `L` | 循环开关 |

播放中定位（seek）：重启音频源至新时刻（继续播放）；循环开关或标记变化在播放中也重同步音频源（`loopStart/loopEnd`）。

### 3.8 prefers-reduced-motion 降级

- `matchMedia('(prefers-reduced-motion: reduce)')` 为真时：**不启动 rAF 循环**（`rafActive=false`），播放头改为 `setInterval(250 ms)` 的 4 Hz 离散刷新；CSS 全部 `transition/animation` 取消（`transition-duration: 0s`）；`html[data-reduced-motion="1"]` 可观测。

### 3.9 调试 / 验收接口 `window.__wavem`

`version, topicId('WaveLoom-SVGAudio-v1'), sampleRate, samples, duration, columns(800), bands(64), liveFrames(1032), spectroCols(258), stats{computeMs,bootMs}, colorFor(v), seek(t), play(), pause(), getState(), getEnvelope(), getLiveBands(frame?), getSpectrogram(), getTicks(), waveformBox(), overviewBox(), sampleIndexAt(t)`。
`getState()` 字段：`time, playing, loopEnabled, loop, zoom[2], markers[], spectrumFrame, spectrogramCols, rafActive, reducedMotion, clock('ctx'|'perf-fallback'|'idle'), audioNow, audioStartCtx, audioStartOffset, audioState, hoverCol`。
页面就绪标志：`document.documentElement.dataset.ready === '1'`（失败为 `'error'` 并在 `#fatal` 显示原因）。

## 4. 设计令牌与无障碍（`inputs/design-tokens.json`，22 色）

- 主色 `accent #4fd1c5`（青）/ `accentStrong #2bb8ac`，文字 `ink #eef3fb` / `ink2 #b4c2da` / `ink3 #90a2c0`，焦点环 `focus #7fe7dc`，播放头/标记 `head #ffd166`，RMS `#38bdf8`，错误 `danger #ff8f8f` on `dangerBg #3a1520`。
- 热力色带 `heat.stops` 6 锚点：`0 #0b1226 → 0.2 #14285e → 0.4 #3b3f9e → 0.6 #9c3f96 → 0.8 #f07a4b → 1 #ffe08a`，相邻锚点分段线性 RGB 插值，输出小写 `#rrggbb`；亮度随 v 单调不减。
- 26 组对比度：文字类 ≥ 4.5（主文字 ink/ink2/accentInk 全部 ≥ 6.5，最低一对 `ink3 on panel2 = 6.23`）；UI/焦点类 ≥ 3（焦点环对 panel/bg/panel2 为 12.32/13.44/11.04）。
- 触控：按钮 `min-height/min-width ≥ 44 px`；拖拽阈值 4 px；把手指针命中 8 px；`:hover:not(:disabled)` 变色 + `cursor:pointer`；`:focus-visible` `outline: 3px solid var(--focus); outline-offset: 2px`；`:disabled` `opacity:.42; cursor:not-allowed`；`.btn:disabled` 初始为「清除标记」（无标记）与「复位缩放」（已处全段）两枚。
- 语义：`<html lang="zh-CN">`、`h1`、每面板 `h2` + `aria-labelledby`、skip-link → `#waveform`、`#sr-status` `role="status" aria-live="polite"`、`#waveform` `role="img"` 且 `aria-label` 随选区与播放头更新（`波形视图：选区 a 至 b 秒，播放头 t 秒，峰值包络与 RMS 能量带`）、`#btn-loop` 用 `aria-pressed` 表达循环开关、`#btn-play` 用 `data-state` 与文案同步表达播放态。
- 响应式：`≤1080 px` 双列（频谱/声谱）改单列、HUD 三列；`≤700 px` HUD 两列（选区/光标跨两列）、按钮两枚一行且主按钮整行、所有内容在 390 px 宽内无横向溢出。

## 5. 与标书文案的差异（如实声明）

- 标书提到「Web Audio 用于解码与播放」：参考成品用自带 `parseWav`（`src/dsp/wav.ts`）直接解析 PCM 以保证数值确定，**Web Audio 仅用于播放**（`AudioContext.createBuffer` + `AudioBufferSourceNode`，循环用 `loopStart/loopEnd`）。
- 标书提到「chord/drum 合成音频 12 秒」已按 §1 完整实现；标书示例里的「2000 个采样点内流畅」在本实现中全程使用 529 200 个真实采样（800 列每列 661–662 样本逐样本求极值），远超该下限。
- 第四视图「频谱柱」与「声谱热力图」共用同一 64 带映射但 hop 不同（512 vs 2048），原因见 §2.4–2.5；金值分别给出 1032 帧矩阵的 6 个抽样行与 258×64 全矩阵。
