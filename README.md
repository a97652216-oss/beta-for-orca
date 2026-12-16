# Beta Hub

**See who’s working on what, how long it’s been running, and which decisions need you.** Beta Hub is an open-source community plugin for Orca Desktop. English and 简体中文 are included.

[Install and permissions](INSTALL.md) · [中文介绍](#中文介绍) · [MIT license](LICENSE) · [Credits](NOTICE.md)

![Team map in the optional Mac companion, rendered with sample projects](images/cover.jpg)

## Get started

In Orca Desktop, open **Settings → Plugins** and search for **Beta Hub**. Choose **a97652216-oss.regia-beta**. If the directory is still indexing the release, install from the [GitHub repository](https://github.com/a97652216-oss/beta-for-orca) or use the Orca CLI.

```sh
orca plugin install a97652216-oss/beta-for-orca@v1.0.1
```

Review the source and permissions before approving. Beta Hub runs a trusted Node.js worker with your user account’s access. It reads workspace and agent status, runs local Orca CLI commands, stores preferences, can open workspaces, and can show notifications. [Full access and feedback details](INSTALL.md).

Click **Beta Hub** in the status bar. The shortcut inside Orca is **⌘⌥⇧B** on macOS or **Ctrl+Alt+Shift+B** on Windows. Select a lead under **Layout**. Dragging people changes the view without reassigning their work.

## One panel, four questions

| View | What you can do |
| --- | --- |
| Map | See the team hierarchy and active projects. Multiple workers on one project share a project card. Chats stay in Work. |
| Work | See active people first, then inspect project names and elapsed time per thread. Switch between cards, compact rows and text. |
| Review | Find open questions, then return to the original conversation when available. Opening a chat can restore a tab. Reply in Orca using the item number. |
| Done | Check recent completed items. A finished worker alone does not count as a completed item. |

Six themes, three line styles and a reduced-motion setting help you keep the panel readable at different widths. In the panel, press **1–4** to switch views, **B** to collapse and **F** to zoom.

## Optional Mac desktop orb

![Overview and Work in Beta Orb with fictional data](images/desktop.jpg)

On Apple silicon running macOS 14 or later, you can install Beta Orb from **More → Desktop orb**. It requires Apple developer tools with Swift. The plugin compiles the [included Swift sources](companion) locally after you choose Install. Opening it is a separate choice. Skip it to keep using the entire sidebar. The companion is optional and currently Mac-only.

Hover to preview tasks, hold to peek or click for a timed panel. Right-click the orb to choose 1–60 seconds, close on pointer exit or keep it open. When the Beta Hub sidebar is visible, the desktop orb steps aside. Click **Open Orca** to request the same view. The menu bar β lets you show, hide or quit the companion.

## 中文介绍

用 **Beta Hub** 在 Orca 侧栏查看项目分工、任务耗时和需要你决定的问题。支持中英文。

在 Orca 的「设置 → 插件」搜索 Beta Hub，核对发布者为 **a97652216-oss**。也可使用上方命令安装。请先查看[权限与使用说明](INSTALL.md)。插件会以你的系统账户运行本机代码。

- **总览** 看谁在统筹、谁在执行。项目按仓库归并，普通对话留在「在做」。
- **在做** 优先显示正在工作的负责人，每个项目单独计时。卡片、简洁和纯文字可以切换。
- **待批** 集中查看尚未回答的问题。有来源时可以打开原对话，再按事项号答复。
- **已完** 列出最近完成的事项。工作线程结束后，仍待验收的事项不会被计入已完。

右上角「更多」可选择主题、语言和连线。点击底部 **Beta Hub** 打开。Mac 可按 **⌘⌥⇧B**，Windows 可按 **Ctrl+Alt+Shift+B**。

**桌面悬浮球可选。** Apple 芯片 Mac 需要 macOS 14 或以上版本，并安装含 Swift 的 Apple 开发工具。首次可选「稍后」，也可在「更多 → 桌面悬浮球」安装。安装后再决定是否打开。右键球体设置显示时长，默认显示 3 秒。打开 Beta Hub 侧栏时，悬浮球会自动隐藏。

## Feedback and credits

Use **More → Feedback** to review text and screenshots before handing a draft to your mail app. Remove sensitive information first. Sending is up to you. You can also [report an issue on GitHub](https://github.com/a97652216-oss/beta-for-orca/issues).

Maintained by 阿良Beta. Derived from [Regia by cryptosecco](https://github.com/cryptosecco/orca-regia-plugin). Independent community project. The images show the optional Mac companion with example data.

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
