const css=document.createElement('link')
css.rel='stylesheet'
css.href=new URL('./view.css',import.meta.url).href
document.head.append(css)

export function setupView(getData,actions){
 const open=document.createElement('button')
 open.id='view3d'
 open.title='Во весь экран'
 open.setAttribute('aria-label',open.title)
 open.setAttribute('aria-haspopup','dialog')
 open.innerHTML=`<svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5"/></svg>`
 document.querySelector('#replay').after(open)
 const dialog=document.createElement('dialog')
 dialog.id='apartment3d'
 dialog.setAttribute('aria-label','Квартира в 3D')
 dialog.innerHTML=`<div class="view-head">
  <button class="view-back" autofocus><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12H4m7-7-7 7 7 7"/></svg>К сравнению</button>
  <div class="view-options" role="group" aria-label="Вариант планировки"><button value="base">Без ремонта</button><button value="remodel">С ремонтом</button></div>
  <span class="view-name"></span></div>
  <div class="view-stage"></div><div class="view-status" role="status"></div>`
 document.body.append(dialog)
 const stage=dialog.querySelector('.view-stage'),status=dialog.querySelector('.view-status')
 const options=dialog.querySelectorAll('.view-options button')
 const reduced=matchMedia('(prefers-reduced-motion: reduce)')
 let variant='base',fullscreen,closing=false
 const inline=new Map()
 const available=(data,v)=>Array.isArray(data?.result[v]?.items)&&!data.result[v].reason

 // Each mounted plan owns its WebGL resources and its in-flight drag check.
 function scene(stage,status,data,v,id){
  const plan=data.result[v]
  let cleanup,pending,disposed=false,selected=id
  function dispose(){
   disposed=true
   pending?.abort()
   cleanup?.()
   stage.replaceChildren()
   status.textContent=''
  }
  async function move(id,x,y){
   const it=plan.items.find(item=>item.id===id)
   if(!it)return
   if(pending){cleanup.setPosition(id,it.x,it.y);return}
   const request=pending=new AbortController()
   status.textContent='Проверяем положение…'
   const issue=await actions.onMove(v,id,x,y,request.signal)
   if(request.signal.aborted)return
   pending=null
   cleanup.setPosition(id,it.x,it.y)
   status.textContent=issue?`Вернули предмет на место. ${issue}`:''
  }
  function report(){
   if(dialog.open&&stage.parentNode===dialog&&!pending)
    status.textContent=data.fail?.[v]||data.reports[v]?.violations[0]?.message||''
  }
  async function mount(){
   try{
    const {mount3D}=await import('./three/index.js')
    if(disposed)return
    cleanup=mount3D(stage,data.a,plan,{
     appearances:data.appearances,wallColor:data.wallColor,
     onSelect(id){
      if(v==='base'){cleanup.select(null);return}
      selected=id;actions.onSelect(v,id)
     },
     onMove:v==='remodel'?move:undefined
    })
    if(selected!=null)cleanup.select(selected)
    report()
   }catch(error){
    if(disposed)return
    console.error(error)
    stage.replaceChildren()
    status.textContent='Не удалось открыть 3D. Переключитесь на чертёж.'
   }
  }
  mount()
  return {stage,plan,dispose,report,
   select(id){selected=id;cleanup?.select(id)},
   setColor:(id,hex)=>cleanup?.setColor(id,hex),
   setWallColor:hex=>cleanup?.setWallColor(hex)}
 }

 function sync(single,selection){
  for(const v of ['base','remodel']){
   const data=getData(v)
   const stage=document.querySelector(`article[data-v="${v}"] .view-stage`)
   const visible=stage&&(!single||single===v)&&available(data,v)&&!dialog.open
   const previous=inline.get(v)
   if(previous&&(!visible||previous.stage!==stage||previous.plan!==data.result[v])){
    previous.dispose()
    inline.delete(v)
   }
   if(!visible)continue
   const id=selection?.v===v?data.result[v].items[selection.i]?.id:null
   if(!inline.has(v))inline.set(v,scene(stage,stage.nextElementSibling,data,v,id))
   else inline.get(v).select(id)
   stage.closest('article').classList.toggle('has-selection',id!=null)
  }
 }
 function refresh(){
  for(const button of options)button.disabled=!available(getData(button.value),button.value)
  open.disabled=options[0].disabled&&options[1].disabled
  if(dialog.open&&!available(getData(variant),variant))close()
 }
 function transition(back){
  if(reduced.matches)return
  const rect=document.querySelector(`article[data-v="${variant}"] figure`)?.getBoundingClientRect()
  const x=rect?rect.left+rect.width/2:innerWidth/2
  const y=rect&&rect.bottom>0&&rect.top<innerHeight?rect.top+rect.height/2:innerHeight/2
  const clip=r=>({clipPath:`circle(${r}px at ${x}px ${y}px)`})
  const frames=[clip(0),clip(Math.hypot(Math.max(x,innerWidth-x),Math.max(y,innerHeight-y)))]
  if(back){
   const current=getComputedStyle(dialog).clipPath
   if(current!=='none')frames[1]={clipPath:current}
   frames.reverse()
  }
  const animation=dialog.animate(frames,{duration:back?240:520,easing:'cubic-bezier(.25,.65,.25,1)',fill:back?'forwards':'none'})
  if(back)return animation.finished
 }
 async function close(){
  if(closing)return
  closing=true
  await transition(true)
  dialog.close()
  dialog.getAnimations().forEach(animation=>animation.cancel())
  fullscreen?.dispose();fullscreen=null
  actions.onBack(variant)
  closing=false
 }
 function show(v,id=null){
  const data=getData(v)
  if(closing||!available(data,v))return
  fullscreen?.dispose();variant=v
  for(const button of options)button.setAttribute('aria-pressed',button.value===v)
  dialog.querySelector('.view-name').textContent=data.a.name
  if(!dialog.open){
   dialog.showModal()
   transition(false)
  }
  status.textContent='Открываем 3D…'
  actions.onSelect(v,id)
  fullscreen=scene(stage,status,data,v,id)
 }
 open.onclick=()=>{
  const v=actions.variant()||variant
  show(available(getData(v),v)?v:options[0].disabled?'remodel':'base',actions.selectedId())
 }
 for(const button of options)button.onclick=()=>{
  if(button.value!==variant||status.textContent)show(button.value)
 }
 dialog.querySelector('.view-back').onclick=close
 dialog.oncancel=e=>{e.preventDefault();close()}
 refresh()
 return {refresh,sync,container:()=>dialog.open?dialog:document.body,
  fullscreenVariant:()=>dialog.open?variant:null,
  report(v){if(v===variant)fullscreen?.report()},
  select(id){fullscreen?.select(id)},
  reload(v){
   inline.get(v)?.dispose();inline.delete(v)
   if(dialog.open&&variant===v)show(v,actions.selectedId())
  },
  setColor(id,hex){if(variant==='remodel')fullscreen?.setColor(id,hex);inline.get('remodel')?.setColor(id,hex)},
  setWallColor(hex){if(variant==='remodel')fullscreen?.setWallColor(hex);inline.get('remodel')?.setWallColor(hex)}}
}
