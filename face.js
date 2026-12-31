export const W=1080, H=1200
export function canvas(w=W,h=H){
  const c=document.createElement('canvas')
  c.width=Math.round(w); c.height=Math.round(h)
  return c
}
export function context(c){return c.getContext('2d',{willReadFrequently:true})}
let detector
async function load(){
  const {FaceLandmarker,FilesetResolver}=await import('./assets/vision_bundle.js')
  const vision=await FilesetResolver.forVisionTasks(new URL('./assets',location.href).href)
  const url='https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task'
  const response=await fetch(url,{referrerPolicy:'no-referrer',signal:AbortSignal.timeout(30000)})
  if(!response.ok) throw new Error('model')
  return FaceLandmarker.createFromOptions(vision,{
    baseOptions:{modelAssetBuffer:new Uint8Array(await response.arrayBuffer())},
    runningMode:'IMAGE',numFaces:2,minFaceDetectionConfidence:.45
  })
}
export const names=['左の眉','右の眉','左目','右目','鼻','口']
const bounds=(n,a,b)=>Math.max(a,Math.min(b,n))
export async function detect(source){
  if(!detector)detector=load().catch(e=>{detector=null;throw e})
  const model=await detector
  const faces=model.detect(source).faceLandmarks
  if(faces.length!==1)throw new Error(faces.length?'multiple':'none')
  const points=faces[0].map(p=>({x:p.x*source.width,y:p.y*source.height}))
  const mid=(a,b)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2})
  const left=mid(points[33],points[133]),right=mid(points[263],points[362])
  const center=mid(left,right),theta=Math.atan2(right.y-left.y,right.x-left.x)
  const distance=Math.hypot(left.x-right.x,left.y-right.y)
  if(distance<30)throw new Error('none')
  const scale=Math.min(224/distance,510/Math.hypot(points[152].x-center.x,points[152].y-center.y))
  const image=canvas(),ctx=context(image)
  ctx.fillStyle='#fff';ctx.fillRect(0,0,W,H)
  ctx.save();ctx.translate(W/2,452);ctx.scale(scale,scale);ctx.rotate(-theta);ctx.translate(-center.x,-center.y)
  const transform=ctx.getTransform()
  ctx.drawImage(source,0,0);ctx.restore()
  // Refine on an aligned crop so that even a small face fills the detector input.
  const crop=canvas(800,800),cg=context(crop)
  const ox=140,oy=210
  cg.drawImage(image,-ox,-oy)
  const refined=model.detect(crop).faceLandmarks
  const first=points.map(pt=>transform.transformPoint(pt))
  let p=first
  if(refined.length===1){
    const candidate=refined[0].map(pt=>({x:ox+800*pt.x,y:oy+800*pt.y}))
    if([33,263,1,61,291].every(i=>Math.hypot(candidate[i].x-first[i].x,candidate[i].y-first[i].y)<42))p=candidate
  }
  const span=p[263].x-p[33].x
  const unit=bounds(span/338,.68,1.15)
  const rim=(indices,padding)=>contour(indices.map(i=>[p[i].x,p[i].y]),unit*padding)
  const parts=[
    rim([70,63,105,66,107,55,65,52,53,46],12),
    rim([300,293,334,296,336,285,295,282,283,276],12),
    rim([33,246,161,160,159,158,157,173,133,155,154,153,145,144,163,7],18),
    rim([263,466,388,387,386,385,384,398,362,382,381,380,374,373,390,249],18),
    rim([188,174,198,209,49,64,98,97,2,326,327,294,279,429,420,399,412],10),
    rim([61,185,40,39,37,0,267,269,270,409,291,375,321,405,314,17,84,181,91,146],14)
  ]
  return {image,parts,skin:skinMap(p)}
}

// A rounded path through each feature's own landmarks, stored in local coordinates.
function contour(points,pad){
  const xs=points.map(a=>a[0]),ys=points.map(a=>a[1])
  const x=(Math.min(...xs)+Math.max(...xs))/2,y=(Math.min(...ys)+Math.max(...ys))/2
  const w=Math.max(...xs)-Math.min(...xs)+2*pad,h=Math.max(...ys)-Math.min(...ys)+2*pad
  const path=new Path2D()
  const pts=points.map(([a,b])=>[a-x,b-y])
  const last=pts.at(-1)
  path.moveTo((pts[0][0]+last[0])/2,(pts[0][1]+last[1])/2)
  pts.forEach(([a,b],i)=>{
    const next=pts[(i+1)%pts.length]
    path.quadraticCurveTo(a,b,(a+next[0])/2,(b+next[1])/2)
  })
  path.closePath()
  return {x,y,w,h,path,pad,sx:1,sy:1}
}

