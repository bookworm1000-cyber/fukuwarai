import {canvas,context,W,H,example,blank,cut,detect,names} from './face.js?v=6'
import {review,clearReview} from './review.js?v=6'
import {frameLayer,stickerSource} from './frames.js?v=6'
const $=id=>document.getElementById(id)
const board=$('board'),tray=$('spares'),placed=$('placed'),panel=$('panel')
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n))
let face,items=[],history=[],blind=false,selected=-1,drag=null,timer,stream,serial=0,candidate,fromCamera=false,front=true,resultBlob
const sample=new Image()
sample.src='assets/sample.png'
function toast(text){
  clearTimeout(timer);$('toast').textContent=text
  timer=setTimeout(()=>$('toast').textContent='',2600)
}
function init(data,demo=false){
  $('finished').removeAttribute('src')
  $('compare').onclick=$('download').onclick=null
  resultBlob=null
  face=data
  $('recheck').hidden=demo
  const base=blank(face)
  context($('portrait')).drawImage(base,0,0)
  const top=context($('frameLayer'))
  top.clearRect(0,0,W,H)
  frameLayer(face,top)
  const source=stickerSource(face,base)
  items=face.parts.map((part,id)=>{
    const art=cut(source,part,id),btn=document.createElement('button')
    btn.className='piece';btn.setAttribute('aria-label',names[id]);btn.append(art)
    btn.onpointerdown=e=>start(e,id)
    btn.onkeydown=e=>key(e,id)
    return {id,art,btn,pos:null}
  })
  reset(demo)
  if(!demo){
    items.forEach((p,i)=>{const {x,y}=face.parts[i];p.pos=[x,y,0]})
    render()
  }
}
function reset(demo=false){
  selected=-1;drag=null;history=[]
  const initial=[null,null,[370,310,19],[718,521,-12],[795,622,19],[451,723,25]]
  items.forEach((p,i)=>{p.pos=demo?initial[i]:null})
  $('hint').toggleAttribute('hidden',!demo)
  blind=false
  if(demo)history.push(items.map(()=>null))
  render()
}
function remember(){
  history.push(items.map(p=>p.pos?.slice()||null))
  if(history.length>120)history.shift()
}
function render(){
  placed.replaceChildren();tray.replaceChildren()
  for(const p of items){
    p.btn.className='piece'+(selected===p.id?' selected':'')
    p.btn.removeAttribute('style')
    if(p.pos){
      placed.append(p.btn);position(p,p.pos)
    }else tray.append(p.btn)
  }
  tray.classList.toggle('many',tray.childElementCount>3)
  placed.classList.toggle('covered',blind)
  // A touch near a sticker can be redirected to that button on mobile.
  // While a tray piece is selected, the whole portrait is a drop target.
  placed.style.pointerEvents=selected===-1?'auto':'none'
  $('blind').setAttribute('aria-pressed',String(blind))
  $('undo').disabled=!history.length
  $('scatter').hidden=!!tray.childElementCount
  $('tray').querySelector('strong').textContent=tray.childElementCount?'のこり':'パーツ'
}
function position(p,[x,y,a]){
  Object.assign(p.btn.style,{width:p.art.width/W*100+'%',left:x/W*100+'%',top:y/H*100+'%','zIndex':p.id===selected?3:1})
  p.btn.style.setProperty('--a',a+'deg')
}
function point(e,offset=0){
  const r=board.getBoundingClientRect()
  const margin=Math.max(66,(r.width-innerWidth)*.5*W/r.width+50)
  return [clamp((e.clientX-r.left)*W/r.width,margin,W-margin),clamp((e.clientY-r.top-offset)*H/r.height,95,H-182)]
}
function start(e,id){
  if(drag||e.button!==0||!e.isPrimary)return
  e.preventDefault()
  $('hint').setAttribute('hidden','')
  const p=items[id],r=p.btn.getBoundingClientRect()
  drag={id,source:e.pointerId,x:e.clientX,y:e.clientY,moving:false,
    offset:p.pos?[e.clientX-r.x-r.width/2,e.clientY-r.y-r.height/2]:[0,e.pointerType==='touch'?32:0]}
  $('game').setPointerCapture(e.pointerId)
}
function move(e){
  if(!drag||drag.source!==e.pointerId)return
  const p=items[drag.id]
  if(!drag.moving){
    if(Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<5)return
    drag.moving=true
    p.btn.className='piece drag'
    placed.append(p.btn)
  }
  const [ox,oy]=drag.offset
  drag.pos=[...point({clientX:e.clientX-ox,clientY:e.clientY-oy}),p.pos?.[2]||0]
  position(p,drag.pos);p.btn.style.zIndex=10
}
function put(p,pos){
  toast('');remember();p.pos=pos;selected=-1;$('hint').setAttribute('hidden','');render()
  if(blind&&!tray.childElementCount)toast('全部置けました！ できあがりを押してね')
}
function tap(p){
  if(p.pos)put(p,[p.pos[0],p.pos[1],(p.pos[2]+15)%360])
  else{
    selected=selected===p.id?-1:p.id;render()
    if(selected!==-1)toast('顔の上をタップして置いてね')
  }
}
$('game').onpointermove=move
$('game').onpointerup=e=>{
  if(!drag||drag.source!==e.pointerId)return
  const d=drag,p=items[d.id];drag=null
  if(!d.moving){tap(p);return}
  const box=board.getBoundingClientRect(),t=$('tray').getBoundingClientRect()
  const inside=r=>e.clientX>=r.left&&e.clientX<=r.right&&e.clientY>=r.top&&e.clientY<=r.bottom
  if(inside(t)&&p.pos)put(p,null)
  else if(inside(box)&&!inside(t))put(p,d.pos)
  else render()
}
function cancelDrag(){if(drag){drag=null;render()}}
$('game').onpointercancel=cancelDrag
window.addEventListener('blur',cancelDrag)
board.onpointerdown=e=>{
  if(selected<0||drag||e.target.closest('button'))return
  put(items[selected],[...point(e),0])
}
function key(e,id){
  const p=items[id]
  const dir={ArrowLeft:[-12,0],ArrowRight:[12,0],ArrowUp:[0,-12],ArrowDown:[0,12]}[e.key]
  if(!dir&&!['Enter',' '].includes(e.key))return
  e.preventDefault()
  if(!p.pos)put(p,[540,570,0])
  else if(dir)put(p,[clamp(p.pos[0]+dir[0],66,W-66),clamp(p.pos[1]+dir[1],95,H-182),p.pos[2]])
  else tap(p)
  p.btn.focus()
}
$('scatter').onclick=()=>{
  remember();items.forEach(p=>p.pos=null);selected=-1;render()
}
$('undo').onclick=()=>{
  if(!history.length)return
  const last=history.pop()
  items.forEach((p,i)=>p.pos=last[i]);selected=-1;$('hint').setAttribute('hidden','');render()
}
$('blind').onclick=()=>{
  blind=!blind
  if(blind){
    remember();items.forEach(p=>p.pos=null);selected=-1;$('hint').setAttribute('hidden','')
    toast('目隠し中。置いたパーツは完成まで隠れます')
  }else toast('目隠しを解除しました')
  render()
}
function show(id,title){
  toast('')
  for(const s of panel.querySelectorAll('section'))s.hidden=s.id!==id
  $('heading').textContent=title
  if(!panel.open)panel.showModal()
  panel.scrollTop=0
}
let ticking
function clearTimer(){
  clearInterval(ticking);ticking=null
  $('countdown').textContent=''
  $('shutterLabel').textContent='撮る'
  $('flip').disabled=$('delay').disabled=false
}
function stopCamera(){
  clearTimer()
  stream?.getTracks().forEach(t=>t.stop());stream=null;$('video').srcObject=null
}
function close(){
  serial++;stopCamera();candidate=null
  clearReview();$('preview').width=1;panel.close()
}
panel.oncancel=e=>{e.preventDefault();close()}
panel.onclick=e=>{if(e.target===panel&&e.target.closest('dialog')){
  const b=panel.getBoundingClientRect()
  if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)close()
}}
$('dismiss').onclick=$('resume').onclick=close
$('help').onclick=()=>show('how','遊び方')
$('reset').onclick=$('replay').onclick=()=>{close();reset()}
$('photo').onclick=()=>{stopCamera();show('choose','写真をかえる')}
$('demo').onclick=()=>{close();init(example(sample),true)}
$('files').onclick=$('again').onclick=()=>$('file').click()
$('alternative').onclick=()=>{
  serial++;stopCamera()
  problem('端末のカメラで撮影するか、アルバムの写真を選んでください。',true)
  $('heading').textContent='写真を選ぶ'
}
$('native').onclick=()=>$('capture').click()
function problem(msg,camera=false){
  stopCamera();$('message').textContent=msg;$('native').hidden=!camera
  show('error',camera?'カメラを開けません':'写真を確認してください')
}
async function openCamera(){
  const token=++serial
  stopCamera()
  if(!navigator.mediaDevices?.getUserMedia){
    problem('端末のカメラで撮影するか、Safari や Chrome でこのページを開いてください。',true)
    $('capture').click()
    return
  }
  show('cameraView','顔を撮影')
  $('cameraStatus').textContent='カメラの使用を許可してください'
  $('flip').disabled=$('shutter').disabled=true
  const v=$('video')
  try{
    const next=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:front?'user':'environment'},width:{ideal:1600},height:{ideal:1600}}})
    if(token!==serial || document.hidden){
      next.getTracks().forEach(t=>t.stop())
      if(token===serial)close()
      return
    }
    stream=next
    const track=stream.getVideoTracks()[0]
    track.onended=()=>{
      if(token===serial && stream===next)problem('カメラが停止しました。もう一度お試しください。',true)
    }
    const facing=track.getSettings?.().facingMode
    if(facing)front=facing==='user'
    v.srcObject=stream
    v.style.transform=front?'scaleX(-1)':'none'
    await v.play()
    if(token===serial){
      $('flip').disabled=$('shutter').disabled=false
      $('cameraStatus').textContent='顔を枠に合わせてください'
    }
  }catch(e){
    if(token!==serial)return
    const notes={
      NotAllowedError:'カメラの使用が許可されていません。端末のカメラを使うか、ブラウザの設定でカメラを許可してください。',
      NotFoundError:'カメラが見つかりません。カメラのあるスマホで開くか、写真を選んでください。',
      NotReadableError:'カメラを使っている別のアプリを閉じて、もう一度お試しください。'
    }
    problem(notes[e.name]||'端末のカメラで撮影するか、Safari や Chrome で開いてください。',true)
  }
}
$('take').onclick=$('shoot').onclick=$('reopen').onclick=()=>{front=true;openCamera()}
$('flip').onclick=()=>{front=!front;openCamera()}
$('shutter').onclick=()=>{
  if(ticking){clearTimer();return}
  if(!$('delay').checked){takePhoto();return}
  $('flip').disabled=$('delay').disabled=true
  $('shutterLabel').textContent='中止'
  let count=3
  $('countdown').textContent=count
  ticking=setInterval(()=>{
    if(--count===0){clearTimer();takePhoto()}
    else $('countdown').textContent=count
  },1000)
}
function takePhoto(){
  const v=$('video')
  if(!stream||!v.videoWidth||v.readyState<2){
    problem('映像を取得できませんでした。もう一度撮影してください。',true)
    return
  }
  const scale=Math.max(v.clientWidth/v.videoWidth,v.clientHeight/v.videoHeight)
  const w=v.clientWidth/scale,h=v.clientHeight/scale,c=canvas(w,h),g=context(c)
  if(front){g.translate(c.width,0);g.scale(-1,1)}
  g.drawImage(v,(v.videoWidth-w)/2,(v.videoHeight-h)/2,w,h,0,0,c.width,c.height)
  stopCamera();prepare(c,true)
}
window.addEventListener('pagehide',stopCamera)
document.addEventListener('visibilitychange',()=>{
  if(document.hidden&&stream&&!$('cameraView').hidden&&panel.open)close()
})
for(const input of [$('file'),$('capture')]){
  input.onchange=async()=>{
    const file=input.files[0];input.value=''
    if(!file)return
    const token=++serial
    const img=new Image(),url=URL.createObjectURL(file)
    try{
      img.src=url;await img.decode()
      if(token!==serial)return
      const s=Math.min(1,1600/Math.max(img.width,img.height))
      const c=canvas(img.width*s,img.height*s)
      context(c).drawImage(img,0,0,c.width,c.height)
      prepare(c,input===$('capture')?'native':false)
    }catch{if(token===serial)problem('画像を開けませんでした。JPEG または PNG の写真を選んでください。')}
    finally{URL.revokeObjectURL(url)}
  }
}
function preview(img){
  const c=$('preview');c.width=img.width;c.height=img.height
  context(c).drawImage(img,0,0)
}
async function prepare(img,camera){
  const token=++serial
  clearReview()
  fromCamera=camera;candidate=null
  show('confirm','写真を確認')
  preview(img)
  $('retry').textContent=camera?'撮り直す':'選び直す'
  $('apply').disabled=true
  $('status').textContent='顔のパーツを探しています…'
  try{
    const data=await detect(img)
    if(token!==serial)return
    candidate=data;review(data)
    $('apply').disabled=false
  }catch(e){
    if(token!==serial)return
    const errors={multiple:'顔が複数あります。ひとりで写った写真を選んでください。',none:'顔が見つかりません。明るい場所で、正面から少し近づいて撮ってください。'}
    $('status').textContent=errors[e.message]||'顔検出を読み込めませんでした。通信環境を確認して、もう一度お試しください。'
    if(!errors[e.message])console.warn('顔検出',e.name,e.message)
  }
}
$('recheck').onclick=()=>{
  clearReview()
  fromCamera='edit'
  candidate={...face,parts:face.parts.map(p=>({...p}))}
  show('confirm','切り抜きを確認')
  $('apply').disabled=false
  $('retry').textContent='キャンセル'
  review(candidate)
  $('adjust').click()
}
$('retry').onclick=()=>{
  if(fromCamera==='edit'){close();return}
  if(fromCamera==='native'){$('capture').click();return}
  serial++;candidate=null;clearReview()
  if(fromCamera)openCamera()
  else show('choose','写真をかえる')
}
$('apply').onclick=()=>{
  if(!candidate)return
  if(fromCamera==='edit'){
    const previous=items.map(p=>p.pos)
    const hidden=blind
    const originals=face.parts
    init(candidate)
    items.forEach((p,i)=>{
      const old=previous[i]
      if(!old||old[0]!==originals[i].x||old[1]!==originals[i].y||old[2]!==0)p.pos=old
    })
    blind=hidden;render();close();toast('切り抜きを更新しました')
    return
  }
  init(candidate);close();toast('顔のパーツを動かすか「全部外す」をタップ')
}
function finish(){
  if(!face)return
  if(!items.some(p=>p.pos)){toast('まずはパーツを置いてみよう');return}
  const out=canvas(),g=context(out)
  g.drawImage($('portrait'),0,0)
  for(const p of items)if(p.pos){
    const [x,y,a]=p.pos
    g.save();g.translate(x,y);g.rotate(a*Math.PI/180)
    g.drawImage(p.art,-p.art.width/2,-p.art.height/2);g.restore()
  }
  frameLayer(face,g)
  const url=out.toDataURL('image/png')
  $('finished').src=url
  $('compare').textContent='元の写真を見る'
  let original=false
  $('compare').onclick=()=>{
    original=!original
    $('finished').src=original?face.image.toDataURL():url
    $('compare').textContent=original?'福笑いを見る':'元の写真を見る'
  }
  $('download').onclick=()=>{
    const a=document.createElement('a');a.href=url;a.download='fukuwarai.png';a.click()
  }
  $('share').hidden=true
  out.toBlob(b=>{
    if(!b)return
    resultBlob=new File([b],'fukuwarai.png',{type:'image/png'})
    $('share').hidden=!navigator.canShare?.({files:[resultBlob]})
  })
  show('result','できあがり！')
}
$('share').onclick=async()=>{
  try{await navigator.share({files:[resultBlob],title:'福笑い'})}
  catch(e){if(e.name!=='AbortError')$('share').textContent='共有できません'}
}
$('done').onclick=finish
sample.decode().then(()=>{if(!face)init(example(sample),true)}).catch(()=>toast('見本を読み込めません。写真を選んでください'))
