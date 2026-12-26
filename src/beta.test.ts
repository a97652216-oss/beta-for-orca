import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { mailBridge } from './mail'
import { matrix, agentStatus, projectCatalog } from './matrix'
import { attention, elapsedLabel, organization, tone } from '../panel/organization.js'
import { board } from './board'
import { mime, compose } from '../panel/draft.js'
import type { PanelRequestContext } from 'orca/worker'

const config = JSON.parse(readFileSync(new URL('../orca-plugin.json', import.meta.url), 'utf8'))
test('Beta Hub is a separate contribution with a status command', () => {
  assert.equal(config.id,'regia-beta')
  assert.equal(config.name,'Beta Hub')
  assert.equal(config.contributes.commands[0].title,config.name)
  assert.equal(config.contributes.panels[0].title,config.name)
  assert.equal(config.contributes.statusBarItems[0].text,config.name)
  assert.equal(config.author.name,'阿良Beta')
  assert.equal(config.license,'MIT')
  assert.equal(config.contributes.panels[0].id,'beta')
  assert.equal(config.contributes.statusBarItems[0].command,config.contributes.commands[0].id)
})

test('Live limits use current host signals, never a task name, old answer or a normal wait for permission', () => {
  for (const signal of [
    {state:'quota_exceeded'}, {state:'blocked', error:{code:429}},
    {state:'working',programStatus:{message:"You've hit your usage limit"}},
    {state:'failed',error:{message:'本周额度已耗尽'}},
    {state:'error',programStatus:{status:'rate_limited'}}
  ]) assert.equal(agentStatus(signal).state, 'quota')
  for (const state of ['done','idle','working','permission']) {
    assert.equal(agentStatus({state,taskTitle:'HTTP 429',lastAssistantMessage:'quota exceeded'}).state, state)
  }
  assert.equal(agentStatus({state:'permission',errorCode:429}).state, 'permission')
  assert.doesNotMatch(agentStatus({state:'blocked',programStatus:{message:'see /private/path'}}).reason, /private/)
})

test('Bot and Worker details keep the active title, surface a concurrent limit and count from the state start', () => {
  const now=8_000_000
  const bots:any=[{id:'a',nome:'Lead'},{id:'b',nome:'Owner'},{id:'c',nome:'Idle'}]
  const running={state:'working',address:'session',taskTitle:'校对交付',agentType:'Codex',stateStartedAt:now-3661000,updatedAt:now}
  const limit={state:'blocked',address:'worker',taskTitle:'导出海报',errorCode:429,stateStartedAt:now-95000,updatedAt:now}
  const raw:any={perBot:{b:{chat:{chats:[{id:'session',title:'过期标题'}]},item:{items:[]}}},schede:[
    {repo:'Bots',botId:'b',worktreeId:'home',agents:[{...running,orcaSessionId:'session'}]},
    {repo:'Design',botId:'b',worktreeId:'studio',agents:[limit,{...running,address:'two'}]}
  ]}
  const sessions=board(raw,bots,'').sessions
  const work=matrix(raw,bots,'')
  assert.equal(sessions[0].action,'校对交付')
  assert.equal(projectCatalog(raw,bots,'')[0].state,'quota')
  assert.equal(tone(work),'fault')
  const html=organization({matrix:work, board:{sessions}},bots,[...work,...sessions],now,
    {node:'person-b',layout:{}},{e:String,ritratto:()=>'',suaDi:()=>false,durata:()=>'',boss:''})
  assert.match(html,/已限额/)
  assert.match(html,/空闲/)
  const drawer=html.split('id="node-detail"')[1].split('</section>')[0]
  assert.ok(drawer.indexOf('导出海报') < drawer.indexOf('校对交付'))
  assert.match(drawer,/请检查用量和重置时间/)
  assert.match(drawer,/1:01:01/)
  assert.match(drawer,/0:01:35/)
})

test('Stale working signals warn only at 15 minutes and unknown durations stay unknown', () => {
  const now=99_000_000
  const row={state:'working',started:1,updated:now-900_000}
  assert.equal(attention([row],now-1),undefined)
  assert.equal(attention([row],now),row)
  assert.equal(tone([row]),'running')
  assert.equal(attention([{...row,updated:0}],now),undefined)
  assert.equal(attention([{...row,started:now}],now),undefined)
  assert.equal(elapsedLabel(0,now),'时长未知')
  assert.equal(elapsedLabel(now+1,now),'时长未知')
  assert.equal(elapsedLabel(1,now),'27:29:59')
})