// The demo has its own traced outlines. It doesn't need a model download.
export function example(img){
  const image=canvas()
  context(image).drawImage(img,0,0,1080,1350)
  const mirror=pts=>pts.map(([x,y])=>[1080-x,y])
  const brow=[[340,423],[371,388],[409,382],[456,384],[493,403],[501,428],[453,406],[392,410]]
  const eye=[[344,476],[390,441],[429,440],[465,446],[496,486],[447,493],[397,493]]
  return {image,skin:demoMap(),parts:[contour(brow,11),contour(mirror(brow),11),contour(eye,15),contour(mirror(eye),15),
    contour([[502,514],[533,501],[575,513],[586,552],[625,580],[637,621],[610,634],[580,636],[545,655],[502,637],[462,638],[451,595],[493,555]],9),
    contour([[387,698],[470,676],[541,687],[620,676],[694,700],[654,786],[601,824],[538,834],[450,809]],12)]}
}

function paint(g,p,extra=0){
  g.save();g.translate(p.x,p.y);g.scale(p.sx,p.sy)
  g.lineJoin='round';g.lineWidth=2*(p.pad+extra)
  g.fillStyle=g.strokeStyle='#fff';g.fill(p.path);g.stroke(p.path)
  g.restore()
}
export function cut(image,p){
  const c=canvas(Math.ceil(p.w*p.sx)+14,Math.ceil(p.h*p.sy)+14),g=context(c)
  g.translate(c.width/2-p.x,c.height/2-p.y)
  paint(g,p)
  g.globalCompositeOperation='source-in'
  g.drawImage(image,0,0)
  g.globalCompositeOperation='destination-over'
  paint(g,p,4/Math.min(p.sx,p.sy))
  return c
}

// Keep the face boundary independent of the editable sticker positions.
const outline=[10,338,297,332,284,251,389,356,454,323,361,288,397,365,379,378,400,377,
  152,148,176,149,150,136,172,58,132,93,234,127,162,21,54,103,67]
function skinMap(p){
  const coordinates=ids=>ids.map(i=>[p[i].x,p[i].y])
  return {
    oval:coordinates(outline),
    brows:coordinates([70,300]),
    span:Math.hypot(p[234].x-p[454].x,p[234].y-p[454].y)
  }
}

// The sample has the same mapped features, without loading a model at launch.
function demoMap(){
  const left=[[540,255],[419,274],[370,300],[333,338],[308,385],[292,438],
    [282,500],[277,560],[276,620],[282,683],[299,746],[327,798],
    [355,836],[391,870],[420,896],[460,916],[494,929],[538,935]]
  return {oval:[...left,...left.slice(1,-1).reverse().map(([x,y])=>[1080-x,y])],
    brows:[[334,410],[747,410]],span:536}
}

function smooth(t){
  t=bounds(t,0,1)
  return t*t*(3-2*t)
}

// Sample a narrow band inside both cheeks and the jaw, away from the background.
function contourSites({oval,span}){
  const ys=oval.map(p=>p[1]),top=Math.min(...ys),height=Math.max(...ys)-top
  const sites=[]
  for(const [x,y] of oval){
    const level=(y-top)/height
    if(level<.42||level>.91)continue
    const dx=W/2-x,dy=top+height*.45-y
    const t=span*.049/Math.max(1,Math.hypot(dx,dy))
    sites.push([x+dx*t,y+dy*t])
  }
  return sites
}

