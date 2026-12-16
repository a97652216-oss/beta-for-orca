import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { lstat, readFile, mkdir, mkdtemp, writeFile, rename, rm } from 'node:fs/promises'
import { homedir, release } from 'node:os'
import { join } from 'node:path'

const pluginKey = "a97652216-oss.regia-beta"
export { pluginKey }
type Result = {state:"unsupported"|"missing"|"installed"|"running"|"tools"|"error",reason?:string}
const hashes:Record<string,string> = {
  "Behavior.swift": "f5a3d3a5b6eeb66eedbf3c88d70c1c51d6c8ab0434b3e819335c233f16f99954",
  "Controller.swift": "954f2e4486f86c9cfbd7fa84a18d470406be1e6f39127e967f450c5b6f469288",
  "Feed.swift": "015f509d57e41d891069e1cf6498a74ccfa8ea53c21795180318aeaa098e333b",
  "Info.plist": "602096aae831cd473943852c686122f1b600a63b80883a60e007d766e8814eca",
  "Open.swift": "643fd4e82d1eca61762d39680e858d71ba37969a315989f5aea68d03c49bd259",
  "Panel.swift": "85c1e8e29e6b6b2839ebc64289cd3f20f03080553cbc49c63efd956cda08554b",
  "TeamMap.swift": "f6713b45a3356b2119f9a8b5db5144ce80f815879ffe4a7d6b6beca927c6fb3d",
  "main.swift": "65bb5b25ce16a63ede827d69e6c176ef7f14628a8c1504e16c6ffd68e54582f7"
}
const home = homedir()
const apps = join(home, 'Applications')
const location = join(apps,'Beta Orb.app')
const local = String(pluginKey).startsWith('local.')
const choices = local ? [join(home,'Downloads','交付','Beta-悬浮球-Mac','Beta Orb.app'),location] : [location]
const run=(cmd:string,args:string[],timeout=4000) => new Promise<string>((ok,fail)=>{
  execFile(cmd,args,{timeout,maxBuffer:1024*1024,encoding:'utf8',env:{HOME:home,PATH:'/usr/bin:/bin:/usr/sbin:/sbin',LANG:'en_US.UTF-8'}},(error,stdout)=>error?fail(error):ok(stdout.trim()))
})
async function checkApp(dir:string):Promise<boolean>{
  if(!(await lstat(dir).catch(()=>null))?.isDirectory())return false
  const plist=join(dir,'Contents','Info.plist')
  const field=(name:string)=>run('/usr/bin/plutil',['-extract',name,'raw','-o','-',plist])
  return await field('CFBundleIdentifier')==='cc.aiopc.beta.orb' &&
    await field('CFBundleExecutable')==='BetaOrb' && await field('BetaPluginKey')===pluginKey &&
    (await lstat(join(dir,'Contents','MacOS','BetaOrb'))).isFile()
}
async function running(dir:string){
  const pids=(await run('/usr/bin/pgrep',['-x','BetaOrb']).catch(()=>'')).split(/\s+/).filter(p=>/^\d+$/.test(p))
  for (const pid of pids) {
    const path=await run('/bin/ps',['-p',pid,'-o','comm=']).catch(()=>'')
    if(path===join(dir,'Contents','MacOS','BetaOrb'))return true
  }
  return false
}
async function build():Promise<Result>{
  const base=join(home,'Library','Application Support','orca','plugins',pluginKey)
  const hash=(await readFile(join(base,'current'),'utf8')).trim()
  if(!/^[a-f0-9]{64}$/.test(hash))return {state:'error',reason:'source'}
  const src=join(base,hash,'companion')
  if(await lstat(location).catch(()=>null))return {state:'error',reason:'exists'}
  await mkdir(apps,{recursive:true})
  const temp=await mkdtemp(join(apps,'.beta-orb-'))
  try {
    // Compile only the reviewed sources from this plugin. No downloads or shell.
    for(const [file,expected] of Object.entries(hashes)){
      const path=join(src,file)
      const info=await lstat(path)
      if(!info.isFile() || info.size>256*1024)return {state:'error',reason:'source'}
      const data=await readFile(path)
      if(createHash('sha256').update(data).digest('hex')!==expected)return {state:'error',reason:'source'}
      await writeFile(join(temp,file),data,{flag:'wx'})
    }
    const app=join(temp,'Beta Orb.app'), bin=join(app,'Contents','MacOS')
    await mkdir(bin,{recursive:true})
    const swift=Object.keys(hashes).filter(f=>f.endsWith('.swift')).map(f=>join(temp,f))
    await run('/usr/bin/xcrun',['swiftc','-swift-version','5','-target','arm64-apple-macos14.0',...swift,'-o',join(bin,'BetaOrb')],95000)
    const info=join(app,'Contents','Info.plist')
    await rename(join(temp,'Info.plist'),info)
    if(local)await run('/usr/bin/plutil',['-replace','BetaPluginKey','-string',pluginKey,info])
    await run('/usr/bin/codesign',['--force','--sign','-',app])
    await run('/usr/bin/codesign',['--verify','--deep','--strict',app])
    if(!await checkApp(app) || await lstat(location).catch(()=>null))return {state:'error',reason:'exists'}
    await rename(app,location)
    return {state:'installed'}
  } finally {await rm(temp,{recursive:true,force:true})}
}
let pending:Promise<Result>|undefined
export async function orbAction(action:unknown):Promise<Result>{
  if(action!=='status' && action!=='open' && action!=='install')return {state:'error',reason:'invalid'}
  if(process.platform!=='darwin'||process.arch!=='arm64'||Number(release().split('.')[0])<23)return {state:'unsupported'}
  try {
    for(const path of choices){
      if(!await checkApp(path))continue
      if(await running(path))return {state:'running'}
      if(action!=='open')return {state:'installed'}
      await run('/usr/bin/codesign',['--verify','--deep','--strict',path])
      await run('/usr/bin/open',['-g','-a',path])
      for(let n=0;n<15;n++){
        await new Promise<void>(r=>setTimeout(r,200))
        if(await running(path))return {state:'running'}
      }
      return {state:'error',reason:'launch'}
    }
    if(!await run('/usr/bin/xcode-select',['-p']).catch(()=>'') || !await run('/usr/bin/xcrun',['--find','swiftc']).catch(()=>''))return {state:'tools'}
    if(action!=='install')return {state:'missing'}
    if(!pending)pending=build().finally(()=>{pending=undefined})
    return await pending
  }catch{return {state:'error',reason:'local'}}
}
