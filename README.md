# TIDAL LEDGER · 潮汐暗档

**PlayCanvas 3D 潜行潜入 · 专家题 · 竞标阶段垂直切片**

**在线试玩（无需安装）：** <https://laisy25.github.io/clawhunt-16622-tidal-ledger/>

在虚构的北堤七号档案室，避开三名夜班守卫，复制三枚航运账目芯片，再从东北侧 EXFIL 撤离。一次完整警报即任务失败；蹲伏、噪声、掩体、诱饵和巡逻窗口构成潜行路线。

> 这个仓库是订单竞标阶段的技术切片，不是已经完成的「游戏开发题包」。它先证明一条履约路线能跑通：PlayCanvas 真渲染 + 无头规则核心 + 可复现通关 + 真实浏览器验收。完整的原始需求、起始工程、逐条验收、Agent 试玩 rubric 与来源/授权文件，需在中标后补入本仓库；本仓库不冒充它们已经完成。

![标题画面](docs/screenshots/01-title.png)
![游戏画面](docs/screenshots/02-gameplay.png)
![胜利结算：浏览器固定步进回放 13.28 秒，S 级](docs/screenshots/04-result.png)

## 本轮已经验证

环境（本机实测）：Windows 11（10.0.26300）、Node.js v24.14.0、npm 11.9.0、PlayCanvas 2.25.0、Vite 8.4.6、Google Chrome 159.0.8154.113（无头）。

| 检查 | 命令 | 结果 |
| --- | --- | --- |
| 无头规则回归 | `npm test` | **11 / 11 通过**。覆盖可达性与出生点、移动归一化/碰撞、蹲伏减速与减可见度、视锥/遮挡/近身察觉、警觉累积与衰减、诱饵引开、按住交互、全芯片门控、暂停/重开、双跑字节一致，以及整关零警报 S 级通关回放 |
| 参考通关 | 测试内回放 `tests/walkthrough.json` | **13.28 秒通关，3/3 芯片，0 次警报，0 个诱饵消耗，S 级**。这是状态感知路线生成器找到的可行性回放，不是独立盲测成绩 |
| 生产构建 | `npm run build` | 成功；约 2.13 MB JS（gzip 约 548 KB），包含 PlayCanvas 运行时 |
| 真浏览器验收 | `npm run test:e2e` | **PASS**。Chromium 无头加载 `dist`，用真实键盘事件完成开始、`W` 北移、`Shift+W` 蹲伏、`R` 投放诱饵、`P` 暂停/恢复；确认 HUD、暂停界面、时钟冻结；另以 `?test=1` 固定步进回放 67 个宏观动作，在浏览器中抵达胜利结算界面；零外网请求、零 console/page error、零 HTTP 错误 |
| 证据 | `evidence/`、`docs/screenshots/` | 原始命令输出、Chromium 的 JSON 报告和 1280×800 截图；截图由同一个测试自动生成 |

## 立即运行

要求 Node.js ≥ 20.19；目标浏览器为支持 WebGL2 的桌面 Chrome/Edge。运行时不访问外网、不需要账号或 API key。

```bash
npm ci
npm run dev          # http://127.0.0.1:5173
# 或
npm run build
npm run preview      # http://127.0.0.1:43173
# 测试（需要本机 Chrome/Edge）
npm run verify       # 11 个规则测试 → 生产构建 → 无头浏览器验收
```

`test:e2e` 依次寻找 `CHROME_PATH`、Windows 常见 Chrome/Edge 路径、Linux/macOS 常见路径，最后使用 `playwright-core` 记录的 Chromium；也可以通过 `CHROME_PATH=/path/to/chrome` 显式指定。playwright-core 不下载浏览器，测试无需联网。

`?test=1` 会停用实时帧循环，并安装 `window.__TIDAL__.test.advance(input, ticks)` 与 `.replay(actions, ticksPerAction)`，让预设动作按固定 60 Hz 驱动同一个浏览器内规则核心。正常游玩地址不带此参数；该入口不被游戏运行时网络调用，也不影响真实键鼠测试。

## 操作