function skinTone(data,skin,point){
  const sites=point?[point]:contourSites(skin)
  const radius=Math.max(3,Math.round(skin.span*(point ? .014 : .017)))
  const light=rgb=>rgb[0]*.26+rgb[1]*.63+rgb[2]*.11
  const average=rows=>[0,1,2].map(k=>rows.reduce((sum,r)=>sum+r[k],0)/rows.length)
  const samples=[]
  for(const [x,y] of sites){
    const rows=[]
    for(let dy=-radius;dy<=radius;dy+=2)for(let dx=-radius;dx<=radius;dx+=2){
      const u=Math.round(x)+dx,v=Math.round(y)+dy
      if(u<0||v<0||u>=W||v>=H||dx*dx+dy*dy>radius*radius)continue
      const i=4*(v*W+u)
      rows.push([data[i],data[i+1],data[i+2]])
    }
    if(!rows.length)continue
    rows.sort((a,b)=>light(a)-light(b))
    samples.push(average(rows.slice(Math.floor(rows.length*.2),Math.ceil(rows.length*.8))))
  }
  if(point)return samples[0]
  const valid=samples.filter(c=>Math.min(...c)<249)
  const sorted=(valid.length?valid:samples).sort((a,b)=>light(a)-light(b))
  if(!sorted.length)return skinTone(data,skin,[W/2,H/2])
  const median=light(sorted[Math.floor(sorted.length/2)])
  const keep=sorted.filter(c=>light(c)>=median*.68&&light(c)<=median*1.28)
  return average(keep.slice(Math.floor(keep.length*.12),Math.ceil(keep.length*.78)))
}

export function pickTone(face,point){
  return skinTone(context(face.image).getImageData(0,0,W,H).data,face.skin,point)
}

// Model the low-frequency light on the face independently of the moving
// stickers. Sample both sides as well as the forehead and chin, never the eyes.
function lightField(skin,parts,data,base){
  const {oval,span:s}=skin
  const top=Math.min(...oval.map(p=>p[1])),bottom=Math.max(...oval.map(p=>p[1]))
  const cx=(parts[2].x+parts[3].x)/2,eyeY=(parts[2].y+parts[3].y)/2
  const browY=Math.min(parts[0].y,parts[1].y)
  const mouth=parts[5],sites=[]
  const luminance=c=>.25*c[0]+.65*c[1]+.1*c[2]
  const add=(x,y)=>{
    const rgb=skinTone(data,skin,[x,y])
    if(!rgb||Math.min(...rgb)>247)return
    const ratio=luminance(rgb)/Math.max(1,luminance(base))
    if(ratio<.54||ratio>1.78)return
    sites.push({x,y,rgb})
  }
  for(const [x,y] of contourSites(skin)){
    if(y<eyeY+.165*s||y>bottom-.11*s)continue
    add(x,y)
    const inner=x+Math.sign(cx-x)*s*.066
    if(y<mouth.y-.14*s||Math.abs(inner-mouth.x)>mouth.w*.63)add(inner,y)
  }
  const foreheadY=top+(browY-top)*.42
  for(const f of [-.23,-.12,0,.12,.23])add(cx+f*s,foreheadY)
  for(const f of [-.12,0,.12])add(mouth.x+f*s,bottom-.077*s)
  for(const f of [-.32,.32])add(cx+f*s,eyeY+.195*s)
  const size=12,mini=canvas(W/size,H/size),ctx=context(mini)
  const field=ctx.createImageData(mini.width,mini.height)
  for(let j=0;j<mini.height;j++)for(let i=0;i<mini.width;i++){
    const x=(i+.5)*size,y=(j+.5)*size
    const value=[0,0,0]
    let sum=0
    for(const point of sites){
      const d=((x-point.x)**2+(y-point.y)**2)/(s*s)+.024
      const weight=1/(d*d)
      for(let k=0;k<3;k++)value[k]+=weight*point.rgb[k]
      sum+=weight
    }
    const index=(j*mini.width+i)*4
    for(let k=0;k<3;k++)field.data[index+k]=sum?value[k]/sum:base[k]
    field.data[index+3]=255
  }
  ctx.putImageData(field,0,0)
  const out=context(canvas())
  out.imageSmoothingQuality='high'
  out.drawImage(mini,0,0,W,H)
  return out.getImageData(0,0,W,H).data
}

