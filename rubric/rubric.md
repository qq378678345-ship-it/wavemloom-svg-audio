# 声纹织锦 WaveLoom · 验收 rubric（24 条是 / 否判定）

- **选题标识**：`WaveLoom-SVGAudio-v1` ｜ rubric 版本 `1.0` ｜ 共 **24 条**（视觉 6 · 功能 10 · 定量 8）
- **评分口径**：每条为「是 / 否」二值判定；全部 24 条预期为「是」。每条给出「判定内容 / 检查命令 / 证据文件」，评审可原样重跑。
- **判定原则**：命令退出码为 0 且输出与判定内容一致 → 「是」；任一处不等（数值超容差、元素缺失、断言失败）→ 「否」。

## 一键复现

```bash
cd reference
npm ci && npm run build && npm test && npm run test:e2e && npm run size && npm run startup
node tools/golden.mjs --verify
# 哈希校验在仓库根目录执行：
cd .. && sha256sum -c reference/evidence/SHA256SUMS
```

> 说明：`npm ci` 需在 `reference/` 下执行；`evidence/SHA256SUMS` 中的路径相对**仓库根目录**，因此校验哈希要回到仓库根。

## 视觉（6 条）

评分对象：四联 SVG 的结构、层次、可读性与主题令牌落地。

| 编号 | 判定内容（是 / 否） | 预期 | 检查命令 | 证据 |
|---|---|---|---|---|
| **V-01** | 四联视图齐备且全部为手写 SVG（无 canvas 图表、无图表库）：#waveform 1000×300（绘图区 x 56→988，y 18→252）、#overview 1000×96（x 14→986，y 10→78）、#spectrum 1000×300（x 56→986，y 18→252）、#spectrogram 1000×300（x 56→914，y 16→252），几何常量与 rules.md §3.1 一致 | 是 | `npx vitest run tests/contrast.test.ts -t "视图模块"; npx playwright test -g "01 首屏"` | `evidence/e2e.txt`、`evidence/unit.txt`、`evidence/screens/initial-desktop-1280.png` |
| **V-02** | 波形的峰值 + RMS 双编码同时可见且层次正确：wf-peak 为 800 列 min/max 闭合多边形（data-columns="800"、fill #2bb8ac / 描边 #4fd1c5），wf-rms 为同列 ±rms 的闭合带（fill #38bdf8，透明度 .36）且绘制在峰值之下；悬停虚线与琥珀色播放头位于最上层 | 是 | `npx playwright test -g "0[15] "; npx vitest run tests/contrast.test.ts -t "热力色带"` | `evidence/e2e.txt`、`evidence/screens/initial-desktop-1280.png`、`evidence/screens/playback-paused.png` |
| **V-03** | 声谱热力图网格完整无空隙：258 列 × 64 频带 = 16512 个 rect（每格一个），data-col 共 258 个不同值、data-band 为 0..63，data-v 为 4 位小数、fill 为小写 #rrggbb 且等于 colorFor(v)；band 0 画在最下方 | 是 | `npx playwright test -g "0[18] "; npx vitest run tests/color.test.ts` | `evidence/e2e.txt`、`evidence/unit.txt`、`evidence/screens/initial-desktop-1280.png` |
| **V-04** | 刻度与轴标正确可读：波形全段 0–12 s 按 1-2-5 规则取步长 2（标签 0/2/4/6/8/10/12 共 7 个，带「 s」后缀），缩放 3–9 s 后步长降为 1；频谱柱 64 根并带 9 个频率轴标（40…16k）；声谱右侧 8 个频率标（100 Hz…16 kHz，16 kHz 落最高带）与底部 0–12 s 时间标，全部位于各自 viewBox 内 | 是 | `npx playwright test -g "0[168] "; npx vitest run tests/timeline.test.ts` | `evidence/e2e.txt`、`evidence/unit.txt`、`evidence/screens/zoomed-3-9s.png` |
| **V-05** | 热力色带与令牌一致且亮度单调：colorFor 在 6 个锚点 0/0.2/0.4/0.6/0.8/1 精确返回 #0b1226/#14285e/#3b3f9e/#9c3f96/#f07a4b/#ffe08a，v=0.1 插值为 #101d42，越界与 NaN/±∞ 钳到端点或 0 号色；亮度随 v 单调不减；HEAT_STOPS 与 design-tokens.heat.stops 逐项相等；声谱格与频谱柱都经 colorFor 着色 | 是 | `npx vitest run tests/color.test.ts tests/contrast.test.ts` | `evidence/unit.txt`、`inputs/design-tokens.json` |
| **V-06** | 主题令牌与控件三态：22 个颜色令牌全部以字面量落入 styles.css（--bg…--btn-hover）；26 组对比度重算全部 ≥ 阈值（实测最低 6.23 为 ink3 on panel2，主文字 ink/ink2/accentInk 全部 ≥ 6.5，UI/焦点类 ≥ 7.34）；.btn 恒有 hover 背景/边框变色 + pointer、:focus-visible 为 3px solid #7fe7dc（计算色 rgb(127, 231, 220)、offset 2px）、:disabled 为 opacity .42 + cursor:not-allowed | 是 | `npx vitest run tests/contrast.test.ts; npx playwright test -g "11 可访问性"` | `evidence/unit.txt`、`evidence/e2e.txt`、`inputs/design-tokens.json` |

