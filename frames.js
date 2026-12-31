// Work on the eye strip of the aligned photograph, before changing its colours.
// The bridge plus lower rims distinguish spectacles from eyebrows and eyelashes.
export function findFrames(image,parts){
  const [, ,l,r]=parts
  const d=r.x-l.x,cx=(l.x+r.x)/2,cy=(l.y+r.y)/2
  const x0=Math.max(1,Math.round(cx-1.43*d)),y0=Math.max(1,Math.round(cy-.61*d))
  const w=Math.min(image.width-x0,Math.round(d*2.86)),h=Math.min(image.height-y0,Math.round(d*1.37))
  const pixels=image.getContext('2d').getImageData(x0,y0,w,h).data
  const intensity=new Uint8Array(w*h)
  const counts=new Uint32Array(256)
  for(let i=0;i<w*h;i++){
    const v=Math.round((pixels[4*i]*3+pixels[4*i+1]*5+pixels[4*i+2]*2)/10)
    intensity[i]=v
    counts[v]++
  }
  let level=0,mass=0
  while(mass<w*h*.73&&level<255)mass+=counts[level++]
  const score=new Uint8Array(w*h)
  const step=Math.max(4,Math.round(d*.066))
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=y*w+x
    const eye=x+x0<cx?l:r
    const dx=(x+x0-eye.x)/d,dy=(y+y0-eye.y)/d
    if((dx/.157)**2+(dy/.077)**2<1)continue
    const v=intensity[i]
    let ridge=0
    if(y>=step&&y<h-step&&x>=step&&x<w-step){
      for(const k of [step,step*w,step*(w+1),step*(w-1)])
        ridge=Math.max(ridge,Math.min(intensity[i-k],intensity[i+k])-v)
    }
    const contrast=(level-v)/Math.max(level,32)
    score[i]=Math.max(0,Math.min(255,Math.round(contrast*205+Math.min(65,ridge)*1.35)))
  }
  const frames={score,x0,y0,cx,cy,d,w,h}
  const labels=extract(frames,0),strong=extract(frames,-36)
  frames.detected=labels.detected||strong.detected
  frames.offset=strong.detected?-36:0
  frames.normal=strong.detected?strong.alpha:labels.alpha
  return frames
}

// Follow connected dark strokes, excluding the eye centres. A weak fringe is
// used only next to a strong stroke, so the original edge stays antialiased.
function extract({score,x0,y0,cx,cy,d,w,h},strength){
  const cut=134-strength
  const seen=new Uint8Array(w*h),queue=new Int32Array(w*h),alpha=new Uint8Array(w*h)
  let bridge=false,rims=0
  for(let start=0;start<w*h;start++){
    if(seen[start]||score[start]<cut)continue
    let n=1,min=w,max=0,top=h,bottom=0,across=0
    queue[0]=start;seen[start]=1
    for(let q=0;q<n;q++){
      const i=queue[q],x=i%w,y=Math.floor(i/w)
      min=Math.min(min,x);max=Math.max(max,x);top=Math.min(top,y);bottom=Math.max(bottom,y)
      if(Math.abs(x+x0-cx)<.155*d&&Math.abs(y+y0-cy)<.33*d)across++
      for(let b=-1;b<=1;b++)for(let a=-1;a<=1;a++){
        const j=i+b*w+a
        if(x+a<0||x+a>=w||j<0||j>=w*h||seen[j]||score[j]<cut)continue
        queue[n++]=j;seen[j]=1
      }
    }
    const dx=(max-min)/d,dy=(bottom-top)/d
    if(across>.003*d*d&&dx>.22)bridge=true
    if(bottom+y0>cy+.195*d&&dx>.3&&dy>.12)rims++
    if(n<d*.36||Math.max(dx,dy)<.195)continue
    if(dx<.22&&dy<.4&&across===0)continue
    if(dx<.45&&dy<.19&&across===0&&bottom+y0<cy+.13*d)continue
    for(let q=0;q<n;q++){
      const i=queue[q]
      alpha[i]=255
      for(let b=-1;b<=1;b++)for(let a=-1;a<=1;a++){
        const j=i+b*w+a
        if(j>=0&&j<alpha.length)alpha[j]=Math.max(alpha[j],Math.min(255,Math.max(0,score[j]-cut+67)*4))
      }
    }
  }
  // Close tiny interruptions from reflective highlights and soften the mask.
  const limit=Math.round(.095*d)
  for(let y=0;y<h;y++){
    let last=-limit
    for(let x=0;x<w;x++){
      if(alpha[y*w+x]<205)continue
      if(x-last<=limit&&last>=0)alpha.fill(255,y*w+last,y*w+x)
      last=x
    }
  }
  for(const gap of [5,3]){
    for(let y=gap;y<h-gap;y++)for(let x=gap;x<w-gap;x++){
      const i=y*w+x
      if(alpha[i]>200)continue
      if((alpha[i+gap]>210&&alpha[i-gap]>210)||(alpha[i+gap*w]>210&&alpha[i-gap*w]>210))alpha[i]=255
    }
  }
  for(let pass=0;pass<2;pass++){
    const source=alpha.slice()
    for(let i=w+1;i<alpha.length-w-1;i++)
      alpha[i]=(4*source[i]+source[i-1]+source[i+1]+source[i-w]+source[i+w])/8
  }
  return {alpha,detected:bridge&&rims>=1}
}

export function applyFrames(face){
  if(!face.frames||!face.keepFrames){face.overlay=null;return}
  const {w,h,x0,y0}=face.frames
  const alpha=face.sensitivity?extract(face.frames,face.frames.offset+face.sensitivity).alpha:face.frames.normal
  const overlay=document.createElement('canvas')
  overlay.width=w;overlay.height=h
  const g=overlay.getContext('2d',{willReadFrequently:true})
  const frame=face.image.getContext('2d').getImageData(x0,y0,w,h)
  for(let i=0;i<alpha.length;i++)frame.data[i*4+3]=alpha[i]
  g.putImageData(frame,0,0)
  face.overlay=overlay
  for(const stroke of face.strokes||[])retouch(face,stroke)
}

export function retouch(face,{erase,points,width}){
  const {x0,y0}=face.frames
  const g=face.overlay.getContext('2d')
  g.save()
  g.translate(-x0,-y0)
  g.globalCompositeOperation=erase?'destination-out':'source-over'
  g.lineWidth=width
  g.lineCap=g.lineJoin='round'
  g.strokeStyle=erase?'black':g.createPattern(face.image,'no-repeat')
  g.beginPath()
  g.moveTo(...points[0])
  for(const pair of points)g.lineTo(...pair)
  if(points.length===1)g.lineTo(points[0][0]+.01,points[0][1])
  g.stroke()
  g.restore()
}

export function frameLayer(face,ctx){
  if(face.overlay)ctx.drawImage(face.overlay,face.frames.x0,face.frames.y0)
}

// Keep the rim on the face rather than duplicating it on each movable cutout.
export function stickerSource(face,base){
  if(!face.overlay)return face.image
  const photo=document.createElement('canvas')
  photo.width=face.image.width;photo.height=face.image.height
  const ctx=photo.getContext('2d')
  ctx.drawImage(face.image,0,0)
  ctx.globalCompositeOperation='destination-out'
  frameLayer(face,ctx)
  ctx.globalCompositeOperation='destination-over'
  ctx.drawImage(base,0,0)
  return photo
}
