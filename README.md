# Beta Hub

**谁在做什么，一眼看清。** 在 Orca 里查看项目分工、每条任务的耗时，以及哪些问题等你决定。

[安装与权限](INSTALL.md) · [Orca 社区目录](https://orca.dev/plugins/a97652216-oss/beta-for-orca) · [English](#english) · [MIT](LICENSE)

![Beta Hub 中文界面。组织图显示统筹、三位负责人及各自的项目，左下是桌面悬浮球。](images/cover.jpg)

## Mac 桌面悬浮球

![桌面悬浮球的三个状态。蓝色角标显示运行中的进程数，橙色角标显示待批数。悬停预览两条摘要，点击展开组织图。](images/desktop.jpg)

- **看一眼**　蓝色数字是运行中的进程数，包含会话。橙色数字是待批事项数。
- **悬停**　看两条项目摘要和运行时长。**单击**展开完整面板，默认显示 3 秒。**长按**可以一直查看，松手收起。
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
https://github.com/a97652216-oss/beta-for-orca#v1.0.4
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
orca plugin install a97652216-oss/beta-for-orca@v1.0.4
```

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
