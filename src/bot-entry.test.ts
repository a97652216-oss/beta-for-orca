import { test, assert } from 'orca/testing'
import { botChat, mainChatDi } from '../panel/viste.js'
const A='a0000000-0000-4000-8000-000000000001', B='a0000000-0000-4000-8000-000000000002'
const home='b0000000-0000-4000-8000-000000000001', task='b0000000-0000-4000-8000-000000000002', other='b0000000-0000-4000-8000-000000000003'
const bot=(id:string,rows:any[])=>({id,nome:id===A?'Atlas':'Echo',chatTargets:rows})
test('home and task targets use chat identity, never the first stale session',()=>{
  const a=bot(A,[{id:task,title:'Task review',home:false},{id:home,title:'Home',home:true}])
  const b=bot(B,[{id:other,title:'Home',home:true}])
  assert.equal(mainChatDi(a)?.botChat.chat,home)
  assert.equal(mainChatDi(bot(A,[{id:task,title:'Home',home:false},{id:home,title:'Home',home:true}]))?.botChat.chat,home)
  assert.deepEqual(botChat(a,task)?.botChat,{bot:A,chat:task})
  assert.deepEqual(mainChatDi(b)?.botChat,{bot:B,chat:other})
  assert.equal(botChat(a,other),null)
  assert.equal(mainChatDi(bot(A,[])),null)
  assert.equal(mainChatDi(bot(A,[{id:home,title:'Home',home:true},{id:task,title:'Home',home:true}])),null)
  assert.equal(botChat(bot(A,[{id:task,title:'Task',closed:true}]),task),null)
  assert.equal(botChat(bot(A,[{id:task,title:'Same'},{id:home,title:'Same'}]),task),null)
})
