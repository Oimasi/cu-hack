const css=document.createElement('link')
css.rel='stylesheet'
css.href=new URL('./view.css',import.meta.url).href
document.head.append(css)

export function setupView(getData,actions){
 const open=document.createElement('button')
 open.id='view3d'
 open.className='primary'
 open.setAttribute('aria-haspopup','dialog')
 open.innerHTML=`<svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="M12 2 22 7v10l-10 5-10-5V7zM2 7l10 5 10-5M12 12v10"/></svg>3D`
 document.querySelector('section').append(open)
 const dialog=document.createElement('dialog')
 dialog.id='apartment3d'
 dialog.setAttribute('aria-label','Квартира в 3D')
 dialog.innerHTML=`<div class="view-head">
  <button class="view-back" autofocus><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12H4m7-7-7 7 7 7"/></svg>К плану 2D</button>
  <div class="view-options" role="group" aria-label="Вариант планировки"><button value="base">Без ремонта</button><button value="remodel">С ремонтом</button></div>
  <span class="view-name"></span></div>
  <div class="view-stage"></div><div class="view-status" role="status"></div>`
 document.body.append(dialog)
 const stage=dialog.querySelector('.view-stage'),status=dialog.querySelector('.view-status')
 const options=dialog.querySelectorAll('.view-options button')
 const reduced=matchMedia('(prefers-reduced-motion: reduce)')
 let variant='base',cleanup,revision=0,closing=false
 let pending,selected
 function dispose(){
  pending?.abort();pending=null
  cleanup?.();cleanup=null;stage.replaceChildren()
 }
 async function move(id,x,y){
  const it=getData().result[variant].items.find(item=>item.id===id)
  if(!it)return
  if(pending){cleanup?.setPosition?.(id,it.x,it.y);return}
  const request=pending=new AbortController()
  status.textContent='Проверяем положение…'
  const issue=await actions.onMove(variant,id,x,y,request.signal)
  if(request.signal.aborted)return
  pending=null
  cleanup?.setPosition?.(id,it.x,it.y)
  status.textContent=issue?`Вернули предмет на место. ${issue}`:''
 }
 const available=(data,v)=>Array.isArray(data?.result[v]?.items)&&!data.result[v].reason
 function report(v){
  if(!dialog.open||v!==variant||pending)return
  const data=getData()
  status.textContent=data?.fail?.[v]||data?.reports[v]?.violations[0]?.message||''
 }

 function refresh(){
  const data=getData()
  for(const button of options)button.disabled=!available(data,button.value)
  open.disabled=options[0].disabled&&options[1].disabled
  if(dialog.open&&!available(data,variant))close()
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
  revision++
  await transition(true)
  dialog.close()
  dialog.getAnimations().forEach(animation=>animation.cancel())
  dispose()
  actions.onBack(variant)
  closing=false
 }
 async function show(v,id=null){
  const data=getData()
  if(closing||!available(data,v))return
  dispose();variant=v;selected=id
  const current=++revision
  for(const button of options)button.setAttribute('aria-pressed',button.value===v)
  if(!dialog.open){
   dialog.querySelector('.view-name').textContent=data.a.name
   dialog.showModal()
   transition(false)
  }
  status.textContent='Открываем 3D…'
  actions.onSelect(v,id)
  try{
   const {mount3D}=await import('./three/index.js')
   if(current!==revision)return
   cleanup=mount3D(stage,data.a,data.result[v],{
    appearances:data.appearances??=Object.create(null),wallColor:data.wallColor,
    onSelect(id){if(current===revision){selected=id;actions.onSelect(v,id)}},
    onMove:move
   })
   if(selected!=null)cleanup.select?.(selected)
   report(v)
  }catch(error){
   if(current!==revision)return
   console.error(error)
   stage.replaceChildren()
   status.textContent='Не удалось открыть 3D. Выберите вариант ещё раз или вернитесь к плану 2D.'
  }
 }
 open.onclick=()=>{
  const v=actions.variant()||variant
  show(available(getData(),v)?v:options[0].disabled?'remodel':'base',document.querySelector('.item.chosen')?.dataset.id)
 }
 for(const button of options)button.onclick=()=>{
  if(button.value!==variant||status.textContent)show(button.value)
 }
 dialog.querySelector('.view-back').onclick=close
 dialog.oncancel=e=>{e.preventDefault();close()}
 refresh()
 return {refresh,report,container:()=>dialog.open?dialog:document.body,
  select(id){selected=id;cleanup?.select?.(id)},
  reload(){if(dialog.open)show(variant,selected)},
  setColor:(id,hex)=>cleanup?.setColor?.(id,hex),
  setWallColor:hex=>cleanup?.setWallColor?.(hex)}
}
