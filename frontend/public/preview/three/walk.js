import {PerspectiveCamera,Vector3} from './three.min.js'

const clamp=(v,min,max)=>Math.max(min,Math.min(v,max))
const distance=(x,y,[a,b,w,h])=>Math.hypot(x-clamp(x,a,a+w),y-clamp(y,b,b+h))

// Positions, clearance and map stay in source centimetres, +Y north.
export function navigation(outline,blocks){
  const edges=outline.map(([x,y],i)=>{
    const [u,v]=outline[(i+1)%outline.length]
    return [Math.min(x,u),Math.min(y,v),Math.abs(u-x),Math.abs(v-y)]
  })
  function free(x,y,r=17){
    let inside=false
    for(const edge of edges){
      const [a,b,,h]=edge
      if(x<a&&y>=b&&y<b+h)inside=!inside
      if(distance(x,y,edge)<r)return false
    }
    return inside&&!blocks.some(b=>distance(x,y,b)<r)
  }
  function move(p,dx,dy){
    const steps=Math.ceil(Math.hypot(dx,dy)/6)
    for(let i=0;i<steps;i++){
      if(free(p.x+dx/steps,p.y))p.x+=dx/steps
      if(free(p.x,p.y+dy/steps))p.y+=dy/steps
    }
  }
  return {free,move,edges}
}

