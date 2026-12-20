// Local Three.js r187 + OrbitControls and RoundedBoxGeometry; see LICENSE-three.txt.
import * as T from './three.min.js'
import {meetingKind} from '../plans.js'
import { createWalk } from './walk.js'

const cream='#fff8e9', ink='#303b3c', walnut='#815237', clay='#c76e4d', sage='#55867e', brass='#d7a051'
const clamp=x=>Math.min(1,Math.max(0,x))
const ease=x=>1-(1-clamp(x))**3

function surface(kind){
  const c=document.createElement('canvas'), ctx=c.getContext('2d')
  c.width=c.height=kind==='floor'?1024:256
  let seed=127
  const rand=()=> (seed=seed*16807%2147483647)/2147483647
  const s=c.width
  if(kind==='linen'){
    ctx.fillStyle='white';ctx.fillRect(0,0,s,s)
    for(let i=0;i<20000;i++){
      ctx.fillStyle=`rgba(60,40,30,${rand()*.15})`;ctx.fillRect(rand()*s,rand()*s,1,3)
    }
  }else{
    const h=kind==='floor'?32:s
    for(let y=0;y<s;y+=h){
      for(let x=-Math.floor(rand()*240);x<s;x+=256){
        ctx.fillStyle=`hsl(32 46% ${72+rand()*9}%)`;ctx.fillRect(x,y,256,h)
        ctx.strokeStyle='#7d512f61';ctx.strokeRect(x,y,256,h)
        for(let i=0;i<h*3;i++){
          ctx.fillStyle=`rgba(108,61,25,${rand()*.16})`
          ctx.fillRect(x+rand()*175,y+rand()*h,rand()*80,.85)
        }
      }
    }
  }
  const map=new T.CanvasTexture(c)
  map.colorSpace=T.SRGBColorSpace;map.wrapS=map.wrapT=T.RepeatWrapping
  if(kind==='floor')map.repeat.set(1/560,1/560)
  map.anisotropy=4
  return map
}

// Mesh.raycast copies the world ray into its own local ray. Unprojecting both
// clipping planes works for both cameras without bundling another Three build.
function pointerRay(canvas,view,e){
  const rect=canvas.getBoundingClientRect()
  const x=2*(e.clientX-rect.left)/rect.width-1,y=1-2*(e.clientY-rect.top)/rect.height
  const origin=new T.Vector3(x,y,-1).unproject(view)
  const direction=new T.Vector3(x,y,1).unproject(view).sub(origin)
  return {near:0,far:direction.length(),ray:{origin,direction:direction.normalize()}}
}
function hitItem(canvas,scene,view,e){
  const caster=pointerRay(canvas,view,e)
  const hits=[]
  scene.traverseVisible(o=>{
    if(o.isMesh&&!o.userData.ignorePick)o.raycast(caster,hits)
  })
  return hits.sort((a,b)=>a.distance-b.distance)[0]?.object.parent.userData.itemId??null
}

