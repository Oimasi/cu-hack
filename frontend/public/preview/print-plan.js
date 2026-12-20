import {rooms} from './zones.js'
import {seats,inSwing} from './seat-layout.js'

const ink='#293032',thin='#646e70'
const box=([x,y,X,Y],p=0)=>[Math.min(x,X)-p,Math.min(y,Y)-p,Math.max(x,X)+p,Math.max(y,Y)+p]
function line(c,x,y,X,Y){
 c.beginPath();c.moveTo(x,y);c.lineTo(X,Y);c.stroke()
}

function symbol(c,{name,size:[w,h]},{x,y,angle=0},finish,structure,u){
 c.save()
 const width=angle%180?h:w,height=angle%180?w:h
 // Walls have zero thickness in the source. Fit only the touching edges inside the ink.
 let l=0,b=0,r=0,t=0
 for(const [X,Y,A,B] of structure){
  if(X===A&&Math.min(Y,B)<y+height&&Math.max(Y,B)>y){
   if(X===x)l=8*u
   if(X===x+width)r=8*u
  }
  if(Y===B&&Math.min(X,A)<x+width&&Math.max(X,A)>x){
   if(Y===y)b=8*u
   if(Y===y+height)t=8*u
  }
 }
 c.translate(x+l,y+b);c.scale(1-(l+r)/width,1-(b+t)/height)
 c.translate(angle===90?h:angle===180?w:0,angle===180?h:angle===270?w:0)
 c.rotate(angle*Math.PI/180)
 c.strokeStyle=thin
 const inset=Math.min(4*u,w/10,h/10)
 c.translate(inset,inset);w-=2*inset;h-=2*inset
 function rect(x,y,W,H,r=1){
  c.beginPath();c.roundRect(x,y,W,H,r);c.stroke()
 }
 function circle(x,y,r){c.beginPath();c.arc(x,y,r,0,2*Math.PI);c.stroke()}
 const n=Math.max(1,Math.round(w/65)),step=w/n
 const soft=/диван|кресл|стул|банкетк/i.test(name)
 if(name==='seat'){
  rect(2,2,w-4,h-2,7);rect(0,0,w,7,3)
  if(width===48)for(const x of [0,w-4])rect(x,10,4,h/2,2)
 }else if(/ламп|торшер|светильник/i.test(name)){
  const r=Math.min(w,h)/2
  circle(w/2,h/2,r);circle(w/2,h/2,r*.65)
 }else{
  rect(0,0,w,h,soft?8:/обеден/i.test(name)?10:2)
  if(finish?.hex){c.save();c.globalAlpha=.13;c.fillStyle=finish.hex;c.fill();c.restore()}
  if(/кроват/i.test(name)){
   const count=w>105?2:1
   rect(3,4,w-6,h-8,5)
   for(let i=0;i<count;i++)rect((i+.09)*w/count,h*.75,.82*w/count,h*.19,5)
   line(c,3,h*.72,w-3,h*.72);line(c,3,h*.65,w-3,h*.65)
   line(c,3,h*.65,w*.25,h*.72)
  }else if(soft){
   for(let i=0;i<n;i++){
    const u=(w-16)/n
    rect(8+i*u,2,u,h*.74,5);rect(8+i*u,h*.74+2,u,h*.26-4,4)
   }
   for(const u of [1,w-8])rect(u,5,7,h-10,3)
  }else if(/пианино|фортепиано/i.test(name)){
   const key=w/28
   rect(0,0,w,h*.4)
   for(let i=1;i<28;i++){
    line(c,i*key,0,i*key,h*.4)
    if(i%7!==0&&i%7!==3)c.fillRect(i*key-key*.28,h*.16,key*.56,h*.24)
   }
  }else if(/обеден|кухонный стол/i.test(name)){
   for(const u of [.22,.78])for(const v of [.25,.75]){
    const r=Math.min(w,h)*.17
    circle(w*u,h*v,r);circle(w*u,h*v,r*.74)
   }
  }else if(/стол/i.test(name)){
   rect(w*.29,h*.76,w*.42,h*.09);rect(w*.37,h*.33,w*.26,h*.24)
   line(c,w*.4,h*.39,w*.6,h*.39);circle(w*.75,h*.45,3)
  }else{
   for(let i=0;i<n;i++){
    const u=i*step
    if(i)line(c,u,0,u,h)
    if(/шкаф/i.test(name)){
     line(c,u,0,u+step,h);line(c,u,h,u+step,0)
    }else line(c,u+step*.32,4,u+step*.68,4)
   }
  }
 }
 c.restore()
}

