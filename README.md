# Beta Hub

**谁在做什么，一眼看清；需要拍板时，再打扰你。** 专为 Orca Desktop 打造的开源团队驾驶舱与全能动态审稿台。

[安装与权限](INSTALL.md) · [Orca 社区目录](https://orca.dev/plugins/a97652216-oss/beta-for-orca) · [⭐ GitHub 点个 Star 支持一下](https://github.com/a97652216-oss/beta-for-orca) · [English](#english) · [MIT](LICENSE)

## 为什么用 Beta Hub？（图文并茂 · 核心亮点 v1.1.7）

### 1. 默认不打扰 · 3 秒看懂产品线总览
![Beta Hub v1.1.7 极简总览与默认免审界面：4 Tab 顶栏、左上角动态版本号、零焦虑安心空态、产品线大白话卡片](images/v117-overview-panel.png)

### 2. 大屏动态审稿台（横竖智能分屏 + 框选批注 + AI 预审 + 通过/打回）
![Beta Hub v1.1.7 大屏动态审稿台：横屏自动上下分屏铺满、side-by-side 拼接图自动切分滑块闪烁、#1 局部框选裁剪批注、AI 预审栏与通过/跳过/打回底栏](images/v117-review-studio.png)

1. **大屏动态审稿台（全类型成果一站式审核）**：
   - **UI 截图、成对对比图、左右拼接图（`side-by-side*.png`）、视频（`.mp4/.mov/.webm`）与音频**统一进入大屏审稿台；
   - **智能横竖分屏**：横屏素材自动「上下分屏」铺满宽度，竖屏素材自动「左右并排」，工具栏支持 `自动 / 上下 / 左右` 一键切换；
   - **拼接图真对比**：`side-by-side` 单图在并排/滑块/闪烁三种模式下自动按中线（支持 `30%–70%` 微调）对半切分，滑块拖动与原位闪烁直接可用；
   - **视频流式播放与截帧**：基于 `HTTP Range 206` 流式拖动不爆内存，支持 A/B 双视频同步播放/暂停、倍速、`±1/30s` 微步与截取当前精确时间码静帧。
2. **所有内容都可批注 + 人工「通过 / 打回」审核闭环**：
   - **局部框选裁剪批注 `[C]`**：在任意截图或视频静帧上直接拖拽框选问题区域，自动换算原图像素坐标并裁剪 PNG 存盘，生成编号叠框与缩略图条；
   - **人工审批不闪烁**：点击 **`通过 [T]` / `跳过 [S]` / `打回 [R]`** 或在批注框直接回车，立即保存并移出「待审」，勾选 `Auto-next` 丝滑切到下一条；支持整组/多选批量审批与 **`⌘Z` 整批撤销**；
   - **一键汇总返修包**：勾选待改条目即可生成带裁剪图路径、时间码、坐标与意见的 `FEEDBACK.md`，一键复制或直接派发给团队 Agent/开发者。
3. **默认免审零焦虑 + 任务完成自动清标**：
   - 普通图片、视频与全部音频默认静默收进「素材库」，**绝不自动弹出上百条待审红点**；
   - 仅显式标记 `NEEDS_BOSS_REVIEW`、命中自定义「审核规则」、手动「加入待批」或真实 `Needs you` 问题才会进入「待批」；对应任务完成后自动清空残留待审标记并归档。
4. **3 秒看懂产品线总览 + AI 预审协同 + 验收标准导出**：
   - 彻底清除 `来源未知 / 派工待同步` 机器黑话，按核心产品线（知核 / 造物 / 探求 / 映照 / Beta Hub）大白话卡片展示，空闲与历史默认折叠；
   - 自动读取同目录 `ai-prereview.json / READY_FOR_ORCA.json` 显示「AI 预审结论 + 命中标准」（无预审时不占位）；
   - 返修包弹窗支持一键聚合并导出 **验收标准（`MD / JSON`）**，按视觉模板/音频配音/尺寸排版/交互反馈/数据同步自动归类，直接喂给 QA 与开发 Agent。
5. **Mac 桌面悬浮球 + 7 套高对比主题 + 纯本机隐私安全**：
   - 默认提供 Orca 原生黑曜等 7 套主题（WCAG AA+ 对比度），左上角动态显示当前版本号；
   - **内置「反馈与功能建议（发邮箱）」入口**（右上角 `•••` 与大屏顶栏均有），打开系统邮件核对后手动发送，零静默外传；全部扫描、裁剪与状态数据均留在本机。

![Beta Hub 中文界面。组织图显示统筹、三位负责人及各自的项目，左下是桌面悬浮球。](images/cover.jpg)

## Mac 桌面悬浮球

![桌面悬浮球的三个状态。蓝色角标显示运行中的进程数，橙色角标显示待批数。悬停预览两条摘要，点击展开组织图。](images/desktop.jpg)

- **看一眼**　蓝色数字是运行中的进程数，包含会话。橙色数字是待批事项数。
- **悬停**　看两条项目摘要和运行时长。**单击**展开完整面板，新设置默认显示 1 秒（已有自定义值保留，范围 1–60 秒；悬停触发仍为 0.32 秒）。**长按**可以一直查看，松手收起。
- **右击球体**　设置 1–60 秒的显示时长，也能选择移开收起、仅长按或点击常驻。
- **打开 Orca**　从悬浮面板回到对应页签。默认在 Beta Hub 侧栏显示时隐藏悬浮球，关掉侧栏后恢复。

悬浮球是可选组件，适用于 Apple 芯片 Mac，需 macOS 14 或更高版本及含 Swift 的 Apple 开发工具。在「更多 → 桌面悬浮球」选择安装后，插件会在本机编译[随附源码](companion)。安装完成后再决定是否打开。跳过也能使用全部侧栏功能。

## Orca 侧栏

![Beta Hub 的中文侧栏。从左到右分别为总览、在做、待批。](images/sidebar.png)

| 入口 | 可以看到什么 |
| --- | --- |
| 总览 | 统筹、负责人和项目之间的关系。同一项目的多条线程归在一起。点负责人看会话名称和耗时。项目运行时点亮所属分组与路径。分组只表示项目所在的层级，具体派工看详情。同步不全时保留静态线。 |
| 在做 | 正在工作的负责人排在前面，项目和线程分别计时。可切换卡片、简洁或纯文字。 |
| 待批 | 集中查看仍需回答的问题。有来源时可打开原对话，按事项号在 Orca 中答复。 |
| 已完 | 近期完成的事项。工作线程结束但尚待验收的事项不会计入已完。 |

图中使用示例数据。封面和悬浮球图取自 Mac 组件，侧栏图取自 Orca 插件。不同状态并排展示，方便对照。

## 安装与打开

在 Orca 桌面版的「设置 → 插件」搜索 **Beta Hub**，核对发布者 **a97652216-oss**。如果目录尚未显示最新版，选择「添加插件 → 从 Git URL」，粘贴下方地址。

```text
https://github.com/a97652216-oss/beta-for-orca#v1.0.5
```

安装前请查看[代码与权限说明](INSTALL.md)。插件会以你的系统账户权限运行 Node.js 代码，读取工作区和代理状态、调用本机 Orca 命令并保存偏好。

点击底部状态栏的 **Beta Hub** 打开。在「调整布局」中可指定统筹和排序，拖动只影响显示。右上角「更多」可以切换语言、主题和连线样式。

| 快捷键 | 作用 |
| --- | --- |
| Mac `⌘⌥⇧B` · Windows `Ctrl+Alt+Shift+B` | 在 Orca 内打开 Beta Hub |
| `1–4` | 在面板内切换四个入口 |
| `B` · `F` | 收起或展开 · 放大或还原 |

## English

**Beta Hub** is an open-source community plugin for Orca Desktop. See who is working on each project, track elapsed time per thread, review unanswered questions and check recently completed items. Select a person to see live chat titles and elapsed time. A running project lights its workspace group without assigning the task to that person. A dotted link means assignment is pending. The interface supports English and Simplified Chinese. The illustrations above show sample data.

Search for **Beta Hub** in Settings → Plugins or [install from Git](INSTALL.md). Verify the publisher **a97652216-oss**. The plugin runs a trusted Node.js worker with your account’s access. Review its code and permissions before enabling it.

```sh
orca plugin install a97652216-oss/beta-for-orca@v1.1.7
```

### Highlights (v1.1.7)
- **Full-screen dynamic media review studio**: inspect UI screenshots, paired comparisons, stitched `side-by-side` PNGs, videos (`.mp4/.mov/.webm` streamed via `HTTP Range 206`) and audio in one place. Landscape pairs auto-stack top/bottom to fill width, portrait pairs stay side-by-side (`Auto / Stack / Side`).
- **Annotate anything + human Approve / Reject workflow**: draw pinpoint crop boxes (`[C]`) on any image or captured video frame (with exact timecode, pixel coordinates, and saved PNG crops), mark **Approve (`[T]`) / Skip (`[S]`) / Reject (`[R]`)** with smooth `Auto-next` and zero flicker, batch-act with `⌘Z` undo, and export or dispatch a complete `FEEDBACK.md` bundle.
- **Opt-in zero-anxiety review + auto-clear on completion**: scanned media rests quietly in the Library; only explicit `NEEDS_BOSS_REVIEW`, opted-in rules, manually promoted items, or real `Needs you` decisions enter Pending. Completed tasks automatically clear stale review badges.
- **Product-line overview in 3 seconds**: human-readable product cards instead of raw workspace jargon, with idle/history folded by default.
- **AI pre-review & acceptance criteria export**: inline AI/QA pre-review hints plus one-click clustered acceptance standards export (`MD / JSON`).
- **Mac desktop floating orb, 7 themes, email feedback & local-first privacy**: includes the native Orca obsidian theme (AA+ contrast), dynamic manifest version badge, in-app email suggestion modal, and zero cloud uploads.

If Beta Hub helps your workflow, consider giving it a ⭐ on [GitHub (a97652216-oss/beta-for-orca)](https://github.com/a97652216-oss/beta-for-orca).

Click **Beta Hub** in the status bar. Choose a lead in **Layout**. Switch views with **1–4**. **More → Desktop orb** offers an optional companion for Apple silicon Macs running macOS 14 or later with Apple developer tools and Swift. It builds locally from the included source. Hover to preview projects, click to expand or hold to peek. The orb hides while the Beta Hub sidebar is visible.

## 反馈与致谢 · Feedback and credits

「更多 → 反馈」可以准备附带截图的邮件草稿。请先遮盖敏感信息，再自行发送。也可以[在 GitHub 提交问题](https://github.com/a97652216-oss/beta-for-orca/issues)。

Use **More → Feedback** to prepare a draft. Review the recipient, text and images before sending it in your mail app.

Maintained by 阿良Beta. Derived from [Regia by cryptosecco](https://github.com/cryptosecco/orca-regia-plugin). Independent community project. [Credits and license notices](NOTICE.md).

## Technical reference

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
