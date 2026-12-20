const overlaps=([x,y,X,Y],[l,b,r,t])=>x<r&&X>l&&y<t&&Y>b

export function inSwing(rect,[x,y,X,Y],side=1,reverse=false){
 const n=X-x+Y-y,dx=x===X?-side*n:0,dy=y===Y?side*n:0
 if(!overlaps(rect,[Math.min(x,x+dx),Math.min(y,y+dy),Math.max(X,X+dx),Math.max(Y,Y+dy)]))return false
 const [l,b,r,t]=rect,hx=reverse?X:x,hy=reverse?Y:y
 return Math.hypot(Math.max(0,l-hx,hx-r),Math.max(0,b-hy,hy-t))<n
}

// Derived visual children only. Never append to the solver's items.
export function seats(a,{items=[],remove=[],add=[]}={}){
 const tables=[],occupied=[],result=[]
 for(const {id,x,y,angle=0} of items){
  const {name,size}=a.furniture.find(f=>f.id===id)
  if(/стул|стуль|банкетк|скамь|chair|bench|офисное кресло|рабочее кресло/i.test(name))return []
  const [w,h]=angle%180?[size[1],size[0]]:size
  occupied.push([x,y,x+w,y+h])
  const dining=/обеден|кухонный стол|dining/i.test(name)&&/стол|table/i.test(name)
  const places=Number(name.match(/учебный стол на ([23]) мест/i)?.[1])
  if(places||dining||/письмен|рабочий стол|компьютерный стол|стол преподавателя|парт[аы]|desk/i.test(name))tables.push({id,x,y,w,h,angle,dining,places})
 }
 if(!tables.length)return []
 const walls=a.walls.filter(w=>!remove.includes(w.id)).concat(add)
 const edges=a.outline.map((p,i)=>[...p,...a.outline[(i+1)%a.outline.length]])
 for(const [x,y,X,Y] of edges.concat(walls.map(w=>w.line)))occupied.push([Math.min(x,X),Math.min(y,Y),Math.max(x,X),Math.max(y,Y)])
 const [ex,ey,X]=a.entry
 const side=ex===X?(ex?1:-1):(ey?-1:1)
 for(const {id,x,y,w,h,angle,dining,places} of tables){
  const zone=dining?50:60,size=dining?44:48
  const count=places||(dining?2:1)
  for(const front of dining?(w>=h?[0,180]:[90,270]):[angle]){
   for(let i=0;i<count;i++){
    const fraction=(i+.5)/count
    const cx=x+(front===90?-zone/2:front===270?w+zone/2:w*fraction)
    const cy=y+(front===180?-zone/2:front===0?h+zone/2:h*fraction)
    const rect=[cx-zone/2,cy-zone/2,cx+zone/2,cy+zone/2]
    if(occupied.some(box=>overlaps(rect,box)))continue
    if(edges.filter(([u,v,,V])=>u>cx&&(v>cy)!==(V>cy)).length%2===0)continue
    if(inSwing(rect,a.entry,side)||walls.some(w=>w.door&&inSwing(rect,w.door)))continue
    occupied.push(rect)
    result.push({id,x:cx-size/2,y:cy-size/2,angle:(front+180)%360,size:[size,size]})
   }
  }
 }
 return result
}
