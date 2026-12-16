import {t as ui} from './locale.js'
// Only a compact, square rendering is retained. No file name or image metadata.
const key='beta.portrait.v1'
export async function loadPortrait(storage) {
  try {
    const value=await storage.get(key)
    if(typeof value==='string' && value.length<120000 && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(value))return value
  } catch {}
  return ''
}
export function portraitControls(dialog,api,state,render) {
  const pick=dialog.querySelector('#portrait-file')
  const status=dialog.querySelector('#portrait-status')
  const buttons=dialog.querySelectorAll('#portrait-choose,#portrait-reset')
  async function save(file) {
    buttons.forEach(b=>b.disabled=true)
    let image
    try {
      let value=''
      if(file) {
        if (!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>12*1024*1024) throw Error()
        image=await createImageBitmap(file)
        const size=Math.min(image.width,image.height)
        const canvas=document.createElement('canvas')
        canvas.width=canvas.height=240
        const ctx=canvas.getContext('2d')
        ctx.fillStyle='#181527'
        ctx.fillRect(0,0,240,240)
        ctx.drawImage(image,(image.width-size)/2,(image.height-size)/2,size,size,0,0,240,240)
        value=canvas.toDataURL('image/jpeg',0.84)
        if (value.length>=120000) throw Error()
      }
      await api.storage.set(key,value)
      state.portrait=value
      status.textContent=file?ui('已在本机保存头像'):ui('已恢复本版本默认头像')
      render()
    } catch {status.textContent=ui('头像未保存。请选择 12 MB 内的 PNG、JPEG、WebP 并检查本机存储。')}
    finally {image?.close();buttons.forEach(b=>b.disabled=false)}
  }
  dialog.querySelector('#portrait-choose').onclick=()=>pick.click()
  dialog.querySelector('#portrait-reset').onclick=()=>save(null)
  pick.onchange=()=>{const file=pick.files[0];pick.value='';if(file)void save(file)}
}
