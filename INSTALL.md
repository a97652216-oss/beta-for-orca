# 安装与使用 · Install and use

在 Orca 应用内打开 Beta Hub · Mac ⌘⌥⇧B / Windows Ctrl+Alt+Shift+B。此组合键不在操作系统全局注册。宿主或自定义按键占用时，请使用状态栏或命令面板。

Open Beta Hub inside Orca with ⌘⌥⇧B on Mac or Ctrl+Alt+Shift+B on Windows. If another binding takes priority, use the status bar or command palette.

## 简体中文

采用 MIT 许可证。作者阿良Beta。基于 [cryptosecco 的 Regia](https://github.com/cryptosecco/orca-regia-plugin) 和中文 0.9.8 分支。插件 ID 为 `a97652216-oss.regia-beta`，可以与 Regia 并存。建议使用 Orca 桌面 1.4.311 或兼容版本，开启插件支持并确认 CLI 可用。需要工作区和机器人自身的任务记录，无需另建账号或安装依赖。

1. 下载并解压 ZIP，或克隆到新的目录。进入包含 `orca-plugin.json` 的插件根目录。按下方命令先查看能力和校验结果。
2. 确认信任代码后再运行安装命令。它会提示 `approval_required` 并给出本机的完整确认命令。请核对插件、版本、来源与权限，确认同意后按宿主原样提示重跑。文件或来源变化后须重新检查。
3. 点击 Orca 桌面状态栏 Beta Hub，或在命令面板查找 Beta Hub。也可在右侧栏选择 Beta Hub。
4. 在 ••• 的「设置与快捷键」中查看说明。仅在面板内、非输入和非弹窗状态下，按 B 展开或收起，F 放大或还原，1 到 4 依次切换总览、在做、待批、已完。输入文字时不触发。点击「固定」切到自动收起，再点恢复。右键任务或点「反馈」，核对草稿后再交给邮件应用。
5. 在总览用「选择统筹」或「调整布局」点选统筹，或拖放负责人到统筹位。下方可左右排序、恢复自动。原队列设置仅过滤原队列。
6. 待批中的原对话按钮可能恢复已收起的标签。答复、授权仍由本人在原会话处理。卸载或禁用请使用 Orca 插件设置里的 Beta Hub 项。

## English

Licensed under MIT. Maintained by 阿良Beta, derived from [Regia by cryptosecco](https://github.com/cryptosecco/orca-regia-plugin) through the Chinese 0.9.8 branch. The plugin ID is `a97652216-oss.regia-beta` and it can coexist with Regia. Use Orca Desktop with plugin support and its CLI. The validation environment used 1.4.311. There is no separate account or dependency installation. The panel follows Orca or the system by default. Open ••• → Language to choose Simplified Chinese or English.

1. Extract the archive or clone into a fresh folder. In the folder containing `orca-plugin.json`, run the checks below and review the source.
2. When you trust the code, run the install command. On `approval_required`, review the publisher, capabilities, version and files. Follow Orca's exact fingerprint command only if you consent. Repeat the review for changed files or sources.
3. Select Beta Hub in the Orca status bar, command palette or right sidebar.
4. See ••• → Settings & shortcuts. Within the panel and outside inputs and dialogs, B toggles visibility and F toggles zoom. Keys 1–4 select Map, Work, Review and Done. Pinning is on by default. Switch to auto to collapse on pointer exit. Click a node for source, owner, action and elapsed time. Blue indicates verified direct dispatch, the theme accent a running chain and grey a relationship. Use Set lead or Layout to promote or reorder owners by button, keyboard or drag and drop. The layout stays in local plugin storage. Restore automatic order to follow a unique queue holder or cross-owner dispatcher. Neither layout nor queue settings filter the four views. Unknown sources stay unknown.
5. Needs you filters for explicit questions. Opening the original conversation may restore a hidden tab. Answer in Orca. Completed requires a valid closure time and samples up to 30 recently changed completed items per owner. Disable or remove Beta Hub through Orca plugin settings.

## 检查 · Checks

```sh
orca plugin inspect .
orca plugin validate .
orca plugin check .
orca plugin test .
```

测试运行本地代码。先读代码再测试。Tests run outside a sandbox. Review the code first.

## 目录安装 · Folder installation

```sh
orca plugin install .
```

## 权限与反馈 · Permissions and feedback

`trusted-worker` 在宿主账户下运行 Node 代码，权限清单不能限制其全部系统访问。它能读取工作区、代理、机器人头像和可选状态文件，使用自身设置和存储，定位工作区与会话。原队列可在配置后向选中机器人转交选项。通知权限继承自上游。默认未启用配对服务器。未声明新的宿主权限。

A trusted worker runs Node code with your OS account's access. Its six host grants cover workspace and agent reads, private storage and settings, workspace navigation and notifications. It uses local Orca CLI queries, bot portraits and optional status files. The legacy queue can relay choices to a bot you select. Paired servers default to off.

Right-click a task or choose Report from •••. Review the recipient, text and images before handing off. The only feedback destination is a97652216@gmail.com. Text uses mailto. On macOS the worker can request a compose window via osascript and NSSharingService. Export .eml with MIME attachments when unavailable. Inspect screenshots and metadata for sensitive data. Send manually in your mail client. No automatic sending or delivery confirmation.

## 1.0.0

层级视图按 Boss、统筹、负责人、项目排列。每层固定一排。每层按可用宽度选卡片尺寸。底部按项目归并线程，省略项目前缀。选择项目可查看全部相关线程，聊天会话保留在「在做」。节点文字单行显示，过长时省略。点击卡片读取完整姓名与关联任务，原队列的筛选不会改变看板成员。按「调整布局」可用 Tab 和 Enter 指定统筹与排序。

Hierarchy view keeps one row per level. Each tier fits the available width independently. Project cards group threads by repository and omit ordering prefixes. Bot conversations stay in Work. Select any card for details. Use Tab and Enter in the layout dialog to select a lead and reorder members.

右上角 ••• 可选「语言」→ 跟随系统、简体中文或 English。仅在「在做」的运行数量旁选择卡片、简洁、纯文字，本机记住偏好。「在做」先列正在运行的负责人和子任务，可展开角色与线程。待批按同一问题事件复查，只有打开对话不会消除记录。读取不完整时请回 Orca 确认。

在 ••• 选择「虚线」「流光」「电流」改变连线表现。系统减少动画或插件关闭动画时显示静态连线。点「调整布局」选取 PNG、JPEG、WebP（最多 12 MB），自动取正中方形，保存在本插件本机存储。重置恢复当前版本的默认图。

In Work, the three icons next to Running select cards, compact rows or text. Other views stay unchanged. Running owners and active child tasks come first. Expand an owner to inspect role and additional threads. Navigate to the original conversation to handle decisions. Opening a conversation alone never clears it. Check Orca when reads are incomplete.

Open ••• to pick dashed, flowing or electric paths. Reduced motion disables animation. Use the layout dialog to set a local Boss portrait from a PNG, JPEG or WebP file up to 12 MB. The plugin stores a square center crop. Reset restores the bundled default.

主题入口与显示偏好相互独立。默认深黑电蓝，另可选曜石黑配钛银冷白、深空蓝科技、石墨灰简约、极简白和原紫色。关闭后重新打开仍使用上次选择。

The Theme button changes the palette independently of the display mode. Electric blue on black is the default. Titanium, deep blue, graphite, light and purple are also available. Both preferences are stored locally.

### macOS · Beta Orb

桌面悬浮球可选，仅支持 Apple 芯片 Mac 和 macOS 14 或更新版本。首次打开看板可选择「稍后」，以后从 ••• → 桌面悬浮球重新检查。点击「安装悬浮球」才会用本机 Apple 开发工具编译随附的 Swift 源码，目标为 `~/Applications/Beta Orb.app`，不覆盖现有应用。安装与打开分开确认，安装后点击「打开悬浮球」才会启动。关闭 Beta Hub 侧栏后悬浮球才会显示。

The optional desktop orb requires Apple silicon and macOS 14 or newer. Choose Not now to dismiss the first-run prompt. Revisit ••• → Desktop orb at any time. Install orb uses local Apple developer tools to compile the bundled Swift source into `~/Applications/Beta Orb.app` without replacing an existing app. Open orb is a separate action. Close the Beta Hub sidebar to see the running orb.


启用本机悬浮球时，插件以约 1.2 秒间隔在专属存储更新侧栏可见性和当前页。心跳中断 3.5 秒后失效。打开请求仅接受 12 秒内的四个页签之一，切换成功并可见后才记录回执。未启用悬浮球时不会周期写盘。插件声明的能力未增加。

With the local companion enabled, the plugin renews visibility and tab state about every 1.2 seconds. The lease expires after 3.5 seconds. A request can select one of four tabs within 12 seconds. Only a visible selection is acknowledged. No periodic storage writes occur without the local marker. The manifest capabilities are unchanged.
