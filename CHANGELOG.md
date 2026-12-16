# 1.0.4

默认深色主题只用金色边框标出活跃任务，连线有独立的底线、流动光点和拖尾。总览分开显示项目数和运行会话数。点负责人可查看每条会话的标题与耗时。项目活动时点亮对应分组与连线，橙色角标同时保留待批提示。归属不明使用灰色点线。同步不完整时暂停连线动效。

The map separates projects from conversations and keeps structural links visible while assignment data is missing. Select an agent to see session names and elapsed time.

# 1.0.2

项目首页和市场配图改用中文界面，新增 Mac 桌面悬浮球的角标、悬停预览和展开面板对照图。

The project page now opens in Chinese with screenshots of the Mac orb and the Orca sidebar. The English guide remains available.

# 1.0.1

Beta Hub is the new display name in Orca and the Mac companion. Existing plugin IDs, settings and repository links are unchanged.

插件与 Mac 悬浮面板统一显示为 Beta Hub。沿用原有插件标识、设置和仓库地址。

# 1.0.0

First community release. Bilingual team map, per-thread work, review and completion views. An optional Mac orb can be compiled from the bundled Swift sources. The sidebar and companion coordinate visibility and tab selection.

# 0.9.8-beta.11

修复局部遮挡导致的可见性误判。面板、标题栏、内容和底栏分别检查，任一区域仍可见时允许接收页签指令。

A small overlap no longer hides the entire panel from the companion. Visibility is checked across several regions.

# 0.9.8-beta.10

在本机启用 Beta Orb 时，桌面插件通过自身存储发布可见状态。支持有时限的打开页签请求与回执，信号不包含任务或聊天内容。

When Beta Orb is enabled locally, the desktop plugin publishes sidebar visibility in its own store. Time-limited tab requests and receipts contain no task or chat data.

# 0.9.8-beta.9

组织图只列真实项目，按项目归并线程。移除项目序号与排序前缀。聊天会话保留在「在做」。

The map groups threads by project, without numbering or ordering prefixes. Bot chats remain in Work.

# 0.9.8-beta.8

在更多菜单和插件设置第一项说明快捷启动与面板按键。未添加全局快捷键。

Added quick launch and panel key instructions to More and the first plugin setting. No global shortcuts added.

# 0.9.8-beta.7

修复首帧和离线数据的 JSON 字段。状态灯和连线随当前任务变化，优先显示在跑的任务。

Valid JSON on first load and offline. Live status indicators and paths follow current work.

# 0.9.8-beta.6

面板支持跟随系统、简体中文、English。默认深黑电蓝，标题栏的更多菜单收纳语言、主题、反馈和线型。在做独立保留三段样式偏好。单行节点对截断标题和同名会话显示短编号。

The panel follows the host language or a saved choice of Simplified Chinese or English. The default theme uses electric blue on black. Open More for language, themes, feedback and paths. Work keeps its own display setting. Numbered labels distinguish identical or shortened names.

# 0.9.8-beta.5

保留单排组织架构。各排独立适宽，默认曜石黑配钛银冷白，另有四套主题。支持虚线、流光、电流和本机头像。四入口共用显示偏好，在做合并为负责人列表，刷新复查待批问题。升级保留原统筹和顺序。

Single-row hierarchy with per-tier fitting, five palettes, three line styles and local portraits. Visual, compact and text preferences apply to all four views. In-progress work is grouped by owner and pending decisions are checked on refresh. The saved lead and order are preserved.
