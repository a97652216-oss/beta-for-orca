# Beta Hub

**Orca Desktop 的开源团队指挥台与全能动态审稿台。**

在一个面板里把三件事做到极致：**谁在做什么一眼看清、需要拍板时再打扰你、所有图/视频/音频成果都能大屏批注并一键返修。**

[安装与更新](#安装与更新) · [权限与隐私](INSTALL.md) · [Orca 社区目录](https://orca.dev/plugins/a97652216-oss/beta-for-orca) · [⭐ GitHub 点个 Star](https://github.com/a97652216-oss/beta-for-orca) · [English](#english) · [MIT](LICENSE)

![Beta Hub 概览：左侧组织图与桌面悬浮球，右侧团队分工与运行时长](images/cover.jpg)

---

## v1.2.9 使用要点

- **查任务**　在「总览」点机器人，展开会话和 Worker 明细。卡片显示任务名和运行时长，限额、阻塞与报错优先提示。运行中连续 15 分钟没有更新会出现提醒，仍按运行中统计。缺少开始时间时显示「时长未知」。左上角小字从 `orca-plugin.json` 读取，打开时无需等素材扫描结束。
- **看原图**　在「待批 → 素材库」打开大屏。双击可在并排或滑块视图放大和还原，按住 `⌘` 或 `Ctrl` 滚轮缩放，普通滚轮浏览细节。框选批注按原图像素记录，拼接图按切分后的对应一侧记录。
- **交批注**　点单个框选旁的「复制」或「导出」，只取该处批注、坐标、文件路径及可用的时间码。右上角「复制给 Agent」与「导出本条」包含当前素材的整图意见和局部批注。复制和本地导出均不发消息，剪贴板受限时提供可选中的原文。
- **交多条**　在「返修包」中勾选待改素材，预览、复制和保存共用同一范围。取消全部勾选后禁止导出。导出前请核对本地路径和接收人。原有的单条「打回」及批注框回车会尝试自动回传给调度 Bot。

## 这个软件是干什么的？

当你同时在 Orca 里让多个 AI Agent 和 Bot 并行开发产品、剪辑视频、做设计验收时，很容易遇到三个问题：

1. **不知道谁在忙什么** —— 窗口太多，看不清哪个产品线在推进、哪个卡住了、每条任务跑了多久；
2. **审稿太零散、太焦虑** —— 几十上百张过程图和音频涌过来，分不清哪些真要自己拍板，写完修改意见还得反复截图标注、手动贴给开发者；
3. **跨窗口切换打断思路** —— 每次想看一眼进度都要切回 Orca 找标签页。

**Beta Hub** 把它们收进一个轻量侧栏 + 一个大屏审稿台 + 一个可选的 Mac 桌面悬浮球，**全部数据留在本机，零云端上传。**

---

## 完整功能一览

打开 Beta Hub，顶栏只有 **4 个清晰入口**（左上角会以小字动态显示当前版本号）：

| 入口 | 解决什么问题 |
| --- | --- |
| **总览** | 一眼看清「Boss → 统筹 → 各负责人 → 产品线」全局分工。按核心产品线展示 3 行大白话卡片（状态、用途、正在做什么），空闲与历史默认折叠。 |
| **待批** | 统一收口需要你拍板的事项与成果。**默认免审不打扰**（普通过程图、视频与音频静默收进「素材库」），只把真实 `Needs you` 决策与显式送审项放到这里。 |
| **在做** | 正在工作的负责人置顶显示，项目与线程分别计时，支持切换卡片、简洁、纯文字三种视图并一键直达原对话。 |
| **已完** | 集中展示近期完成事项。**对应任务一旦完成，残留待审标记自动清空**，并把自动归档 / 免审记录折叠保存在底部，随时可回查或重新加入待批。 |

### 一、产品线总览 & 默认免审（不焦虑）

![Beta Hub 极简总览与默认免审界面：4 Tab 顶栏、动态版本号、零焦虑安心空态与产品线卡片](images/v117-overview-panel.png)

- **3 秒看懂全局**：没有晦涩的底层状态词，打开就能知道每条产品线是谁负责、此刻在干什么、有没有等你拍板的东西。
- **默认不打扰**：扫描到的普通图片、视频和音频不会弹出上百条红点；只有真实 `Needs you` 问题、文件/清单显式标记 `NEEDS_BOSS_REVIEW`、命中你设置的「审核规则」，或你在素材库手动点「加入待批」，才会进入待批队列。
- **完成即清标**：任务已经做完但你忘了点审核？系统会自动清空待审标记并静默归档，不再挂红点提醒你。

### 二、大屏动态审稿台（批注 · 对比 · 人工审核闭环）

![Beta Hub 大屏动态审稿台：横屏自动上下分屏、拼接图切分滑块闪烁、局部框选裁剪批注、AI 预审与通过/打回底栏](images/v117-review-studio.png)

- **全类型成果一站式审核**：统一支持 **UI 截图、成对前后对比图、左右拼接图（`side-by-side*.png`）、视频（`.mp4/.mov/.webm`）与音频（`.wav/.mp3/.m4a`）**。
- **横竖屏智能分屏**：横屏图片/视频自动改为 **上下分屏** 铺满宽度，竖屏自动保持 **左右并排**；工具栏支持 `自动 / 上下 / 左右` 手动切换。
- **真滑块与原位闪烁**：不管是成对图还是拼在一张里的 `side-by-side` 图，都支持 **并排 `[1]` / 滑块 `[2]` / 闪烁 `[3]`** 对比（拼接图支持 `30%–70%` 中线微调）。
- **视频流式对比与截帧**：基于本机 `HTTP Range 206` 流式拖动不爆内存，支持 A/B 双视频同步播放/暂停、倍速、`±1/30s` 微步，以及截取当前精确时间码静帧后框选批注。
- **所有内容都可框选批注 `[C]`**：直接在截图或视频帧上拖拽框选问题区域，自动换算原图像素坐标并裁剪 PNG 存盘，生成 `#1 / #2…` 叠框与缩略图条。
- **人工「通过 / 跳过 / 打回」丝滑流转**：点击 **`通过 [T]` / `跳过 [S]` / `打回 [R]`** 或批注回车即刻保存并自动切到下一条（`Auto-next`，不闪烁不跳焦点）；支持整组/多选批量操作与 **`⌘Z` 整批撤销**。
- **一键返修包 & 验收标准导出**：勾选待改条目即可生成带裁剪图路径、时间码、像素坐标与批注的 `FEEDBACK.md`，一键复制或派发给团队 Agent/开发者；也能将历史打回意见一键聚类导出为 **验收标准（`MD / JSON`）**，直接喂给 QA 与开发 Agent。
- **AI 预审协同栏**：同目录存在 `ai-prereview.json / AI_REVIEW.json / READY_FOR_ORCA.json` 时，自动显示「AI 预审结论 + 命中标准」，方便你结合 AI 建议做最终拍板；没有预审时不占空间。

### 三、Mac 桌面悬浮球（可选）

![桌面悬浮球的三个状态：角标计数、悬停摘要与点击展开组织图](images/desktop.jpg)

- **不用切窗口**：蓝色数字是运行中的进程数，橙色数字是待批数。
- **悬停预览 · 单击展开 · 长按常看**：悬停看两条项目摘要，单击展开完整组织图，右击球体可自定义显示时长与收起方式，也能一键回到对应 Orca 页签。
- **完全可选**：适用于 Apple 芯片 Mac（macOS 14+ 及含 Swift 的开发工具）。在右上角 **`••• → 桌面悬浮球`** 按引导在本机编译[随附源码](companion)；不安装也能使用全部侧栏与审稿台功能。

### 四、更多贴心细节

- **7 套高对比主题**：默认内置 **Orca 原生黑曜** 主题（WCAG AA+ 对比度），可在 `••• → 主题` 随时切换，支持简体中文 / English。
- **反馈与功能建议直发邮箱**：侧栏 `•••` 菜单与大屏顶栏均有「反馈 / 建议」入口，打开系统邮件核对后手动发送，零静默外传。
- **纯本机隐私安全**：所有文件扫描、缩略图缓存、裁剪 PNG 与审批记录均保存在本机，不上传任何第三方服务器。

---

## 快捷键

| 快捷键 | 作用 |
| --- | --- |
| Mac `⌘⌥⇧B` · Windows `Ctrl+Alt+Shift+B` | 在 Orca 内打开 Beta Hub |
| `1–4` | 在面板内切换 `总览 / 待批 / 在做 / 已完` |
| `B` · `F` | 收起/展开面板 · 放大/还原 |
| `T` / `S` / `R` | 审稿台内：通过 / 跳过 / 打回 |
| `C` | 审稿台内：框选批注 / 视频截帧框选 |
| `+` / `-` / `0` | 图片放大、缩小、适应窗口，范围为适应尺寸的 50% 至 600% |
| `⌘Z` / `Ctrl+Z` | 撤销上次审批或整批操作 |

---

## 安装与更新

在 Orca 桌面版「设置 → 插件」搜索 **Beta Hub**（核对发布者 **`a97652216-oss`**），或直接使用命令行从 GitHub 安装最新版：

```sh
orca plugin install a97652216-oss/beta-for-orca@v1.2.9
```

**已安装用户如何更新**：

```sh
orca plugin update a97652216-oss.regia-beta
```

从 GitHub 标签安装的用户可随时通过 `orca plugin update` 拉取最新 `vX.Y.Z` 版本；权限未变化时保留原授权，无需重新确认。安装前请阅读[权限与隐私说明](INSTALL.md)。

---

## English

**Beta Hub** is an open-source team cockpit and full-screen dynamic media review studio for **Orca Desktop**.

When multiple AI agents and bots work in parallel across repos, UI designs and videos, Beta Hub brings everything into one calm, local-first workspace:

1. **Overview in 3 seconds**: see the hierarchy (Owner → Coordinator → Leads → Product Lines) with plain-language cards showing who owns what and what is running right now. Idle and historical workspaces stay folded by default.
2. **Opt-in zero-anxiety Pending queue**: scanned images, videos and audio rest quietly in the Library instead of flooding you with red badges. Only real `Needs you` decisions, explicit `NEEDS_BOSS_REVIEW` items, your custom review rules, or manually promoted items enter Pending. Completed tasks automatically clear stale review badges.
3. **Full-screen dynamic review studio**: review UI screenshots, paired comparisons, stitched `side-by-side` PNGs, videos (`.mp4/.mov/.webm` streamed via `HTTP Range 206`), and audio in one place. Landscape pairs auto-stack top/bottom to fill width; portrait pairs stay side-by-side (`Auto / Stack / Side`). Stitched PNGs split automatically for live **Slider (`[2]`)** and **Flip (`[3]`)** comparisons.
4. **Annotate anything & Approve / Reject workflow**: draw pinpoint crop boxes (`[C]`) on images or captured video frames (with exact timecode, pixel coordinates and saved PNG crops), mark **Approve (`[T]`) / Skip (`[S]`) / Reject (`[R]`)** with smooth `Auto-next` and zero flicker, batch-act with `⌘Z` undo, export or dispatch `FEEDBACK.md`, and cluster historical feedback into **acceptance criteria (`MD / JSON`)**.
5. **AI pre-review hints**: automatically reads optional sibling `ai-prereview.json / AI_REVIEW.json / READY_FOR_ORCA.json` files to display inline pre-review verdicts alongside your final decision.
6. **Optional Mac floating orb, 7 themes & local-first privacy**: includes the Apple-silicon Mac companion orb (compiled locally from source), 7 high-contrast themes (default native Orca obsidian), English & Simplified Chinese UI, a dynamic manifest version badge, and an in-app email feedback composer. Everything stays on your machine.

**New in v1.2.9** — Open a Bot to inspect running tasks, elapsed time and reported limits or errors. A 15-minute silence is a reminder to check progress. Zoom the original image with Ctrl/Cmd + wheel or `+` / `-`, and press `0` to fit. Copy or export a single crop, the current item or checked items. Local export and copy do not dispatch messages. The existing single-item Reject action attempts to notify the coordinator.

### Install & Update

```sh
# Install latest release
orca plugin install a97652216-oss/beta-for-orca@v1.2.9

# Update an existing GitHub install
orca plugin update a97652216-oss.regia-beta
```

Review permissions and security notes in [INSTALL.md](INSTALL.md). If Beta Hub helps your workflow, consider giving it a ⭐ on [GitHub (a97652216-oss/beta-for-orca)](https://github.com/a97652216-oss/beta-for-orca).

---

## ☕ 支持一下 / Support

Beta Hub 完全开源、免费使用。如果它刚好帮你省下了一点时间，点个 ⭐ Star，或者把它分享给同样在用 Orca 的朋友，就已经是对我很大的鼓励了。

如果你正好有余力，也想顺手请我喝杯咖啡，支持后续的维护和更新，下面留了两个随缘的入口——完全看你心意，不必有任何负担。

<table>
  <tr>
    <td align="center"><a href="https://ifdian.net/a/a97652216"><img src="images/afdian-qr.png" width="210" alt="爱发电 · 请我喝杯咖啡"></a><br>国内 · <a href="https://ifdian.net/a/a97652216">爱发电</a></td>
    <td align="center"><a href="https://payhip.com/b/wGrLu"><img src="images/payhip-qr.png" width="210" alt="Payhip · Buy Me a Coffee"></a><br>Overseas · <a href="https://payhip.com/b/wGrLu">Payhip</a></td>
  </tr>
</table>

Beta Hub is free and open source. If it happened to save you a bit of time, a ⭐ star or sharing it with a fellow Orca user already means a lot. And if you ever feel like buying me a coffee to support ongoing maintenance, the two links above are there whenever you like — entirely optional, no pressure at all.

---

### The optional state file

下列兼容字段及测试数据沿用上游 Regia 格式。

#### What the file holds

While the file is fresh, the rooms and the agents of the Office are the ones it lists, with the states it gives: write every agent you want to see there, not only the ones you have numbers for. When it stops, they come from the Orca CLI again.

The names are Italian, like the rest of the code, and the states are the words below, exactly as written. Every field is optional unless it says otherwise; a missing or `null` one stays empty in the panel. It is not a standard and may change: the code that reads it is `normaMotore` in `src/norma.ts`.

| Field | Meaning |
|---|---|
| `aggiornato` | **required**: when the file was written, as an ISO time or in milliseconds. Rewrite the file at least once a minute, even when nothing changed. Write it to another name and rename it, so that it is never read half-written |
| `progetti` | the rooms of the Office: a list of `{ "nome", "schede", "agenti" }`. `schede` is a list of tab names (or of `{ "nome" }`) |
| `incroci` | the overlaps: a list of `{ "tipo", "percorso", "agenti" }`, with the names of the agents that touch that path |

Each agent in `agenti`:

| Field | Meaning |
|---|---|
| `nome` | its name |
| `stato` | `al lavoro` (working), `aspetta te` (waiting on you), `errore` (error), `finito` (done), `fermo` (idle, the default) |
| `contesto` | **for the context window**: the tokens in the context now, a number above zero |
| `finestra` | **for the context window**: how many tokens the model's window holds, a number above zero |
| `terminaleOrca` | the Orca terminal handle (`term_…`, as `orca terminal list` prints it): it ties the agent to its terminal, so that a click goes there |
| `cartella` | its working folder, as a full path. A session whose folder is in `~/.orca/bots/<bot>` is that bot |
| `tipo` | `interattiva` or `in background` for a Claude Code session; `agente <name>` for another CLI (`agente codex`) |
| `modello`, `sforzo` | the model; the effort: `low`, `medium`, `high`, `xhigh`, `max` |
| `dettaglio`, `domanda` | what it is doing, in a line; what it is asking you |
| `fermoDaSecondi` | for how many seconds it has been in this state |
| `cacheScadeTraSecondi` | in how many seconds its prompt cache expires; negative: it expired that long ago |
| `subAgentiAttivi`, `subAgentiConclusi` | a list with one entry per sub-agent at work (only its length is used); how many have finished |
| `tocca` | the files it touches: paths, or `{ "percorso" }` |
| `ruolo` | a word shown next to its kind |

An example, with everything invented:

```json
{
  "aggiornato": "2026-06-10T12:00:00Z",
  "progetti": [
    {
      "nome": "orbit-api",
      "schede": ["rate-limits"],
      "agenti": [
        {
          "nome": "Rate limits: middleware and tests",
          "stato": "al lavoro",
          "dettaglio": "Running the test suite",
          "tipo": "interattiva",
          "terminaleOrca": "term_demo_rate",
          "cartella": "/home/demo/code/orbit-api-rate-limits",
          "modello": "opus-5-5",
          "sforzo": "high",
          "contesto": 656000,
          "finestra": 1000000,
          "fermoDaSecondi": 540
        }
      ]
    }
  ],
  "incroci": []
}
```

That agent shows 66%, in amber.
