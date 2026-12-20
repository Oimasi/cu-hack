function area(points){
  return Math.abs(points.reduce((sum,[x,y],i)=>{
    const [u,v]=points[(i+1)%points.length]
    return sum+x*v-y*u
  },0))/2
}

export async function drawingDraft(url,hints){
  if(!/^data:image\/(png|jpe?g|webp);base64,/i.test(url))return null
  const image=new Image()
  image.src=url
  try {await image.decode()} catch {return null}
  const canvas=document.createElement('canvas'), ctx=canvas.getContext('2d')
  const ratio=Math.min(1,1400/Math.max(image.width,image.height))
  const w=canvas.width=Math.round(image.width*ratio), h=canvas.height=Math.round(image.height*ratio)
  const size=Math.min(w,h)
  if(!ctx||size<120)return null
  ctx.fillStyle='white';ctx.fillRect(0,0,w,h);ctx.drawImage(image,0,0,w,h)
  const pixels=ctx.getImageData(0,0,w,h).data, mask=new Uint8Array(w*h)
  let paper=0,dark=0
  for(let i=0;i<mask.length;i++){
    const value=(pixels[4*i]+pixels[4*i+1]+pixels[4*i+2])/3
    paper+=value>220
    dark+=mask[i]=value<165
  }
  if(paper<w*h*.5||dark>w*h*.32)return null

  function lines(vertical){
    const n=vertical?h:w, bands=[]
    for(let k=3;k<(vertical?w:h)-3;k++){
      const runs=[]
      let total=0,start=0
      for(let j=0;j<=n;j++){
        if(j<n&&mask[vertical?j*w+k:k*w+j])continue
        if(j-start>=size*.055){runs.push([start,j]);total+=j-start}
        start=j+1
      }
      if(total<size*.135)continue
      let band=bands.at(-1)
      if(!band||k>band.end+1)bands.push(band={start:k,total:0})
      band.end=k
      if(total>band.total)Object.assign(band,{runs,total,k})
    }
    return bands.filter(b=>b.end>b.start).map(b=>({vertical,runs:b.runs,
      pos:b.end-b.start>size*.11?b.k:Math.round((b.start+b.end)/2),thickness:b.end-b.start+1}))
  }
  const xs=lines(true),ys=lines(false)
  const outer=bands=>bands.filter(b=>b.thickness>=size*.007&&b.runs.reduce((sum,[a,z])=>sum+z-a,0)>size*.17)
  const horizontal=outer(ys),vertical=outer(xs)
  if(horizontal.length<2||vertical.length<2)return null
  const top=horizontal[0],bottom=horizontal.at(-1)
  const sides=vertical.filter(b=>b.runs.some(([a,z])=>a<bottom.pos&&z>top.pos))
  if(sides.length<2)return null
  const left=sides[0],right=sides.at(-1)
  const width=right.pos-left.pos,height=bottom.pos-top.pos,long=Math.max(width,height)
  if(Math.min(width,height)<size*.32||width*height<w*h*.16)return null

  // A real setback needs two perpendicular returns, not just a break for a window.
  const corners=[[left.pos,top.pos],[right.pos,top.pos],[right.pos,bottom.pos],[left.pos,bottom.pos]]
  for(const [x,y] of corners){
    const row=y===top.pos?top:bottom,col=x===left.pos?left:right
    const dx=x===left.pos?1:-1,dy=y===top.pos?1:-1
    const xEnd=dx>0?row.runs[0][0]:row.runs.at(-1)[1]
    const yEnd=dy>0?col.runs[0][0]:col.runs.at(-1)[1]
    if((xEnd-x)*dx<long*.095||(yEnd-y)*dy<long*.095)continue
    const near=(bands,end,mid)=>bands.filter(b=>Math.abs(b.pos-end)<long*.055&&b.runs.some(([a,z])=>a<=mid+long*.08&&mid-long*.08<=z))
      .sort((a,b)=>b.thickness-a.thickness||Math.abs(a.pos-end)-Math.abs(b.pos-end))[0]
    const vx=near(xs,xEnd,(y+yEnd)/2),hy=near(ys,yEnd,(x+xEnd)/2)
    if(!vx||!hy||Math.abs(x-vx.pos)>width*.5||Math.abs(y-hy.pos)>height*.65)continue
    const i=corners.findIndex(([a,b])=>a===x&&b===y)
    const steps=[[vx.pos,y],[vx.pos,hy.pos],[x,hy.pos]]
    corners.splice(i,1,...(dx===dy?steps.reverse():steps))
    break
  }
  const boundary=corners.map(([x,y],i)=>{
    const [u,v]=corners[(i+1)%corners.length],vertical=x===u
    return {vertical,pos:vertical?x:y,a:vertical?Math.min(y,v):Math.min(x,u),b:vertical?Math.max(y,v):Math.max(x,u)}
  })
  const bands=[...xs,...ys]
  const gaps=[]
  for(const {runs} of bands)for(let i=1;i<runs.length;i++){
    const gap=runs[i][0]-runs[i-1][1]
    if(gap>long*.055&&gap<long*.125)gaps.push(gap)
  }
  const valid=(p,n)=>Array.isArray(p)&&p.length===n&&p.every(v=>Number.isFinite(v)&&v>=0&&v<=2000)
  const outline=hints?.outline
  const source=Array.isArray(outline)&&outline.length>=4&&outline.length<=10200&&outline.every(p=>valid(p,2))?outline:null
  const target=Number.isFinite(hints?.area)&&hints.area>0?hints.area*10000:source&&area(source)
  // Short gaps often measure only part of a door. Limit their influence on
  // a typical 10 m span; a narrow footprint need not imply a longer flat.
  const gap=gaps.sort((a,b)=>a-b)[Math.floor(gaps.length/2)]
  const estimate=gap?(3*1000/long+80/gap)/4:1000/long
  const scale=target?Math.sqrt(target/area(corners)):estimate
  if(!(scale>0&&scale*long<=2005))return null
  const walls=[]
  while(walls.length<12){
    let best=null
    for(const band of bands){
      const {vertical,pos,runs}=band
      const edges=[...boundary,...walls]
      const stops=edges.filter(e=>e.vertical!==vertical&&e.a<=pos&&pos<=e.b).map(e=>e.pos).sort((a,b)=>a-b)
      for(let j=1;j<stops.length;j++){
        const a=stops[j-1],b=stops[j],mid=(a+b)/2
        if((b-a)*scale<120)continue
        const parallel=edges.filter(e=>e.vertical===vertical&&e.a<b&&e.b>a)
        if(parallel.some(e=>Math.abs(e.pos-pos)*scale<(boundary.includes(e)?60:100)))continue
        if(parallel.filter(e=>boundary.includes(e)&&e.pos<pos&&e.a<=mid&&e.b>mid).length%2!==1)continue
        const support=runs.reduce((sum,[s,t])=>sum+Math.max(0,Math.min(t,b)-Math.max(s,a)),0)
        if(support<(b-a)*.53||band.thickness<long*.005)continue
        const score=support*Math.min(band.thickness,5)**.35
        if(!best||score>best.score)best={vertical,pos,a,b,score}
      }
    }
    if(!best)break
    walls.push(best)
  }
  if(!walls.length||(!gaps.length&&corners.length===4))return null

  const grid=n=>10*Math.round(n*scale/10)
  const point=([x,y])=>[grid(x-left.pos),grid(bottom.pos-y)]
  const segment=({vertical,pos,a,b})=>vertical?[...point([pos,b]),...point([pos,a])]:[...point([a,pos]),...point([b,pos])]
  // Reserve junctions first so no T touches a door, even after snapping to the grid.
  function opening(edge){
    const {vertical,pos,a,b}=edge
    const stops=[a,...walls.filter(w=>w.vertical!==vertical&&w.a<=pos&&w.b>=pos&&w.pos>a&&w.pos<b).map(w=>w.pos),b].sort((a,b)=>a-b)
    let best=null
    const {runs,thickness}=bands.find(r=>r.vertical===vertical&&r.pos===pos)
    for(let i=1;i<stops.length;i++){
      const lo=stops[i-1],hi=stops[i]
      for(let s=lo+12/scale;s+102/scale<=hi;s+=5/scale){
        const t=s+90/scale
        const ink=runs.reduce((sum,[p,q])=>sum+Math.max(0,Math.min(q,t)-Math.max(p,s)),0)
        let filled=0
        const radius=Math.min(5,Math.floor(thickness/2))
        for(let j=Math.ceil(s);j<t;j++)for(let k=pos-radius;k<=pos+radius;k++)filled+=mask[vertical?j*w+k:k*w+j]
        const score=ink*scale+filled*scale/(2*radius+1)+Math.abs(s+t-lo-hi)/long
        if(!best||score<best.score)best={score,line:segment({...edge,a:s,b:t})}
      }
    }
    return best
  }
  const partitions=walls.map((w,i)=>({id:`W${i+1}`,load_bearing:false,line:segment(w),door:opening(w)?.line}))
  if(partitions.some(w=>!w.door))return null
  const bounds=[grid(width),grid(height)]
  if(Math.max(...bounds)>2000)return null
  const extents=source&&bounds.map((_,i)=>Math.max(...source.map(p=>p[i])))
  const edges=boundary.map(segment)
  const reserved=partitions.map(w=>w.line),windows=[]
  function project(line,door=false){
    if(!extents||!valid(line,4))return null
    const i=line[0]===line[2]?1:0,j=1-i
    if(line[j]!==line[j+2]||line[i]>=line[i+2]||!extents[i]||!extents[j])return null
    const snap=k=>10*Math.round(line[k]*bounds[k%2]/extents[k%2]/10)
    const pos=snap(j),start=snap(i),end=snap(i+2)
    let best=null
    for(const edge of edges){
      const fixed=edge[j]
      if(fixed!==edge[j+2]||Math.abs(fixed-pos)>bounds[j]*.08)continue
      let spans=[[edge[i],edge[i+2]]]
      for(const other of [...reserved,...windows]){
        if(other[j]>fixed||other[j+2]<fixed)continue
        spans=spans.flatMap(([a,b])=>[[a,Math.min(b,other[i]-10)],[Math.max(a,other[i+2]+10),b]]).filter(([a,b])=>b>a)
      }
      for(const [a,b] of spans){
        const lo=Math.max(a,start),hi=Math.min(b,end)
        if(hi<=lo||b-a<(door?90:60))continue
        const s=door?Math.max(a,Math.min(b-90,10*Math.round((start+end-90)/20))):lo
        const t=door?s+90:hi
        if(t-s<60)continue
        const score=hi-lo-Math.abs(fixed-pos)
        if(!best||score>best.score)best={score,line:i?[fixed,s,fixed,t]:[s,fixed,t,fixed]}
      }
    }
    return best?.line
  }
  const entry=project(hints?.entry,true)??boundary.map(opening).filter(Boolean).sort((a,b)=>a.score-b.score)[0]?.line
  if(!entry)return null
  reserved.push(entry)
  if(Array.isArray(hints?.windows))for(const window of hints.windows.slice(0,100)){
    const line=project(window)
    if(line)windows.push(line)
  }
  return {id:'drawing',name:'Черновик по чертежу',outline:corners.map(point).reverse(),entry,
    windows,walls:partitions,furniture:[],wishes:[]}
}
