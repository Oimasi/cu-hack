// Split the orthogonal plan at exact wall coordinates, not at door jambs.
export function rooms({outline,walls},{remove=[],add=[]}={}){
 const lines=walls.filter(w=>!remove.includes(w.id)).concat(add).map(w=>w.line)
 const axis=i=>[...new Set([...outline.map(p=>p[i]),...lines.flatMap(l=>[l[i],l[i+2]])])].sort((a,b)=>a-b)
 const xs=axis(0),ys=axis(1),cells=new Map(),zones=[]
 for(let i=1;i<xs.length;i++)for(let j=1;j<ys.length;j++){
  const left=xs[i-1],right=xs[i],bottom=ys[j-1],top=ys[j]
  const x=(left+right)/2,y=(bottom+top)/2
  if(outline.filter(([u,v],k)=>u>x&&(v>y)!==(outline[(k+1)%outline.length][1]>y)).length%2)
   cells.set(`${i},${j}`,{i,j,left,right,bottom,top,x,y})
 }
 for(const [key,first] of cells){
  cells.delete(key)
  const parts=[first]
  let area=0,cx=0,cy=0
  for(const {i,j,left,right,bottom,top,x,y} of parts){
   const size=(right-left)*(top-bottom)
   area+=size;cx+=x*size;cy+=y*size
   for(const [u,v,X,Y] of [[i-1,j,left,y],[i+1,j,right,y],[i,j-1,x,bottom],[i,j+1,x,top]]){
    const neighbor=`${u},${v}`
    if(!cells.has(neighbor)||lines.some(([a,b,c,d])=>X>=a&&X<=c&&Y>=b&&Y<=d))continue
    parts.push(cells.get(neighbor));cells.delete(neighbor)
   }
  }
  zones.push({area,parts,x:cx/area,y:cy/area})
 }
 return zones
}

export async function placeLabels(svg,zones,{outline,walls},{add=[]}={}){
 if(!svg.isConnected)return
 const motion=svg.parentNode.getAnimations({subtree:true})
 await Promise.allSettled(motion.map(a=>a.finished))
 if(!svg.isConnected)return
 const floor=svg.querySelector('polygon'),bounds=floor.getBoundingClientRect()
 const {height}=floor.getBBox(),scale=bounds.height/height
 if(!scale)return
 // Full segments also reserve the dashed remnants of demolished walls.
 const edges=outline.map((p,i)=>[...p,...outline[(i+1)%outline.length]])
 const obstacles=edges.concat(walls.concat(add).map(w=>w.line)).map(([x,y,X,Y])=>
  [Math.min(x,X)-10,Math.min(y,Y)-10,Math.max(x,X)+10,Math.max(y,Y)+10])
 // Rendered boxes include rotated furniture and the entire door sweep.
 for(const el of svg.querySelectorAll('.item .hit,.seat,.structure > g')){
  const b=el.getBoundingClientRect()
  obstacles.push([(b.left-bounds.left)/scale,(bounds.bottom-b.bottom)/scale,(b.right-bounds.left)/scale,(bounds.bottom-b.top)/scale])
 }
 for(const zone of zones){
  const fontSize=Math.max(23,Math.min(34,11/scale))
  svg.insertAdjacentHTML('beforeend',`<text class="zone" style="animation:none;font-size:${fontSize}px" text-anchor="middle">${(zone.area/10000).toLocaleString('ru')} м²</text>`)
  const label=svg.lastElementChild,box=label.getBBox()
  let best=-Infinity,point
  for(const part of zone.parts){
   for(let x=part.left+2.5;x<part.right;x+=5)for(let y=part.bottom+2.5;y<part.top;y+=5){
    let gap=Infinity
    for(const [l,b,r,t] of obstacles){
     gap=Math.min(gap,Math.max(Math.max(l-x,x-r)-box.width/2,Math.max(b-y,y-t)-box.height/2))
     if(gap<7)break
    }
    const score=gap-.15*Math.hypot(x-zone.x,y-zone.y)
    if(gap>=7&&score>best){best=score;point={x,y}}
   }
  }
  if(!point){label.remove();continue}
  label.setAttribute('x',point.x-box.x-box.width/2)
  label.setAttribute('y',height-point.y-box.y-box.height/2)
  if(motion.length)label.animate([{opacity:0},{opacity:1}],300)
 }
}
