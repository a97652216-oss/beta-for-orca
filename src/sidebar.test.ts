import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, rm, symlink, unlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { OrcaWorkerApi, PanelRequestContext } from 'orca/worker'
import { dipendenzeVere } from './fonti'
import { sidebar, readOpen } from './sidebar'

const id='c13e1001-1030-4579-b2f4-010000001234'
const next='c13e1001-1030-4579-b2f4-010000001235'
const start=1700000000000
const caller=(name:string)=>({panel:{id:name,contributionId:'beta',surface:'panel'}} as PanelRequestContext)
async function setup(t: {after: (fn:()=>unknown)=>void}, mac=true) {
  const home=await mkdtemp(join(tmpdir(),'beta-presence-'))
  const dir=join(home,'Library','Application Support','Beta Orb')
  await mkdir(dir,{recursive:true})
  const flag=join(dir,'enabled'), file=join(dir,'open.json')
  let now=start, fail=false
  const writes:any[]=[]
  const timers=new Map<()=>void,number>()
  const storage={
    get: async()=>writes.at(-1)??null,
    set: async(k:string,v:any)=>{
      assert.equal(k,'beta.sidebar.v1')
      if(fail)throw Error('unavailable')
      writes.push(v)
    }
  }
  const api={storage,panels:{post(){}}} as unknown as OrcaWorkerApi
  const env={...dipendenzeVere(),casa:home,posto:{sistema:mac?'darwin' as const:'win32' as const,ambiente:{}},adesso:()=>now,
    osserva:()=>({chiudi(){}}),
    dopo(ms:number,fn:()=>void){timers.set(fn,now+ms);return {annulla(){timers.delete(fn)}}}}
  const worker=sidebar(api,env)
  const pulse=(name:string,visible:boolean,tab=0,ack?:string,at=now)=>worker.pulse({visible,at,tab,ack},caller(name))
  t.after(async()=>{await worker.stop();await rm(home,{recursive:true,force:true})})
  return {worker,api,env,pulse,flag,file,writes,fail:(v:boolean)=>{fail=v},
    advance:(ms:number)=>{now+=ms;for(const [fn,at] of [...timers])if(at<=now){timers.delete(fn);fn()}},
    enable:()=>writeFile(flag,''),request:(tab:number,uuid=id)=>writeFile(file,JSON.stringify({at:now,id:uuid,tab}))}
}

test('Only a Mac with the local marker can publish. Removing it stops renewal',async t=>{
  for(const mac of [true,false]) {
    const h=await setup(t,mac)
    await h.request(1)
    await h.pulse('a',true)
    assert.equal(h.writes.length,0)
    await h.enable()
    h.advance(1200)
    const value=await h.pulse('a',true)
    assert.equal(h.writes.length,mac?1:0)
    if(mac) assert.deepEqual(value,{id,at:start,tab:1})
    else assert.equal(value,'unsupported')
    await unlink(h.flag)
    h.advance(1200)
    await h.pulse('a',true)
    await h.pulse('a',false)
    assert.equal(h.writes.length,mac?1:0)
  }
})
test('Open command accepts only bounded, regular, current UUID/tab files',async t=>{
  const h=await setup(t)
  const good={id,tab:0,at:start}
  for(const value of [{...good,tab:-1},{...good,tab:4},{...good,tab:0.5},{...good,tab:'2'},
    {...good,id:'not-a-uuid'},{...good,at:start-12000},{...good,at:start+1},{...good,body:'forbidden'},null]){
    await writeFile(h.file,JSON.stringify(value))
    assert.equal(await readOpen(h.file,start),null)
  }
  for(const raw of ['{',JSON.stringify(good)+' '.repeat(1024)]) {
    await writeFile(h.file,raw)
    assert.equal(await readOpen(h.file,start),null)
  }
  await writeFile(h.flag,JSON.stringify(good))
  await unlink(h.file);await symlink(h.flag,h.file)
  assert.equal(await readOpen(h.file,start),null)
  assert.deepEqual(await readOpen(h.flag,start+11999),good)
})
test('Visible panel handoff, stale events, merged renewals and timeout',async t=>{
  const h=await setup(t);await h.enable()
  await h.pulse('a',true)
  await h.pulse('b',true)
  await h.pulse('a',false)
  assert.deepEqual(h.writes,[{visible:true,at:start,tab:0}])
  h.advance(1200);await h.pulse('b',true)
  assert.equal(h.writes.length,2)
  h.advance(50);await h.pulse('b',false)
  await h.pulse('b',true,0,undefined,start)
  assert.equal(h.writes.length,3)
  assert.equal(h.writes.at(-1).visible,false)
  await h.pulse('a',true,3)
  h.advance(3499)
  assert.equal(h.writes.at(-1).visible,true)
  h.advance(1)
  // Drain the worker queue without introducing a visible frame.
  await h.pulse('b',false)
  assert.equal(h.writes.at(-1).visible,false)
  assert.equal(h.writes.at(-1).at,start+4750)
})
test('One claimant, ack bound to an observed visible target, manual switches persist',async t=>{
  const h=await setup(t);await h.enable();await h.request(3)
  assert.equal(await h.pulse('a',false),null)
  assert.deepEqual(await h.pulse('a',true),{id,tab:3,at:start})
  await h.pulse('a',true,2,id)
  assert.equal(h.writes.at(-1).ack,undefined)
  await h.pulse('a',true,3,id)
  assert.deepEqual(h.writes.at(-1),{visible:true,at:start,tab:3,ack:id})
  h.advance(1200)
  assert.equal(await h.pulse('a',true,1),null)
  assert.equal(await h.pulse('b',true,1),null)
  assert.deepEqual(h.writes.at(-1),{visible:true,at:start+1200,tab:1,ack:id})
  const restarted=sidebar(h.api,h.env)
  assert.equal(await restarted.pulse({visible:true,at:start+1200,tab:1},caller('new')),null)
  await restarted.stop()
  await h.request(0,next)
  const result=await h.pulse('b',true,1)
  assert.deepEqual(result,{at:start+1200,tab:0,id:next})
  assert.equal(h.writes.at(-1).ack,undefined)
  await h.pulse('b',true,0,next)
  assert.equal(h.writes.at(-1).ack,next)
  h.advance(12000)
  assert.equal(await h.pulse('b',true,0,next),null)
  assert.equal(h.writes.at(-1).ack,undefined)
})
test('Broken store recovers, malformed or unrelated frames and extra data do not escape',async t=>{
  const h=await setup(t);await h.enable()
  const ctx=caller('x')
  await h.worker.pulse({visible:true,at:start,tab:10},ctx)
  await h.worker.pulse({visible:'true',at:start},ctx)
  await h.worker.pulse({visible:true,at:start-3500},ctx)
  await h.worker.pulse({visible:true,at:start},{...ctx,panel:{...ctx.panel,surface:'editor'}})
  h.fail(true);await h.pulse('x',true)
  assert.equal(h.writes.length,0)
  h.fail(false);h.advance(1200)
  await h.worker.pulse({visible:true,at:start+1200,tab:2,task:'must never persist'},ctx)
  assert.deepEqual(h.writes,[{visible:true,at:start+1200,tab:2}])
  await h.worker.stop()
  assert.equal(h.writes.at(-1).visible,false)
})
