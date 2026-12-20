// Local Three.js r187 + OrbitControls and RoundedBoxGeometry; see LICENSE-three.txt.
// const view = mount3D(container, apartment, plan, options)
// view.replay() repeats the assembly of the current layout in orbit mode.
// view.setPlan(plan, {animate = true} = {}) switches base/remodel for the same
// apartment, keeping the camera and finishes. Call view() to dispose as before.
// Check A05 base → setPlan(remodel) → replay(): two dashed footprints, one
// green partition, then setPlan(base, {animate:false}) restores all three walls.
// Perf check: A05 remodel with reduced motion → close/reopen → recolor D1.
// First draw uses the viewport; recolor preserves shadows, moving D1 redraws them.
import * as T from './three.min.js'
import {meetingKind} from '../plans.js'
import { createWalk } from './walk.js'
import {furnish,chair,seatAt} from './furniture.js'
import {seats} from '../seat-layout.js'

const cream='#fff8e9', ink='#303b3c', walnut='#815237', clay='#c76e4d', sage='#55867e', brass='#daac6b:metal'
const clamp=x=>Math.min(1,Math.max(0,x))
const ease=x=>1-(1-clamp(x))**3
const smooth=t=>t*t*(3-2*t)
const back=t=>1+2.4*(t-1)**3+1.4*(t-1)**2
const lerp=(a,b,t)=>a+(b-a)*t
const stagger=(i,count,span)=>span*i/Math.max(1,count-1)

