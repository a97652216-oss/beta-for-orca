# 1.2.9

- 总览、在做和详情展示 Bot 与 Worker 的任务名、时长和当前限额、报错、阻塞。运行中 15 分钟无更新时保留运行状态并提醒核对。
- 图片按窗口适配，可用双击、快捷键和 Ctrl/⌘ + 滚轮缩放。列表按需加载缩略图，审稿区使用原图。切换素材时释放旧图，闪烁对比复用已加载的图片。
- 单处批注、单份素材和勾选项可分别复制或导出 Markdown。空选不可导出，更新后的素材隔离旧批注，并发保存避免互相覆盖。
- 面板隐藏时暂停审稿轮询，同目录并发扫描合并。修正窄栏放大布局、Windows 路径与视频尾段读取。版本小字独立读取插件清单，权限不变。

# 1.2.8

- `•••` 菜单新增「检查更新」按钮（零后台轮询、零静默强更）：手动点击后查询 GitHub Release 最新版本并展示更新日志。
- 发现新版时提供「一键更新」（调用官方 `orca plugin update`）、「复制命令」与「查看 Release」兜底；涉及新权限或本地目录安装时自动提示用户确认。

# 1.2.7

- 修复 Windows 端自定义头像（`upload:`）全部回退默认像素图标的跨平台路径 bug：`leggiPfp()` 比较 `realpath` 时统一归一化 `/` 与 `\`（及 Windows 盘符大小写），不再因分隔符差异误判拦截。
- 支持更多常见 Bot 头像格式与文件名：新增 `.webp`、`.jpeg` 及 `avatar.jpg / jpeg / webp / svg` 读取与前端渲染校验（保留魔数校验），单图上限由 `1 MB` 放宽至 `4 MB`。
- 放宽 `~/.orca/bots/` 目录名正则 `NOME_CASA`（仍拦截 `..`、`/`、`\` 与控制字符），支持中文或含空格的机器人目录读取自定义头像。
- macOS 预设形象 `mascotteOrca()` 补齐 `process.resourcesPath` 与 `~/Applications/Orca.app` 搜索路径，避免非默认安装目录读取失败。

# 1.0.8

- P0 配置迁移受控隔离补齐：`auto / status / import` 三个迁移通道统一收进 `isMigrationDisabled` 与 `isIsolatedTestMode` 隔离守卫，禁用或隔离模式下全通道零文件系统访问、绝不回退真实 `storage.json`。
- Boss 头像破图修复：`panel/edizione.js` 改用内联 SVG Data URI，并在 `panel/organization.js` / `panel/regia.js` / `panel/beta.css` 补齐 `onerror` 文字徽章（`B`）降级，杜绝任何相对路径 404 破图。
- 260px 顶栏标题完整展示与悬浮球去重：`#toggle` 禁止收缩截断（保完整「Beta Hub」），悬浮球引导大卡 `#orb-guide` 展开时自动隐藏顶栏 `#orb-pill` 胶囊，避免窄栏按钮重复。
- 单测环境解耦：迁移单测显式注入独立 `env` 与 `allowedRoots`，不再依赖宿主 `HOME` 或全局环境变量，稳定全绿通过。
- 同步 `companion/Info.plist` 版本 `1.0.8`（build `12`）与 `src/orbInstaller.ts` 8 文件 SHA-256 校验清单。

# 1.0.7

- 组织图严格固定 3 行（Boss → 统筹 → 全部其余 Bot 单排动态等比缩放），严禁在窄侧栏折成多排。
- 项目区域收敛为默认折叠的紧凑「项目摘要」入口（展示项目数与运行/待命状态胶囊，点击展开按负责人分组的细项），首屏聚焦 3 行组织图与运行态。
- 顶栏新增显性桌面悬浮球状态与安装/启动胶囊按钮（`#orb-pill`），实时探测并展示安装、启动或诊断状态。
- Mac 悬浮球 `BetaOrb` 团队图中所有 Bot 节点支持点击精准跳转到 Orca 中该 Bot 对应的活跃会话或唯一主聊天（复用 `orca bot chats open --bot --focus` 协议，绝不退回工作区跳转），并同步更新 8 文件 SHA-256 校验摘要。
- P0 配置迁移安全加固：`panel/regia.js` 与 `src/storageMigration.ts` 先判 `MIGRATION_MARKER`、已有配置与禁用开关再解析/探测旧路径，已迁移或禁用时零访问旧 `storage.json`；新增受控宿主环境变量 `BETA_HUB_DISABLE_AUTO_MIGRATION` 与受限合成路径 `BETA_HUB_LEGACY_STORAGE_PATH`（路径非法或越界时不回退真实旧配置）。

# 1.0.6

修复桌面悬浮球随附源码 SHA-256 校验与本机/广场双路径解析，保留完整校验并展示可诊断错误原因。首次切换到公开版标识时支持只读安全迁移同机 `local.regia-beta` 配置（不覆盖已有设置），并在「调整看板」提供手动导入入口。未手动固定统筹时默认选择 Orca Bot 列表第一项；组织图改为 Boss / 统筹 / 其他负责人三行响应式网格分布，彻底消除窄侧栏下卡片挤成空圆圈的问题。新增全量项目目录读取，真实展示 Orca 已有项目并区分「暂无关联项目」与「读取失败」。补齐 260px / 320px / 480px 窄侧栏安全内边距与胶囊排布，消除左侧裁切。

Updated bundled companion SHA-256 verification and dual-path resolution with structured diagnostics. Added safe read-only migration from same-machine `local.regia-beta` storage without overwriting existing settings. Unset coordinator now defaults to the first Bot in Orca's Bot list, with a responsive 3-row grid for owners that prevents narrow-sidebar collapse. Added full project catalog reading distinguishing empty links from read failures, and fixed narrow-sidebar left-edge clipping across 260px / 320px / 480px.

# 1.0.5

展开后显示时长的新默认值为1秒，保留已有1–60秒设置，悬停触发仍为0.32秒。项目卡仅计运行中的线程，0不显示计数。Bot在做卡片区分主对话和具体会话，通过Bot与会话ID精确定位；未知、歧义或打开失败不回退普通工作区。沿用现有预览页码回执协议。

New installations use a one-second display duration; existing choices remain unchanged. Project counts include only working threads. Local Bot cards distinguish the main chat from named sessions and revalidate exact targets before opening, without a workspace fallback.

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
