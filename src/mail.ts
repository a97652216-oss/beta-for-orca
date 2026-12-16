import { spawn } from 'node:child_process'
import type { PanelRequestContext } from 'orca/worker'

// Constant JXA source. Data enters as JSON on stdin, never via executable text or argv.
// No Apple Events to Mail, address book, clipboard, on-disk screenshots or send action.
export const probe = String.raw`
ObjC.import('AppKit')
var raw = $.NSFileHandle.fileHandleWithStandardInput.readDataToEndOfFile
var msg = JSON.parse(ObjC.unwrap($.NSString.alloc.initWithDataEncoding(raw,$.NSUTF8StringEncoding)))
var service = $.NSSharingService.sharingServiceNamed($.NSSharingServiceNameComposeEmail)
var items = $.NSMutableArray.alloc.init
items.addObject($(msg.body))
msg.images.forEach(function(data) {
  var image = $.NSImage.alloc.initWithData($.NSData.alloc.initWithBase64EncodedStringOptions(data,0))
  if (!image || !image.isValid) throw Error('image')
  items.addObject(image)
})
service.subject = $(msg.subject)
service.recipients = $(['a97652216@gmail.com'])
if (!service.canPerformWithItems(items)) throw Error('unavailable')
`
const compose = probe + `
service.performWithItems(items)
$.NSRunLoop.currentRunLoop.runUntilDate($.NSDate.dateWithTimeIntervalSinceNow(2))
'requested'
`

export function prepare(json: string) {
  const { subject, body, images } = JSON.parse(json)
  if (typeof subject !== 'string' || /[\r\n\0]/.test(subject) || subject.length > 120 ||
      typeof body !== 'string' || !body || body.length > 4096 || !Array.isArray(images) || images.length>4 ||
      images.some(x => typeof x !== 'string' || !/^(iVBORw0KGgo|\/9j\/|UklGR)[A-Za-z0-9+/]*={0,2}$/.test(x))) throw Error('invalid draft')
  return JSON.stringify({subject,body,images})
}

function requestDraft(json: string): Promise<string> {
  return new Promise(resolve=>{
    const app=spawn('/usr/bin/osascript',['-l','JavaScript','-e',compose],{timeout:8000,stdio:['pipe','pipe','ignore']})
    let output=''
    app.stdout.on('data', b=>{output+=b})
    app.on('error',()=>resolve('unavailable'))
    app.stdin.on('error',()=>resolve('unavailable'))
    app.on('close',code=>resolve(code===0 && output.trim()==='requested'?'requested':'unavailable'))
    app.stdin.end(json)
  })
}

// Bounded IPC chunks are isolated per frame and discarded on completion or timeout.
export function mailBridge(send=requestDraft, platform=process.platform) {
  const buffers=new Map<string,{data:string, timer:ReturnType<typeof setTimeout>}>()
  return async (input:unknown, {panel}:PanelRequestContext) => {
    if (platform!=='darwin' || panel.surface!=='panel' || panel.contributionId!=='beta') return 'unavailable'
    const {offset,part,last}=input as {offset:number;part:string;last:boolean}
    const old=buffers.get(panel.id)
    clearTimeout(old?.timer)
    buffers.delete(panel.id)
    const prev=offset===0?'':old?.data
    if (prev===undefined || offset!==prev.length || typeof part!=='string' || !part || part.length>98304 || offset+part.length>11500000) return 'invalid'
    const data=prev+part
    if (last===true) return send(prepare(data))
    buffers.set(panel.id,{data,timer:setTimeout(()=>buffers.delete(panel.id),30000)})
    return 'more'
  }
}
