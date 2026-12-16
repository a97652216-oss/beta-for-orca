// 面板的文案表：人们会在面板上读到的每一句话、标签、提示和状态词都在这里，简体中文。
// 视图（viste.js）和胶水层（regia.js）的全部文案都取自这张表。
// 要加语言，提供一份键相同的对象（字符串，或文案含变量时返回字符串的函数），在导入 `T` 的地方选用。
// 复数对是 `[单数, 复数]`，用法 `plurale(n, ...T.n.agent)`；中文没有复数，两处填同一句。
import { EDIZIONE } from './edizione.js'

// 悬浮框用这个前缀标出「点击会发生什么」的那一行（regia.js 给它加样式）。
const CLICK = '点击：'

const TESTI = {
  click: CLICK,
  openInOrca: '在 Orca 中打开',
  who: '谁把工作交给谁',
  howToRead: '怎么读这张图',

  // 有单数和复数形式的名词；中文两处相同。
  n: {
    agent: ['个代理', '个代理'],
    agentIs: ['个代理', '个代理'],
    taskIs: ['个任务', '个任务'],
    moreAgent: ['个代理', '个代理'],
    moreWorker: ['个工作线程', '个工作线程'],
    overlap: ['处冲突', '处冲突'],
    handoff: ['次交接', '次交接'],
    message: ['条消息', '条消息'],
    messageToday: ['条今日消息', '条今日消息'],
    openItem: ['个待办项', '个待办项'],
    idleTab: ['个空闲标签页', '个空闲标签页'],
    tab: ['个标签页', '个标签页'],
    subAgent: ['个子代理', '个子代理'],
    otherBot: ['个机器人', '个机器人'],
    worker: ['个工作线程', '个工作线程'],
    room: ['个房间', '个房间'],
    subAgentWorking: ['个子代理在运行', '个子代理在运行'],
    automationOff: ['个自动化任务已关闭', '个自动化任务已关闭'],
    providerAgent: (nome) => [`${nome} 代理`, `${nome} 代理`]
  },

  // 时间。
  tempo: {
    unit: { s: ' 秒', min: ' 分钟', h: ' 小时', d: ' 天' },
    ago: (d) => `${d}前`,
    in: (d) => `${d}后`,
    late: '已超时',
    forDur: (d) => `（${d}）`,
    months: ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月'],
    everyDayAt: (hm) => `每天 ${hm}`,
    onDemand: '按需'
  },

  // 状态词（视图保留意大利语的键；这里是可读的中文）。
  stato: {
    working: '运行中',
    waitingOnYou: '等待你处理',
    forYou: '待你处理',
    done: '完成',
    error: '出错',
    idle: '空闲',
    planned: '计划中',
    inProgress: '进行中',
    closed: '已关闭',
    blocked: '已阻塞',
    snoozed: '已延后',
    paused: '已暂停',
    listening: '待命中',
    workersBusy: '工作线程忙碌',
    comingSoon: '即将支持',
    failed: '失败',
    failing: '检查失败',
    open: '待处理'
  },

  // 页头：一切正常时静默；只有某个数据源出问题才显示一行。
  fonti: {
    // 在「配对的服务器」菜单里选中但没有响应的服务器。
    serverSilent: (server) => `服务器 ${server} 没有响应，目前显示的是最后一次读到的数据`,
    botsCliStale: (ago) => `机器人：CLI 没有响应，数据来自 ${ago}`,
    botsCliDown: '机器人：Orca CLI 没有响应',
    botsPartial: (ago, secondi) => `机器人：上一次完整列表读取于 ${ago}。Orca 的机器人列表还会查询配对的服务器，这次 ${secondi} 秒内未回复`,
    botsCliOnlyState: '机器人：CLI 没有响应，只显示状态文件里的数据',
    notUpdating: (ago) => `没有更新：数据最后来自 ${ago}`
  },

  // 可选的状态文件曾被要求读取，但已停止更新。没有设置状态文件的人永远看不到这些。
  fermo: {
    title: '状态文件已停止更新',
    since: (dur, hm) => `已停止 ${dur} · 最后数据 ${hm}`,
    noData: '无法读取',
    lastWithCli: '子代理、上下文和缓存显示的是上次数据，标为“未更新”。状态来自 Orca CLI，没有冲突。',
    lastOnly: '办公室里的一切都是上次数据，标为“未更新”。没有冲突。',
    without: {
      cli: '状态来自 Orca CLI：缺少模型、思考强度、上下文、缓存和子代理。没有冲突。',
      api: '状态来自 Orca：没有上下文、子代理或冲突。',
      motore: '没有上下文或冲突。',
      niente: '没有代理数据：没有上下文、子代理或冲突。'
    },
    restart: '请重启写入插件“状态文件”设置中那个文件的程序，或清空该设置。',
    notUpdated: '未更新',
    notUpdatedSince: (hm) => `自 ${hm} 起未更新`,
    lastValue: '状态文件已停止：这是它最后携带的值',
    wasWorking: '未更新：状态文件停止时它正在运行',
    subsThen: (x) => `${x}（状态文件停止时）`,
    avatar: (stato, hm) => `状态文件已停止：${stato ? '状态、' : ''}上下文和子代理自 ${hm} 起未更新`
  },

  // 每个视图上方的计分板，以及底部的那一行。
  tabellone: {
    clearFilter: '（点击清除筛选）',
    ofWorking: (n, di) => `${di}，${n} 个在运行`,
    working: '代理运行中',
    waiting: '等待中',
    errors: '出错',
    areWaiting: (x) => `${x}等待你处理`,
    inError: (x) => `${x}出错`,
    other: '其他',
    openChat: '打开它的聊天',
    openTerminal: '打开它的终端',
    noDetail: '没有详情',
    clearOffice: '清除办公室筛选 ✕',
    showInOffice: '在办公室中查看 ›',
    moreInOffice: (n) => `办公室中还有 ${n} 个`
  },
  piede: {
    toDecide: (n) => `${n} 个待决定`,
    today: (n) => `${n} 个今天`,
    nothing: '没有需要决定的',
    goTo: (laCoda) => `前往${laCoda}`,
    working: (n) => `${n} 个运行中`
  },
  schede: { overview: '总览', queue: '队列', flows: '流转', office: '办公室', overlaps: '冲突' },

  // 代理的统计（模型、思考强度、上下文、缓存、子代理）。
  stat: {
    noData: '没有数据：不编造',
    missing: '— 缺失',
    model: '模型',
    effort: '思考强度',
    context: '上下文',
    cache: '缓存',
    subAgents: '子代理',
    agent: '代理',
    session: '会话',
    of: (w) => `/ ${w}`,
    contextUsed: (usati, finestra) => `已用上下文：${usati} / ${finestra} 个词元`,
    expiresIn: '过期还有',
    cold: '已过期',
    missingList: (lista) => `缺失：${lista}`
  },

  // 悬浮框里的行（以 CLICK 开头的行说明点击会发生什么）。
  hover: {
    itsTerminal: CLICK + '在 Orca 中打开它的终端',
    itsCard: CLICK + '它的卡片',
    workerTerminal: CLICK + '工作线程的终端（在 Orca 中）',
    queueView: CLICK + '队列视图',
    officeView: CLICK + '办公室视图',
    officeViewWaiting: CLICK + '办公室视图，定位到等待你处理的人',
    botChat: (nome, chat) => `${CLICK}${nome}的${chat ? '聊天（在 Orca 中）' : '卡片'}`,
    toYou: (nome) => `${nome} → 你`,
    tasksWaitingAnswer: (x) => `${x}等待你的答复`,
    inQueueOverall: (n) => `队列中共 ${n} 个`,
    youTo: (lead) => `你 → ${lead}`,
    nothingWaitingQueue: '队列里没有等待你处理的',
    nothingWaitingItsQueue: '它的队列里没有等待你处理的',
    notOrcaBot: '不是 Orca 的机器人',
    officeToYou: '办公室 → 你',
    agentsWaitingTerminals: (x) => `${x}在终端里等你`,
    youToOffice: '你 → 办公室',
    agentsWorking: (x, n) => `${x}，${n} 个在运行`,
    noOneWaitingTerminals: '终端里没有人在等你',
    leadOffice: (lead) => `${lead} ⇢ 办公室`,
    leadWatches: (lead) => `${lead} 照看着终端里的代理`,
    tasksWaitingIn: (x, dove) => `${x}在${dove}等你处理`,
    nothingWaitingIn: (dove) => `${dove}里没有等待你处理的`,
    noAgentWaitingTerminals: '终端里没有代理在等你',
    queueNode: '队列 · 每个机器人的待办项',
    orchestrator: (nome) => `${nome} · 协调者`,
    queueLine: (a, n) => `队列：${a} 个等你处理，${n} 个待办`,
    handoffs: (x, inCorso) => `${x}${inCorso ? `，${inCorso} 个进行中` : ''}`,
    todayWithWorkers: (x) => `${x}今天和工作线程一起`,
    tasksWaiting: (x) => `${x}等待你处理`,
    checkSetting: '检查“持有队列的机器人”设置',
    officeNode: '办公室 · 终端里的代理',
    comingSoonNotBot: '即将支持：还不是 Orca 机器人',
    openInQueue: (x) => `队列中有 ${x} 个`,
    today: (x) => `${x}今天`,
    active15: '最近 15 分钟活跃',
    todayWithLead: (x, lead) => `${x}今天与 ${lead}`,
    botKind: (nome, previsto) => `${nome} · ${previsto ? '即将支持的机器人' : '机器人'}`,
    notOrcaBotYet: '还不是 Orca 机器人',
    workerOf: (nome, capo) => `${nome} · ${capo}的工作线程`,
    noPr: '没有 PR',
    prChecks: (n, controlli) => `PR #${n}，检查：${controlli}`,
    workerPrLine: (nome, n) => `${nome} → PR #${n}`,
    noRoom: '这里没有房间：都在办公室',
    noWorkerAgent: '没有工作线程里有代理',
    workersToPr: '工作线程 → 拉取请求',
    noWorkerPr: '上面的工作线程都没有 PR',
    prLands: '工作线程的成果汇入这里',
    startedAgents: (x, parole) => `已启动 ${x}：${parole}`
  },

  // 流转图。
  diagramma: {
    you: '你',
    office: '办公室',
    queue: '队列',
    watches: '照看',
    itsWorkers: '它的工作线程',
    nForYou: (n) => `${n} 个给你`,
    nInTerminals: (n) => `${n} 个在终端`,
    msgBadge: (n) => `${n} 条`,
    msgToday: (n) => `${n} 条今日消息`,
    allBots: '所有机器人',
    orchestrator: '协调者',
    notBotYet: '还不是机器人',
    noOneWaiting: '没有人在等你',
    ofWorking: (a, b) => `${a} / ${b} 在运行`,
    noneWorking: '没有在运行的',
    noneWorkingIdle: (x) => `没有在运行的，${x}`,
    workers: '工作线程',
    pullRequests: '拉取请求',
    noneOpen: '没有打开的',
    ariaLabelQueueAll: '所有机器人的队列',
    ariaLabelLead: (lead) => `${lead} 正在协调`,
    ariaLabel: (centro, bot, worker) => `工作流：你、${centro}、${bot}、${worker}、拉取请求。节点可以点击。`,
    legend: {
      waiting: '等待你处理',
      active: '当前活跃',
      done: '完成',
      quiet: '安静的连线',
      soon: '即将支持',
      agentStarted: '机器人启动的代理',
      subAgent: '子代理'
    },
    help: (nota) => `点击机器人打开它的聊天，点击工作线程打开它的终端，点击办公室进入对应视图。把鼠标停在数字上可以看明细：${nota}左上角的实心数字统计它启动且当前活跃的代理（运行中、等待你处理或失败）。机器人下方的小节点就是这些代理：运行时会脉动，完成后变淡。虚线朝着接收工作的一方流动；安静的连线上用一个小方块标出接收方。`,
    helpMsg: (lead) => `机器人右上角的“N 条消息”统计今天与 ${lead} 的消息；`
  },

  // 机器人启动的代理（徽标和下方的小节点）。
  figlio: {
    type: { worker: '工作线程', agente: '代理', sub: '子代理' },
    kindOf: (nome, tipo, padre) => `${nome} · ${padre}的${tipo}`,
    gone: '已离开',
    moreStartedBy: (x, padre) => `${x}由${padre}启动`,
    listedBelow: '在下面的卡片里列出',
    startedBy: (x, padre) => `${x}由${padre}启动`
  },

  // 队列。
  coda: {
    theQueue: '队列',
    botQueue: (bot) => `${bot}的队列`,
    priority: ['今天或已逾期', '三天内', '本周', '随时'],
    noProject: '无项目',
    priorityLine: (p, testo) => `P${p}：${testo}`,
    noPriority: '标题里没有优先级：按“随时”算',
    noQuestion: '没有文字问题：详情在聊天里。',
    recommended: '推荐',
    answerIn: (nome) => `在${nome}的聊天里回复`,
    goCard: (nome) => `前往${nome}的卡片`,
    open: (da) => `打开 ${da}`,
    nothing: { oggi: '今天没有到期项', decidere: '没有需要决定的', corso: '当前没有进行中的', '': '队列里没有内容' },
    clearFilter: '清除筛选',
    showOnly: '只看这些',
    threeNumbers: '三个数字看队列',
    today: '今天',
    toDecide: '待决定',
    empty: '队列是空的',
    noBotItem: '没有机器人有待办项。',
    botNothingPending: (bot) => `${bot}没有等你处理的事项。`,
    bot: '机器人',
    project: '项目',
    labelBot: '机器人',
    labelProject: '项目',
    theBot: '该机器人',
    // 问题选项的按钮。`bot` 是接收选项的机器人（「把选项发给」菜单）；
    // `chi` 是在没有发送任何内容时，点击会打开其聊天的机器人。
    sendsTo: (bot) => `把你的选择发给 ${bot}。`,
    sentTo: (bot) => `已发给 ${bot}。`,
    copiesAndOpens: (chi) => `这里不会发送任何内容：复制你的答复并打开${chi}的聊天。`,
    pickMany: '可以选多个。',
    pickManyEach: (bot) => `可以选多个：每一项都会单独发给 ${bot}。`,
    sending: (scelta, bot) => `正在把 ${scelta} 发给 ${bot}…`,
    sent: (bot, ora, scelta) => `✓ 已发给 ${bot}${ora ? `（${ora}）` : ''}：${scelta}。待办项更新前卡片会一直保留。`,
    changed: '这个问题已变化：没有发送任何内容。',
    notSent: (motivo, chi) => `未发送：${motivo}你可以重试，或在${chi}的聊天里回复。`,
    notConfirmed: (motivo) => `未确认：${motivo}`,
    unknownError: '未知错误。',
    answerThere: (scelta, chi) => `未从这里发送：请在${chi}的聊天里回复 ${scelta}。`,
    copied: '已复制，可直接粘贴。',
    // 「现在决定」下面那一行：点击选项会发生什么。
    readOnly: (chi) => `这里不会发送任何内容：选择一个选项会复制你的答复并打开${chi}的聊天，你在那里回复。`,
    choicesGo: (bot) => `点击选项会把你的答复发给 ${bot}，记录到待办项上。不点击不会发送任何内容。`,
    choicesBotMissing: (nome) => `“${nome}”（在「把选项发给」里选的）已经不是 Orca 的机器人，所以不会发送：选项只会复制答复并打开聊天。`,
    // 「现在决定」下面选择接收机器人的菜单。选中一个不会发送任何内容。
    sendChoicesTo: '把选项发给',
    nobody: '不发给任何人：复制并打开聊天',
    menuHint: '点击选项时由哪个机器人接收你的选择。改这个值不会发送任何内容。',
    menuFailed: (motivo) => `接收选项的机器人没有改动：${motivo}`,
    // 没有发送任何内容时复制的文案：待办项编号，然后是 Orca 快捷回复写出的答复。
    answerText: (numero, domanda, scelta) => `项目 ${numero}：${domanda ? `${domanda} → ` : ''}${scelta}`,
    otherWait: (n) => ` 其他 ${n} 个还在各自的泳道里等着。`,
    nothingToDecideToday: '今天没有需要决定的',
    whenChoice: (dove) => `有选项需要你时，${dove}。`,
    itShowsUp: '它会出现在这里',
    botPutsIt: (bot) => `${bot}会把它放到这里`,
    all: '全部',
    filtersLabel: '队列筛选',
    allOf: (cosa) => `所有${cosa}`,
    nOf: (a, b) => `${a} / ${b}`,
    inLane: (nome) => `（在${nome}泳道）`,
    showWhole: '查看整个队列',
    decideNow: '现在决定',
    wholeBy: (cosa) => `整个队列，按${cosa}`,
    by: (cosa) => `按${cosa}`,
    noCli: (laCoda) => `Orca CLI 没有响应：它一恢复，${laCoda}就会回来。`,
    noBots: 'Orca 还没有列出机器人：一旦某个机器人有待办项，队列就会填充。',
    botNotFound: (bot) => `“${bot}”不是 Orca 的机器人：没有队列。请检查“持有队列的机器人”设置，或留空以查看所有机器人的待办项。`,
    outside: (chi, dove) => `队列之外：<b>${chi}</b>（${dove}）正在等待你处理。`,
    inShort: (laCoda) => `${laCoda}，简要`,
    noBotItemYet: '还没有机器人有待办项。',
    botNoTasks: (bot) => `${bot}的队列里还没有任务。`,
    briefNothing: '今天没有需要决定的。',
    openQueue: '打开队列 ›'
  },

  // 到期时间，用文字表示。
  // 总览底部的「配对的服务器」菜单。
  server: {
    label: '配对的服务器',
    none: '关闭',
    every: '全部',
    gone: (name) => `${name}（未找到）`,
    old: '未更新',
    lastRead: (name) => `服务器 ${name} 没有响应：这是从它那里最后一次读到的数据`,
    off: '关闭：只读取这台电脑。配对服务器上的机器人只显示名字，没有别的信息。',
    on: '选定服务器上的机器人会从各自服务器读取，你对它做的点击也会发到对应服务器。',
    hint: '除了这台电脑，还要读取哪些配对的 Orca 服务器。不会向任何机器人发送内容。',
    failed: (reason) => `配对服务器没有改动：${reason}`
  },
  scad: {
    due: (x) => `到期：${x}`,
    overdueSince: (hm) => `自 ${hm} 起逾期`,
    overdueToday: '今天逾期',
    overdueYesterday: '自昨天起逾期',
    overdueBy: (n) => `逾期 ${n} 天`,
    todayAt: (hm) => `今天 ${hm}`,
    today: '今天',
    tomorrowAt: (hm) => `明天 ${hm}`,
    tomorrow: '明天',
    inDays: (n) => `${n} 天后`
  },

  // 拉取请求及其检查。
  pr: {
    num: (n) => `PR #${n}`,
    checks: (x) => `检查：${x}`,
    none: '无',
    state: { errore: '未通过', finito: '已通过', lavoro: '运行中', fermo: '无' }
  },

  // 机器人卡片（总览）。
  bot: {
    tag: '机器人',
    openChat: '打开聊天 ›',
    stateNotUpdated: '状态文件没有在更新',
    stateNoSession: '状态文件里没有这个机器人的会话',
    cannotRead: (perche) => `${perche}：无法读取模型、思考强度、上下文和缓存。`,
    cliDown: 'Orca CLI 没有响应：只显示这个机器人的会话（按状态文件记录）。待办项、工作线程和自动化会在 CLI 恢复后回来。',
    rows: { now: '现在', items: '待办', spawned: '已启动', next: '下一步', said: '最近说' },
    followingWorker: (titolo, dur) => `正在跟随工作线程“${titolo}”${dur ? `，${dur}` : ''}`,
    inProgressTitle: (titolo) => `进行中：${titolo}`,
    lastRequest: (ago) => `<span class="muto">最近请求${ago ? `（${ago}）` : ''}：</span>`,
    answering: (dur) => `正在回答${dur ? `，${dur}` : ''}`,
    listeningNoRequest: '待命中，最近没有请求',
    handoffsClosed: (fatte, x) => `${fatte} / ${x} 已关闭`,
    goQueue: '前往队列 ›',
    andMore: (n) => `还有 ${n} 个`,
    noOpenItems: '没有待办项',
    started: '已启动',
    subFinished: (x) => `${x}更早完成`,
    andIdleTabs: (x) => `以及 ${x}`,
    noAgents: '没有代理在运行',
    runsOnlyIfNeeded: '只在需要时运行',
    noAutomations: '没有自动化任务',
    nothingRecent: '最近没有内容',
    comingSoonTag: '即将支持',
    notBotYetLong: '还不是 Orca 机器人。等它成为机器人后，它正在做什么、待办项、工作线程和自动化都会显示在这里。',
    title: '机器人在做什么',
    nActive: (n) => `${n} 个活跃`,
    nComing: (n) => `，${n} 个即将支持`,
    noBots: '没有机器人：Orca CLI 没有列出。'
  },

  // 总览。
  panoramica: {
    between: (lead) => `在你、${lead}机器人和工作线程之间`
  },

  // 流转。
  flussi: {
    type: { handoff: '交接', question: '问题', status: '状态', worker_done: '工作完成', escalation: '阻塞' },
    recent: '最近的消息',
    all: '全部',
    showLast8: '只看最近 8 条',
    showAll: (n) => `显示全部 ${n} 条`,
    noMessages: '机器人、协调者和工作线程之间没有消息。',
    cliSilent: '消息来自 Orca CLI，它现在没有响应。',
    note: '消息只显示主题和第一行。名字是推断出来的：Orca 的邮件只记录终端和会话。'
  },

  // 办公室。
  ufficio: {
    workingFor: (d) => `运行中 · ${d}`,
    waitingFor: (d) => `等待 ${d}`,
    idleFor: (d) => `空闲 ${d}`,
    agent: '代理',
    tab: (x) => `标签页“${x}”`,
    inBackground: '在后台',
    outsideOrca: '在 Orca 之外',
    onlyProvider: (nome) => `只看 ${nome} ✕`,
    clearProvider: '清除供应商筛选',
    noAgents: '没有代理可显示。',
    emptyRooms: '空房间',
    clickDesk: '点击工位会让 Orca 跳到那个代理。',
    onlyAria: (nome) => `只看 ${nome}：清除筛选`,
    only: '仅看 ✕',
    howToShow: '办公室的显示方式',
    map: '地图',
    list: '列表',
    legend: { working: '在工位打字：运行中', waiting: '? 等待你处理', error: '! 出错', couch: '在沙发上：空闲或完成', messages: '消息' },
    clickAvatar: '点击头像查看它在做什么，并打开聊天或终端。',
    mapHelp: '一个房间对应一个项目。在运行的人坐在工位上打字；等待你处理的人头上有个问号；其他人坐在房间下方的沙发上休息。新来的工作线程会走进来，离开后就消失。机器人和它正在对话的代理之间会有一道光流过。',
    avatarAria: (nome, tipo, stato, stanza) => `${nome}，${tipo}，${stato}，在${stanza}`,
    msgActive: (x) => `${x}今天，最近 15 分钟活跃`,
    mapAria: (stanze, agenti) => `办公室地图：${stanze}，${agenti}。头像可以点击。`,
    openChat: '打开聊天',
    openTerminal: '打开终端',
    openInOrca: '在 Orca 中打开',
    noTab: 'Orca 没有可为这个代理打开的标签页。',
    closeCard: '关闭卡片',
    close: '关闭',
    nothingToReport: '目前没有可报告的。',
    notes: {
      cliOff: {
        cli: '状态来自 Orca CLI。代理的头像按名字生成。',
        api: 'Orca CLI 没有响应：只显示 Orca 报告的有进展的标签页。',
        niente: '没有任何数据源在响应。'
      },
      cliWithLast: '状态文件没有在更新：状态来自 Orca CLI。模型、思考强度、上下文、缓存和子代理是它最后携带的值，标为“未更新”；CLI 看不到的代理保留上次状态，并显示得很淡。',
      full: {
        motore: '进度条是已用上下文占模型窗口的比例；60% 变琥珀色，80% 变红色。缓存是到期前的剩余时间。状态文件只为 Claude Code 会话携带模型、思考强度、上下文和缓存：其他代理这些值缺失。代理的头像按名字生成。',
        cli: '状态文件没有在更新：状态来自 Orca CLI，模型、思考强度、上下文、缓存和子代理均缺失。',
        api: '状态文件和 CLI 都没有响应：只显示 Orca 报告的有进展的标签页。',
        niente: '没有任何数据源在响应。'
      }
    }
  },

  // 冲突。
  incroci: {
    unavailable: '冲突功能不可用',
    needFile: '冲突需要可选的状态文件，它记录谁改了哪些文件。请在插件设置里填写它的路径。',
    notUpdated: (errore) => `谁改了哪些文件来自状态文件，但它现在没有在更新${errore ? `（${errore}）` : ''}。`,
    rightNow: (x) => `当前 ${x}`,
    none: '当前没有冲突',
    decide: '两个代理同时动到了同一个地方：请决定谁先继续。',
    noneDetail: '最近 20 分钟里没有文件被两个代理同时改动，也没有文件夹被两个代理一起改。',
    overlaps: '冲突',
    shared: '共享区域',
    sharedHint: '同一个文件夹，但只读或时间不同',
    noShared: '没有共享区域。',
    single: '单代理区域',
    singleHint: '最近 20 分钟',
    noOther: '最近 20 分钟没有其他文件被改动。',
    rule: '规则随状态文件一起给出：两个代理在同样的 20 分钟窗口内碰到同一个文件且至少有一个改动，或改动同一文件夹里的文件，就算冲突。'
  },

  // 审计沙箱（~/orca/sandbox）：只在这台机器上存在的地方显示。
  sandbox: {
    room: '沙箱',
    inSandbox: '在沙箱中',
    blocked: '已拦截',
    blockedN: (n) => `${n} 次拦截`,
    attempt: ['次尝试', '次尝试'],
    run: ['次运行', '次运行'],
    starting: '启动中',
    startingDots: '启动中…',
    closing: '正在关闭并写日志',
    running: (d) => `运行中${d ? `，${d}` : ''}`,
    ended: (ago) => `已结束${ago ? ` ${ago}` : ''}`,
    say: (what, blocked) => `沙箱中：${what}${blocked ? `，${blocked}` : ''}。打开这次运行`,
    hover: (what, blocked) => `在沙箱中：${what}${blocked ? ` · ${blocked}` : ''}`,
    clickRun: CLICK + '这次运行',
    clickCardOrLock: CLICK + '它的卡片 · 锁对应这次运行',
    guestAria: (name) => `${name}，在沙箱中：打开这次运行`,
    tabAria: (who) => `${who}在沙箱中运行第三方代码：打开这次运行`,
    blockedAria: (attempts) => `${attempts}被沙箱拦截：打开这次运行`,
    roomSays: (runs, attempts) => `${runs}在沙箱中${attempts ? `，${attempts}` : ''}`,
    roomEmpty: '沙箱：里面没人',
    roomAria: (says) => `${says}：打开这次运行`,
    roomHover: '第三方代码在这里运行，受沙箱限制',
    nRunning: (n) => `${n} 个在运行`,
    nobody: '里面没人',
    legend: '围栏房间：正在运行第三方代码',
    help: '围栏里的沙箱房间放着正在沙箱中运行第三方代码的人：运行时走进来，结束后回到自己的房间；沙箱每次拦截都会闪红并计入计数。点击房间、锁或计数可以打开这次运行。',
    netOnly: (domain) => `仅 <b>${domain}</b>，经由代理`,
    oneDomain: '一个域名',
    netClosed: '已关闭',
    of: (n) => `/ ${n}`,
    k: { command: '命令', folder: '目录', network: '网络', limits: '限制', elapsed: '已用时', memory: '内存', processes: '进程' },
    logLater: '运行结束后才写日志：在那之前这张卡片是实时的。',
    log: '日志',
    logAria: '这次运行的日志',
    noLog: (file) => `没找到这次运行的日志${file ? `（${file}）` : ''}：它可能在日志写出前就被停止了。`,
    readingLog: '正在读取日志…',
    moreLines: (n) => `… 文件里还有 ${n} 行`,
    runAria: (name) => `沙箱运行 ${name}`,
    tagLive: '沙箱 · 实时',
    tagEnded: '沙箱 · 已结束',
    closeRun: '关闭这次运行',
    runBy: (who) => `由 ${who} 运行`,
    runsAria: '沙箱运行记录'
  },

  // 上下文窗口：图片上的圆环、计分板上的两个数字、上下文视图。只有可选的状态文件带着某个代理的上下文时才会显示。
  contesto: {
    tab: '上下文',
    used: '已用上下文',
    stopped: '（未更新：状态文件已停止）',
    hover: (n, of) => `上下文 ${n}%${of ? ` / ${of}` : ''}`,
    window: ['个窗口', '个窗口'],
    windowIs: ['个窗口', '个窗口'],
    badge80: '上下文 ≥80%',
    badge60: '60-80%',
    over80: (x) => `${x}达到 80% 或以上`,
    over60: (x) => `${x}在 60% 到 80% 之间`,
    link: '上下文 ›',
    seeIn: (x) => `${x}：在上下文中查看`,
    showIn: '在上下文中查看 ›',
    more: (n) => `上下文中还有 ${n} 个`,
    since: (stato, parola, d) => `${parola}已持续 ${d}`,
    why: {
      noFile: '没有设置状态文件',
      stopped: '状态文件已停止',
      notYet: '文件里没有上下文',
      unknown: '文件里没有上下文',
      noSession: '没有打开的会话'
    },
    stoppedSince: (hm) => `状态文件已停止：自 ${hm} 起未更新`,
    clickChat: CLICK + '它的聊天',
    clickTerminal: CLICK + '它的终端',
    noDataHover: (perche) => `没有上下文数据：${perche}。不会编造。`,
    noDataAria: '没有数据',
    title: '上下文窗口',
    needFile: '上下文窗口的使用量来自可选的状态文件，但目前没有设置。',
    none: '当前没有带上下文读数的会话。',
    noneStopped: '上下文来自状态文件，它现在没有在更新。',
    atLeast60: (x) => `${x}达到 60% 或以上。`,
    nobody60: '还没有人达到 60%。',
    legend: '最满的排在最前；两个刻度是 60% 和 80%。',
    noData: '没有数据',
    // 有圆环可读时，`officeNote` 跟在办公室的「怎么读这张图」后面。
    officeNote: ' 头像边框是同一个上下文计数器：从左下角开始顺时针填充，60% 以下绿色，60% 起琥珀色，80% 起红色，数字显示在名字下面；没有数据时边框保持原样。',
    how: () => '机器人和代理在一起，按上下文窗口最满的排在最前。进度条是已用上下文占模型窗口的比例，有 60% 和 80% 两个固定刻度；最后一列显示会话正在做什么、持续多久。两个数字都来自可选的状态文件，由写入它的人测量：没有这两个数字的会话列在最后，用破折号表示，绝不会编造数字。点击某一行会打开对应的聊天或终端。'
  },

  // 胶水层（regia.js）的消息。
  pannello: {
    workerDown: (motivo) => `插件的工作线程没有响应（${motivo}）。请试试“刷新”。`,
    errorWord: '错误',
    workerDownStale: '工作线程没有响应：你看到的是最后一次读到的数据。',
    openChatFallback: '无法在 Orca 中打开聊天：已带你去它的卡片。',
    cannotOpen: '无法在 Orca 中打开。',
    questionChanged: '这个问题刚刚变了：没有发送任何内容。请再看一眼卡片。',
    workerSlow: '工作线程响应太慢。重试前请先看一眼聊天：选项可能已经送达。',
    workerNoAnswer: (codice) => `工作线程没有响应（${codice}）。重试前请先看一眼聊天：选项可能已经送达。`
  }
}

/** 文案表，叠加 edizione.js 的词：只有那里点名的键会变。 */
const sopra = (base, suoi) => (suoi === undefined ? base : typeof base === 'object' && base !== null && !Array.isArray(base) ? Object.fromEntries(Object.entries(base).map(([k, v]) => [k, sopra(v, suoi[k])])) : suoi)
import {T as EN} from './testi-en.js'
import {english} from './locale.js'
const ZH=sopra(TESTI,EDIZIONE.testi)
export const T=new Proxy(ZH,{get:(target,key)=>(english()?EN:target)[key]})
