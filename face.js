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
  const p=points.map(({x,y})=>transform.transformPoint({x,y}))
  const box=(indices,px,py,minHeight)=>{
    const xs=indices.map(i=>p[i].x),ys=indices.map(i=>p[i].y)
    const x=Math.min(...xs),y=Math.min(...ys),w=Math.max(...xs)-x,h=Math.max(...ys)-y
    return [x+w/2,y+h/2,w+px,Math.max(minHeight,h+py)]
  }
  const parts=[
    box([70,63,105,66,107,46,53,52,65,55],24,20,54),
    box([336,296,334,293,300,285,295,282,283,276],24,20,54),
    box([33,160,159,158,133,153,145,144],44,38,77),
    box([362,385,386,387,263,373,374,380],44,38,77),
    box([98,327,2,4,195,5,45,275],22,26,126),
    box([61,146,91,181,17,405,321,375,291,409,270,0,37,39,40,185],40,40,94)
  ]
  const nose=parts[4]
  nose[2]=bounds(nose[2],125,209)
  const chin=p[152].y
  return {image,parts,chin}
}
export function example(img){
  const image=canvas()
  context(image).drawImage(img,0,0,1080,1350)
  return {image,parts:[[423,403,190,71],[667,403,190,71],[420,469,172,88],[669,469,172,88],[544,574,199,161],[539,753,332,178]],chin:946}
}
// Interpolate skin from the forehead, cheeks and chin, feathering the edge of the mask.
export function blank({image,parts,chin}){
  const c=canvas(),g=context(c)
  g.drawImage(image,0,0)
  const data=g.getImageData(0,0,W,H),pixels=data.data
  const [b1,b2,l,r,n,m]=parts
  const top=Math.min(b1[1]-b1[3]/2,b2[1]-b2[3]/2)-26
  const bottom=Math.min(chin-16,m[1]+m[3]/2+42)
  const cx=(l[0]+r[0])/2,span=r[0]-l[0]
  const samples=[]
  function add(x,y){
    x=bounds(Math.round(x),12,W-13);y=bounds(Math.round(y),12,H-13)
    const rgb=[0,0,0]
    for(let j=-10;j<=10;j+=2)for(let i=-10;i<=10;i+=2)
      for(let k=0;k<3;k++)rgb[k]+=pixels[((y+j)*W+x+i)*4+k]/121
    samples.push({x,y,rgb})
  }
  add(cx,top);add(cx-span*.34,top);add(cx+span*.34,top)
  for(const side of [-1,1]){
    add(cx+side*span*.80,n[1]);add(cx+side*span*.80,m[1]-30)
  }
  add(m[0],Math.min(chin-22,m[1]+m[3]/2+24))
  const rowMasks=parts.map(([x,y,w,h],i)=>[x,y,w*(i<2?.46:.50)+6,h*.51+11,i===4?2:3])
  rowMasks.push([cx,(l[1]+m[1])/2,span*.65,(m[1]-l[1])*.71,2])
  const color=[0,0,0]
  for(let y=Math.max(0,Math.floor(top-32));y<Math.min(bottom+30,H);y++){
    for(let x=Math.max(0,Math.floor(cx-1.4*span));x<Math.min(W,cx+1.4*span);x++){
      let mix=0
      for(const [ax,ay,rx,ry,power] of rowMasks){
        const dx=Math.abs((x-ax)/rx),dy=Math.abs((y-ay)/ry)
        if(dx>1.4||dy>1.4)continue
        const d=power===2?dx*dx+dy*dy:dx*dx*dx+dy*dy*dy
        mix=Math.max(mix,bounds((1.65-d)*.93,0,1))
      }
      if(!mix)continue
      // Leave dark hair intact above the temples, outside the eyebrow arches.
      const temple=Math.abs(x-cx)/span
      const brow=x<cx?b1:b2
      const outer=brow[1]+brow[3]*(temple-.69)*1.3
      if(temple>.57 && y<outer+22){
        const edge=bounds((temple-.57)*4,0,1)*bounds((outer+22-y)/32,0,1)
        const shade=bounds(1-pixels[(y*W+x)*4]/(samples[0].rgb[0]*.75+1),0,1)
        mix*=1-edge*shade
      }
      mix=mix*mix*(3-2*mix)
      color.fill(0)
      let total=0
      for(const s of samples){
        const d=(s.x-x)**2+(s.y-y)**2+4500,weight=1/(d*d)
        total+=weight
        for(let k=0;k<3;k++)color[k]+=s.rgb[k]*weight
      }
      const noise=(Math.random()-.5)*6,idx=(y*W+x)*4
      for(let k=0;k<3;k++)pixels[idx+k]=pixels[idx+k]*(1-mix)+(color[k]/total+noise)*mix
    }
  }
  g.putImageData(data,0,0)
  return c
}
const paths=[
 'M2 83 Q-1 68 14 40 Q53 -13 91 28 Q103 41 97 80 Q95 95 83 79 Q48 43 10 94 Q2 101 2 83Z',
 'M98 83 Q101 68 86 40 Q47 -13 9 28 Q-3 41 3 80 Q5 95 17 79 Q52 43 90 94 Q98 101 98 83Z',
 'M2 59 Q7 12 41 6 Q79 0 96 49 Q107 82 76 90 Q35 101 8 79 Q1 74 2 59Z',
 'M98 59 Q93 12 59 6 Q21 0 4 49 Q-7 82 24 90 Q65 101 92 79 Q99 74 98 59Z',
 'M29 20 Q36 1 50 2 Q66 0 73 26 Q78 43 93 58 Q107 82 89 89 Q71 94 54 98 Q44 99 31 94 Q-2 93 2 70 Q4 62 17 46Z',
 'M2 33 Q-2 9 21 7 Q52 4 84 7 Q104 9 97 33 Q85 95 52 97 Q16 98 2 33Z'
]
export function cut(image,part,id){
  const [x,y,w,h]=part,pad=6
  const c=canvas(w+pad*2,h+pad*2),g=context(c)
  const shape=new Path2D()
  shape.addPath(new Path2D(paths[id]),new DOMMatrix([w/100,0,0,h/100,pad,pad]))
  g.save();g.clip(shape)
  g.drawImage(image,pad-x+w/2,pad-y+h/2)
  g.restore();g.strokeStyle='#fff';g.lineWidth=6;g.stroke(shape)
  return c
}

