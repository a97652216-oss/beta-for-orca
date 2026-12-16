import test from 'node:test'
import assert from 'node:assert/strict'
import { matrix } from './matrix'
import { board } from './board'
import { projectGroups, shortProject } from '../panel/organization.js'

const data=(schede:unknown[])=>({schede,perBot:{}} as any)
const repo=(repoId:string,worktreeId:string,repo:string,threads=1)=>({
  repoId,worktreeId,repo,agents:Array.from({length:threads},(_,i)=>({address:'demo-'+i,state:'working',taskTitle:'Example '+i}))
})

test('The project tier never substitutes a bot chat, agent type or conversation title',()=>{
  const raw=data([{...repo('bots','home','Bots',3),botId:'agent'},
    {worktreeId:'unnamed',agents:[{state:'working',conversationName:'A chat',agentType:'example'}]}])
  const sessions=board(raw,[{id:'agent',nome:'Example'}] as any,'').sessions
  assert.equal(sessions.length,3)
  const work=matrix(raw,[],'')
  assert.equal(work.length,1)
  assert.equal(projectGroups([...work,...sessions]).size,0)
  assert.equal(projectGroups([]).size,0)
})

test('Group by repository and host, never by shortened title or owner',()=>{
  const raw=data([repo('a','wa','04-01 Studio',2),repo('a','wa2','04-01 Studio'),
    repo('b','wb','01-01 Studio'),{...repo('a','wc','04-01 Studio'),hostId:'another-host'}])
  const rows=matrix(raw,[],'')
  const groups=projectGroups(rows)
  assert.equal(groups.size,3)
  assert.deepEqual([...groups.values()].map(g=>g.length).sort(),[1,1,3])
  assert.equal(new Set([...groups.values()].flatMap(g=>g.map((t:any)=>t.key))).size,5)
  assert.equal(rows[0].project,'04-01 Studio')
  assert.equal(shortProject('04-01 Studio'),'Studio')
  assert.equal(shortProject('01-01 设计'),'设计')
  assert.equal(shortProject('3D Studio'),'3D Studio')
  assert.equal(shortProject('2026-12 Release'),'2026-12 Release')
})