// Select free space within a room, accounting for the actual printed text width.
function areaLabel(c,room,obstacles,unit){
 const text=(room.area/10000).toLocaleString('ru')+' м²'
 for(const size of [25,20,16,12]){
  c.font=`${size*unit}px Arial`
  const w=c.measureText(text).width/2,h=size*unit/2
  let score=-Infinity,point
  for(const p of room.parts){
   for(let x=p.left+2.5;x<p.right;x+=5)for(let y=p.bottom+2.5;y<p.top;y+=5){
    let gap=Infinity
    for(const [l,b,r,t] of obstacles){
     gap=Math.min(gap,Math.max(l-x-w,x-r-w,b-y-h,y-t-h))
     if(gap<3*unit)break
    }
    const rank=gap-.25*Math.hypot(x-room.x,y-room.y)
    if(gap>=3*unit&&rank>score){score=rank;point=[x,y]}
   }
  }
  if(point){
   c.save();c.translate(...point);c.scale(1,-1);c.fillText(text,0,0);c.restore()
   return
  }
 }
}

function ruler(c,start,end,cuts,side,u){
 const y=side*48*u
 c.font=`${17*u}px Arial`
 c.strokeStyle=thin;c.fillStyle=ink;c.lineWidth=.85*u
 const marks=[start]
 for(const pos of [...new Set(cuts)].sort((a,b)=>a-b)){
  if(pos-marks.at(-1)>52*u&&end-pos>52*u)marks.push(pos)
 }
 marks.push(end)
 line(c,start-8*u,y,end+8*u,y)
 for(const [i,x] of marks.entries()){
  line(c,x,side*17*u,x,y+side*10*u)
  line(c,x-5*u,y-5*u,x+5*u,y+5*u)
  if(!i)continue
  const a=marks[i-1]
  c.save();c.translate((x+a)/2,y+side*15*u);c.scale(1,-1)
  c.fillText(((x-a)/100).toFixed(2).replace('.',',')+' м',0,0,x-a-4*u);c.restore()
 }
}

