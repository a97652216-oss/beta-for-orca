# Beta · 组织与进程

免费开源的 Orca 桌面任务面板 · Free, open-source task panel for Orca Desktop.

[安装、使用与权限 · Installation, usage and permissions](INSTALL.md) · [MIT](LICENSE) · [Upstream and modifications](NOTICE.md)

解压后进入插件目录，先运行 `orca plugin inspect .`。Review the code and permissions before installation.

作者阿良Beta。基于 Regia 中文 0.9.8。见 LICENSE 与 NOTICE.md。解压后选择含 orca-plugin.json 的文件夹，需由本人检查并批准独立插件 local.regia-beta。

Orca 桌面状态栏或命令面板搜索 Beta。面板内 B 展开收起，F 放大还原，1–4 切换总览、在做、待批、已完。默认固定，改为自动后移出 0.8 秒收起。选择节点查看当前数据。点击「选择统筹」或「调整布局」，可指定任意负责人为统筹、左右排序或恢复自动。也可拖动负责人到统筹位或其他负责人位置。布局仅存本机。自动模式可沿用原队列的唯一负责人，或由唯一跨负责人派工来源推定。有歧义时请选择，离线时保留原 ID。层级固定同排，点选项目查看各线程详情。切换统筹不筛选待批。在做页的运行数量旁可选卡片、简洁、纯文字，独立记住选择。蓝线只取可核实的 Boss 或跨负责人派工，主题高亮线标识运行，灰线表示归属。缺失信息不估算进度。

待批列出仍需本人确认的 Needs you，已答、已失效和已延后问题不列入。未能识别的记录应在 Orca 中核对。点击「打开原对话」会重新核对并可能恢复已收起的标签，需自行在 Orca 答复。已完按有效完成时间排序，每位负责人最多读取最近变更的 30 条完成记录。图下原队列保留独立的旧版选择转交功能，选择接收机器人后才可转交消息，不能提交原生审批。

右键任务或从 ••• 进入反馈。核对后可请求系统邮件撰写或保存带 MIME 附件的 .eml。收件人为 a97652216@gmail.com。图片原样进草稿，发送前检查截图和元数据。文字走 mailto，图文通过 macOS 系统邮件分享服务尝试撰写，其他系统可另存草稿。请检查实际附件，部分客户端需转发或重新附加。没有直投服务或送达回执。

插件以 trusted-worker 运行，需 workspace:read、agent:read、storage:own、settings:own、workspace:write、notifications:show。继承 Regia 的本地 CLI、工作区状态、机器人头像和可选状态文件读取。工作区写能力用于定位。带图撰写在明确点击后通过 osascript 调用系统服务，图片经标准输入传入，不联网代发。配对服务器默认关闭。

右上角 ••• 可切换语言（跟随系统、简体中文、English）、主题、连线和反馈。默认深黑电蓝，另可选曜石黑配钛银冷白、深空蓝科技、石墨灰简约、极简白和原紫色。各层自动适宽，项目层只显示有项目来源的工作，聊天会话在「在做」查看。点击节点查看全部任务，调整布局可设置本机 Boss 头像。显示、主题、连线、统筹及排序分别保存在插件本机存储。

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
