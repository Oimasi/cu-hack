import {CanvasTexture,CylinderGeometry,MeshBasicMaterial,MeshStandardMaterial,PlaneGeometry} from './three.min.js'
import {isLamp} from '../plans.js'

// Undo the table's clearance inset; keep the chair attached throughout lift/turn animations.
export function seatAt(g,table,{x,y,angle,size:[w,d]}){
  const [width,depth]=angle%180?[d,w]:[w,d]
  const dx=x+width/2-table.x,dz=-y-depth/2-table.z
  const a=table.angle*Math.PI/180,c=Math.cos(a),s=Math.sin(a)
  g.position.set((dx*c-dz*s)/table.sx,0,(dx*s+dz*c)/table.sz)
  g.rotation.y=(angle-table.angle)*Math.PI/180
  g.scale.set(1/table.sx,1,1/table.sz)
  return [x,y,width,depth,'seat']
}

export function chair(g,w,d,office,{box,round,mesh,taper,cushion,oak,sage,walnut}){
  const frame='#41494e:metal',cloth=office?'#708486:linen':sage+':linen'
  if(office){
    round(g,frame,0,23,0,3,40)
    for(let i=0;i<5;i++){
      const a=i*Math.PI*.4,span=Math.min(w,d)*.42,x=Math.sin(a)*span,z=Math.cos(a)*span
      box(g,frame,x/2,7,z/2,4,3,span,1).rotation.y=a
      round(g,frame,x,3,z,3,6)
    }
    box(g,frame,0,41,0,w*.78,4,d*.78,2)
    cushion(g,cloth,0,46,-2,w*.88,10,d*.86)
    box(g,frame,0,67,d*.41,w*.79,49,4,2).rotation.x=.075
    cushion(g,cloth,0,70,d*.34,w*.86,45,9).rotation.x=.1
    for(const s of [-1,1]){
      box(g,frame,s*w*.42,53,0,3,24,5,1)
      box(g,frame,s*w*.42,65,0,5,4,d*.49,2)
    }
  }else{
    for(const s of [-1,1]){
      for(const j of [-1,1]){
        const leg=mesh(g,taper,walnut,s*(w/2-5),21,j*(d/2-5))
        leg.scale.set(2.5,42,2.5);leg.rotation.set(-j*.065,0,Math.PI+s*.065)
      }
      box(g,oak,s*(w/2-6),61,d/2-5,3.5,40,4,1.5).rotation.x=.08
    }
    box(g,oak,0,42,0,w,4,d,2)
    cushion(g,cloth,0,46,-3,w-1,8,d-6)
    box(g,oak,0,78,d/2-3,w,16,5,2.5).rotation.x=.08
    cushion(g,cloth,0,78,d/2-6,w-5,13,4).rotation.x=.08
  }
}