## 功能（10 条）

评分对象：数值管线、走带、缩放重采样、标记循环、键盘指针映射、可访问性与降级。

| 编号 | 判定内容（是 / 否） | 预期 | 检查命令 | 证据 |
|---|---|---|---|---|
| **F-01** | WAV 读取与归一化：parseWav 解析 RIFF/WAVE + fmt + data，得 44100 Hz / 16-bit / 单声道 / 529200 样本（12.000 s）；x[n] = int16[n]/32768（×32768 为整数，首 8 / 中 4 / 末 4 与金值误差 < 1e-9）；峰 < 1 未削波；对过短、非 RIFF、非 PCM、立体声、8-bit、缺块输入抛 WavError；data 后的附加块不影响样本数 | 是 | `npx vitest run tests/wav.test.ts` | `evidence/unit.txt`、`inputs/sample.wav` |
| **F-02** | 峰值包络不抽样丢峰：800 列逐列 min/max/rms 与金值误差 < 1e-9（列宽 661–662 样本）；合成窄峰（10000 样本 100 列，尖峰在 5000 与 5099）被第 50 列同时捕获为 max=0.9 / min=-0.7 而相邻列为 0；全局峰值所在列 max 等于全局 max；列 rms ≤ max(\|min\|,\|max\|) | 是 | `npx vitest run tests/waveform.test.ts` | `evidence/unit.txt`、`inputs/pcm-golden.json` |
| **F-03** | 帧 RMS 与完整帧计数：frameCount(529200, 2048, 512)=1030、(529200, 1024, 512)=1032、(529200, 1024, 2048)=258；rmsFrames 1030 帧与金值误差 < 1e-9；常量信号列 RMS=\|c\|、静音帧 RMS=0；列统计对非法 columns / 空区间抛错、越界钳制 | 是 | `npx vitest run tests/waveform.test.ts` | `evidence/unit.txt` |
| **F-04** | 手写 radix-2 FFT 正确：与朴素 DFT 逐点对拍 N=256 最大误差 < 1e-9、N=1024 < 1e-8；δ[0] 变换全 1；满幅整数 bin 正弦峰 \|X[k0]\|≈0.5、邻 bin≈0.25；对称 Hann 窗两端 0、轴对称、窗和 511.5；真实音频第 120 帧（offset 61440）513 点幅度谱与金值（朴素 DFT）误差 < 1e-6；非 2 的幂 / 不等长 / 越界抛错 | 是 | `npx vitest run tests/fft.test.ts` | `evidence/unit.txt` |
| **F-05** | 64 对数频带与 dB 归一化：边界 65 个 40→16000 Hz 比值恒定、bin 分配连续无缺口（带 0=[0,1]、带 63=[338,371]）；dbToV(−72)=0、(0)=1、(−36)=0.5、NaN/±∞→0；1 kHz 纯音最大能量落在覆盖 1 kHz 的带；幅度翻倍 v 增 6.02/72；live（hop 512）1032 帧矩阵对金值 6 个抽样行误差 < 1e-4；声谱（hop 2048）258×64 对金值误差 < 1e-4；liveFrameAt 边界（t=1.0→86，超界→1031） | 是 | `npx vitest run tests/bands.test.ts` | `evidence/unit.txt`、`inputs/pcm-golden.json` |
| **F-06** | 走带与音画同步：点播放后 data-state=playing、rafActive=true、0.8 s 内 time>0.3 且 HUD 时间/波形 data-time/播放头 x 同步推进；clock=ctx 时 \|time−(startOffset+ctxNow−startCtx)\|<50 ms，无音频设备时 clock=perf-fallback 且时间仍推进；暂停后 0.35 s 内 time 不变；播到 12.000 s 自动停止并回到「▶ 播放」、sr-status 播报「播放结束」；末尾再按空格从 0 重播 | 是 | `npx playwright test -g "0[34] "` | `evidence/e2e.txt`、`evidence/screens/playback-paused.png` |
| **F-07** | 缩放框选与重采样：总览条拖拽 3→9 s 后 zoom≈[3,9]（±0.07），刻度步长由 2 变 1 且刻度数 5–8；主波形 800 列与 Node 端对 [round(a·sr), round(b·sr)) 的独立重算逐位一致（< 1e-9）；ov-selection data-range 与 HUD 一致、两侧遮罩宽 >100、overview 带 is-zoomed、复位按钮启用；拖右把手向左 2 s 后右界 ≈ b−2（±0.15）左界不变；复位后 zoom=[0,12]、刻度回 0..12、包络恢复金值、遮罩宽 0、按钮禁用；单测另有「切片后统计 === 子区间统计」逐位相等 | 是 | `npx playwright test -g "06 框选"; npx vitest run tests/waveform.test.ts` | `evidence/e2e.txt`、`evidence/unit.txt`、`evidence/screens/zoomed-3-9s.png` |
| **F-08** | 标记与循环回绕：M 在播放头加标记（按时间排序、1 ms 内重复忽略且不消耗序号、id 递增），hud-markers / wf-markers 线 / ov-marker 点同步；L 切换循环（aria-pressed、文案、wf-loop 可见且 data-range 正确）；1.05 s 起播 0.45 s 内采样 6 次时间全部 ∈[1.0, 1.2) 且持续运动（回绕生效）；Delete 删除 ≤1 s 内最近标记（1.15 s 处删 1.2 而非 1.0）；清除后 ov-marker=0 且按钮禁用、loop=null；Transport 单测覆盖 advance 取模（跨多圈）、窗口边界 1.0 s、标记不足时不循环、末尾停表 | 是 | `npx playwright test -g "07 标记"; npx vitest run tests/transport.test.ts` | `evidence/e2e.txt`、`evidence/unit.txt`、`evidence/screens/markers-loop.png` |
| **F-09** | 键盘与指针映射完整：空格播停、→/← ±0.1 s、Shift ±1.0 s、Home/End 首尾、M/Delete/L；悬停 3.0 s 处 HUD 光标读数为「t s · min m max M · rms r」且 rms 等于金值第 199/200 列四舍五入值、wf-hover 可见，移出恢复「—」；单击波形按指针位置定位（6.0 s→time∈(5.92,6.08)）且 HUD 时间等于 formatTime(time)；总览条单击定位（1.15 s）；播放中 seek 从新时刻继续 | 是 | `npx playwright test -g "0[457] "` | `evidence/e2e.txt`、`evidence/unit.txt` |
| **F-10** | 可访问性与 reduced-motion 降级：lang=zh-CN、h1 含「声纹织锦 WaveLoom」、#sr-status 为 role=status aria-live=polite 并在加标记后播报「已添加标记 M1 于 0.100 秒」、#waveform aria-label 含播放头秒数、skip-link→#waveform；Tab 依次聚焦 skip-link（含 class）与 btn-play 并出现 solid 3px rgb(127, 231, 220)、offset 2px 焦点环；初始两枚禁用按钮 computed opacity 0.42 / cursor not-allowed；reduced-motion 上下文：reducedMotion=true、data-reduced-motion=1、transition-duration 全 0s、播放后 rafActive 恒 false 且 0.7 s 内时间 >0.3 | 是 | `npx playwright test -g "1[01] "` | `evidence/e2e.txt`、`evidence/unit.txt` |