| 按键 | 行为 |
| --- | --- |
| `W` `A` `S` `D` / 方向键 | 移动；斜向输入归一化，沿墙滑动 |
| `Shift` | 蹲伏：更慢（3.15→1.55 m/s）、更难被看见（视距×0.72、警觉速率×0.6）、脚步声半径更小（3.1→0.85 m） |
| `E` | 在芯片 1.05 m 内按住 1.2 秒复制；移动或松开即重置 |
| `R` | 朝当前面向掷出诱饵；落地时产生 6.0 m 声源，牵引 5.5 秒调查；最多 2 枚 |
| `P` | 暂停/恢复（计时和守卫状态冻结） |
| `Enter` | 开始；结束后重新开始 |

## 已验证的规则边界

- **目标**：复制 3 枚芯片，然后进入东北侧 EXFIL 0.78 m 内；提前到撤离点不会通关。
- **守卫**：3 名，70° 视锥、8.0 m 视距；视锥与视线均被所有墙、货架、箱子截断。近身 1.15 m 内可从背后察觉。
- **警觉**：在视锥内按距离与姿态累积，离开视线后以 0.55/s 衰减；达到 100% 立即任务失败。守卫在警觉 >20% 时停下并盯住最后目击点，丢失视线后前往该点调查。
- **噪声**：脚步声和诱饵是独立的听觉事件；声音按距离衰减，不穿墙衰减（规则明确如此，见 `docs/RULES.md`）。守卫会走到声源并左右扫视。
- **确定性**：规则以固定 60 Hz 步进；没有运行时随机数；同一输入序列产生逐字节相同的快照。
- **退出条件**：3 枚芯片全部复制且到达 EXFIL；S ≤ 40 秒、A ≤ 75 秒、其余 B。

## 结构与边界

```text
src/core/level.js     关卡、掩体、巡逻路线（纯数据）
src/core/game.js      60 Hz 规则、视锥、噪声、寻路、任务状态（不依赖 PlayCanvas）
src/render/scene.js   PlayCanvas 2.25.0 场景、相机、光照、程序化材质、遮挡后的视锥扇面
src/main.js           键盘、HUD、叠加层、固定步进帧循环、只读诊断入口与 ?test=1 验收驱动
tests/core.test.mjs   11 个规则与整关通关测试
tests/e2e.test.mjs    真实浏览器验收（Playwright 协议输入）
tests/walkthrough.json 生成器找到的零警报通关宏观动作（0.2 s/步）
tools/search-playthrough.mjs 离线状态感知路线生成器（平衡/可解性用，非浏览器 AI 试玩）
docs/RULES.md         面向验收的规则口径
docs/screenshots/     本轮真实运行截图
evidence/             测试日志与机器可读报告
```

**本轮尚未包含、中标后补齐的部分**：正式《原始需求》题面、删除/保留逻辑的 `starter/` 起始工程、按客户五条验收标准建立的逐条对照表、独立 Agent 试玩方案与 0–100 rubric、盲测试玩记录、设计改版记录和完整开发轨迹、最终打包与逐文件来源清单。

**本轮未验证的部分**：独立人类或独立 Agent 的盲测试玩、更长时间窗口下的平衡、触屏/移动端、Firefox/Safari、离线包安装之外的系统矩阵。本仓库不把这些写成已完成事实。

## 来源、许可与合规

- 规则代码、关卡数据、程序化几何/材质、Canvas 贴图、HUD、测试与文档均为本项目从零创作；没有使用客户素材、真实档案、真实航运数据、品牌、字体文件、图片、模型或音频采样。
- 场景与世界观为虚构（北堤七号档案室）；不包含真实生产数据、有效凭证、个人隐私或第三方受限内容。
- 项目原创内容以 **MIT** 发布，并明确允许用于 AI 模型训练、评测、改写加工与再分发；详见 [`LICENSE`](LICENSE) 与 [`SOURCES.md`](SOURCES.md)。
- 运行时包含 **PlayCanvas 2.25.0**（MIT，版权归 PlayCanvas Ltd.），许可证全文见 [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md)。Vite 与 playwright-core 仅用于构建/测试，不进入运行时的游戏逻辑。
- 构建产物不包含任何远程脚本、遥测、网络 API 调用或需要登录的服务。
