import {cut,context,W,H,names} from './face.js?v=3'

const $=id=>document.getElementById(id)
const preview=$('preview'),g=context(preview)
const labels=['左眉','右眉','左目','右目','鼻','口']
let face,original,active=-1,drag=null
const clamp=(x,lo,hi)=>Math.min(hi,Math.max(lo,x))
function draw(){
  g.drawImage(face.image,0,0)
  if(active>=0){
    g.fillStyle='rgba(0,0,0,.22)'
    g.fillRect(0,0,W,H)
  }
  const order=face.parts.map((_,i)=>i).filter(i=>i!==active)
  if(active>=0)order.push(active)
  for(const i of order){
    const p=face.parts[i],art=cut(face.image,p)
    g.save()
    if(i===active){
      g.shadowColor='#ff2800';g.shadowBlur=10
      for(let j=0;j<4;j++)g.drawImage(art,p.x-art.width/2,p.y-art.height/2)
    }else g.drawImage(art,p.x-art.width/2,p.y-art.height/2)
    g.restore()
  }
}
function select(id){
  active=id
  $('adjust').hidden=id>=0
  $('tools').hidden=id<0
  $('heading').textContent=id<0?'切り抜きを確認':'切り抜きを調整'
  $('status').textContent=id<0?'白いふちがパーツの切り抜き位置です。':labels[id]+'をドラッグして位置を合わせてください'
  if(id>=0){
    for(const key of ['sx','sy'])$(key).value=Math.round(face.parts[id][key]*100)
    Array.from($('tabs').children).forEach((el,i)=>el.setAttribute('aria-pressed',String(i===id)))
  }
  draw()
}
$('adjust').onclick=()=>select(0)
$('restore').onclick=()=>{
  face.parts[active]={...original[active]}
  select(active)
}
for(const key of ['sx','sy'])$(key).oninput=e=>{
  face.parts[active][key]=Number(e.target.value)/100
  draw()
}
labels.forEach((label,id)=>{
  const b=document.createElement('button')
  b.textContent=label;b.setAttribute('aria-label',names[id])
  b.onclick=()=>select(id)
  $('tabs').append(b)
})
preview.onpointerdown=e=>{
  if(!face||drag||!e.isPrimary)return
  const r=preview.getBoundingClientRect()
  const x=(e.clientX-r.left)*W/r.width,y=(e.clientY-r.top)*H/r.height
  const scores=face.parts.map(p=>Math.hypot((x-p.x)/(p.w*p.sx),(y-p.y)/(p.h*p.sy)))
  const nearest=scores.indexOf(Math.min(...scores))
  const id=active>=0&&scores[active]<.6?active:nearest
  if(scores[id]>.95)return
  const first=active<0
  select(id)
  if(first)return
  preview.setPointerCapture(e.pointerId)
  drag={x:e.clientX,y:e.clientY,start:{...face.parts[id]},pointer:e.pointerId}
}
preview.onpointermove=e=>{
  if(!drag||e.pointerId!==drag.pointer)return
  const r=preview.getBoundingClientRect(),p=face.parts[active]
  p.x=clamp(drag.start.x+(e.clientX-drag.x)*W/r.width,p.w*p.sx/2,W-p.w*p.sx/2)
  p.y=clamp(drag.start.y+(e.clientY-drag.y)*H/r.height,p.h*p.sy/2,H-p.h*p.sy/2)
  draw()
}
preview.onlostpointercapture=preview.onpointercancel=preview.onpointerup=()=>{drag=null}
export function clearReview(){
  face=null;original=null;active=-1;drag=null
  $('adjust').hidden=$('tools').hidden=true
}
export function review(data){
  face=data;original=data.parts.map(p=>({...p}))
  preview.width=W;preview.height=H
  select(-1)
}