## 定量（8 条）

评分对象：与独立金值的误差上限、体积与首屏预算、零外链、可复现性与响应式定量。

| 编号 | 判定内容（是 / 否） | 预期 | 检查命令 | 证据 |
|---|---|---|---|---|
| **Q-01** | 浏览器内计算与金值一致（包络/RMS）：getEnvelope() 800 列 min/max/rms 与 pcm-golden.envelope 最大误差 < 1e-9；getLiveBands 6 个抽样帧（0/120/300/600/900/1031）与金值 < 1e-4；首帧 64 根频谱柱 data-v 与金值 row0 < 1e-3、柱高 = max(2, v·234) 误差 < 0.05、柱底齐于 y=252 | 是 | `npx playwright test -g "02 数值对账"` | `evidence/e2e.txt`、`inputs/pcm-golden.json` |
| **Q-02** | FFT 数值精度：radix-2 对朴素 DFT N=1024 最大误差 < 1e-8；真实第 120 帧 513 点幅度谱对金值最大误差 < 1e-6 | 是 | `npx vitest run tests/fft.test.ts` | `evidence/unit.txt`、`inputs/pcm-golden.json` |
| **Q-03** | 频带矩阵全量对账：浏览器 getSpectrogram() 返回 258×64=16512 个值，对金值逐格最大误差 < 1e-4；独立工具 --verify 输出 20 项 MATCH（含 spectrogram.v(258x64)）且 SUMMARY 20/20 | 是 | `npx playwright test -g "02 数值对账"; node tools/golden.mjs --verify` | `evidence/e2e.txt`、`evidence/golden-verify.txt` |
| **Q-04** | 体积预算：npm run size 输出 PASS —— JS gzip ≤ 60 KB（实测 11,248 B ≈ 11.0 KB）、CSS gzip ≤ 16 KB（实测 2,359 B ≈ 2.3 KB）、HTML gzip 2,363 B ≈ 2.3 KB；运行时 dependencies 为空，devDependencies 仅 vite/typescript/vitest/@playwright/test/@types/node | 是 | `npm run size; npx vitest run tests/contrast.test.ts -t "零第三方依赖"` | `evidence/size.txt`、`evidence/unit.txt` |
| **Q-05** | 首屏预算：npm run startup 三次冷载，computeMs（包络 + 帧 RMS + 1032 帧 live FFT + 258 帧声谱 FFT）中位 ≤ 500 ms，bootMs（脚本启动→data-ready=1）中位 ≤ 1500 ms，且零 console / page error；页面一次渲染出 16512 格 + 64 柱 | 是 | `npm run startup` | `evidence/startup.txt` |
| **Q-06** | 零外链零报错：全部 e2e 用例运行期间，除同源 http://127.0.0.1:4177 与 data、blob 协议外无任何请求；console error / pageerror / requestfailed 收集列表均为空；index.html 不含外链 script/link，src 不 import 任何第三方库 | 是 | `npx playwright test; npx vitest run tests/contrast.test.ts -t "index.html\|main.ts\|零第三方依赖"` | `evidence/e2e.txt`、`evidence/unit.txt` |
| **Q-07** | 金值工具独立可复现：tools/golden.mjs 仅用 Node 标准库、不 import src、以 O(N²) 定义式 DFT 重算；`node tools/golden.mjs --verify` 退出码 0、全部项目 MATCH、实测耗时 < 10 s；其 wavSha256 与 inputs/sample.wav 及 public/sample.wav 字节一致（1058444 B） | 是 | `node tools/golden.mjs --verify; npx vitest run tests/golden.test.ts` | `evidence/golden-verify.txt`、`evidence/unit.txt` |
| **Q-08** | 响应式与无障碍定量：390×844 下 scrollWidth−clientWidth ≤ 0、grid2 为 1 列、HUD 2 列、5 个按钮高与宽均 ≥ 44 px 且 0 ≤ left、right ≤ 390、波形宽 330–390 px、触摸点按播放 0.9 s 后 time > 0.25；1280×900 桌面无横向溢出；26 组对比度实测最低 6.23 | 是 | `npx playwright test -g "01 "; npx playwright test -g "12 "; npx vitest run tests/contrast.test.ts` | `evidence/e2e.txt`、`evidence/unit.txt`、`evidence/screens/mobile-390.png` |

