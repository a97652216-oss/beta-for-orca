// Translate interface literals only. Agent names, conversations, tasks, quotes
// and filenames are interpolated after translation, never searched for labels.
const labels={
'空闲':'Idle','已限额':'Limit reached','请检查用量和重置时间':'Check usage and reset time','长时间未更新':'No recent update','持续':'For','其余任务':'More tasks',
'待同步':'Sync pending',
'桌面悬浮球':'Desktop orb',
'Orca 应用内打开 Beta Hub（非系统全局）':'Open Beta Hub in Orca only (not system-wide)',
"设置与快捷键":"Settings & shortcuts",
"快捷启动与按键":"Quick launch and keys",
"点击 Orca 底部状态栏的 Beta Hub，或在命令面板搜索 Beta Hub。":"Click Beta Hub in the Orca status bar at the bottom, or search for Beta Hub in the command palette.",
"仅在 Beta Hub 面板内生效，输入文字、选择选项或打开弹窗时不触发。":"These keys work only inside Beta Hub. They are inactive while typing, choosing an option or using a dialog.",
"B · 展开或收起面板":"B · Expand or collapse",
"F · 放大或还原":"F · Zoom or reset",
"1–4 · 总览、待批、在做、已完":"1–4 · Map, Review, Work, Done",
'Orca 原生黑曜（推荐）':'Orca Obsidian (Default)',
'更多':'More','卡片':'Cards','深黑电蓝':'Electric blue',
'展开或收起 (B)':'Expand or collapse (B)','反馈':'Report','固定':'Pin','自动':'Auto','固定面板，取消后移出自动收起':'Pin or auto-hide on exit','放大':'Zoom','还原':'Reset','放大或还原 (F)':'Zoom or reset (F)','立即重新读取所有数据源':'Refresh all data','刷新':'Sync',
'显示':'Display','可视化':'Visual','简洁':'Slim','纯文字':'Text','主题':'Theme','视图':'Views','代理概览':'Agent summary','正在读取数据…':'Loading…','加载中':'Loading',
'跟随系统':'System default','语言':'Language','关闭':'Close','调整看板':'Edit layout','仅改变显示，不调整派工或队列。可拖到统筹位，或用下方按钮选择和排序。':'Display only. Drag an owner onto the lead or use the controls below. Assignments and filters stay unchanged.',
'选择 Boss 头像':'Choose portrait','重置头像':'Reset portrait','PNG、JPEG、WebP · 居中方形裁切':'PNG, JPEG or WebP · square center crop','恢复自动与默认顺序':'Auto lead and default order','已固定':'Pinned','已离线':'Offline','沿用设置':'Inherited','派工推定':'Inferred','默认首项':'Default first','选择统筹':'Set lead','统筹':'Lead','设为统筹':'Set as lead','左移':'Left','右移':'Right',
'从旧版导入配置':'Import legacy config','已从旧版配置自动迁移布局与偏好。':'Migrated layout and preferences from legacy config.','已从旧版导入配置。':'Imported configuration from legacy plugin.','未发现可迁移的旧版配置。':'No legacy configuration found.','旧版配置导入失败，请稍后重试。':'Could not import legacy configuration.','项目读取失败，请检查 Orca CLI 后刷新':'Could not load projects. Check Orca CLI and refresh.','暂无关联项目':'No linked projects',
'布局仅在当前面板生效，本机保存失败。':'Layout changed for this session only. Could not save.',
'已在本机保存头像':'Portrait saved locally','已恢复本版本默认头像':'Default portrait restored','头像未保存。请选择 12 MB 内的 PNG、JPEG、WebP 并检查本机存储。':'Could not save. Check local storage and choose a PNG, JPEG or WebP up to 12 MB.',
'选择主题':'Choose a theme','曜石黑 · 钛银冷白':'Obsidian & titanium','深空蓝科技':'Deep space blue','石墨灰简约':'Graphite','极简白':'Minimal white','原紫色':'Original purple','主题仅在本次生效，未保存':'Theme applied for this session only',
'反馈给阿良Beta':'Beta Hub feedback','收件人 ·':'To ·','类型':'Type','问题':'Issue','建议':'Suggestion','功能请求':'Feature request','标题':'Subject','选填':'Optional','描述':'Description','写下情况或添加截图':'Describe what happened or add an image','附上任务标题 ·':'Include task title ·','选择、拖放或粘贴截图':'Choose, drop or paste images','PNG / JPG / WebP · 最多 4 张，共 8 MB':'PNG / JPG / WebP · 4 images, 8 MB total','返回修改':'Edit','打开邮件撰写':'Open mail composer','另存 .eml 草稿':'Save .eml draft','核对反馈':'Review feedback','请先遮盖隐私。仅在你确认后交给邮件客户端或另存草稿，仍需手动发送。没有收件回执。':'Hide private details first. Review before opening mail or saving a draft. Send manually. No delivery receipt.',
'截图':'Image','移除':'Remove','已跳过不支持或超出限制的图片。':'Skipped an unsupported or oversized image.','无法读取截图，请选择有效图片。':'Cannot read this image. Choose a valid file.','请填写文字或添加截图。':'Enter text or add an image.','任务标题':'Task title','请查看截图。':'See attached images.','正在请求保存…':'Requesting save…','正在请求系统撰写…':'Requesting composer…','已保存草稿，尚未发送。':'Draft saved. Unsent.','已取消保存。':'Save cancelled.','宿主没有提供保存接口。':'Save is unavailable in this host.','保存未确认，请重试。':'Save unconfirmed. Try again.','撰写未确认，请检查邮件客户端或另存草稿。':'Check your mail app or save a draft.','正文较长，请保存完整的 .eml 草稿。':'Message too long for mailto. Save the full .eml draft.','已请求打开邮件，请核对并手动发送。':'Mail app requested. Review and send manually.','未打开邮件，请保存草稿。':'Mail app did not open. Save a draft.','已请求系统撰写，请在邮件中核对附件并发送。未看到窗口请保存草稿。':'Composer requested. Verify attachments and send manually. If no window appears, save a draft.','系统撰写不可用，请保存带附件的 .eml 草稿。':'Composer unavailable. Save an .eml with attachments.',
'总览':'Map','在做':'Work','待批':'Review','已完':'Done','审图':'UI','需确认':'Review','等待/异常':'Issues','运行':'Run','运行中':'Running','待授权':'Access','等待授权':'Permission needed','待输入':'Waiting','等待输入':'Input needed','受阻':'Blocked','出错':'Error','失败':'Failed','未知':'Unknown','授权':'Ask','等待':'Wait','待命':'Idle','待处理':'Waiting','未读全':'Partial','未确认':'Unconfirmed',
'来源未知':'Source unknown','时长未知':'Time unknown','归属未知':'No owner','负责人':'Owner','其他负责人':'Other owners','Boss · 直派':'Boss · direct','直派':'Direct','执行':'Active','归属':'Owner','进程':'Process','组织与进程':'Team map','调整布局':'Layout','连线样式':'Line style','虚线':'Dashed','流光':'Flow','电流':'Electric','组织图':'Organization chart','暂无已读取的进程':'No processes loaded','点击选择统筹，或拖动一位负责人到这里。':'Choose a lead or drag an owner here.','暂无关联的在做进程':'No active processes here',
'工作区状态未更新':'Workspace data is stale','Beta Hub':'Beta Hub','数据未更新':'Stale data','组织关系':'Team','更新于':'Updated','数据不全，首屏仅显示已读取状态。':'Partial data. Showing available records.','办公室':'Office','消息流转':'Messages','原队列':'Queue','配对服务器未更新':'Paired server data is stale','请在 Orca 中查找原记录':'Find the original record in Orca','已运行':'Running for','打开原会话':'Open session','打开工作区':'Open workspace','交付位置':'Location','完成于':'Completed','对话':'Chat','打开原对话':'Open original chat','打开聊天':'Open chat','本人及子任务运行':'Agent and child active','本人运行中':'Agent active','子任务运行中':'Child active','状态未知':'Status unknown','未提供任务标题':'Untitled task','暂无运行任务':'No active task','角色与线程':'Role and threads','执行数据不完整，请核对 Orca。':'Incomplete data. Check Orca.','机器人在做什么':'Team activity','位运行':'active','未匹配负责人':'Unassigned','线程已收尾 · 事项待验收':'Threads finished · item awaits review','部分事项未读取，收尾记录可能不全。':'Some items could not be read.','需本人确认':'Your decisions','事项读取不全，请核对 Orca 的 Needs you。':'Incomplete list. Check Needs you in Orca.','点击会恢复原对话标签。请按事项号答复，当前无法直达单条事项。':'Opening a chat may restore its tab. Reply using the item number. Direct item links are unavailable.','暂无明确待批问题':'No open decisions','未列出缺少明确问题的记录，请在 Needs you 核对。':'Check Needs you for items without a clear question.','已完成事项':'Completed items','仅列已读取记录，每位负责人最多取最近变更的 30 项。完整历史请查 Orca。':'Up to 30 recently changed items per owner. See Orca for full history.','按事项完成时间排序':'Sorted by completion time',
'正在补充事项和消息…':'Loading items and messages…','当前显示偏好未能保存。':'Could not save display preference.','未打开链接，请从 Orca 原事项查看交付。':'Link unavailable. See the original Orca item.','机器人对话':'Agent chat','需要在 Orca 中确认授权':'Approve permissions in Orca','代理正在等待输入':'Waiting for input','宿主未提供阻塞原因':'No reason provided','在 Orca 里找不到这个标签页。':'Tab not found in Orca.','事项已变化或无法核对，请刷新后从原事项查看。':'Item changed or unavailable. Refresh and check the original.','未能切到原对话，请按事项号在 Orca 中查看。':'Could not open the chat. Find the item number in Orca.'
}
const storageKey='beta.language.v1'
let choice='auto'
const auto=()=>typeof document==='undefined'?'zh':String(globalThis.orca?.locale||globalThis.navigator?.language||'zh').toLowerCase().startsWith('zh')?'zh':'en'
export const english=()=>choice==='en'||(choice==='auto' && auto()==='en')
export const t=value=>english() && Object.hasOwn(labels,value)?labels[value]:value
export const errorText=value=>english() && /[\u4e00-\u9fff]/.test(value||'') ? labels[value]||'Action not confirmed. Check the original record in Orca.':value
const staticLabels=[]
export function taskTitle(value){return value==='未提供任务标题'?t(value):value}
export function taskReason(value){return ['请检查用量和重置时间','需要在 Orca 中确认授权','代理正在等待输入','宿主未提供阻塞原因'].includes(value)?t(value):value}
export function bindLabels(root){
  const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT)
  while(walker.nextNode()){
    const n=walker.currentNode,raw=n.data.trim()
    if(Object.hasOwn(labels,raw)) staticLabels.push([n,'data',raw])
  }
  for(const n of [root,...root.querySelectorAll('[aria-label],[title],[placeholder]')]){
    for(const k of ['aria-label','title','placeholder']){
      const raw=n.getAttribute(k)
      if(Object.hasOwn(labels,raw)) staticLabels.push([n,k,raw])
    }
  }
  paint()
}
function paint(){
  for(const [node,key,raw] of staticLabels){
    if(key==='data')node.data=t(raw)
    else node.setAttribute(key,t(raw))
  }
  const locale=english()?'en':'zh-CN'
  document.documentElement.dataset.uiLocale=locale
  for(const el of document.querySelectorAll('html,body,.app,dialog'))if(el.lang!==locale)el.lang=locale
}
export async function initLanguage(render){
  const menu=document.getElementById('language')
  const trigger=document.getElementById('lang-open')
  const apply=()=>{
    paint()
    trigger.textContent=t('语言')
    trigger.title=t('语言')
    menu.querySelectorAll('[data-lang]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.lang===choice)))
    document.dispatchEvent(new Event('beta-language'))
    render()
  }
  try {const v=await globalThis.orca.storage.get(storageKey);if(['auto','zh','en'].includes(v))choice=v} catch {}
  const root=document.documentElement
  new MutationObserver(()=>{
    if(root.lang!==root.dataset.uiLocale) root.lang=root.dataset.uiLocale
  }).observe(root,{attributes:true,attributeFilter:['lang']})
  bindLabels(document.querySelector('.app'))
  bindLabels(menu)
  const more=document.getElementById('more')
  bindLabels(more)
  document.getElementById('more-open').onclick=()=>more.showModal()
  more.addEventListener('click',ev=>{if(ev.target.closest('button'))more.close()},true)
  apply()
  trigger.onclick=()=>menu.showModal()
  menu.onclick=async ev=>{
    const button=ev.target.closest('button')
    if(!button)return
    menu.close()
    if(!button.dataset.lang)return
    choice=button.dataset.lang
    apply()
    try {await globalThis.orca.storage.set(storageKey,choice)} catch { trigger.title=english()?'This session only':'仅本次生效' }
  }
}