export function createWalk({root,canvas,bar,outline,windows,blocks,cx,cy,W,D,camera,controls,reduced,request,onSwitch}){
  const {free,move,edges}=navigation(outline,blocks)
  const left=cx-W/2,top=cy+D/2
  function aim(x,y){
    const items=blocks.filter(b=>b[4]),walls=[...edges,...blocks.filter(b=>!b[4])]
    let best=-1,yaw=0
    for(let i=0;i<24;i++){
      const a=i*Math.PI/12
      let score=0
      for(const delta of [-.54,-.27,0,.27,.54]){
        const dx=Math.sin(a+delta),dy=Math.cos(a+delta)
        let hit=false
        for(let t=10;t<550;t+=10){
          const u=x+t*dx,v=y+t*dy
          if(walls.some(b=>distance(u,v,b)<6)){
            if(windows.some(([X,Y,U,V])=>distance(u,v,[Math.min(X,U),Math.min(Y,V),Math.abs(X-U),Math.abs(Y-V)])<12))score+=11
            break
          }
          if(!hit&&items.some(b=>distance(u,v,b)<4)){hit=true;score+=t<90?-24:18}
          score+=delta===0?1.5:1
        }
      }
      if(score>best){best=score;yaw=a}
    }
    return {x,y,yaw,score:best}
  }
  const spots=[]
  const eye=new PerspectiveCamera(65,1,1,12000),p={x:cx,y:cy,yaw:0,pitch:-.23}
  const abort=new AbortController(),keys=new Set(),stick={x:0,y:0}
  let walking=false,progress=0,last=0,drag,joystick,entered=false
  let forward=0,right=0,turn=0,tilt=0
  function refresh(){
    spots.length=0
    for(let y=top-50;y>top-D;y-=80)for(let x=left+50;x<left+W;x+=80){
      if(free(x,y,32)&&spots.every(p=>Math.hypot(x-p.x,y-p.y)>155))spots.push({x,y})
    }
    if(entered&&!free(p.x,p.y)&&spots.length){
      const nearest=spots.reduce((a,b)=>Math.hypot(p.x-a.x,p.y-a.y)<Math.hypot(p.x-b.x,p.y-b.y)?a:b)
      Object.assign(p,aim(nearest.x,nearest.y))
    }
  }
  refresh()
  canvas.tabIndex=0
  function ui(tag,style,label){
    const el=document.createElement(tag);el.style.cssText=style
    el.setAttribute('aria-label',label);el.title=label;root.append(el);return el
  }
  const panel='position:absolute;border:1px solid #d5dad5;box-shadow:0 3px 14px #253c3117;background:#fffffff2;color:var(--pine,#16574d);border-radius:12px;'
  const toggle=ui('button',panel+'left:7px;bottom:5px;width:auto;min-width:0;height:42px;padding:0 14px;cursor:pointer;font:600 14px Segoe UI,sans-serif','Прогулка')
  toggle.type='button';toggle.textContent='Прогулка'
  const map=ui('canvas',panel+'right:9px;top:9px;cursor:crosshair;touch-action:none;box-sizing:border-box','Нажмите на план, чтобы перейти в свободную точку')
  map.width=360;map.height=360*(D+100)/(W+100)
  map.style.width=`min(28%,${Math.min(175,148*map.width/map.height)}px)`
  map.style.height='auto'
  const ctx=map.getContext('2d'),s=map.width/(W+100)
  const pad=ui('div',panel+'right:12px;bottom:12px;width:78px;height:78px;border-radius:50%;background:#ffffff70;touch-action:none;cursor:move','Движение')
  const knob=document.createElement('div');knob.style.cssText='position:absolute;inset:23px;border-radius:50%;background:#16574dd9;border:2px solid white;box-shadow:0 1px 5px #0003';pad.append(knob)
  const hint=ui('div','position:absolute;left:9px;top:9px;padding:6px 10px;border-radius:8px;background:#ffffffd9;color:#33463e;font:13px Segoe UI,sans-serif;pointer-events:none','Управление')
  hint.textContent='WASD — ходить · мышь — осмотр · клик по мебели — меню действий'
  map.hidden=pad.hidden=hint.hidden=true
  function paint(){
    ctx.resetTransform();ctx.clearRect(0,0,map.width,map.height)
    ctx.setTransform(s,0,0,-s,(50-left)*s,(top+50)*s)
    ctx.beginPath();outline.forEach(([x,y])=>ctx.lineTo(x,y));ctx.closePath()
    ctx.fillStyle='#f7f1e7';ctx.fill();ctx.strokeStyle='#40534c';ctx.lineWidth=5/s;ctx.stroke()
    for(const [x,y,w,h,item] of blocks){ctx.fillStyle=item?'#c9b498':'#40534c';ctx.fillRect(x,y,w,h)}
    ctx.strokeStyle='#7cbeca';ctx.lineWidth=6/s
    for(const [x,y,u,v] of windows){ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(u,v);ctx.stroke()}
    function dot(x,y,r,c){ctx.beginPath();ctx.arc(x,y,r/s,0,Math.PI*2);ctx.fillStyle=c;ctx.fill();ctx.strokeStyle='white';ctx.lineWidth=3/s;ctx.stroke()}
    for(const q of spots)dot(q.x,q.y,8,'#508578')
    ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.arc(p.x,p.y,51/s,Math.PI/2-p.yaw-.65,Math.PI/2-p.yaw+.65);ctx.closePath();ctx.fillStyle='#087e6399';ctx.fill()
    dot(p.x,p.y,13,'#005f49')
  }
  function clear(){keys.clear();drag=joystick=null;forward=right=turn=tilt=stick.x=stick.y=0;knob.style.transform='none'}
  function mode(){
    if(!entered){
      const first=spots.map(q=>aim(q.x,q.y)).sort((a,b)=>b.score-a.score)[0]
      if(!first)return
      Object.assign(p,first);entered=true
    }
    onSwitch();walking=!walking;controls.enabled=!walking;clear()
    toggle.textContent=toggle.title=walking?'К макету':'Прогулка';toggle.setAttribute('aria-label',toggle.title)
    map.hidden=!walking;pad.hidden=!walking||!matchMedia('(pointer:coarse)').matches;bar.style.display=walking?'none':'flex'
    canvas.style.cursor=walking?'move':'grab';hint.hidden=!walking||root.clientWidth<600||matchMedia('(pointer:coarse)').matches
    last=performance.now();canvas.focus({preventScroll:true});request()
  }
  toggle.onclick=mode
  map.onclick=e=>{
    if(!spots.length)return
    clear()
    const rect=map.getBoundingClientRect()
    let x=left-50+(e.clientX-rect.left)/rect.width*(W+100),y=top+50-(e.clientY-rect.top)/rect.height*(D+100)
    const q=spots.reduce((a,b)=>Math.hypot(x-a.x,y-a.y)<Math.hypot(x-b.x,y-b.y)?a:b)
    if(!free(x,y)||Math.hypot(x-q.x,y-q.y)<22/s)({x,y}=q)
    Object.assign(p,aim(x,y),{pitch:-.23});hint.hidden=true;request()
  }
  const listen=(el,event,handler)=>el.addEventListener(event,handler,{signal:abort.signal})
  listen(window,'blur',clear)
  listen(root,'pointerdown',()=>{if(walking)canvas.focus({preventScroll:true})})
  listen(root,'focusout',e=>{if(!root.contains(e.relatedTarget))clear()})
  listen(window,'keydown',e=>{
    if(!walking||!root.contains(document.activeElement)||e.ctrlKey||e.altKey||e.metaKey)return
    if(e.code==='Escape'){mode();return}
    if(!['KeyW','KeyS','KeyA','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code))return
    e.preventDefault();keys.add(e.code);hint.hidden=true;request()
  })
  listen(window,'keyup',e=>keys.delete(e.code))
  listen(canvas,'pointerdown',e=>{
    if(!walking)return
    drag=e;canvas.setPointerCapture(e.pointerId);hint.hidden=true
  })
  listen(canvas,'pointermove',e=>{
    if(drag?.pointerId!==e.pointerId)return
    turn-=(e.clientX-drag.clientX)*.0046;tilt+=(e.clientY-drag.clientY)*.0038;drag=e;request()
  })
  listen(canvas,'lostpointercapture',()=>drag=null)
  function steer(e){
    if(joystick!==e.pointerId)return
    const r=pad.getBoundingClientRect(),x=e.clientX-r.left-r.width/2,y=e.clientY-r.top-r.height/2,k=Math.max(24,Math.hypot(x,y))
    stick.x=x/k;stick.y=-y/k;knob.style.transform=`translate(${24*stick.x}px,${-24*stick.y}px)`;request()
  }
  pad.onpointerdown=e=>{joystick=e.pointerId;pad.setPointerCapture(joystick);steer(e);hint.hidden=true}
  pad.onpointermove=steer
  pad.onlostpointercapture=()=>{joystick=null;stick.x=stick.y=0;knob.style.transform='none'}
  const key=(a,b)=>Number(keys.has(a)||keys.has(b))
  return {
    refresh,
    get walking(){return walking},get pose(){return p},
    get entered(){return entered},get indoor(){return progress>.91},get raise(){return clamp((progress-.65)/.25,0,1)},
    update(now){
      if(!walking&&!progress)return camera
      const dt=clamp((now-last)/1000,0,.055);last=now
      progress=reduced.matches?Number(walking):clamp(progress+dt*(walking?.75:-1.1),0,1)
      if(!progress&&!walking)return camera
      if(progress!==Number(walking))request()
      const f=stick.y+key('KeyW','ArrowUp')-key('KeyS','ArrowDown'),r=stick.x+key('KeyD','ArrowRight')-key('KeyA','ArrowLeft')
      const smooth=reduced.matches?1:1-Math.exp(-dt*13),look=reduced.matches?1:1-Math.exp(-dt*24)
      forward+=(f-forward)*smooth;right+=(r-right)*smooth
      p.yaw+=turn*look;p.pitch=clamp(p.pitch+tilt*look,-1.3,1.15)
      turn*=1-look;tilt*=1-look
      if(Math.abs(turn)+Math.abs(tilt)>.0001)request()
      if(f||r||Math.hypot(forward,right)>.005){
        const k=dt*122/Math.max(1,Math.hypot(forward,right)),c=Math.cos(p.yaw),s=Math.sin(p.yaw)
        move(p,(forward*s+right*c)*k,(forward*c-right*s)*k);request()
      }
      paint()
      const t=progress*progress*(3-2*progress),end=new Vector3(p.x-cx,152,cy-p.y)
      eye.aspect=root.clientWidth/Math.max(1,root.clientHeight)||1
      const half=camera.top/camera.zoom,dist=half*5
      const offset=camera.position.clone().sub(controls.target).setLength(dist*(1-t)**2)
      offset.x*=1-t*t;offset.z*=1-t*t
      eye.position.copy(controls.target).lerp(end,1-(1-t)**3).add(offset)
      eye.rotation.set(p.pitch,-p.yaw,0,'YXZ');eye.quaternion.slerp(camera.quaternion,1-t*t*t)
      eye.fov=2*Math.atan(.2+(Math.max(.63,.65/eye.aspect)-.2)*t)*180/Math.PI
      eye.updateProjectionMatrix();return eye
    },
    dispose(){abort.abort()}
  }
}