test('A live dispatch match is required for a direct source',()=>{
  const task={address:'t',state:'working',taskTitle:'Check sample',stateStartedAt:40}
  const job={dispatchId:'d',terminal:'t',workspace:'w',outcome:'in_progress',terminalState:'active'}
  const record:any={state:'working',dispatchId:'d',source:{source:'boss'}}
  const raw:any={schede:[{worktreeId:'w',repo:'Example',botId:'b',agents:[task]}],operai:[job],perBot:{b:{lavori:{items:[record]}}}}
  const current=()=>matrix(raw,[{id:'a',nome:'Lead'},{id:'b',nome:'Owner'}] as any,'')[0]
  assert.equal(current().sender,'Boss')
  record.source={source:'bot',botId:'a'}
  assert.equal(current().senderId,'a')
  record.source={source:'app'}
  assert.equal(current().sender,'')
  record.source={source:'boss'}
  job.terminal='other'
  assert.equal(current().sender,'')
})

test('Only unresolved questions and dated completions enter the two lists',()=>{
  const question={eventId:'q',ask:{questions:[{prompt:'Ready?',options:[{label:'Yes'}]}]}}
  const row=(number:number,status:string,data={})=>({number,status,title:'Sample',uid:'demo-'+number,...data})
  const item={counts:{},items:[row(1,'needs_you',{question}),row(2,'needs_you',{question:{...question,answeredAt:2}}),row(3,'waiting',{question}),row(4,'needs_you'),row(5,'failed',{closedAt:6})],
    completed:{items:[row(6,'done'),row(7,'done',{closedAt:18}),row(8,'done',{closedAt:20})]}}
  const data=board({schede:[],perBot:{b:{item}}} as any,[{id:'b',nome:'Owner'}] as any,'')
  assert.deepEqual(data.pending.map(x=>x.number),[1])
  assert.deepEqual(data.completed.map(x=>x.number),[8,7])
  assert.equal(data.pending[0].target,null)
})

test('Review payload preserves exact attachment bytes and has no send success state',async()=>{
  const data=readFileSync(new URL('../assets/icon.png',import.meta.url)).toString('base64')
  const draft={subject:'[Beta] Test',body:'检查',files:[{type:'image/png',data}]}
  const source=mime(draft)
  assert.match(source,/To: a97652216@gmail\.com\r\n/)
  assert.match(source,/Content-Disposition: attachment; filename="screenshot-1.png"/)
  assert.ok(source.replaceAll('\r\n','').includes(data))
  const caller={panel:{id:'demo',surface:'panel',contributionId:'beta'}} as PanelRequestContext
  let called=0
  const bridge=mailBridge(async json=>{
    called++
    assert.deepEqual(JSON.parse(json).images,[data])
    return 'requested'
  },'darwin')
  const status=await compose(draft,{plugin:{request:(_name:string,arg:unknown)=>bridge(arg,caller)}})
  assert.equal(called,1)
  assert.match(status,/已请求系统撰写/)
  assert.equal(await bridge({offset:5,last:true,part:'x'},caller),'invalid')
  assert.equal(called,1)
})

import { arrange, identity, move } from '../panel/layout.js'
test('Layout uses stable identity, defaults unset lead to first Bot in Orca order, and keeps offline pinned lead empty',()=>{
  const people=[{id:'a',nome:'Lead'},{id:'b',nome:'Owner'},{id:'c',nome:'Third'}]
  const rows=[{senderId:'a',owner:'c'},{senderId:'b',owner:'c'}]
  assert.equal(arrange({},people,rows,{}).lead?.id,'a')
  const chosen={lead:identity(people[1])}
  assert.equal(arrange({},people,rows,chosen).lead?.id,'b')
  assert.equal(arrange({},[{id:'z',nome:'Owner'}],rows,chosen).lead,null)
  assert.equal(arrange({coda:{presente:true,bot:'Owner'}},people,rows,{}).lead?.id,'a')
  assert.equal(arrange({},people,rows.slice(1),{}).lead?.id,'a')
  assert.deepEqual(move(['a','b','c'],'a','c'),['b','c','a'])
})

import { pendingPrompts } from './board'
import { tier } from '../panel/organization.js'
import { clean } from '../panel/layout.js'
test('All visible nodes fit after zoom and a removed view cannot change the selected owner',()=>{
  for(const space of [154,165,188,212,270,346,400,500,810])for(let count=1;count<=9;count++){
    const [width,,,,,,gap]=tier(space,count,463)
    assert.ok(width*count+gap*(count-1)<=space)
  }
  const value=clean({obsolete:true,lead:'stable',order:['b','a'],effect:'electric'})
  assert.deepEqual(value,{lead:'stable',order:['b','a'],effect:'electric'})
})
test('Recheck same event, unresolved subquestion, explicit reply, expiry and re-ask',()=>{
 const ask={eventId:'v1',ask:{questions:[{prompt:'One?',answeredAt:4},{prompt:'Two?'}]}}
 const check=(q:object)=>pendingPrompts({status:'needs_you',question:q},'',8)
 assert.deepEqual(check(ask),['Two?'])
 for(const state of [{answeredAt:5},{resolved:true},{status:'dismissed'},{expiresAt:7}])assert.deepEqual(check({...ask,...state}),[])
 assert.deepEqual(check({eventId:'v2',text:'Try again?'}),['Try again?'])
 assert.deepEqual(check({eventId:'v3',text:'Status update'}),[])
})