## 附：标书验收点 ⇄ rubric 对照

| 标书验收点 | rubric 条目 |
|---|---|
| 点 1：四件套完整（原始需求 / 输入素材 / 参考成品 / rubric） | V-01、V-02、V-03、V-05、F-01、Q-04、Q-07 |
| 点 2：需求↔源文件↔断言可追溯，干净环境可构建可测 | F-04、F-05、Q-01、Q-03、Q-06、Q-07 |
| 点 3：rubric 示例（视觉 / 功能 / 定量三档） | 全 24 条；示例：V-02（双编码）、V-03（网格）、F-07（缩放重采样）、F-08（循环回绕）、Q-01（金值逐列）、Q-02（FFT 对拍） |
| 点 4：权利与合规（原创合成、可追溯、覆盖训练与改写、无第三方素材/隐私） | V-05、Q-06、Q-07；`SOURCES.md`、`NOTICE`、`LICENSE` |
| 点 5：属指定场景与题型、不重复 | V-01…V-06（四联手写 SVG 音频波形）；`SOURCES.md` 检索与差异对照 |

## 附：人工 5 分钟复核路径（不开终端也能走）

1. 看 `evidence/screens/initial-desktop-1280.png`：四联视图同屏，波形 800 列、频谱 64 柱、声谱 258×64 格、刻度 0–12 s 步长 2。
2. 看 `zoomed-3-9s.png`：总览条选区 3.000–9.000 s、两侧遮罩、主波形刻度变 1 s 步长、HUD 选区读数同步。
3. 看 `markers-loop.png`：M1@1.000 s、M2@1.200 s、循环区高亮、标记线/点两处同步。
4. 看 `spectrum-frame120.png`：播放头 1.400 s → live 帧 120、频谱柱形状与声谱竖线位置一致。
5. 看 `mobile-390.png`：390 px 宽单列、按钮两枚一行、无横向溢出。
6. 打开 `evidence/unit.txt`、`evidence/e2e.txt`、`evidence/size.txt`、`evidence/startup.txt`、`evidence/golden-verify.txt` 核对数字。