function surface(kind){
  const c=document.createElement('canvas'), ctx=c.getContext('2d')
  const floor=kind==='floor',wood=kind==='wood'
  const s=c.width=c.height=floor?1024:256
  let seed=127
  const rand=()=> (seed=seed*16807%2147483647)/2147483647
  if(floor||wood){
    // Four boards per row. Wrap the cut board with its grain intact at the tile seam.
    const w=floor?s/4:s,h=floor?s/32:s
    for(let y=0;y<s;y+=h){
      const offset=floor?(y/h*97+Math.floor(rand()*46))%w:0
      for(let x=-offset;x<s-offset;x+=w){
        const light=wood?84:67+rand()*12,hue=29+rand()*6
        const knot=rand()*w,center=rand()*h,phase=rand()*6,grainSeed=seed
        for(const left of x<0?[x,x+s]:[x]){
          seed=grainSeed
          ctx.save();ctx.translate(left,y)
          ctx.beginPath();ctx.rect(0,0,w,h);ctx.clip()
          ctx.fillStyle='hsl('+hue+' 34% '+light+'%)';ctx.fillRect(0,0,w,h)
          for(let i=-4;i<h+4;i+=.45+rand()*1.1){
            ctx.beginPath()
            const start=rand()<.35?0:rand()*w,end=start+w*(.1+rand())
            for(let u=0;u<=w;u+=4){
              if(u<start||u>end)continue
              const curve=Math.sin(u*.042+phase+i*.06)+.6*Math.sin(u*.09+phase)
              const dy=i-center
              const swirl=dy*1.5*Math.exp(-((u-knot)**2/650+dy*dy/65))
              ctx.lineTo(u,i+curve+swirl+rand()*.55)
            }
            ctx.strokeStyle=rand()<.5?'#71432422':'#fff7d931'
            ctx.lineWidth=.25+rand()*.95;ctx.stroke()
          }
          if(floor){
            ctx.fillStyle='#613f3170';ctx.fillRect(0,0,1,h);ctx.fillRect(0,0,w,1)
            ctx.fillStyle='#fff9eb61';ctx.fillRect(0,h-1,w,1)
          }
          ctx.restore()
        }
      }
    }
  }else if(kind==='display'){
    const sky=ctx.createLinearGradient(0,0,0,s)
    sky.addColorStop(0,'#5388a3');sky.addColorStop(.75,'#fce0b7')
    ctx.fillStyle=sky;ctx.fillRect(0,0,s,s)
    ctx.fillStyle='#ffefbd';ctx.beginPath();ctx.ellipse(174,96,17,29,0,0,Math.PI*2);ctx.fill()
    for(const [i,color] of ['#718f91','#3f636d','#243d49'].entries()){
      ctx.fillStyle=color;ctx.beginPath();ctx.moveTo(0,s)
      for(let x=0;x<=s;x+=4)ctx.lineTo(x,136+i*42+22*Math.sin(.024*x+i*4)+7*Math.sin(.07*x+i))
      ctx.lineTo(s,s);ctx.fill()
    }
  }else{
    ctx.fillStyle='#fff';ctx.fillRect(0,0,s,s)
    if(kind==='throw'){
      ctx.fillStyle='#486e6b'
      for(const y of [12,20,38,216,234,242])ctx.fillRect(0,y,s,y===20||y===234?6:2)
      ctx.strokeStyle='#9daea3';ctx.lineWidth=2
      for(let y=64;y<210;y+=32)for(let x=0;x<=s;x+=32){
        ctx.beginPath();ctx.moveTo(x-16,y);ctx.lineTo(x,y-16);ctx.lineTo(x+16,y);ctx.stroke()
      }
    }
    ctx.fillStyle='#51372612'
    for(let i=0;i<s;i+=3){ctx.fillRect(i,0,1,s);ctx.fillRect(0,i,s,1)}
    for(let i=0;i<15000;i++)ctx.fillRect(rand()*s,rand()*s,1,2)
  }
  const map=new T.CanvasTexture(c)
  map.colorSpace=T.SRGBColorSpace;map.wrapS=map.wrapT=T.RepeatWrapping
  if(floor)map.repeat.set(1/560,1/560)
  if(kind==='throw')map.repeat.x=3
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

// Keep at most one idle context and its immutable textures for quick plan switches.
let idle
function releaseIdle(){
  if(!idle)return
  const {renderer,surfaces,timer}=idle
  idle=null;clearTimeout(timer)
  Object.values(surfaces).forEach(map=>map.dispose())
  renderer.dispose();renderer.forceContextLoss()
}
const validHex=hex=>typeof hex==='string'&&/^#[0-9a-f]{6}$/i.test(hex)
export function mount3D(container,apartment,plan,{onSelect,onMove,appearances={},wallColor}={}){
  const root=document.createElement('div')
  root.style.cssText='position:relative;width:100%;height:100%;overflow:hidden;isolation:isolate;color:var(--ink,#222d2b)'
  container.append(root)
  if(idle?.renderer.getContext().isContextLost())releaseIdle()
  let renderer=idle?.renderer
  const surfaces=idle?.surfaces??{}
  clearTimeout(idle?.timer);idle=null
  try{renderer??=new T.WebGLRenderer({antialias:true,alpha:true})}catch{
    root.textContent='Для обзора в 3D нужен WebGL 2. Откройте план в 2D.'
    return Object.assign(()=>root.remove(),{select(){},setColor(){},setPosition(){},setWallColor(){},replay(){},setPlan(){}})
  }
  const canvas=renderer.domElement
  canvas.style.cssText='position:absolute;inset:0;width:100%;height:100%;cursor:grab;touch-action:none'
  canvas.setAttribute('aria-label',`${apartment.name}. Перетащите для вращения, используйте колесо или два пальца для масштаба.`)
  root.append(canvas)
  renderer.setPixelRatio(Math.min(devicePixelRatio,2))
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap
  renderer.shadowMap.autoUpdate=false
  const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,1,6000)
  const {outline,windows,entry,furniture}=apartment
  const xs=outline.map(p=>p[0]),ys=outline.map(p=>p[1])
  const cx=(Math.min(...xs)+Math.max(...xs))/2,cy=(Math.min(...ys)+Math.max(...ys))/2
  const W=Math.max(...xs)-Math.min(...xs),D=Math.max(...ys)-Math.min(...ys),span=Math.hypot(W,D)
  const stage=new T.Group();stage.position.set(-cx,0,cy);scene.add(stage)
  // Aim the sun through the longest window, slightly across the frame.
  const windowWidth=([x,y,u,v])=>Math.hypot(u-x,v-y)
  const windowLine=windows.reduce((best,line)=>!best||windowWidth(line)>windowWidth(best)?line:best,null)
  const [wx,wy,wu]=windowLine||[0,cy,0,cy+1]
  const side=wx===wu?Math.sign(wx-cx)||-1:Math.sign(cy-wy)||1
  const sun=new T.DirectionalLight('#ffebcd',2.35)
  sun.position.set(wx===wu?side:-.42,1.17,wx===wu?.42:side).multiplyScalar(span)
  sun.castShadow=true
  Object.assign(sun.shadow.camera,{left:-span*.64,right:span*.64,top:span*.64,bottom:-span*.64,near:1,far:span*3})
  sun.shadow.mapSize.set(2048,2048);sun.shadow.normalBias=.48;sun.shadow.radius=6
  const fill=new T.DirectionalLight('#dceaff',.62)
  fill.position.set(-sun.position.x,span*.5,-sun.position.z)
  scene.add(sun,fill,new T.HemisphereLight('#fffaff','#ffead9',1.78))
  for(const kind of ['floor','wood','linen','throw'])surfaces[kind]??=surface(kind)
  const maps={...surfaces}
  const materials=new Map(),geometries=new Map()
  function material(color){
    if(typeof color!=='string')return color
    if(!materials.has(color)){
      const [tint,map]=color.split(':')
      const metal=map==='metal',cloth=map==='linen'||map==='throw'
      const roughness=metal?.34:cloth?.98:map==='wood'?.48:map==='floor'?.64:.78
      materials.set(color,new T.MeshStandardMaterial({color:tint,map:maps[map]||null,roughness,metalness:metal?.5:0}))
    }
    return materials.get(color)
  }
  const oak='#e5c8a4:wood', fabric=c=>c+':linen'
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
  const taper=new T.CylinderGeometry(.57,1,1,20)
  // A softly squared sphere gives loose cushions a crown and pinched corners.
  const pillow=new T.SphereGeometry(1,32,20)
  const vertices=pillow.attributes.position
  const puff=v=>Math.sign(v)*Math.abs(v)**.52
  for(let i=0;i<vertices.count;i++){
    const x=puff(vertices.getX(i)),y=puff(vertices.getY(i)),z=puff(vertices.getZ(i))
    vertices.setXYZ(i,x,y*(1-.24*x*x*z*z),z)
  }
  pillow.computeVertexNormals()
  function cushion(g,c,x,y,z,w,h,d){
    const m=mesh(g,pillow,c,x,y,z);m.scale.set(w/2,h/2,d/2);return m
  }
  function blanket(g,w,z){
    const key='throw'+w
    if(!geometries.has(key)){
      const geo=new T.BoxGeometry(w+36,3,48,64,1,10),p=geo.attributes.position
      for(let i=0;i<p.count;i++){
        const x=p.getX(i),y=p.getY(i),z=p.getZ(i)
        const fold=Math.max(0,Math.abs(x)-w/2+9),angle=Math.min(Math.PI/2,fold/9)
        const ripple=Math.sin(.33*x+.1*z)*.55+Math.cos(.18*x-.13*z)*.65
        const side=fold?Math.sign(x)*(w/2-9+(8+y)*Math.sin(angle)):x
        p.setXYZ(i,side,(8+y)*Math.cos(angle)-8-Math.max(0,fold-14)+ripple,z+1.6*Math.sin(x*.07))
      }
      geo.computeVertexNormals();geometries.set(key,geo)
    }
    mesh(g,geometries.get(key),'#f7e6c8:throw',0,64,z)
  }
  // Batch the 88 separate key shapes into two draw calls, preserving the gaps.
  function keyRow(g,black,w,depth,z){
    const key=black?'sharps':'naturals'
    if(!geometries.has(key)){
      const geo=new T.BoxGeometry().toNonIndexed(),offsets=[]
      for(let i=0;i<52;i++){
        if(black&&(i===51||i%7===1||i%7===4))continue
        offsets.push(i-25.5+(black?.5:0))
      }
      for(const [name,attr] of Object.entries(geo.attributes)){
        const data=new Float32Array(attr.array.length*offsets.length)
        offsets.forEach((x,i)=>{
          const base=i*attr.array.length
          data.set(attr.array,base)
          if(name==='position')for(let j=base;j<base+attr.array.length;j+=3)data[j]=x+data[j]*(black?.58:.94)
        })
        geo.setAttribute(name,new attr.constructor(data,attr.itemSize))
      }
      geo.clearGroups();geometries.set(key,geo)
    }
    const m=mesh(g,geometries.get(key),black?'#151719':cream,0,black?80.5:78,z)
    m.scale.set(w/52,black?2:3,depth)
  }
  function plant(g,x,y,z){
    round(g,cream,x,y+6,z,8,12);round(g,walnut,x,y+12,z,7,1)
    for(let i=0;i<8;i++){
      const a=i*2.4,leaf=mesh(g,ball,['#46623a','#769954','#a7b367'][i%3],x+6*Math.sin(a),y+18+i*.7,z+6*Math.cos(a))
      leaf.scale.set(3.1,10,2);leaf.rotation.set(.95-i*.07,a,0,'YXZ')
    }
  }
  const shape=new T.Shape();shape.moveTo(...outline[0]);outline.slice(1).forEach(p=>shape.lineTo(...p));shape.closePath()
  const slab=mesh(stage,new T.ExtrudeGeometry(shape,{depth:15,bevelEnabled:false}),['#ffffff:floor','#b7a795'],0,-15,0)
  slab.rotation.x=-Math.PI/2
  const ground=mesh(scene,new T.PlaneGeometry(span*3,span*3),new T.ShadowMaterial({opacity:.105}),0,-16,0)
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
  const edge=document.createElement('canvas');edge.width=1;edge.height=64
  const pen=edge.getContext('2d'),fade=pen.createLinearGradient(0,0,0,64)
  for(const t of [0,.3,.5,.7,1])fade.addColorStop(t,'rgba(54,31,18,'+(.32*(1-2*Math.abs(.5-t))**2)+')')
  pen.fillStyle=fade;pen.fillRect(0,0,1,64)
  maps.edge=new T.CanvasTexture(edge)
  const occlusion=new T.MeshBasicMaterial({map:maps.edge,transparent:true,depthWrite:false})
  const plane=new T.PlaneGeometry()
  const glass=new T.MeshStandardMaterial({color:'#96c8d6',transparent:true,opacity:.36,depthWrite:false})
  const winding=Math.sign(outline.reduce((s,[x,y],i)=>{const [u,v]=outline[(i+1)%outline.length];return s+x*v-u*y},0))
  // One textured strip per solid span, with the same gaps at doors as in 2D.
  const dash=document.createElement('canvas');dash.width=64;dash.height=4
  const dashPen=dash.getContext('2d');dashPen.fillStyle='#fff';dashPen.fillRect(0,0,42,4)
  maps.dash=new T.CanvasTexture(dash);maps.dash.wrapS=T.RepeatWrapping
  const accent=new T.MeshBasicMaterial({color:'#008c73'})
  function wall([x,y,u,v],openings,outer,thickness,added=false){
    const vertical=x===u,axis=vertical?1:0,cross=1-axis
    const len=Math.hypot(u-x,v-y),nx=winding*(v-y)/len,nz=winding*(u-x)/len
    const g=group(stage,Math.min(x,u)+(outer?nx*thickness/2:0),0,-Math.min(y,v)+(outer?nz*thickness/2:0))
    g.rotation.y=vertical?Math.PI/2:0
    const upper=group(inside,g.position.x,0,g.position.z);upper.rotation.y=g.rotation.y
    const spans=[],trace=!outer&&!added&&thickness===8?
      new T.MeshBasicMaterial({map:maps.dash,color:'#cd593e',transparent:true,opacity:0,visible:false,depthWrite:false}):null
    const part={g,upper,nx,nz,outer,spans,trace,present:true,rise:0}
    walls.push(part)
    const start=vertical?Math.min(y,v):Math.min(x,u),height=outer?218:132
    function skirting(m,l){
      const z=outer?-(vertical?nx:nz)*(thickness/2+.75):0
      const depth=outer?1.5:thickness+3
      box(g,'#e7dfd1',m,4.5,z,l,9,depth)
      box(g,cream,m,9,z,l,2,depth+.6,.75)
      const shadow=mesh(g,plane,occlusion,m,.25,z)
      shadow.scale.set(l,outer?28:thickness+36,1);shadow.rotation.x=-Math.PI/2
      shadow.castShadow=shadow.receiveShadow=false;shadow.userData.ignorePick=true
    }
    function solid(a,b){
      if(b<=a)return
      const l=b-a,m=(a+b)/2
      if(!outer){
        const t=thickness/2
        spans.push(vertical?[x-t,start+a,thickness,l]:[start+a,y-t,l,thickness])
        if(trace){
          const geo=new T.PlaneGeometry(l,thickness+3),uv=geo.attributes.uv
          for(let i=0;i<uv.count;i++)uv.setX(i,uv.getX(i)*l/23)
          const mark=mesh(stage,geo,trace,vertical?x:start+m,.6,vertical?-start-m:-y)
          mark.rotation.set(-Math.PI/2,g.rotation.y,0,'YXZ')
          mark.castShadow=mark.receiveShadow=false;mark.userData.ignorePick=true
        }
      }
      if(outer&&l>145){
        const z=-(vertical?nx:nz)*(thickness/2+1.6)
        const pair=group(upper,0,0,0)
        print(pair,m-34,z,false);print(pair,m+34,z,true)
        art.push({pair,x:vertical?x:start+m,y:vertical?start+m:y,vertical})
      }
      box(upper,'#f1ece2',m,(height+270)/2,0,l,270-height,thickness)
      box(g,'#f1ece2',m,height/2,0,l,height,thickness)
      const cap=box(g,added?accent:outer?'#c5bdb0':'#938675',m,height,0,l,added?4:2,thickness+(added?2:.2))
      cap.name='cap'
      skirting(m,l)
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
        skirting(m,l)
        box(g,cream,m,75,0,l+4,5,thickness+7,1)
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
    return part
  }
  outline.forEach((p,i)=>wall([...p,...outline[(i+1)%outline.length]],[entry,...windows],true,14))
  const originals=new Map(apartment.walls.map(w=>[w.id,wall(w.line,[w.door],false,w.load_bearing?14:8)]))
  const additions=new Map()

  // Front is local -Z: plan +Y, -X, -Y, +X at 0, 90, 180, 270°. Headboards face the opposite way.
  const kit={box,round,group,mesh,ball,taper,plant,cushion,oak,cream,ink,brass,sage,clay,walnut}
  for(const {id,size:[w,d],name} of furniture){
    const piano=/пианино|фортепиано/i.test(name),potted=/растени[ея]|цветок в горшке/i.test(name)
    const block=[0,0,w,d,'item']
    const g=group(stage,0,0,0)
    g.userData.itemId=id
    const contact=mesh(stage,plane,new T.MeshBasicMaterial({map:maps.contact,transparent:true,depthWrite:false}),g.position.x,.35,g.position.z)
    contact.scale.set(w*1.27,d*1.27,1)
    contact.rotation.set(-Math.PI/2,g.rotation.y,0,'YXZ');contact.castShadow=false
    contact.userData.ignorePick=true
    const rim=new T.MeshBasicMaterial({color:'#148576',transparent:true,depthWrite:false})
    for(const side of [-1,1]){
      for(const edge of [box(g,rim,side*(w/2+3),.9,0,2.4,.4,d+8),box(g,rim,0,.9,side*(d/2+3),w+4,.4,2.4)]){
        edge.castShadow=edge.receiveShadow=false;edge.userData.ignorePick=true
      }
    }
    const b=(...args)=>box(g,...args),r=(...args)=>round(g,...args)
    function feet(h,offset=7){
      for(const i of [-1,1])for(const j of [-1,1]){
        const leg=mesh(g,taper,walnut,i*(w/2-offset),h/2,j*(d/2-offset))
        leg.scale.set(3,h,3);leg.rotation.set(-j*.055,0,Math.PI+i*.055)
      }
    }
    const special=meetingKind(name)
    const model=furnish(name,w,d,g,kit)
    if(model){
      // Model coordinates follow the catalogue dimensions; the outer group owns placement.
      model.userData.itemId=id
    }else if(special==='conference'){
      const radius=Math.min(w,d)*.22,top='#fafaf7',long=w>=d
      b(top,0,74,0,w,radius*4,d,radius).scale.set(1,1/radius,1)
      for(const i of [-1,1]){
        const x=long?i*w*.29:0,z=long?0:i*d*.29
        b('#36484c:metal',x,2,z,long?23:w*.7,4,long?d*.7:23,2)
        b('#adb4b7',x,38,z,long?16:w*.55,68,long?d*.55:16,6)
        for(const s of [-1,1]){
          const a=long?i*w*.28:s*w*.32,c=long?s*d*.32:i*d*.28
          b('#395358',a,76.45,c,long?28:20,.8,long?20:28,.4)
          b(cream,a,77,c,long?26:18,.4,long?18:26)
          b(brass,a,77.7,c,long?16:1,1,long?1:16).rotation.y=.32
        }
      }
      const length=Math.min(56,Math.max(w,d)*.3),depth=Math.min(12,Math.min(w,d)*.2)
      b('#586064',0,76.4,0,long?length:depth,1,long?depth:length,.5)
      b('#c7cdce',0,77,0,long?length*.8:1,.3,long?1:length*.8)
    }else if(special==='officeChair'){
      chair(g,w,d,true,kit)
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
      chair(g,w,d,false,kit)
    }else if(/кроват/i.test(name)&&!/тумб/i.test(name)){
      const base=fabric('#998573'),head=fabric('#baa690'),n=w>110?2:1
      const panels=n*3,panel=(w-6)/panels
      feet(13,10)
      b('#694832',0,12,0,w-7,5,d-7,2)
      b(base,0,22,0,w,18,d,5)
      b(base,0,57,d/2-5,w,94,10,5)
      for(let i=0;i<panels;i++){
        const x=(i-(panels-1)/2)*panel
        b(head,x,71,d/2-10,panel-.6,66,9,4.4)
      }
      b(fabric(cream),0,40,-6,w-7,23,d-16,8)
      const width=Math.min(67,w/n-9)
      for(let i=0;i<n;i++){
        const side=i?1:-1,x=(i-(n-1)/2)*w*.45
        cushion(g,fabric(cream),x,61,d/2-37,width,21,43).rotation.set(-.24,.045*side,0)
        cushion(g,fabric('#d3d9c6'),x,66,d/2-53,width*.73,16,31).rotation.set(-.65,.09*side,.04)
      }
      b(fabric('#8caea0'),0,54,-32,w-3,15,d-64,7)
      b(fabric('#dce4d7'),0,61,d/2-76,w-2,10,26,5)
      blanket(g,w,36-d/2)
    }else if(/кресл|диван/i.test(name)){
      const n=Math.min(4,Math.max(1,Math.round(w/68))),arm=Math.min(17,w*.16)
      const p=(w-2*arm)/n,frame=fabric('#a75540'),upholstery=fabric('#c56f52')
      feet(14,9)
      b('#694937',0,13,0,w-8,4,d-8,1.5)
      b(frame,0,21,0,w-2,14,d-2,5)
      b(frame,0,49,d/2-7,w-2,62,14,6)
      for(const s of [-1,1]){
        b(upholstery,s*(w-arm)/2,41,-2,arm,49,d-4,arm*.46)
      }
      for(let i=0;i<n;i++){
        const x=(i-(n-1)/2)*p
        b(fabric('#db8869'),x,36,-7,p-1,19,d-14,8)
        b(upholstery,x,65,d/2-22,p-.6,49,21,10).rotation.x=.16
        b(frame,x,31,1-d/2,p-9,1,1,.5)
      }
      const size=Math.min(39,p*.66)
      for(const s of n===1?[1]:[-1,1]){
        const x=s*(w/2-arm-size*.52)
        cushion(g,fabric(s===1?'#f3d9aa':sage),x,44+size*.44,d/2-39,size,17,size)
          .rotation.set(-1.13,s*.28,s*.26,'YXZ')
      }
    }else if(/журнальн.*стол/i.test(name)){
      const radius=Math.min(w,d)*.45
      b(oak,0,40,0,w,2*radius,d,radius).scale.y=2/radius
      for(const s of [-1,1]){
        r(sage,s*w*.22,19,0,d*.25,36)
        r(brass,s*w*.22,1,0,d*.24,2)
        for(let i=0;i<16;i++)r('#47746d',s*w*.22+d*.245*Math.cos(i*.393),19,d*.245*Math.sin(i*.393),d*.036,36)
      }
      b(sage,-w*.19,44,0,24,4,17,.8).rotation.y=.18
      b(cream,-w*.19,47,0,22,2,16,.6).rotation.y=-.06
      plant(g,w*.24,42,0)
    }else if(/стол/i.test(name)){
      const dining=/обед|кухонный стол/i.test(name),steel='#413f3b:metal',bistro=dining&&(/двоих/i.test(name)||w<=90)
      const inset=Math.min(12,w*.09,d*.14)
      if(bistro){
        const size=Math.min(w,d)
        r(steel,0,2,0,size*.32,4);r(brass,0,4,0,size*.26,1)
        mesh(g,taper,steel,0,38,0).scale.set(size*.15,68,size*.15)
        r(brass,0,70,0,size*.16,4)
      }else for(const i of [-1,1]){
        const x=i*(w/2-inset)
        for(const j of [-1,1]){
          const z=j*(d/2-inset)
          if(dining){
            const leg=mesh(g,taper,oak,x,36,z)
            leg.scale.set(4,72,4);leg.rotation.set(-j*.07,0,Math.PI+i*.07)
          }else b(steel,x,36,z,4,72,4,.7)
        }
        if(!dining)b(steel,x,2,0,4,4,d-2*inset+4,.8)
        b(dining?oak:steel,x,68,0,4,8,d-2*inset+3,.8)
      }
      if(!bistro)b(dining?oak:steel,0,68,d/2-inset,w-2*inset,7,4,.8)
      if(dining){
        const radius=Math.min(w,d)*(bistro?.49:.16)
        b(walnut,0,72,0,w-4,2*radius,d-4,radius).scale.y=.9/radius
        b(oak,0,74,0,w,2*radius,d,radius).scale.y=2/radius
        for(const i of (bistro?[0]:[-1,1]))for(const j of [-1,1]){
          const x=i*w*.28,z=j*d*.26,size=Math.min(13,w*.15,d*.19)
          r('#b89876',x,76.3,z,size*1.22,.5)
          r(cream,x,77.2,z,size,1.5);r('#e4dfd4',x,78,z,size*.75,.4)
          b(brass,x+size+2,76.9,z,1.3,1,18,.45)
          b(brass,x-size-2,76.9,z,1.3,1,18,.45)
          r('#b0c5c6:metal',x-size-5,81,z-j*10,3.3,10)
          r('#465f67',x-size-5,86.1,z-j*10,2.7,.3)
          b('#708e83',x-2,78.6,z,7,1,17,.45).rotation.y=.16
        }
        const vase=mesh(g,ball,'#648083',0,85,0);vase.scale.set(8,10,8)
        r('#648083',0,95,0,3.5,8)
        for(let i=-2;i<=2;i++){
          const stem=r('#566748',i*3,108,0,.45,24);stem.rotation.z=-i*.24
          const leaf=mesh(g,ball,i%2?'#53765b':'#91a572',i*5.6,117-Math.abs(i)*2,0)
          leaf.scale.set(3,8,2);leaf.rotation.z=-i*.46
        }
      }else{
        const computer=/компьютер/i.test(name),school=/учебный стол|стол преподавателя/i.test(name)
        b(school?'#353638':computer?'#946747:wood':oak,0,74,0,w,4,d,1.6)
        b(steel,0,71,0,w-4,2,d-4,1)
        if(computer){
          const x=w*.31
          b(ink,x,34,0,24,57,44,2)
          b(steel,x,4,0,21,5,39,1)
          for(const y of [21,44]){
            r('#76a8a4',x,y,-22,9,.8).rotation.x=Math.PI/2
            r('#1a2429',x,y,-22.5,7.8,.6).rotation.x=Math.PI/2
          }
          for(let i=-3;i<=3;i++)b('#151f23',x+i*2.7,57,-22,.9,5,1)
        }
        if(!maps.display){
          maps.display=surface('display')
          materials.set('display',new T.MeshBasicMaterial({map:maps.display}))
        }
        const count=school?0:w>200?2:1,space=w/(count||1)
        if(count===2){
          b('#77918f:linen',0,91,d*.44,w-8,34,4,2)
          b(steel,0,36,0,5,72,d*.73,1)
        }
        for(let i=0;i<count;i++){
          const x=space*(i-(count-1)/2),back=d*.23,screen=Math.min(space*.5,computer?70:55)
          b(steel,x,77,back,22,2,15,1)
          b(steel,x,87,back,5,20,4,1)
          b('#222b30',x,103,back-3,screen,screen*.59,3,1.4)
          b('display',x,103.6,back-4.6,screen-2.2,screen*.59-3,.4,.2)
          b('#425052',x,76.4,-d*.21,space*.54,.7,d*.39,.3)
          b('#ece8df',x-5,77.5,-d*.21,Math.min(37,space*.37),1.7,12,.8)
          for(let j=-1;j<=1;j++)b('#aeb6b5',x-5,78.4,-d*.21+j*3,Math.min(34,space*.34),.2,.5)
          const mouse=mesh(g,ball,cream,x+20,78,-d*.21);mouse.scale.set(3.2,2.1,5)
          const lamp=x-space*.38
          r(steel,lamp,77,back,8,2);r(brass,lamp,96,back,1.1,38)
          b(brass,lamp+5,114,back,12,1.8,2,.8)
          const hood=mesh(g,taper,'#47625c',lamp+11,110,back)
          hood.scale.set(7,11,7);hood.rotation.z=.32
          r(cream,lamp+12.8,105,back,6,.7).rotation.z=.32
          if(i===count-1)plant(g,x+space*.37,76,back)
        }
      }
    }else if(piano){
      const keys=Math.min(26,d*.43),front=-d/2,face=front+keys
      b(ink,0,61,keys/2,w,122,d-keys,2)
      b('#151f23',0,42,face,w-12,61,3,1)
      b(ink,0,7,keys/2-2,w,12,d-keys+4,2)
      b('#151f23',0,73,front+keys/2,w,8,keys,1.5)
      for(const s of [-1,1]){
        const x=s*(w/2-3.5)
        b(ink,x,40,front+5,6,67,7,2)
        b(ink,x,5,front+keys/2,7,8,keys,1)
        b(ink,x,80,front+keys/2,7,9,keys,2)
        r(brass,x,9,front+5,3.5,2)
      }
      keyRow(g,false,w-14,keys-3,front+keys/2)
      keyRow(g,true,w-14,keys*.55,front+keys*.65)
      b('#151f23',0,100,face-1,w-7,34,3,1.5)
      b(ink,0,90,face-4,w*.55,2,6,1)
      b(brass,0,97,face-2.6,14,1.6,.5)
      b(brass,0,121,face,w-5,1,1.5)
      b(ink,0,124,keys/2-1,w,4,d-keys+2,1.5)
      for(const x of [-6,0,6])b(brass,x,5,face-9,3,2.5,15,1).rotation.x=.08
    }else if(/стеллаж|полк/i.test(name)){
      const h=152,step=(h-8)/4
      for(const s of [-1,1])b(oak,s*(w/2-1.5),h/2,0,3,h,d,1)
      const covers=['#b66449','#e7c485','#587577','#f6e7ce','#404d5c','#94816b','#843e35']
      for(let i=0;i<=4;i++){
        const y=5+i*step
        b(oak,0,y+1.5,0,w-6,3,d,1)
        if(i===4)break
        const side=i%2?1:-1
        let offset=4
        for(let j=0;j<6&&offset<w-10;j++){
          const width=3+(i+3*j)%5,height=20+(i*5+j*7)%11
          const x=side*(w/2-offset-width/2),z=4-d/2+(j*3+i)%4
          b(covers[(i*3+j)%7],x,y+3+height/2,z+10,width-.3,height,20,.35)
          if(j%3===1)b('#e4ce9a',x,y+height-2,z,width-.6,1,.4)
          offset+=width
        }
        if(w>72&&i%2===0)for(let j=0;j<3;j++){
          b(covers[i+j],-side*(w/2-21),y+5+j*4,0,27-j,3.8,20,.6).rotation.y=.06*j
        }
      }
      plant(g,w*.2,h,0)
    }else if(/шкаф|гардероб|комод|тумб|wardrobe|cupboard|dresser|cabinet/i.test(name)){
      const low=/комод|тумб|dresser/i.test(name),tv=/тв|телевизор/i.test(name)
      const h=low?(tv?46:/тумб/i.test(name)?56:86):208
      const front=-d/2,plinth=low?12:8
      if(low)feet(plinth,6)
      else b('#745339',0,4,2,w-7,8,d-8,1)
      b('#654936',0,(h+plinth)/2,2,w-2,h-plinth-2,d-8,1)
      b(oak,0,(h+plinth-3)/2,d/2-1,w-6,h-plinth-3,2,.6)
      for(const side of [-1,1])b(oak,side*(w/2-1.5),(h+plinth-3)/2,1,3,h-plinth-3,d-2,1)
      b(oak,0,h-1.5,0,w,3,d,1)
      b(oak,0,plinth+1,1,w,2,d-2,.7)
      const n=low?(h>60?3:2):Math.min(6,Math.max(2,Math.round(w/53)))
      const width=(w-6)/(low?1:n),height=(h-plinth-5)/(low?n:1)
      for(let i=0;i<n;i++){
        const x=low?0:(i-(n-1)/2)*width,y=plinth+2+height*(low?i+.5:.5)
        const finish=!low&&i%2?'#eadcc8':oak
        if(low)b(finish,x,y,front+4.5,width-1,height-1,3,1)
        else b(finish,x,y,front+4.5,height-1,width-1,3,1).rotation.z=Math.PI/2
        const pull=x+(low?0:(i%2?1:-1)*(width/2-6)),len=low?Math.min(24,w*.38):38
        for(const s of [-1,1]){
          const span=s*(len/2-2)
          b(brass,pull+(low?span:0),y+(low?0:span),front+2,1.5,1.5,2.6,.5)
        }
        b(low?brass:'#4c4540:metal',pull,y,front+.8,low?len:1.6,low?1.6:len,1.6,.7)
      }
      if(low&&!tv){
        plant(g,-w*.23,h,0)
        if(w>70)for(let i=0;i<2;i++)b(i?cream:sage,w*.22,h+2+i*4,0,24,4,18,.7).rotation.y=.16*i
      }
    }else{
      // Unknown models have a footprint, not an assumed cabinet height.
      b('#8daaa0',0,1.5,0,w,3,d,1).userData.finish=true
      const canvas=document.createElement('canvas')
      canvas.width=512;canvas.height=112
      const ctx=canvas.getContext('2d')
      ctx.fillStyle='#f8faf6';ctx.fillRect(0,0,512,112)
      ctx.font='600 48px Arial';ctx.textAlign='center';ctx.fillStyle='#17362f'
      ctx.fillText(name.length>22?name.slice(0,21)+'…':name,256,73,474)
      const map=maps['label:'+id]=new T.CanvasTexture(canvas)
      map.colorSpace=T.SRGBColorSpace
      const label=mesh(g,plane,new T.MeshBasicMaterial({map}),0,3.2,0)
      const span=Math.min(w*.92,d*4,120)
      label.scale.set(span,span*112/512,1);label.rotation.x=-Math.PI/2;label.castShadow=false
    }
    // Keep accessories and hardware independent from the finish of the item.
    const finishes=new Map()
    for(const part of model?.children??g.children){
      const m=part.material
      const main=(special==='conference'&&m===material('#fafaf7'))||m.map===maps.wood||
        (m.map===maps.linen&&m!==material(fabric(cream))&&m!==material(fabric('#f3d9aa'))&&
          !(/кресло|диван/i.test(name)&&m===material(fabric(sage))))||
        (piano&&(m===material(ink)||m===material('#151f23')))||(potted&&m===material(clay))||
        m===material('#eadcc8')||part.userData.finish
      if(!main)continue
      if(!finishes.has(m)){
        const paint=m.clone()
        paint.emissive.set('#51d6b3');paint.emissiveIntensity=0
        finishes.set(m,{paint,base:m.color,from:m.color.clone(),to:m.color.clone()})
      }
      part.material=finishes.get(m).paint
    }
    pieces.push({id,name,g,contact,rim,block,w,d,amount:0,tall:piano||/стеллаж|шкаф|холодильник|двухъярус/i.test(name),strength:/стол/i.test(name)?.16:.38,finishes:[...finishes.values()],glow:0})
  }
  const partitions=[],byId=new Map(pieces.map(p=>[p.id,p]))
  let layout
  function updateSeats(){
    for(let i=blocks.length-1;i>=0;i--)if(blocks[i][4]==='seat')blocks.splice(i,1)
    for(const piece of pieces)for(const g of piece.chairs||[])g.visible=false
    for(const seat of seats(apartment,layout)){
      const piece=byId.get(seat.id),pool=piece.chairs??=[]
      let g=pool.find(c=>!c.visible)
      if(!g){
        g=group(piece.g,0,0,0);pool.push(g)
        g.userData.itemId=seat.id
        const [w,d]=seat.size
        chair(g,w,d,!/обеден|кухонный стол|учебный стол|dining/i.test(piece.name),kit)
        const shadow=mesh(g,plane,new T.MeshBasicMaterial({map:maps.contact,transparent:true,opacity:.32,depthWrite:false}),0,.35,0)
        shadow.scale.set(w*1.3,d*1.3,1);shadow.rotation.x=-Math.PI/2
        shadow.castShadow=false;shadow.userData.ignorePick=true
      }
      g.visible=true
      const block=seatAt(g,piece.to,seat)
      if(carry?.piece!==piece)blocks.push(block)
    }
  }
  // Model clearance only: retain exact plan rectangles for callbacks and navigation.
  function destination(piece,x,y,angle){
    const swap=angle%180!==0,w=swap?piece.d:piece.w,d=swap?piece.w:piece.d
    piece.block.splice(0,4,x,y,w,d)
    let l=2,r=2,b=2,t=2
    for(const [u,v,a,h] of partitions){
      if(y<v+h&&y+d>v){l=Math.max(l,u+a-x<=9?u+a-x+2:0);r=Math.max(r,x+w-u<=9?x+w-u+2:0)}
      if(x<u+a&&x+w>u){b=Math.max(b,v+h-y<=9?v+h-y+2:0);t=Math.max(t,y+d-v<=9?y+d-v+2:0)}
    }
    const sx=(w-l-r)/w,sz=(d-b-t)/d
    return {x:x+(w+l-r)/2,z:-y-(d+b-t)/2,angle,sx:swap?sz:sx,sz:swap?sx:sz}
  }
  function updateArt(){
    for(const {pair,x:X,y:Y,vertical} of art){
      const rx=vertical?10:65,ry=vertical?65:10
      pair.visible=!partitions.some(([a,b,w,h])=>a<X+rx&&a+w>X-rx&&b<Y+ry&&b+h>Y-ry)&&
        !pieces.some(({block:[a,b,w,h],tall,to})=>to&&tall&&a<X+rx&&a+w>X-rx&&b<Y+ry&&b+h>Y-ry)
    }
  }
  const controls=new T.OrbitControls(camera,canvas)
  controls.maxPolarAngle=1.36;controls.minZoom=.74;controls.maxZoom=3.4
  controls.zoomToCursor=true;controls.rotateSpeed=.48;controls.zoomSpeed=.68
  const south=windows.filter(([,a,,b])=>a===b&&a<cy).length>windows.length/2
  const home=new T.Vector3(-.44,1.48,south?-1:1).normalize().multiplyScalar(2200)
  const target=new T.Vector3(0,79,0)
  camera.position.copy(home).add(target);controls.target.copy(target);controls.update()
  const reduced=matchMedia('(prefers-reduced-motion: reduce)')
  controls.enableDamping=!reduced.matches;controls.dampingFactor=.2
  var tb;let frame=0,active=false,sized=false,transition,view,press,selected=null,drag,walk,motion
  function pose(piece,{x,z,angle,sx,sz},amount=1,lift=0){
    const {g,contact}=piece
    piece.amount=amount
    g.visible=contact.visible=amount>.001
    g.position.set(x,lift,z);g.rotation.y=angle*Math.PI/180
    g.scale.set(sx*amount,amount,sz*amount)
    contact.position.set(x,.35,z);contact.rotation.y=g.rotation.y
    contact.material.opacity=piece.strength*amount/(1+lift*.08)
  }
  function place(piece,x,y){
    renderer.shadowMap.needsUpdate=true
    piece.to=destination(piece,x,y,piece.to.angle)
    Object.assign(layout.items.find(item=>item.id===piece.id),{x,y})
    pose(piece,piece.to);updateSeats();updateArt()
  }
  function setPlan(next,{animate=true}={}){
    if(!Array.isArray(next?.items))return
    cancel();drop(false)
    if(transition?.intro)transition=null
    for(const [id,w] of originals)w.present=!next.remove?.includes(id)
    for(const w of additions.values())w.present=false
    for(const {line,door} of next.add||[]){
      const key=JSON.stringify([line,door])
      if(!additions.has(key))additions.set(key,wall(line,[door],false,8,true))
      additions.get(key).present=true
    }
    // Navigation reads this array by reference, including while walking.
    partitions.length=0
    for(const w of walls)if(w.present)partitions.push(...w.spans)
    blocks.length=0;blocks.push(...partitions)
    layout={...next,items:next.items.filter(item=>byId.has(item.id)).map(item=>({...item}))}
    const items=new Map(layout.items.map(item=>[item.id,item]))
    for(const piece of pieces){
      const item=items.get(piece.id)
      piece.to=item?destination(piece,item.x,item.y,item.angle??0):null
      if(item)blocks.push(piece.block)
    }
    updateSeats();updateArt();walk?.refresh()
    if(!items.has(selected))select(null)
    arrange(false,animate)
  }
  function replay(){
    cancel()
    if(!controls.enabled||reduced.matches)return
    transition={from:new T.Vector3(0,2200,south?-110:110).add(target),pos:home.clone().add(target),
      to:target,focus:target,zoom:.92,goal:1,duration:3050,intro:true}
    arrange(true,true)
  }
  // One clock for all tracks. Interruptions sample the actual rendered pose.
  function arrange(assemble,animate){
    const tracks=[]
    let end=0
    function track(delay,duration,update){
      end=Math.max(end,delay+duration)
      tracks.push(time=>update(clamp((time-delay)/duration)))
    }
    function foundation(k){
      slab.scale.set(k,k,k);slab.position.set(cx*(1-k),-15,-cy*(1-k))
    }
    if(assemble)track(0,500,t=>foundation(.05+.95*ease(t)))
    else foundation(1)
    const inner=walls.filter(w=>!w.outer&&w.present)
    let outerIndex=0,innerIndex=0
    for(const w of walls){
      if(assemble)w.rise=0
      const from=w.rise,to=Number(w.present)
      if(from!==to){
        let delay=0
        if(w.outer)delay=assemble?320+stagger(outerIndex++,outline.length,570):0
        else if(to)delay=(assemble?1240:690)+stagger(innerIndex++,inner.length,assemble?340:180)
        track(delay,to?640:460,t=>{w.rise=lerp(from,to,to?back(t):smooth(t))})
      }
      if(w.trace){
        const opacity=w.trace.opacity,goal=to?0:.85
        if(assemble||opacity!==goal)track(assemble?1150:0,470,t=>{
          w.trace.opacity=lerp(assemble?0:opacity,goal,smooth(t))
          w.trace.visible=w.trace.opacity>.001
        })
      }
    }
    const count=pieces.filter(p=>p.to).length
    let i=0
    for(const piece of pieces){
      const {g,to,amount}=piece
      const from={x:g.position.x,z:g.position.z,angle:g.rotation.y*180/Math.PI,
        sx:amount?g.scale.x/amount:1,sz:amount?g.scale.z/amount:1}
      const lift=g.position.y
      if(!to){
        if(assemble||!amount)pose(piece,from,0)
        else track(0,360,t=>pose(piece,from,amount*(1-smooth(t)),lift))
        continue
      }
      const offset=stagger(i++,count,1)
      if(assemble||!amount){
        track(assemble?1910+offset*1000:420+offset*240,690,t=>{
          const fall=clamp(t/.68),bounce=clamp((t-.68)/.32)
          pose(piece,to,ease(t*3),175*(1-fall*fall)+9*4*bounce*(1-bounce))
        })
      }else{
        const turn=((to.angle-from.angle)%360+540)%360-180
        const distance=Math.hypot(to.x-from.x,to.z-from.z)
        const moved=distance>.01||Math.abs(turn)>.01
        if(!moved&&amount===1&&!lift){pose(piece,to);continue}
        // Lift before travelling so long moves clear the cutaway partitions.
        const height=moved?Math.min(154,14+distance*.56):0
        track(90+offset*380,940,t=>{
          if(t===1)return pose(piece,to)
          const k=smooth(clamp((t-.1)/.8)),arc=smooth(clamp(Math.min(t,1-t)/.32))
          pose(piece,{x:lerp(from.x,to.x,k),z:lerp(from.z,to.z,k),angle:from.angle+turn*k,
            sx:lerp(from.sx,to.sx,k),sz:lerp(from.sz,to.sz,k)},
            lerp(lerp(amount,1,k),1-height/1000,arc),lerp(lift*(1-k),height,arc))
        })
      }
    }
    motion={tracks,end}
    if(!animate||reduced.matches||!controls.enabled)advanceMotion(Infinity)
    renderer.shadowMap.needsUpdate=true;request()
  }
  function advanceMotion(now){
    if(!motion)return
    renderer.shadowMap.needsUpdate=true
    motion.start??=now
    const elapsed=reduced.matches||now===Infinity?motion.end:now-motion.start
    for(const update of motion.tracks)update(elapsed)
    if(elapsed<motion.end){request();return}
    motion=null
    // Added partitions share cached geometries and materials with the shell.
    for(const [key,w] of additions)if(!w.present){
      w.g.removeFromParent();w.upper.removeFromParent()
      walls.splice(walls.indexOf(w),1);additions.delete(key)
    }
  }
  function setWallColor(hex){
    if(hex!=null&&!validHex(hex))return
    material('#f1ece2').color.set(hex??'#f1ece2');request()
  }
  function setPosition(id,x,y){
    const piece=pieces.find(p=>p.id===id)
    if(!piece?.to||!Number.isFinite(x)||!Number.isFinite(y))return
    advanceMotion(Infinity)
    place(piece,x,y);walk.refresh();request()
  }
  function select(id){
    const next=pieces.some(piece=>piece.to&&piece.id===id)?id:null
    if(selected===next)return
    selected=next
    for(const piece of pieces){piece.prevGlow=piece.glow;piece.highlightAt=performance.now()}
    toolbar();request()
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
    advanceMotion(Infinity)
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
  // Прогулка: клик по мебели — взять в руки, предмет едет перед игроком; клик ещё раз — поставить.
  let carry=null
  function pickUp(id){
    const piece=pieces.find(p=>p.id===id&&p.to)
    if(!piece)return
    advanceMotion(Infinity)
    const i=blocks.indexOf(piece.block);if(i>=0)blocks.splice(i,1)
    carry={piece,x:piece.block[0],y:piece.block[1]}
    updateSeats()
    select(id);onSelect?.(selected);follow();request()
  }
  function follow(){
    if(!carry||!walk?.walking)return
    const {piece}=carry,{x:px,y:py,yaw}=walk.pose,[,,w,h]=piece.block
    const dist=70+Math.hypot(w,h)/2,snap=(n,min,max)=>Math.max(min,Math.min(max,Math.round(n/10)*10))
    const nx=snap(px+Math.sin(yaw)*dist-w/2,cx-W/2,cx+W/2-w),ny=snap(py+Math.cos(yaw)*dist-h/2,cy-D/2,cy+D/2-h)
    if(nx!==piece.block[0]||ny!==piece.block[1])place(piece,nx,ny)
    if(piece.g.position.y!==14)renderer.shadowMap.needsUpdate=true
    piece.g.position.y=14
  }
  function drop(commit){
    if(!carry)return
    const {piece,x,y}=carry;carry=null
    if(!blocks.includes(piece.block))blocks.push(piece.block)
    if(!commit)place(piece,x,y)
    else updateSeats()
    piece.g.position.y=0
    if(commit&&(piece.block[0]!==x||piece.block[1]!==y)){walk.refresh();onMove?.(piece.id,piece.block[0],piece.block[1])}
    renderer.shadowMap.needsUpdate=true;request()
  }
  tb=document.createElement('div')
  tb.style.cssText='position:absolute;left:10px;top:10px;z-index:6;display:none;align-items:center;gap:6px;padding:6px 6px 6px 14px;background:#fffffff2;border-radius:999px;box-shadow:0 8px 26px #162c2433;font:600 14px Segoe UI,sans-serif;color:#16302a;max-width:calc(100% - 20px);white-space:nowrap'
  root.append(tb)
  function toolbar(){
    if(!tb)return
    const piece=pieces.find(p=>p.id===selected)
    tb.replaceChildren()
    if(!walk?.walking||!piece){tb.style.display='none';return}
    tb.style.display='flex'
    const label=document.createElement('span');label.textContent=carry?'Несёте предмет':'Предмет выбран';label.style.marginRight='4px';tb.append(label)
    const add=(text,fn,primary)=>{const b=document.createElement('button');b.type='button';b.textContent=text
      b.style.cssText='border:0;border-radius:999px;height:36px;padding:0 14px;cursor:pointer;font:inherit;background:'+(primary?'#16574d':'#eef4f1')+';color:'+(primary?'white':'#16574d');
      b.onclick=e=>{e.stopPropagation();fn()};b.onpointerdown=e=>e.stopPropagation();tb.append(b)}
    if(carry){add('Поставить',()=>{drop(true);toolbar()},true);add('Отмена',()=>{drop(false);toolbar()})}
    else{
      add('Перенести',()=>{pickUp(piece.id);toolbar()},true)
      add('Повернуть',()=>document.querySelector('#rotate')?.click())
      add('✕',()=>{select(null);onSelect?.(null);toolbar()})
    }
  }
  function cancel(){press=null;endDrag(false)}
  listen('pointercancel',cancel);listen('lostpointercapture',cancel)
  window.addEventListener('blur',cancel,{signal:taps.signal})
  listen('pointerup',e=>{
    const tap=!drag?.moving&&!moved(e);press=null
    endDrag(true)
    if(!tap||!view)return
    if(walk?.walking&&onMove){
      if(carry){drop(true);toolbar();return}
      const hit=hitItem(canvas,scene,view,e)
      select(hit===selected?null:hit);onSelect?.(selected);toolbar();return
    }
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
  function request(){if(active&&sized&&!frame)frame=requestAnimationFrame(draw)}
  function draw(now){
    frame=0
    advanceMotion(now)
    if(controls.enabled&&!transition)controls.update()
    if(transition){
      transition.start??=now
      const {start,from,to,zoom,pos,focus,duration}=transition
      const progress=clamp((now-start)/duration)
      const t=reduced.matches?1:transition.intro?smooth(progress):ease(progress)
      camera.position.lerpVectors(from,pos,t);controls.target.lerpVectors(to,focus,t)
      camera.zoom=zoom+(transition.goal-zoom)*t;camera.updateProjectionMatrix();controls.update()
      if(t===1)transition=null
      else request()
    }
    view=walk.update(now)
    follow()
    const dir=camera.position.clone().sub(controls.target).normalize()
    if(inside.visible!==walk.indoor)renderer.shadowMap.needsUpdate=true
    inside.visible=walk.indoor
    for(const {g,upper,outer,nx,nz,rise} of walls){
      g.visible=upper.visible=rise>.001
      if(!g.visible)continue
      const cut=outer?clamp((nx*dir.x+nz*dir.z+.08)*5):0
      const height=rise*(1-.9*cut*(1-walk.raise))
      if(g.scale.y!==height)renderer.shadowMap.needsUpdate=true
      g.scale.y=height
      for(const child of g.children)if(child.name==='cap')child.visible=!inside.visible
    }
    for(const piece of pieces){
      const {finishes,id,highlightAt,paintAt}=piece
      const fade=reduced.matches||highlightAt==null?1:ease((now-highlightAt)/220)
      const mix=reduced.matches||paintAt==null?1:ease((now-paintAt)/280)
      piece.glow=(piece.prevGlow||0)*(1-fade)+(selected===id?fade:0)
      for(const {paint,from,to} of finishes){
        paint.color.lerpColors(from,to,mix)
        paint.emissiveIntensity=.1*piece.glow
      }
      if(fade<1||mix<1)request()
      piece.rim.visible=piece.glow>0;piece.rim.opacity=.92*piece.glow*piece.amount
    }
    renderer.render(scene,view)
    if(loading.isConnected)loading.remove()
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
  setPlan(plan,{animate:false})
  walk=createWalk({root,canvas,bar,outline,windows,blocks,cx,cy,W,D,camera,controls,reduced,request,
    onSwitch(){drop(true);cancel();setTimeout(toolbar,0);advanceMotion(Infinity);transition=null;renderer.shadowMap.needsUpdate=true}})
  const loading=document.createElement('div')
  loading.setAttribute('role','status')
  loading.style.cssText='position:absolute;inset:0;display:grid;place-content:center;text-align:center;pointer-events:none;font:600 14px/1.6 Segoe UI,sans-serif;color:var(--pine,#16574d)'
  loading.textContent=`Моделей на плане: ${pieces.filter(p=>p.to).length}. Готовим свет и тени…`
  root.append(loading)
  const resize=new ResizeObserver(()=>{
    const w=root.clientWidth,h=root.clientHeight
    sized=!!(w&&h)
    if(!sized)return
    renderer.setSize(w,h,false)
    const aspect=w/h,half=Math.max((W*.92+D*.41+50)/aspect,(D*.92+W*.41)*.8+182)*.535
    Object.assign(camera,{left:-half*aspect,right:half*aspect,top:half,bottom:-half})
    camera.updateProjectionMatrix();request()
  })
  resize.observe(root)
  // Wait for the measured viewport instead of rendering the default 300×150 canvas first.
  const visibility=new IntersectionObserver(([e])=>{active=e.isIntersecting&&!taps.signal.aborted;if(active)request()})
  visibility.observe(root)
  if(wallColor)setWallColor(wallColor)
  for(const {id} of pieces)if(appearances[id]?.hex)setColor(id,appearances[id].hex)
  replay();request()
  function cleanup(){
    if(taps.signal.aborted)return
    taps.abort()
    active=false;cancelAnimationFrame(frame);resize.disconnect();visibility.disconnect();walk.dispose();controls.dispose()
    const resources=new Set([...Object.values(maps),...materials.values(),...geometries.values(),glass,accent])
    scene.traverse(o=>{if(o.isMesh){resources.add(o.geometry);[o.material].flat().forEach(m=>resources.add(m))}})
    Object.values(surfaces).forEach(map=>resources.delete(map))
    resources.forEach(r=>r.dispose());sun.shadow.dispose();root.remove()
    releaseIdle()
    idle={renderer,surfaces,timer:setTimeout(releaseIdle,20000)}
  }
  return Object.assign(cleanup,{select,setColor,setPosition,setWallColor,replay,setPlan})
}