export async function planImage({a,plan,appearances,wallColor,variant='base',format='png',dimensions=true,furniture=true}){
 const selected=plan[variant]??plan
 const {remove=[],add=[]}=variant==='remodel'?selected:{}
 const walls=a.walls.filter(w=>!remove.includes(w.id)).concat(add)
 const xs=a.outline.map(p=>p[0]),ys=a.outline.map(p=>p[1])
 const left=Math.min(...xs),bottom=Math.min(...ys),right=Math.max(...xs),top=Math.max(...ys)
 const W=right-left,H=top-bottom,u=Math.max(W,H)/920,pad=(dimensions?94:45)*u
 const scale=3000/(Math.max(W,H)+2*pad),canvas=document.createElement('canvas')
 canvas.width=Math.round((W+2*pad)*scale);canvas.height=Math.round((H+2*pad)*scale)
 const c=canvas.getContext('2d')
 c.fillStyle='white';c.fillRect(0,0,canvas.width,canvas.height)
 c.scale(scale,-scale);c.translate(pad-left,-top-pad)
 c.textAlign='center';c.textBaseline='middle';c.fillStyle=ink
 const edges=a.outline.map((p,i)=>[...p,...a.outline[(i+1)%a.outline.length]])
 const structure=edges.concat(walls.map(w=>w.line))
 const obstacles=structure.map(l=>box(l,10*u))
 c.lineWidth=1.2*u
 if(furniture)for(const it of selected.items??[]){
  const f=a.furniture.find(f=>f.id===it.id)
  if(!f)throw Error('Не найдены размеры предмета мебели')
  const [w,h]=f.size,turned=(it.angle??0)%180!==0
  obstacles.push([it.x,it.y,it.x+(turned?h:w),it.y+(turned?w:h)])
  symbol(c,f,it,appearances?.[it.id],structure,u)
 }
 const chairBoxes=[]
 if(furniture)for(const seat of seats(a,selected)){
  const {x,y,size}=seat
  chairBoxes.push([x,y,x+size[0],y+size[1]])
  symbol(c,{name:'seat',size},seat,null,structure,u)
 }
 obstacles.push(...chairBoxes)
 c.strokeStyle=wallColor||ink;c.lineWidth=20*u
 c.beginPath();for(const p of a.outline)c.lineTo(...p)
 c.closePath();c.stroke()
 for(const {line:[x,y,X,Y],door:d,load_bearing} of walls){
  c.lineWidth=(load_bearing?16:9)*u
  if(!d)line(c,x,y,X,Y)
  else{line(c,x,y,d[0],d[1]);line(c,d[2],d[3],X,Y)}
 }
 c.strokeStyle=ink
 for(const [x,y,X,Y] of a.windows){
  const n=X-x+Y-y
  c.save();c.translate(x,y);if(x===X)c.rotate(Math.PI/2)
  c.fillStyle='white';c.fillRect(0,-11*u,n,22*u);c.lineWidth=1.5*u
  c.strokeRect(0,-7*u,n,14*u);line(c,0,0,n,0)
  for(const t of [4*u,n/2,n-4*u])line(c,t,-7*u,t,7*u)
  c.restore()
 }
 const floor=new Path2D()
 for(const p of a.outline)floor.lineTo(...p)
 floor.closePath()
 for(const d of [a.entry,...walls.map(w=>w.door)].filter(Boolean)){
  const [x,y,X,Y]=d,n=X-x+Y-y,vertical=x===X
  // The format has no handing. Prefer the interior side with a clear swing.
  const candidates=[]
  for(const side of [1,-1]){
   const dx=vertical?-side*n:0,dy=vertical?0:side*n
   const bounds=box([x,y,X+dx,Y+dy])
   const [l,b,r,t]=bounds
   c.save();c.resetTransform()
   const inside=c.isPointInPath(floor,(l+r)/2,(b+t)/2);c.restore()
   if(!inside)continue
   for(const reverse of [false,true]){
    if(chairBoxes.some(rect=>inSwing(rect,d,side,reverse)))continue
    const hx=reverse?X:x,hy=reverse?Y:y
    let cost=0
    for(const [L,B,R,T] of obstacles){
     const distance=Math.hypot(Math.max(0,L-hx,hx-R),Math.max(0,B-hy,hy-T))
     const coverage=Math.max(0,Math.min(r,R)-Math.max(l,L))*Math.max(0,Math.min(t,T)-Math.max(b,B))
     cost+=coverage*Math.max(0,1-distance/n)
    }
    candidates.push({side,bounds,cost,reverse})
   }
  }
  const swing=candidates.sort((a,b)=>a.cost-b.cost)[0]
  c.save();c.translate(x,y);if(vertical)c.rotate(Math.PI/2)
  if(d===a.entry){c.fillStyle='white';c.fillRect(0,-11*u,n,22*u)}
  if(swing){
   if(swing.reverse){c.translate(n,0);c.scale(-1,1)}
   obstacles.push(swing.bounds);c.scale(1,swing.side)
   c.lineWidth=2*u;c.strokeRect(0,0,3*u,n)
   c.lineWidth=1.1*u;c.beginPath();c.arc(0,0,n,0,Math.PI/2);c.stroke()
  }
  c.restore()
 }
 for(const zone of rooms({outline:a.outline,walls}))areaLabel(c,zone,obstacles,u)
 if(dimensions){
  const cuts=walls.map(w=>w.line).concat(a.windows,[a.entry])
  c.save();c.translate(0,top);ruler(c,left,right,[],1,u);c.restore()
  c.save();c.translate(0,bottom);ruler(c,left,right,xs.concat(cuts.flatMap(([x,y,X])=>x===X||y===bottom?[x,X]:[])),-1,u);c.restore()
  c.save();c.rotate(Math.PI/2);c.translate(0,-left);ruler(c,bottom,top,[],1,u)
  c.translate(0,-W);ruler(c,bottom,top,ys.concat(cuts.flatMap(([x,y,,Y])=>y===Y||x===right?[y,Y]:[])),-1,u);c.restore()
 }
 return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('Не удалось сохранить чертёж')),`image/${format}`,.97))
}