// Centimetres, front at -Z. Scale only the model, never the pick rim or walk bounds.
export function furnish(name,width,depth,parent,{box,round,group,mesh,ball,taper,plant,cushion,oak,cream,ink,brass,sage,clay,walnut}){
  const steel='#526065:metal',chrome='#c6cdca:metal',black='#20272a',blue='#35667b',gold='#ecb34c',both=[-1,1]
  let g
  function size(w,d){
    g=group(parent,0,0,0)
    g.scale.set(width/w,1,depth/d)
  }
  const b=(...args)=>box(g,...args),r=(...args)=>round(g,...args)
  function finish(m){m.userData.finish=true;return m}
  if(isLamp(name)){
    // Catalogue size includes approach clearance, not the shade diameter.
    size(width,depth)
    g.scale.x=g.scale.z=Math.min(1,width/36,depth/36)
    r('#47382d:metal',0,1,0,13,2)
    r(brass,0,2.4,0,12.6,1.2)
    r(brass,0,5,0,3,5)
    r(brass,0,70,0,1.15,128)
    r('#916532:metal',0,133,0,2.5,8)
    const bulb=orb(new MeshStandardMaterial({color:'#fff8df',emissive:'#ffedbb',emissiveIntensity:1.4}),0,142,0,5,6)
    bulb.castShadow=false
    // The local Three bundle has no point lights. Keep the pool inside the clearance area.
    const canvas=document.createElement('canvas')
    canvas.width=canvas.height=64
    const ctx=canvas.getContext('2d'),fade=ctx.createRadialGradient(32,32,8,32,32,32)
    fade.addColorStop(0,'#ffda80aa');fade.addColorStop(1,'#ffda8000')
    ctx.fillStyle=fade;ctx.fillRect(0,0,64,64)
    const light=new MeshBasicMaterial({map:new CanvasTexture(canvas),transparent:true,depthWrite:false})
    light.addEventListener('dispose',()=>light.map.dispose())
    const pool=mesh(g,new PlaneGeometry(60,60),light,0,.5,0)
    pool.rotation.x=-Math.PI/2;pool.castShadow=false;pool.userData.ignorePick=true
    const shade=finish(mesh(g,new CylinderGeometry(12,18,28,48,1,true),'#ffda8b:linen',0,144,0))
    shade.material=new MeshStandardMaterial({map:shade.material.map,color:'#ffe3a3',side:2,transparent:true,opacity:.73,depthWrite:false})
    shade.castShadow=false
    for(const [radius,y] of [[18,130],[12,158]]){
      mesh(g,new CylinderGeometry(radius+.2,radius+.2,1,48,1,true),brass,0,y,0)
    }
    return g
  }
  function orb(c,x,y,z,a,h=a,d=a){
    const m=mesh(g,ball,c,x,y,z);m.scale.set(a,h,d);return m
  }
  function cone(c,x,y,z,a,h){
    const m=mesh(g,taper,c,x,y,z);m.scale.set(a,h,a);return m
  }
  function legs(w,d,h,c,s){
    for(const i of both)for(const j of both)b(c,i*w,h/2,j*d,s,h,s,.6)
  }
  function drawer(x,y,z,w,h,c=oak){
    b(c,x,y,z,w,h,3,.8)
    b(brass,x,y+2,z-2.5,Math.min(w*.42,18),1.6,2.4,.6)
  }
  function book(x,y,z){
    b(blue,x,y+.8,z,32,1.6,22,.7)
    for(const s of both)b(cream,x+7.6*s,y+1.9,z,15,.9,21,.4).rotation.z=s*.045
    b(clay,x+11,y+2.9,z,1,1,16).rotation.y=.24
  }
  function mug(x,y,z){
    r(clay,x,y+5,z,4.5,10);r('#503527',x,y+10,z,3.8,.3)
    for(const h of [2,8])b(clay,x+5.5,y+h,z,4,1.3,1.5)
    b(clay,x+7,y+5,z,1.5,7,1.5,.7)
  }
  if(/письмен|узкий рабоч|парта/i.test(name)){
    const child=/парта/i.test(name),narrow=/узкий/i.test(name),w=narrow?90:child?100:120,h=child?64:76
    size(w,narrow?50:60)
    const side=w/2-8
    b(oak,0,h-2,0,w,10,narrow?50:60,5).scale.y=.4
    b(walnut,0,h-5,0,w-8,3,41,1)
    if(narrow||child){
      legs(side,17,h-5,child?sage:walnut,5)
      drawer(0,h-11,-19,w-24,10)
    }else{
      for(const s of both){
        const leg=cone(walnut,50,36,s*18,3.7,72)
        leg.rotation.set(-s*.08,0,Math.PI+.09)
        r(brass,53,2,s*21,2.4,4)
      }
      b(walnut,-36,38,0,36,66,47,2)
      b(ink,-36,2.5,0,32,5,43)
      for(let j=0;j<3;j++)drawer(-36,16+j*21,-24,35,20)
    }
    b('#526763',7,h+.3,-6,50,.6,30,.3)
    book(7,h+.6,-6)
    r(sage,-w*.31,h+6,12,5,12)
    for(let i=0;i<5;i++)r([gold,clay,blue,cream,sage][i],-w*.31+i-2,h+12,12+i%2,.65,16+i).rotation.z=(2-i)*.12
    if(child){
      for(let i=0;i<3;i++)b([blue,cream,gold][i],31,h+1.5+3*i,12,21,3,16,.6).rotation.y=i*.12
    }else{
      const x=w*.34
      r(sage,x,h+1,13,8,2);r(brass,x,h+18,13,1,34)
      b(brass,x-6,h+35,13,14,2,2,.8)
      cone(sage,x-13,h+31,13,8,12).rotation.z=-.33
      r(cream,x-15,h+25.4,13,7,.6).rotation.z=-.33
      mug(-w*.32,h,-12)
    }
  }else if(/консол/i.test(name)){
    size(110,35)
    legs(50,13,74,steel,2.5)
    b(oak,0,16,0,98,2.5,30,1)
    b('#a36b4c:wood',0,78,0,110,16,31,2)
    for(const s of both)drawer(s*26,77,-15,51,11)
    plant(g,-34,86,0)
    b(blue,27,88,0,25,4,18,1).rotation.y=.18
    orb(cream,28,101,0,9,12,9);r(cream,28,114,0,4,9);r(walnut,28,118.6,0,3,.2)
  }else if(/верстак/i.test(name)){
    size(180,80)
    legs(79,26,84,steel,7)
    b(steel,0,16,0,158,5,56,.7);b(oak,0,19,0,152,2,48)
    b('#c39060:wood',0,87,3,180,6,74,1)
    b(ink,48,53,0,52,61,55,1)
    for(let i=0;i<4;i++)drawer(48,31+15*i,-28,50,14,blue)
    b(steel,0,114,36,164,50,4,1)
    for(const y of [100,125])b(chrome,0,y,33,156,2,3)
    for(let i=0;i<6;i++){
      const x=-65+i*12
      r(chrome,x,115,29,1,21);r(i%2?clay:gold,x,129,29,2.8,12)
    }
    for(let i=0;i<3;i++){
      const x=17+i*20
      b(walnut,x,112,29,3,30,4,1);b(chrome,x,127,29,16,6,6,1)
    }
    r(blue,-60,93,-22,13,6);b(blue,-60,101,-22,15,12,32,2)
    for(const z of [-35,-14])b(steel,-60,108,z,23,9,6,1)
    r(chrome,-60,99,-39,1,27).rotation.z=1.28
    b(gold,31,90.7,-9,73,1.4,5,.5).rotation.y=.13
  }else if(/швейн/i.test(name)){
    size(130,70)
    legs(56,26,72,steel,4);b(oak,0,74,0,130,4,70,2)
    drawer(-37,63,-29,36,15)
    b('#75929b:linen',-9,76.4,-5,42,.8,49,.4)
    b(cream,0,79,0,49,6,20,2);b(cream,-16,92,0,17,26,18,3)
    b(cream,0,105,0,47,15,18,4);b(cream,17,99,0,12,14,16,2)
    r(chrome,17,87,0,.8,11);r(steel,17,82.5,0,2,1)
    r(sage,-16,104,-10,5,3).rotation.x=Math.PI/2
    for(const [x,c] of [[-48,clay],[-37,gold],[-26,blue],[-12,sage]]){
      const y=x===-12?113:76,z=x===-12?0:20
      r(cream,x,y+6,z,3,12);r(c,x,y+5,z,4,9)
    }
    for(let i=0;i<3;i++)b([sage,cream,clay][i],43,77.5+3*i,3,30,3,42,1).rotation.y=i*.09
  }else if(/холодильник|шкаф-пенал/i.test(name)){
    const cold=/холодильник/i.test(name),c=cold?'#9eb1b0:metal':oak
    size(60,70)
    b(black,0,4,0,55,8,57)
    finish(b(c,0,98,4,60,184,62,3));b(ink,0,98,-26,58,182,2)
    for(const [y,h] of [[35,57],[128,124]]){
      finish(b(c,0,y,-29,60,h,6,2.6))
      b(cold?chrome:brass,24,y,-34,2,Math.min(h*.7,50),2,1)
    }
    if(cold){
      b(ink,0,151,-32,15,20,1,.5)
      for(const y of [146,149,155])b('#a1e4dc',0,y,-32.6,7,.8,.2)
    }
  }else if(/плита/i.test(name)){
    size(60,60)
    finish(b('#aeb6b6:metal',0,45,2,60,88,56,2))
    b(black,0,90,0,60,2,60,1)
    for(const i of both)for(const j of both){
      const a=i===j?11:8
      r(chrome,i*14,91.2,j*14,a,.4);r(ink,i*14,91.5,j*14,a-.8,.3)
      r(black,i*14,91.8,j*14,a-2,.3)
    }
    b(black,0,43,-27,58,61,3,1)
    b('#394246',0,39,-28.6,48,38,.5)
    for(const y of [25,31,37])b(steel,0,y,-29,43,.5,.3)
    b(chrome,0,67,-29,49,3,2,1)
    for(const x of [-21,-13,13,21])r(steel,x,81,-28,3,4).rotation.x=Math.PI/2
    b(black,0,81,-27,15,7,2,.8)
  }else if(/барный стул/i.test(name)){
    size(60,50)
    legs(23,18,70,walnut,4)
    b(brass,0,29,-18,46,3,3,1)
    b(walnut,0,70,0,58,4,48,2)
    b('#23594e:linen',0,75,-3,60,6,44,3)
    for(const s of both)b(walnut,s*23,85,21,4,30,4,1)
    b('#23594e:linen',0,98,21,60,20,8,4)
  }else if(/банкетк/i.test(name)){
    const sofa=/диван/i.test(name),back=sofa||/ресторан/i.test(name)
    const velvet=(sofa?'#98443e':back?'#23594e':'#bf7043')+':linen'
    const w=sofa?180:back?150:120,d=sofa?76:back?65:46
    size(w,d)
    legs(w/2-9,d/2-8,20,brass,4)
    b(walnut,0,23,0,w-6,13,d-6,3);b(brass,0,29,0,w-5,2,d-5,1)
    const span=w-(sofa?24:0),n=sofa?3:2
    for(let i=0;i<n;i++)b(velvet,span*((i+.5)/n-.5),38,back?-8:0,span/n-.6,18,d-(back?16:0),7)
    if(back){
      b(velvet,0,62,d/2-6,w,71,12,5)
      const count=Math.round(span/14)
      for(let i=0;i<count;i++){
        b(velvet,span*((i+.5)/count-.5),72,d/2-14,span/count,55,14,6).rotation.x=.1
      }
      if(sofa)for(const s of both){
        b(velvet,s*84,49,-5,12,42,65,6)
        cushion(g,'#f3d9aa:linen',s*61,64,5,34,38,16).rotation.set(.28,s*.38,s*.15)
      }
    }else for(const s of both)r(velvet,s*50,55,0,9,43).rotation.x=Math.PI/2
  }else if(/шкаф[- ]витрина/i.test(name)){
    size(160,40)
    const frame='#503729:wood',swatches=['#ad5b42','#dba664','#e8d2ae','#64877c','#40545b']
    b(black,0,5,0,150,10,34);b(frame,0,28,0,160,38,40,2)
    for(const s of both){
      drawer(s*39,28,-18,76,34,frame)
      b(frame,s*78,118,0,4,144,40)
      b(brass,s*75,118,-19,2,144,2)
    }
    b('#dbc9ae',0,118,18,153,144,3)
    for(let i=0;i<4;i++){
      const y=48+46*i
      b(i===3?frame:'#ede3d2',0,y,0,155,4,39,1);b(brass,0,y,-19,155,2,2)
      if(i===3)break
      for(let j=0;j<5;j++){
        const x=(j-2)*29,c=swatches[(j+i*2)%5]
        if(i===1){
          orb(c,x,y+14,0,10,13,10);r(c,x,y+28,0,5,9);r(brass,x,y+32,0,5.4,2)
        }else{
          b(c,x,y+18,5,24,32,4,1).rotation.x=.28
          b(walnut,x,y+4,0,25,4,12,1)
        }
        b(cream,x,y+2.6,-11,11,1,6)
      }
    }
    const pane=b('#afd5dd',0,117,-18,150,134,1)
    pane.material=Object.assign(pane.material.clone(),{transparent:true,opacity:.14,depthWrite:false})
    pane.castShadow=false
    b(brass,0,117,-19,2,134,2)
    for(const s of both)b(brass,s*4,106,-19,2,19,2,1)
  }else if(/барная стойка|стойка (выдачи|хостес|консультанта)|касса/i.test(name)){
    const bar=/барная/i.test(name),pickup=/выдачи/i.test(name),host=/хостес/i.test(name),cash=/касса/i.test(name)
    const w=bar?220:pickup?180:host?85:cash?120:150,h=bar||host?108:pickup?90:cash?96:80
    const front=bar?'#38534a':host?'#803d32':pickup?'#9b603a:wood':cash?'#324d59':'#bb9268:wood'
    size(w,70)
    b(black,0,5,0,w-16,10,50);b(brass,0,10,0,w-9,3,57,1)
    finish(b(front,0,(h+5)/2,1,w-8,h-16,58,4))
    if(bar||host){
      for(let x=6-w/2;x<=w/2-6;x+=6)finish(r(front,x,(h+5)/2,-28,2.7,h-18))
    }else for(const s of both)b(brass,s*w*.16,(h+5)/2,-28,1.3,h-17,1)
    b(brass,0,h-6,0,w-5,2,63,1);b(host?'#373836':'#e5dac6',0,h-2.5,0,w,5,70,2)
    if(bar){
      b(brass,0,19,-34,w-20,2,2,1)
      for(const s of both)b(brass,s*94,19,-30,2,2,8)
      b(steel,-39,h+3,0,74,6,47,2);b(black,-39,h+21,13,72,36,19,3)
      b(chrome,-39,h+34,0,76,18,42,4);b(black,-39,h+34,-21,68,10,2,1)
      for(const x of [-55,-23]){
        r(chrome,x,h+22,-11,6,7);b(black,x+8,h+22,-15,21,3,3,1).rotation.y=.38
        for(const dx of [-5,0,5])r(dx?cream:gold,x+dx,h+34,-22,1.4,1).rotation.x=Math.PI/2
        mug(x,h+6,-11)
        for(const z of [-8,8])r(cream,x,h+48,z,5,10)
      }
      for(const [x,c,height] of [[48,'#315047',30],[64,'#80402a',26],[80,'#537968',34]]){
        r(c,x,h+height/2,9,6,height);r(cream,x,h+11,9,6.1,10)
        r(c,x,h+height+4,9,2.5,9);r(brass,x,h+height+9,9,2.7,3)
      }
      for(const x of [30,53,76]){r(cream,x,h+1,-13,9,2);mug(x,h+2,-13)}
    }else if(pickup){
      for(const s of both)b(brass,s*82,h+24,15,3,48,3)
      b(walnut,0,h+48,14,172,4,31,2)
      for(const x of [-56,0,56]){
        b(ink,x,h+2,-9,48,4,36,2);r(cream,x,h+5,-9,15,3)
        orb(chrome,x,h+6,-9,14,11,14);r(brass,x,h+18,-9,2.5,4)
        for(let i=0;i<4;i++)r(cream,x,h+51+i*2,14,13,1.6)
      }
    }else if(host){
      book(8,h,-7);plant(g,-24,h,14)
      r(black,28,h+1,19,7,2);orb(brass,28,h+3,19,6,5,6);r(brass,28,h+9,19,1.6,3)
    }else{
      const x=cash?-20:-35
      b(steel,x,h+2,9,28,4,18,2);b(steel,x,h+15,10,6,28,5,1)
      b(black,x,h+29,6,46,30,4,2).rotation.x=.16
      b('#467582',x,h+29.4,3.8,42,26,.6).rotation.x=.16
      b(ink,x,h+1,-14,36,2,13,1)
      for(let i=0;i<3;i++)b(steel,x,h+2.2,-18+4*i,31,.5,2)
      if(cash){
        b(black,27,h+8,15,23,16,19,3);b(cream,27,h+18,14,14,7,1).rotation.x=.3
        b(ink,26,h+6,-14,15,12,23,3);b('#88ccc2',26,h+12,-9,12,1,9)
        for(const dx of [-4,0,4])for(let i=0;i<3;i++)b(i===2?sage:chrome,26+dx,h+12,-16-i*3,3,1,2)
      }else{
        book(23,h,-10);plant(g,56,h,15)
        for(let i=0;i<5;i++)b([clay,cream,gold,sage,blue][i],8+i*6,h+1+i*.35,17,14,2,19,1).rotation.y=.15*i
      }
    }
  }else if(/мойк|кухонный остров/i.test(name)){
    const sink=/мойк/i.test(name),w=sink?80:180,d=sink?60:90,h=90
    size(w,d)
    b(ink,0,5,0,w-16,10,d-16)
    b(oak,0,(h-7)/2,1,w-8,h-27,d-10,1)
    b(oak,0,h-10,d/2-6,w-8,13,4)
    for(const s of both)b(oak,s*(w/2-6),h-10,0,4,13,d-12)
    const n=sink?2:4
    for(let i=0;i<n;i++){
      const x=(i-(n-1)/2)*(w-9)/n
      finish(b(sage,x,(h+6)/2,5-d/2,(w-9)/n-1,h-15,3,.8))
      b(brass,x,h-14,2.5-d/2,16,1.6,2.4,.6)
    }
    {
      const x=sink?-10:-47
      // Recess the bowl below four countertop sections rather than painting a dark rectangle.
      for(const s of both){
        const span=w/2-21-s*x
        b(cream,x+s*(21+span/2),h-2,0,span,4,d,.4)
        b(cream,x,h-2,s*(d/4+8),42,4,d/2-16,.4)
        b(chrome,x+s*21,h-6,0,3,14,35,.6)
        b(chrome,x,h-6,s*16,42,14,3,.6)
      }
      b(steel,x,h-12,0,42,3,32,1);r(black,x,h-10,0,3,1)
      for(let i=0;i<5;i++)b(chrome,x+28+3*i,h+.6,0,1.5,1.2,33,.6)
      r(chrome,x,h+13,23,1.9,26);b(chrome,x,h+26,15,3.8,3.8,19,1.8);r(chrome,x,h+24,7,1.8,6)
      if(!sink){
        b('#b68050',41,h+1,0,49,2,32,1).rotation.y=.14
        cone(clay,42,h+7,0,15,10).rotation.z=Math.PI
        for(let i=0;i<5;i++)orb(i%2?gold:'#a9b866',42+7*Math.cos(i*1.26),h+13,7*Math.sin(i*1.26),4.8)
      }
    }
  }else if(/принтер/i.test(name)){
    size(70,50);legs(29,19,10,steel,4)
    b(oak,0,39,0,70,58,46,2)
    for(const y of [24,53])drawer(0,y,-22,67,27)
    b(ink,0,79,3,47,22,32,3);b(cream,0,91,3,46,4,32,1)
    b(black,0,77,-13,35,7,3);b(cream,0,75,-18,21,1,14)
    b(blue,14,86,-13,11,5,2,.7)
  }else if(/кроватк|манеж|двухъярус/i.test(name)){
    const bunk=/двухъярус/i.test(name),pen=/манеж/i.test(name),w=bunk?100:pen?120:60,d=bunk?210:120,h=bunk?165:pen?66:92
    size(w,d)
    const a=w/2-3,l=d/2-3
    legs(a,l,h,oak,5)
    for(const y of bunk?[33,134]:[pen?6:34]){
      b(oak,0,y,0,w-3,8,d-3,2)
      cushion(g,'#88aaa4:linen',0,y+9,0,w-9,13,d-9)
      if(!pen){
        cushion(g,'#fff8e9:linen',0,y+20,l-24,w*.7,12,32)
        b('#e5b878:linen',0,y+17,-d*.13,w-11,6,d*.55,3)
      }else for(let i=0;i<5;i++)orb([clay,gold,blue,cream,sage][i],30*Math.cos(i*2.4),29,28*Math.sin(i*2.4),8)
    }
    for(const s of both){
      b(oak,0,h,s*l,w,5,5,2);b(oak,s*a,h,0,5,5,d,2)
      if(!bunk){
        const base=pen?6:34
        for(let x=-a+10;x<a-4;x+=10)b(cream,x,(base+h)/2,s*l,3,h-base,3)
        for(let z=-l+10;z<l-4;z+=10)b(cream,s*a,(base+h)/2,z,3,h-base,3)
      }else{
        b(oak,0,96,s*l,w,5,4,1)
        b(oak,s*19,78,-l,4,156,5,1)
      }
    }
    if(bunk)for(let y=16;y<135;y+=22)b(oak,0,y,-l,39,4,5,1)
  }else if(/игрушек/i.test(name)){
    size(80,40)
    legs(34,14,8,walnut,6);b(oak,0,22,0,80,32,40,3)
    b(sage,0,38,0,78,3,38,1);b(ink,0,32,-20,18,4,1,.5)
    orb(gold,-21,48,0,12);b(clay,4,47,0,15,15,15,2).rotation.y=.45
    for(let i=0;i<4;i++)r([blue,gold,sage,clay][i],23,42+i*5,0,9-i*1.5,5)
  }else if(/беговая/i.test(name)){
    size(80,180)
    b(ink,0,10,0,78,16,180,4);b(black,0,18,0,59,2,176,1)
    for(const s of both){
      finish(b('#717c80:metal',s*35,18,0,9,5,177,2))
      b(clay,s*31,21,0,1,1,169)
      finish(b('#717c80:metal',s*35,66,47,7,108,9,2)).rotation.x=.17
      b(ink,s*35,103,30,7,6,60,3)
    }
    finish(b('#717c80:metal',0,22,70,74,14,35,5))
    b(steel,0,120,54,78,32,12,5).rotation.x=.55
    b(black,0,125,49,42,18,2,1).rotation.x=.55
    for(const x of [-10,0,10])b('#88d8cc',x,126,48,6,2,1).rotation.x=.55
    b(clay,0,110,40,9,4,4,1)
  }else if(/велотренаж/i.test(name)){
    size(60,120)
    for(const s of both){
      b(ink,0,5,s*43,56,9,10,3)
      finish(b('#a3b8b2:metal',0,41,11*s,10,81,12,3)).rotation.x=s*.38
      b(steel,0,88,30*s,6,58,7,2).rotation.x=s*.29
      b(ink,s*21,113,26,6,6,33,3)
      b(steel,s*11,33+s*7,-7,3,19,3,1);b(black,s*18,33+s*15,-7,14,3,10,1)
    }
    b(ink,0,10,0,10,9,93,2);b(steel,0,20,0,8,7,90,1)
    finish(r('#a3b8b2:metal',0,33,26,23,14)).rotation.z=Math.PI/2
    for(const s of both)r(ink,8*s,33,26,18,3).rotation.z=Math.PI/2
    r(black,0,33,-7,12,20).rotation.z=Math.PI/2
    cushion(g,black,0,106,-36,27,10,32);b(ink,0,113,39,48,6,6,3)
    b(black,0,121,39,21,15,5,2).rotation.x=.51
  }else if(/ударная установка/i.test(name)){
    size(160,140)
    finish(r(clay,0,29,25,29,46)).rotation.x=Math.PI/2
    for(const s of both)r(black,0,29,25+s*23,28,2).rotation.x=Math.PI/2
    for(const [x,y,z,a] of [[-47,48,-4,19],[47,49,1,21],[-17,73,25,15],[17,73,25,15]]){
      r(chrome,x,y/2,z,1.6,y);finish(r(clay,x,y,z,a,25))
      for(const s of both)r(chrome,x,y+s*12,z,a+1,3)
      r(cream,x,y+14,z,a,1)
    }
    for(const s of both){
      r(chrome,s*53,51,35,1.3,102);r(steel,s*53,2,35,13,3)
      r(brass,s*53,99,35,24,1.3).rotation.z=s*.16
      orb(brass,s*53,100,35,6,3,6)
    }
    r(steel,0,2,-44,17,4);r(chrome,0,23,-44,3,44);r(black,0,46,-44,18,8)
  }else if(/бильярд/i.test(name)){
    size(260,150)
    for(const i of both)for(const j of both){
      cone(walnut,i*100,33,j*53,12,66).rotation.z=Math.PI
      r(brass,i*100,3,j*53,8,6)
    }
    b('#96613d:wood',0,69,0,260,20,150,6)
    b('#236853',0,79,0,235,2,125,1)
    for(const s of both){
      b(walnut,s*123,80,0,13,5,131,2)
      for(const x of [-119,0,119])r(black,x,82,s*63,6,2)
      for(const i of both)b(walnut,i*59,80,s*69,110,5,12,2)
    }
    orb(cream,-61,83,4,3)
    for(let i=0;i<5;i++)for(let j=0;j<=i;j++)orb([gold,blue,clay,cream,black][(i+j)%5],47+i*5.4,83,(j-i*.5)*6.2,3)
    r('#e2bd82',-21,81,-33,1,139).rotation.z=Math.PI/2
  }
  return g
}
