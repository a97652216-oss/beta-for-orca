import {t as ui} from './locale.js'
export const address='a97652216@gmail.com'
export const formats={'image/png':'png','image/jpeg':'jpg','image/webp':'webp'}
const encode = text => btoa(Array.from(new TextEncoder().encode(text),v=>String.fromCharCode(v)).join(''))
const wrap = s => s.match(/.{1,76}/g)?.join('\r\n') || ''
export function mime({subject,body,files}) {
  const boundary='beta_'+crypto.randomUUID()
  const header = [...subject].reduce((parts,ch,i)=>{
    if (!(i%10)) parts.push('')
    parts[parts.length-1]+=ch
    return parts
  },[]).map(s=>'=?UTF-8?B?'+encode(s)+'?=').join('\r\n ')
  const lines=['X-Unsent: 1','To: '+address,'Subject: '+header,'MIME-Version: 1',
    'Content-Type: multipart/mixed; boundary="'+boundary+'"','','--'+boundary,
    'Content-Type: text/plain; charset=UTF-8','Content-Transfer-Encoding: base64','',wrap(encode(body))]
  files.forEach(({type,data},i)=>{
    const name='screenshot-'+(i+1)+'.'+formats[type]
    lines.push('--'+boundary,'Content-Type: '+type+'; name="'+name+'"','Content-Disposition: attachment; filename="'+name+'"',
      'Content-Transfer-Encoding: base64','',wrap(data))
  })
  return [...lines,'--'+boundary+'--',''].join('\r\n')
}

export async function compose(draft,api) {
  const {subject,body,files}=draft
  if (!files.length) {
    const link='mailto:'+address+'?subject='+encodeURIComponent(subject)+'&body='+encodeURIComponent(body)
    if (link.length>1900) return ui('正文较长，请保存完整的 .eml 草稿。')
    return (await api.shell?.openExternal(link))?.opened ? ui('已请求打开邮件，请核对并手动发送。') : ui('未打开邮件，请保存草稿。')
  }
  const json=JSON.stringify({subject,body,images:files.map(f=>f.data)})
  for (let offset=0; offset<json.length; offset+=98304) {
    const part=json.slice(offset,offset+98304), last=offset+part.length===json.length
    const status=await api.plugin.request('beta.mail',{part,offset,last},{timeoutMs:12000})
    if (last && status==='requested') return ui('已请求系统撰写，请在邮件中核对附件并发送。未看到窗口请保存草稿。')
    if (status!=='more') break
  }
  return ui('系统撰写不可用，请保存带附件的 .eml 草稿。')
}