// A feathered union of the actual cutouts prevents either eye or a corner
// of the mouth showing through on a tilted or off-centre face.
function removalMask(parts){
  const small=canvas(W/3,H/3),g=context(small)
  g.scale(1/3,1/3)
  for(const part of parts)paint(g,part,9)
  const layer=context(canvas())
  layer.drawImage(small,0,0,W,H)
  const a=layer.getImageData(0,0,W,H).data
  const radius=31
  const temp=new Float32Array(W*H),alpha=new Float32Array(W*H)
  for(let y=0;y<H;y++){
    let sum=0
    for(let x=-radius;x<W;x++){
      if(x+radius<W)sum+=a[4*(y*W+x+radius)+3]
      if(x>radius)sum-=a[4*(y*W+x-radius-1)+3]
      if(x>=0)temp[y*W+x]=sum/255/(2*radius+1)
    }
  }
  for(let x=0;x<W;x++){
    let sum=0
    for(let y=-radius;y<H;y++){
      if(y+radius<H)sum+=temp[(y+radius)*W+x]
      if(y>radius)sum-=temp[(y-radius-1)*W+x]
      if(y>=0)alpha[y*W+x]=smooth(sum/(2*radius+1)*1.55)
    }
  }
  return alpha
}

export function blank(face){
  const {image,skin,customTone,parts}=face
  const ctx=context(canvas())
  ctx.drawImage(image,0,0)
  const frame=ctx.getImageData(0,0,W,H),pixels=frame.data
  const {oval,span,brows}=skin
  const auto=skinTone(pixels,skin)
  // Reuse the base map when changing colours in the preview.
  const map=skin.light??=lightField(skin,parts,pixels,auto)
  const mask=removalMask(parts)
  // Match the strength of the photograph's fine grain, rather than copying
  // skin patches (which can repeat creases or parts of the eye).
  const noise=[]
  for(const [x,y] of contourSites(skin)){
    const u=Math.round(x),v=Math.round(y)
    if(u<15||v<15||u>=W-15||v>=H-15)continue
    let energy=0
    for(let j=-10;j<=10;j+=2)for(let k=-10;k<=10;k+=2){
      const i=((v+j)*W+u+k)*4+1
      const local=(pixels[i-8]+pixels[i+8]+pixels[i-8*W]+pixels[i+8*W])*.25
      energy+=Math.min(12,Math.abs(pixels[i]-local))
    }
    noise.push(energy/121)
  }
  noise.sort((a,b)=>a-b)
  const grainWidth=bounds((noise[noise.length>>1]||1.5)*2.8,4,16)
  const top=Math.min(...oval.map(p=>p[1])),bottom=Math.max(...oval.map(p=>p[1]))
  const edges=oval.map(([x,y],i)=>{
    const [u,v]=oval[(i+1)%oval.length]
    return {x,y,u,v}
  })
  let seed=12345
  for(let y=Math.max(0,Math.floor(top));y<Math.min(H,bottom);y++){
    let lo=W,hi=0
    for(const e of edges){
      if((e.y<=y)===(e.v<=y))continue
      const x=e.x+(e.u-e.x)*(y-e.y)/(e.v-e.y)
      lo=Math.min(lo,x);hi=Math.max(hi,x)
    }
    if(lo>=hi)continue
    for(let x=Math.max(0,Math.floor(lo));x<Math.min(W,hi);x++){
      const pixel=y*W+x,i=pixel*4
      const margin=Math.max(0,Math.min(x-lo,hi-x))/span
      const vert=Math.min(y-top,bottom-y)/span
      const side=smooth(margin/.158),cap=smooth(vert/.222)
      const depth=side*cap
      const lum=(pixels[i]+pixels[i+1])/(map[i]+map[i+1]+1)
      const beyond=x<W/2?brows[0][0]-x:x-brows[1][0]
      const temple=smooth((beyond/span-.001)/.027)*(1-smooth((y-parts[2].y)/(.14*span)))
      const hair=(1-smooth((lum-.34)/.41))*temple
      const detail=mask[pixel]*smooth(margin/.055)
      const mix=Math.max(depth,detail)*(1-hair)
      // A very broad transition to the selected colour; match illumination
      // right up to the contour instead of applying a constant oval of paint.
      const customMix=customTone?smooth(margin/.37)*smooth(vert/.38):0
      const center=depth*.25
      seed=(Math.imul(1664525,seed)+1013904223)>>>0
      const grain=((seed>>>24)/255-.5)*grainWidth
      for(let k=0;k<3;k++){
        let value=map[i+k]*(1-center)+auto[k]*center
        if(customTone)value+=(customTone[k]-value)*customMix
        pixels[i+k]+=mix*(value+grain-pixels[i+k])
      }
    }
  }
  ctx.putImageData(frame,0,0)
  return ctx.canvas
}