const validHex=hex=>typeof hex==='string'&&/^#[0-9a-f]{6}$/i.test(hex)
export function mount3D(container,apartment,plan,{onSelect,onMove,appearances={},wallColor}={}){
  const root=document.createElement('div')
  root.style.cssText='position:relative;width:100%;height:100%;overflow:hidden;isolation:isolate;color:var(--ink,#222d2b)'
  container.append(root)
  let renderer
  try{renderer=new T.WebGLRenderer({antialias:true,alpha:true})}catch{
    root.textContent='Для обзора в 3D нужен WebGL 2. Откройте план в 2D.'
    return Object.assign(()=>root.remove(),{select(){},setColor(){},setPosition(){},setWallColor(){}})
  }
  const canvas=renderer.domElement
  canvas.style.cssText='position:absolute;inset:0;width:100%;height:100%;cursor:grab;touch-action:none'
  canvas.setAttribute('aria-label',`${apartment.name}. Перетащите для вращения, используйте колесо или два пальца для масштаба.`)
  root.append(canvas)
  renderer.setPixelRatio(Math.min(devicePixelRatio,2))
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap
  const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,1,6000)
  const {outline,windows,entry,furniture}=apartment
  const xs=outline.map(p=>p[0]),ys=outline.map(p=>p[1])
  const cx=(Math.min(...xs)+Math.max(...xs))/2,cy=(Math.min(...ys)+Math.max(...ys))/2
  const W=Math.max(...xs)-Math.min(...xs),D=Math.max(...ys)-Math.min(...ys),span=Math.hypot(W,D)
  const stage=new T.Group();stage.position.set(-cx,0,cy);scene.add(stage)
  const sun=new T.DirectionalLight('#fff1db',2.1)
  sun.position.set(-span*.48,span,span*.36);sun.castShadow=true
  Object.assign(sun.shadow.camera,{left:-span*.7,right:span*.7,top:span*.7,bottom:-span*.7,near:1,far:span*3})
  sun.shadow.mapSize.set(2048,2048);sun.shadow.normalBias=.65;sun.shadow.radius=8
  const fill=new T.DirectionalLight('#e2f2ff',.32)
  fill.position.set(1,.6,-1)
  scene.add(sun,fill,new T.HemisphereLight('#fffaff','#e9d4c2',1.68))
  const maps={floor:surface('floor'),wood:surface('wood'),linen:surface('linen')}
  const materials=new Map(),geometries=new Map()
  function material(color){
    if(typeof color!=='string')return color
    if(!materials.has(color)){
      const [tint,map]=color.split(':')
      materials.set(color,new T.MeshStandardMaterial({color:tint,map:maps[map]||null,roughness:.82}))
    }
    return materials.get(color)
  }
  const oak='#e9cfaf:wood', fabric=c=>c+':linen'
  function group(parent,x,y,z){
    const g=new T.Group();g.position.set(x,y,z);parent.add(g);return g
  }
  function mesh(parent,geo,color,x,y,z){
    const m=new T.Mesh(geo,Array.isArray(color)?color.map(material):material(color))
    m.position.set(x,y,z);m.castShadow=m.receiveShadow=true;parent.add(m);return m
  }
  function box(g,c,x,y,z,w,h,d,r=0){
    const key=r?[w,h,d,r].join():0
    if(!geometries.has(key))geometries.set(key,r?new T.RoundedBoxGeometry(w,h,d,2,r):new T.BoxGeometry())
    const m=mesh(g,geometries.get(key),c,x,y,z)
    if(!r)m.scale.set(w,h,d)
    return m
  }
  const cyl=new T.CylinderGeometry(1,1,1,24),ball=new T.SphereGeometry(1,16,12)
  function round(g,c,x,y,z,r,h){const m=mesh(g,cyl,c,x,y,z);m.scale.set(r,h,r);return m}
  function plant(g,x,y,z){
    round(g,cream,x,y+6,z,8,12);round(g,walnut,x,y+12,z,7,1)
    for(let i=0;i<11;i++){
      const a=i*2.4,leaf=mesh(g,ball,['#46623a','#769954','#a7b367'][i%3],x+6*Math.sin(a),y+18+i*.7,z+6*Math.cos(a))
      leaf.scale.set(3.1,10,2);leaf.rotation.set(.95-i*.07,a,0,'YXZ')
    }
  }
  const shape=new T.Shape();shape.moveTo(...outline[0]);outline.slice(1).forEach(p=>shape.lineTo(...p));shape.closePath()
  const slab=mesh(stage,new T.ExtrudeGeometry(shape,{depth:15,bevelEnabled:false}),['#ffffff:floor','#b7a795'],0,-15,0)
  slab.rotation.x=-Math.PI/2
  const ground=mesh(scene,new T.PlaneGeometry(span*3,span*3),new T.ShadowMaterial({opacity:.16}),0,-16,0)
  ground.rotation.x=-Math.PI/2;ground.castShadow=false
  const walls=[],pieces=[],blocks=[],art=[],inside=group(stage,0,0,0)
  const ceiling=mesh(inside,slab.geometry,'#fffaef',0,270,0)
  ceiling.rotation.x=-Math.PI/2;ceiling.castShadow=ceiling.receiveShadow=false
  const sky=document.createElement('canvas');sky.width=sky.height=256
  const skyCtx=sky.getContext('2d'),gradient=skyCtx.createLinearGradient(0,0,0,256)
  for(const [t,color] of [[0,'#acd5ea'],[.56,'#fffef2'],[.78,'#dae4bd'],[1,'#93b7a3']])gradient.addColorStop(t,color)
  skyCtx.fillStyle=gradient;skyCtx.fillRect(0,0,256,256)
  maps.sky=new T.CanvasTexture(sky);maps.sky.colorSpace=T.SRGBColorSpace
  const daylight=new T.MeshBasicMaterial({map:maps.sky})
  function print(g,x,z,variant){
    const sign=Math.sign(z)
    box(g,walnut,x,153,z,60,82,3)
    box(g,cream,x,153,z+sign*1.6,56,78,.4)
    const circle=mesh(g,cyl,variant?sage:clay,x-7,165,z+sign*2)
    circle.rotation.x=Math.PI/2;circle.scale.set(13,.3,13)
    for(let i=0;i<2;i++){
      const hill=mesh(g,ball,i?(variant?clay:'#dca970'):'#42675e',x+(i?4:-4),139-i*7,z+sign*(2.3+i*.5))
      hill.scale.set(19,10,.3);hill.rotation.z=i?.35:-.38
    }
  }
  const shade=document.createElement('canvas');shade.width=shade.height=128
  const brush=shade.getContext('2d');brush.filter='blur(7px)';brush.fillRect(15,15,98,98)
  maps.contact=new T.CanvasTexture(shade)
  const glass=new T.MeshStandardMaterial({color:'#96c8d6',transparent:true,opacity:.36,depthWrite:false})
  const winding=Math.sign(outline.reduce((s,[x,y],i)=>{const [u,v]=outline[(i+1)%outline.length];return s+x*v-u*y},0))
  function wall([x,y,u,v],openings,outer,thickness){
    const vertical=x===u,axis=vertical?1:0,cross=1-axis
    const len=Math.hypot(u-x,v-y),nx=winding*(v-y)/len,nz=winding*(u-x)/len
    const g=group(stage,Math.min(x,u)+(outer?nx*thickness/2:0),0,-Math.min(y,v)+(outer?nz*thickness/2:0))
    g.rotation.y=vertical?Math.PI/2:0
    const upper=group(inside,g.position.x,0,g.position.z);upper.rotation.y=g.rotation.y
    walls.push({g,nx,nz,outer})
    const start=vertical?Math.min(y,v):Math.min(x,u),height=outer?218:132
    function solid(a,b){
      if(b<=a)return
      const l=b-a,m=(a+b)/2
      if(!outer){
        const t=thickness/2
        blocks.push(vertical?[x-t,start+a,thickness,l]:[start+a,y-t,l,thickness])
      }
      if(outer&&l>145){
        const z=-(vertical?nx:nz)*(thickness/2+1.6)
        const pair=group(upper,0,0,0)
        print(pair,m-34,z,false);print(pair,m+34,z,true)
        art.push({pair,x:vertical?x:start+m,y:vertical?start+m:y,vertical})
      }
      box(upper,'#f1ece2',m,(height+270)/2,0,l,270-height,thickness)
      box(g,'#f1ece2',m,height/2,0,l,height,thickness)
      const cap=box(g,outer?'#c5bdb0':'#938675',m,height,0,l,2,thickness+.2)
      cap.name='cap'
      box(g,cream,m,5,0,l,10,thickness+3)
      if(outer)box(g,'#b7a795',m,-7.5,0,l,15,thickness)
    }
    const extension=outer&&vertical?thickness:0
    let last=-extension
    const cuts=openings.filter(o=>o&&o[cross]===[x,y][cross]&&o[cross+2]===o[cross])
      .map(o=>[Math.min(o[axis],o[axis+2])-start,Math.max(o[axis],o[axis+2])-start,windows.includes(o)])
      .filter(([a,b])=>a>=0&&b<=len).sort((a,b)=>a[0]-b[0])
    for(const [a,b,window] of cuts){
      solid(last,a);last=b
      const l=b-a,m=(a+b)/2
      box(upper,'#f1ece2',m,243,0,l,54,thickness)
      if(window){
        const sign=vertical?nx:nz
        box(upper,daylight,m,146,sign*5,l,140,1).castShadow=false
        box(g,'#f1ece2',m,29,0,l,88,thickness)
        box(g,cream,m,75,0,l+4,5,thickness+3)
        box(g,glass,m,145,0,l,136,1).castShadow=false
        for(const t of [a+2,m,b-2])box(g,'#627575',t,146,0,4,138,6)
        for(const h of [79,185,214])box(g,'#627575',m,h,0,l,4,6)
      }else{
        if(outer){
          box(upper,oak,m,108,0,l-4,216,5)
          box(upper,ink,m+l*.3,101,0,15,3,12)
        }else for(const t of [a+2,b-2])box(upper,oak,t,174,0,4,84,thickness+3)
        box(upper,oak,m,215,0,l,5,thickness+3)
        for(const t of [a+2,b-2])box(g,oak,t,height/2,0,4,height,thickness+3)
        box(g,oak,m,outer?-7:1,0,l,outer?16:2,thickness)
      }
    }
    solid(last,len+extension)
  }
  outline.forEach((p,i)=>wall([...p,...outline[(i+1)%outline.length]],[entry,...windows],true,14))
  for(const w of [...apartment.walls.filter(w=>!plan.remove?.includes(w.id)),...plan.add||[]])wall(w.line,[w.door],false,w.load_bearing?14:8)

  // Front is local -Z: plan +Y, -X, -Y, +X at 0, 90, 180, 270°. Headboards face the opposite way.
  for(const {id,x,y,angle=0} of plan.items){
    const {size:[w,d],name}=furniture.find(f=>f.id===id)
    const piano=/пианино|фортепиано/i.test(name),potted=/растени[ея]|цветок в горшке/i.test(name)
    const swap=angle%180!==0
    const block=[x,y,swap?d:w,swap?w:d,'item']
    blocks.push(block)
    const g=group(stage,x+(swap?d:w)/2,0,-y-(swap?w:d)/2)
    g.userData.itemId=id
    g.rotation.y=angle*Math.PI/180
    const contact=mesh(stage,new T.PlaneGeometry(w*1.27,d*1.27),new T.MeshBasicMaterial({map:maps.contact,transparent:true,depthWrite:false}),g.position.x,.35,g.position.z)
    contact.rotation.set(-Math.PI/2,g.rotation.y,0,'YXZ');contact.castShadow=false
    contact.userData.ignorePick=true
    const rim=new T.MeshBasicMaterial({color:'#148576',transparent:true,depthWrite:false})
    for(const side of [-1,1]){
      for(const edge of [box(g,rim,side*(w/2+3),.9,0,2.4,.4,d+8),box(g,rim,0,.9,side*(d/2+3),w+4,.4,2.4)]){
        edge.castShadow=edge.receiveShadow=false;edge.userData.ignorePick=true
      }
    }
    const b=(...args)=>box(g,...args),r=(...args)=>round(g,...args)
    function feet(h,offset=7){for(const i of [-1,1])for(const j of [-1,1])b(walnut,i*(w/2-offset),h/2,j*(d/2-offset),5,h,5)}
    const special=meetingKind(name)
    if(special==='conference'){
      const radius=Math.min(w,d)*.22,top='#fafaf7',long=w>=d
      b(top,0,74,0,w,radius*4,d,radius).scale.set(1,1/radius,1)
      for(const i of [-1,1]){
        b('#adb4b7',long?i*w*.31:0,36,long?0:i*d*.31,long?8:w*.62,72,long?d*.62:8,3)
      }
      const length=Math.min(56,Math.max(w,d)*.3),depth=Math.min(12,Math.min(w,d)*.2)
      b('#586064',0,76.4,0,long?length:depth,1,long?depth:length,.5)
      b('#c7cdce',0,77,0,long?length*.8:1,.3,long?1:length*.8)
    }else if(special==='officeChair'){
      const seat=fabric('#899196'),frame='#41494e'
      r(frame,0,23,0,3,40)
      for(let i=0;i<5;i++){
        const a=i*Math.PI*.4,span=Math.min(w,d)*.42,x=Math.sin(a)*span,z=Math.cos(a)*span
        b(frame,x/2,7,z/2,4,3,span,1).rotation.y=a
        r(frame,x,3,z,3,6)
      }
      b(seat,0,45,-d*.04,w*.83,9,d*.88,4)
      b(seat,0,69,d*.4,w*.88,48,d*.14,4).rotation.x=.06
      for(const s of [-1,1]){
        b(frame,s*w*.44,54,0,3,21,5,1)
        b(frame,s*w*.44,65,0,w*.1,4,d*.49,2)
      }
    }else if(potted){
      const size=Math.min(w,d),pot=size*.27
      r(clay,0,pot,0,pot,2*pot);r(clay,0,2*pot,0,pot*1.08,pot*.24)
      r('#574331',0,2.1*pot,0,pot*.94,1)
      for(let i=0;i<15;i++){
        const a=i*2.4,h=size*(.35+i*.066),span=size*(.36-i*.013)
        const dx=Math.sin(a),dz=Math.cos(a)
        const stem=r('#496137',span*dx*.4,2*pot+h/2,span*dz*.4,size*.012,Math.hypot(h,span*.8))
        stem.rotation.set(Math.atan(span*.8/h),a,0,'YXZ')
        const leaf=mesh(g,ball,['#365f42','#6f9252','#92ae69'][i%3],span*dx*.8,2*pot+h,span*dz*.8)
        leaf.scale.set(size*.095,size*.19,size*.04);leaf.rotation.set(.85-i*.033,a,0,'YXZ')
      }
    }else if(/стул/i.test(name)){
      feet(43,5)
      b(oak,0,42,0,w,4,d,2)
      b(fabric(sage),0,46,-2,w-2,6,d-5,3)
      for(const s of [-1,1])b(oak,s*(w/2-5),64,d/2-3,4,43,4,1)
      b(oak,0,78,d/2-3,w,18,5,2)
    }else if(/тумб/i.test(name)){
      const h=/тв|телевизор/i.test(name)?46:56,row=(h-12)/2
      feet(10,5);b(walnut,0,(h+4)/2,2,w-2,h-12,d-5)
      b(oak,0,h-2,0,w,4,d,1)
      for(let i=0;i<2;i++){
        const y=8+row*(i+.5)
        b(oak,0,y,3-d/2,w-2,row-1,3,1)
        b(brass,0,y,-d/2+1,Math.min(14,w*.4),2,2,.8)
      }
    }else if(/кровать/i.test(name)){
      feet(14);b(fabric('#aa9989'),0,20,0,w,22,d,5)
      b(fabric('#b1987a'),0,54,d/2-5,w,93,10,5)
      b(fabric(cream),0,39,-5,w-5,22,d-11,9)
      const n=w>110?2:1
      for(let i=0;i<n;i++)b(fabric(cream),(i-(n-1)/2)*w*.45,57,d/2-35,w/n-12,17,43,8).rotation.set(-.14,.055*(i?1:-1),0)
      b(fabric('#99b7aa'),0,50,-32,w,15,d-64,7)
      b(fabric('#dce5d8'),0,59,d/2-73,w,9,24,4)
      b(fabric(sage),0,58,25-d/2,w,6,43,3)
      for(let i=0;i<4;i++)b('#dcdcc7',0,61.2,9-d/2+[0,4,28,32][i],w-4,.6,1.3)
    }else if(/кресло|диван/i.test(name)){
      feet(12);const n=w>120?3:1,p=(w-26)/n
      b(fabric('#ac5135'),0,21,0,w,24,d,8)
      for(const s of [-1,1])b(fabric(clay),s*(w/2-7),43,0,14,43,d,7)
      for(let i=0;i<n;i++){
        const x=(i-(n-1)/2)*p
        b(fabric('#e68e66'),x,38,-8,p-1,18,d-17,8)
        b(fabric(clay),x,59,d/2-13,p-1,56,19,9).rotation.x=.13
      }
      for(const s of n===1?[1]:[-1,1])b(fabric(s===1?'#f3d9aa':sage),s*(w/2-32),61,1,32,32,14,7).rotation.set(.27,s*.2,s*.21)
    }else if(/стол/i.test(name)){
      feet(74);b(oak,0,75,0,w,5,d,2.4)
      if(/обед|кухонный стол/i.test(name)){
        for(const i of [-1,1])for(const j of [-1,1]){
          const x=i*w*.3,z=j*d*.25
          r(cream,x,79,z,14,2);r('#e4dfd4',x,80,z,10,1)
          b(ink,x+16,78,z,1,1,19)
        }
        plant(g,0,78,0)
      }else{
        for(const x of w>200?[-75,75]:[0]){
          b('#c2c6c1',x,79,-5,43,2,27,1)
          b(ink,x,92,9,43,27,2,1).rotation.x=.12
          b('#5a818b',x,92,7.8,40,24,.4).rotation.x=.12
          b(ink,x,80,-1,38,1,13);b(cream,x-34,78,-6,18,1,24).rotation.y=.18
          plant(g,x+43,78,9)
        }
      }
    }else if(piano){
      const keys=Math.min(26,d*.43),front=-d/2,step=(w-12)/52
      b(ink,0,62,keys/2,w,124,d-keys,2);b('#151f23',0,74,front+keys/2,w,9,keys)
      for(const s of [-1,1])b(ink,s*(w/2-4),37,front+6,7,74,7)
      for(let i=0;i<52;i++){
        const x=(i-25.5)*step
        b(cream,x,80,front+keys*.5,step*.94,3,keys*.92)
        if(![1,4].includes(i%7)&&i<51)b('#16191b',x+step*.5,83,front+keys*.68,step*.55,3,keys*.53)
      }
      b(brass,0,94,front+keys-.5,22,2,1);b(ink,0,126,keys/2,w,4,d-keys)
    }else if(/стеллаж/i.test(name)){
      for(const i of [-1,1])b(oak,i*(w/2-2),83,0,4,166,d)
      for(let i=0;i<5;i++){
        b(oak,0,4+i*40,0,w-8,4,d)
        if(i<4)for(let j=0;j<7;j++){
          const h=21+(i+j*7)%11
          b([clay,cream,sage,walnut,ink][(i+j)%5],(i%2?1:-1)*(w/2-9-j*6),6+i*40+h/2,0,5.7,h,24)
        }
      }
      plant(g,22,166,0)
    }else{
      const low=/комод/i.test(name),h=low?86:208,n=3
      b(walnut,0,h/2,0,w-5,h-2,d-7);b(oak,0,h-2,0,w,4,d);b(oak,0,h/2,d/2-2,w-5,h-4,4)
      for(const s of [-1,1])b(oak,s*(w/2-1.5),h/2,1,3,h-4,d-2)
      for(let i=0;i<n;i++){
        const x=low?0:(i-1)*(w-6)/3,y=low?16+i*26:h/2
        b(i===1&&!low?'#eadcc8':oak,x,y,2-d/2,low?w-8:(w-6)/3-1,low?25:h-9,4,1)
        b(ink,x+(low?0:15),y,-d/2,low?22:2,low?2:30,3)
      }
      if(low)plant(g,-25,h,0)
    }
    // Keep accessories and hardware independent from the finish of the item.
    const finishes=new Map()
    for(const part of g.children){
      const m=part.material
      const main=(special==='conference'&&m===material('#fafaf7'))||m.map===maps.wood||
        (m.map===maps.linen&&m!==material(fabric(cream))&&m!==material(fabric('#f3d9aa'))&&
          !(/кресло|диван/i.test(name)&&m===material(fabric(sage))))||
        (piano&&(m===material(ink)||m===material('#151f23')))||(potted&&m===material(clay))||
        m===material('#eadcc8')
      if(!main)continue
      if(!finishes.has(m)){
        const paint=m.clone()
        paint.emissive.set('#51d6b3');paint.emissiveIntensity=0
        finishes.set(m,{paint,base:m.color,from:m.color.clone(),to:m.color.clone()})
      }
      part.material=finishes.get(m).paint
    }
    pieces.push({id,g,contact,rim,block,swap,tall:piano||/стеллаж|шкаф/i.test(name),strength:/стол/i.test(name)?.16:.38,finishes:[...finishes.values()],glow:0})
  }
  const partitions=blocks.filter(b=>!b[4])
  // Model clearance only: retain exact plan rectangles for callbacks and navigation.
  function place(piece,x,y){
    const {g,contact,block,swap}=piece,[,,w,d]=block
    block[0]=x;block[1]=y
    let l=2,r=2,b=2,t=2
    for(const [u,v,a,h] of partitions){
      if(y<v+h&&y+d>v){l=Math.max(l,u+a-x<=9?u+a-x+2:0);r=Math.max(r,x+w-u<=9?x+w-u+2:0)}
      if(x<u+a&&x+w>u){b=Math.max(b,v+h-y<=9?v+h-y+2:0);t=Math.max(t,y+d-v<=9?y+d-v+2:0)}
    }
    const sx=(w-l-r)/w,sz=(d-b-t)/d
    piece.fit=new T.Vector3(swap?sz:sx,1,swap?sx:sz)
    g.position.set(x+(w+l-r)/2,0,-y-(d+b-t)/2)
    contact.position.set(g.position.x,.35,g.position.z)
    for(const {pair,x:X,y:Y,vertical} of art){
      const rx=vertical?10:65,ry=vertical?65:10
      pair.visible=!partitions.some(([a,b,w,h])=>a<X+rx&&a+w>X-rx&&b<Y+ry&&b+h>Y-ry)&&
        !pieces.some(({block:[a,b,w,h],tall})=>tall&&a<X+rx&&a+w>X-rx&&b<Y+ry&&b+h>Y-ry)
    }
  }
  for(const piece of pieces)place(piece,piece.block[0],piece.block[1])
  const controls=new T.OrbitControls(camera,canvas)
  controls.maxPolarAngle=1.36;controls.minZoom=.74;controls.maxZoom=3.4
  controls.zoomToCursor=true;controls.rotateSpeed=.48;controls.zoomSpeed=.68
  const south=windows.filter(([,a,,b])=>a===b&&a<cy).length>windows.length/2
  const home=new T.Vector3(-.44,1.48,south?-1:1).normalize().multiplyScalar(2200)
  const target=new T.Vector3(0,79,0)
  camera.position.copy(home).add(target);controls.target.copy(target);controls.update()
  const reduced=matchMedia('(prefers-reduced-motion: reduce)')
  controls.enableDamping=!reduced.matches;controls.dampingFactor=.2
  let frame=0,started,active=true,transition,view,press,selected=null,drag
  function setWallColor(hex){
    if(hex!=null&&!validHex(hex))return
    material('#f1ece2').color.set(hex??'#f1ece2');request()
  }
  function setPosition(id,x,y){
    const piece=pieces.find(p=>p.id===id)
    if(!piece||!Number.isFinite(x)||!Number.isFinite(y))return
    place(piece,x,y);walk.refresh();renderer.shadowMap.needsUpdate=true;request()
  }
  function select(id){
    const next=pieces.some(piece=>piece.id===id)?id:null
    if(selected===next)return
    selected=next
    for(const piece of pieces){piece.prevGlow=piece.glow;piece.highlightAt=performance.now()}
    request()
  }
  function setColor(id,hex){
    const piece=pieces.find(p=>p.id===id)
    if(!piece||hex!=null&&!validHex(hex))return
    for(const {paint,base,from,to} of piece.finishes){
      from.copy(paint.color)
      if(hex==null)to.copy(base)
      else{
        to.set(hex)
        // Preserve the weave's light/dark panels; compensate for tinted oak grain.
        if(paint.map===maps.wood)to.multiplyScalar(1.45)
        if(paint.map===maps.linen)to.multiplyScalar(.72+.6*base.r)
      }
    }
    piece.paintAt=performance.now();request()
  }
  const taps=new AbortController()
  const listen=(event,fn)=>canvas.addEventListener(event,fn,{signal:taps.signal,capture:true})
  function floor(e){
    const {origin,direction}=pointerRay(canvas,camera,e).ray
    return origin.addScaledVector(direction,-origin.y/direction.y)
  }
  function endDrag(commit){
    if(!drag)return
    const {piece,x,y,moving}=drag
    drag=null;controls.enabled=true;canvas.style.cursor='grab'
    if(!moving)return
    if(!commit)place(piece,x,y)
    else if(piece.block[0]!==x||piece.block[1]!==y){
      walk.refresh();onMove(piece.id,piece.block[0],piece.block[1])
    }
    request()
  }
  listen('pointerdown',e=>{
    if(drag){endDrag(false);press=null;return}
    press=e.isPrimary&&e.button===0?e:null
    if(!press||!onMove||selected==null||view!==camera||!controls.enabled||hitItem(canvas,scene,view,e)!==selected)return
    const piece=pieces.find(p=>p.id===selected)
    transition=null;controls.enabled=false;canvas.setPointerCapture(e.pointerId)
    drag={piece,x:piece.block[0],y:piece.block[1],origin:floor(e),moving:false}
    e.stopImmediatePropagation()
  })
  const moved=e=>!press||press.pointerId!==e.pointerId||Math.hypot(e.clientX-press.clientX,e.clientY-press.clientY)>(e.pointerType==='touch'?8:4)
  listen('pointermove',e=>{
    if(!drag){if(moved(e))press=null;return}
    if(e.pointerId!==press.pointerId||(!drag.moving&&!moved(e)))return
    drag.moving=true;canvas.style.cursor='grabbing'
    const delta=floor(e).sub(drag.origin),[,,w,h]=drag.piece.block
    const snap=(n,min,max)=>Math.max(min,Math.min(max,Math.round(n/10)*10))
    place(drag.piece,snap(drag.x+delta.x,cx-W/2,cx+W/2-w),snap(drag.y-delta.z,cy-D/2,cy+D/2-h))
    request()
  })
  function cancel(){press=null;endDrag(false)}
  listen('pointercancel',cancel);listen('lostpointercapture',cancel)
  window.addEventListener('blur',cancel,{signal:taps.signal})
  listen('pointerup',e=>{
    const tap=!drag?.moving&&!moved(e);press=null
    endDrag(true)
    if(!tap||!view)return
    const id=hitItem(canvas,scene,view,e)
    select(id===selected?null:id)
    onSelect?.(selected)
  })
  listen('wheel',e=>{
    if(view!==camera||!controls.enabled||drag)return
    const dy=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?canvas.clientHeight:1)
    const factor=Math.exp(-Math.max(-150,Math.min(150,dy))*.00125)
    const zoom=transition?.goal??camera.zoom
    if((factor<1&&zoom<=controls.minZoom)||(factor>1&&zoom>=controls.maxZoom)){
      e.stopImmediatePropagation();return
    }
    e.preventDefault();e.stopImmediatePropagation();animateCamera(factor)
  })
  function request(){if(active&&!frame)frame=requestAnimationFrame(draw)}
  function draw(now){
    frame=0;started??=now
    const time=reduced.matches||walk.entered?2000:now-started
    if(controls.enabled&&!transition)controls.update()
    if(transition){
      const {start,from,to,zoom,pos,focus,duration}=transition
      const t=reduced.matches?1:ease((now-start)/duration)
      camera.position.lerpVectors(from,pos,t);controls.target.lerpVectors(to,focus,t)
      camera.zoom=zoom+(transition.goal-zoom)*t;camera.updateProjectionMatrix();controls.update()
      if(t===1)transition=null
      else request()
    }
    view=walk.update(now)
    const dir=camera.position.clone().sub(controls.target).normalize()
    if(inside.visible!==walk.indoor)renderer.shadowMap.needsUpdate=true
    inside.visible=walk.indoor
    renderer.shadowMap.autoUpdate=!inside.visible
    for(const {g,outer,nx,nz} of walls){
      const cut=outer?clamp((nx*dir.x+nz*dir.z+.08)*5):0
      g.scale.y=Math.max(.001,ease(time/680)*(1-.9*cut*(1-walk.raise)))
      for(const child of g.children)if(child.name==='cap')child.visible=!inside.visible
    }
    pieces.forEach((piece,i)=>{
      const {g,contact,strength,finishes,id,highlightAt,paintAt}=piece
      const fade=reduced.matches||highlightAt==null?1:ease((now-highlightAt)/220)
      const mix=reduced.matches||paintAt==null?1:ease((now-paintAt)/280)
      piece.glow=(piece.prevGlow||0)*(1-fade)+(selected===id?fade:0)
      for(const {paint,from,to} of finishes){
        paint.color.lerpColors(from,to,mix)
        paint.emissiveIntensity=.1*piece.glow
      }
      if(fade<1||mix<1)request()
      const t=ease((time-380-i*550/pieces.length)/550)
      piece.rim.visible=piece.glow>0;piece.rim.opacity=.92*piece.glow*t**3
      contact.material.opacity=strength*t**3
      g.visible=t>0;g.scale.copy(piece.fit).multiplyScalar(.78+.22*t);g.position.y=(1-t)*115
    })
    renderer.render(scene,view)
    if(time<1500)request()
  }
  controls.addEventListener('change',request)
  controls.addEventListener('start',()=>{transition=null})
  const bar=document.createElement('div')
  bar.style.cssText='position:absolute;bottom:5px;right:5px;display:flex;border:1px solid var(--line,#dedfd9);border-radius:11px;background:white;box-shadow:0 3px 14px #253c3110'
  root.append(bar)
  function animateCamera(scale){
    const goal=scale?Math.min(controls.maxZoom,Math.max(controls.minZoom,(transition?.goal??camera.zoom)*scale)):1
    transition={start:performance.now(),from:camera.position.clone(),to:controls.target.clone(),zoom:camera.zoom,goal,
      pos:scale?camera.position.clone():home.clone().add(target),focus:scale?controls.target.clone():target,duration:scale?215:630}
    request()
  }
  function button(label,path,scale){
    const btn=document.createElement('button');btn.type='button';btn.title=label;btn.setAttribute('aria-label',label)
    btn.style.cssText='min-width:40px;width:40px;height:40px;display:grid;place-items:center;border:0;padding:0;color:var(--pine,#16574d)'
    btn.innerHTML=`<svg style="display:block;position:static;width:20px;height:20px;animation:none" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>`
    btn.onclick=()=>animateCamera(scale)
    bar.append(btn)
  }
  button('Отдалить','M5 12h14',.8);button('Приблизить','M5 12h14M12 5v14',1.25)
  button('Вернуть исходный вид','M3 10a9 9 0 1 1 2 8M3 4v6h6')
  const walk=createWalk({root,canvas,bar,outline,windows,blocks,cx,cy,W,D,camera,controls,reduced,request,
    onSwitch(){cancel();transition=null;renderer.shadowMap.needsUpdate=true}})
  const resize=new ResizeObserver(()=>{
    const w=root.clientWidth,h=root.clientHeight
    if(!w||!h)return
    renderer.setSize(w,h,false)
    const aspect=w/h,half=Math.max((W*.92+D*.41+50)/aspect,(D*.92+W*.41)*.8+182)*.535
    Object.assign(camera,{left:-half*aspect,right:half*aspect,top:half,bottom:-half})
    camera.updateProjectionMatrix();request()
  })
  resize.observe(root)
  const visibility=new IntersectionObserver(([e])=>{active=e.isIntersecting;if(active)request()})
  visibility.observe(root)
  if(wallColor)setWallColor(wallColor)
  for(const {id} of pieces)if(appearances[id]?.hex)setColor(id,appearances[id].hex)
  request()
  function cleanup(){
    taps.abort()
    active=false;cancelAnimationFrame(frame);resize.disconnect();visibility.disconnect();walk.dispose();controls.dispose()
    const resources=new Set([...Object.values(maps),...materials.values(),glass])
    scene.traverse(o=>{if(o.isMesh){resources.add(o.geometry);[o.material].flat().forEach(m=>resources.add(m))}})
    resources.forEach(r=>r.dispose());sun.shadow.dispose();renderer.dispose();renderer.forceContextLoss();root.remove()
  }
  return Object.assign(cleanup,{select,setColor,setPosition,setWallColor})
}
