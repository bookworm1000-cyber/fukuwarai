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
  return {image,parts}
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
  return {image,parts:[contour(brow,11),contour(mirror(brow),11),contour(eye,15),contour(mirror(eye),15),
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

// Restore only the small areas below each sticker. Keep all other source pixels.
// Diffuse local skin colours from both sides of the boundary on a coarse grid.
// Nearby eyes, lips, brow hair and hairline are excluded from the colour samples.
export function blank({image,parts}){
  const step=6,w=W/step,h=H/step
  const mini=canvas(w,h),g=context(mini)
  g.imageSmoothingQuality='high'
  g.drawImage(image,0,0,w,h)
  const frame=g.getImageData(0,0,w,h),pixels=frame.data
  g.clearRect(0,0,w,h)
  g.save();g.scale(1/step,1/step)
  for(const p of parts)paint(g,p,12)
  g.restore()
  const mask=g.getImageData(0,0,w,h).data
  const pool=[]
  const [,,left,right,nose,mouth]=parts
  const span=right.x-left.x
  for(const eye of [left,right]){
    const cx=eye.x+Math.sign(eye.x-nose.x)*span*.20,cy=(eye.y+nose.y*2)/3
    for(let y=-3;y<=3;y++)for(let x=-3;x<=3;x++){
      const i=(Math.round(cy/step+y)*w+Math.round(cx/step+x))*4
      if(!mask[i+3]&&pixels[i]>0)pool.push(i)
    }
  }
  pool.sort((a,b)=>pixels[a+1]-pixels[b+1])
  const ref=pool[Math.floor(pool.length/2)]??4*(Math.round(mouth.y/step)*w+Math.round(left.x/step))
  const rgb=new Float32Array(pixels)
  const active=[]
  for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
    const i=4*(y*w+x)
    const dark=pixels[i+1]<pixels[ref+1]*.62
    const light=pixels[i+1]>pixels[ref+1]*1.60+15
    if(mask[i+3]||dark||light){
      active.push(i)
      for(let k=0;k<3;k++)rgb[i+k]=pixels[ref+k]
    }
  }
  const stride=4*w
  for(let t=0;t<70;t++){
    for(const i of active){
      for(let k=i;k<i+3;k++){
        const avg=(rgb[k-4]+rgb[k+4]+rgb[k-stride]+rgb[k+stride])*.25
        rgb[k]+=1.64*(avg-rgb[k])
      }
    }
  }
  pixels.set(rgb);g.putImageData(frame,0,0)
  const result=canvas(),ctx=context(result)
  ctx.drawImage(image,0,0)
  const original=ctx.getImageData(0,0,W,H)
  ctx.imageSmoothingQuality='high';ctx.drawImage(mini,0,0,W,H)
  const fill=ctx.getImageData(0,0,W,H).data
  ctx.clearRect(0,0,W,H)
  for(const p of parts)paint(ctx,p,4)
  const a=ctx.getImageData(0,0,W,H).data
  const out=original.data
  // Sample fine skin texture from the cheeks, independent of their brightness.
  // Mirror the texture at patch boundaries. Use a copy so results don't depend on traversal order.
  const tiles=[left,right].map(eye=>{
    const cx=bounds(Math.round(eye.x+Math.sign(eye.x-nose.x)*span*.19),48,W-49)
    const cy=bounds(Math.round((eye.y+nose.y*2)/3),48,H-49)
    const texture=new Float32Array(64*64)
    let mean=0
    for(let j=0;j<64;j++)for(let k=0;k<64;k++){
      const i=((cy+j-32)*W+cx+k-32)*4+1
      const local=(out[i-8]+out[i+8]+out[i-8*W]+out[i+8*W]+out[i-8*W-8]+out[i+8*W-8]+out[i-8*W+8]+out[i+8*W+8])/8
      const d=bounds(out[i]-local,-8,8)
      texture[j*64+k]=d
      mean+=d/4096
    }
    return texture.map(v=>(v-mean)*.78)
  })
  const fold=v=>v%128<64?v%128:127-v%128
  // A short, feathered edge keeps the skin outside each contour untouched.
  const alpha=new Float32Array(W*H)
  const radius=12
  for(let y=0;y<H;y++){
    let sum=0
    for(let x=-radius;x<W;x++){
      if(x+radius<W)sum+=a[(y*W+x+radius)*4+3]
      if(x>radius)sum-=a[(y*W+x-radius-1)*4+3]
      if(x>=0)alpha[y*W+x]=sum/((2*radius+1)**2*255)
    }
  }
  for(let x=0;x<W;x++){
    let mix=0
    for(let y=-radius;y<H;y++){
      if(y+radius<H)mix+=alpha[(y+radius)*W+x]
      if(y>radius)mix-=alpha[(y-radius-1)*W+x]
      if(y<0||mix<.001)continue
      const i=4*(y*W+x)
      // Vary the offset and orientation to avoid repeating cheek contours.
      const texture=tiles[x<W/2?0:1]
      const grain=texture[fold(y)*64+fold(x)]*.38+
        texture[fold(x+Math.floor(y*.42))*64+fold(y+1780-Math.floor(x*.42))]*.4+
        texture[fold(x*23+y*43)*64+fold(y*31+x*7)]*.38
      for(let k=i;k<i+3;k++)out[k]+=mix*(fill[k]+grain-out[k])
    }
  }
  ctx.putImageData(original,0,0)
  return result
}

