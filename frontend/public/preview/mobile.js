export function mobile({move,finish,undo,dirty,changed,dragging}){
 const $=s=>document.querySelector(s), narrow=matchMedia('(max-width:760px)')
 const history=new WeakMap()
 let job,variant='base',stack=[]
 $('header strong').insertAdjacentHTML('afterend',`<button class="phone" id="options" aria-expanded="false">Меню</button>`)
 $('#panel').insertAdjacentHTML('afterbegin',`<div class="phone" id="plans" role="group" aria-label="Перепланировка">
  <button data-plan="base" aria-pressed="true">До</button><button data-plan="remodel" aria-pressed="false">После</button>
 </div>`)
 $('#tools').insertAdjacentHTML('beforeend',`<button hidden class="phone" id="restore">Отменить ход</button><div hidden class="phone" id="pad">
  <div id="arrows"><button data-key="ArrowUp" aria-label="Вверх">↑</button><button data-key="ArrowLeft" aria-label="Влево">←</button><span>10 см</span><button data-key="ArrowRight" aria-label="Вправо">→</button><button data-key="ArrowDown" aria-label="Вниз">↓</button></div>
  <div id="actions"><button data-key="r">↻ Повернуть</button><button id="undo">Отменить ход</button><button id="done" class="primary">Готово</button></div>
 </div>`)
 $('#tools').insertAdjacentHTML('afterend',`<button class="phone" id="details" aria-expanded="false">Пожелания и проверка</button>
 <div class="phone" id="help">Коснитесь мебели и перетащите её. Для точной расстановки используйте стрелки. Переключайте «До» и «После» для сравнения в одном масштабе.</div>
 <svg class="phone" id="lens" hidden aria-hidden="true"><use href="#magnified"/></svg>`)
 const lens=$('#lens'),main=$('main')
 const settings=document.createElement('div')
 settings.id='settings'
 $('header').after(settings)
 const controls=['#replay','#reset','#help'].map(selector=>{
  const node=$(selector),place=document.createComment(selector)
  node.before(place);return {node,place}
 })
 function layout(){
  for(const node of document.querySelectorAll('.phone,#settings'))node.style.display=narrow.matches?'':'none'
  for(const {node,place} of controls){
   if(narrow.matches)settings.append(node)
   else place.after(node)
  }
  if(job&&!dragging())finish()
 }
 layout();narrow.addEventListener('change',layout)
 // SVG groups don't consistently suppress native scrolling. Keep empty canvas pannable.
 main.addEventListener('touchstart',e=>{
  if(narrow.matches&&e.cancelable&&e.target.closest('.item'))e.preventDefault()
 },{passive:false})
 function toggle(id,open){
  document.body.classList.toggle(id+'-open',open)
  $('#'+id).setAttribute('aria-expanded',open)
 }
 for(const id of ['options','details'])$('#'+id).onclick=()=>toggle(id,$('#'+id).getAttribute('aria-expanded')!=='true')
 main.dataset.plan=variant
 function show(next){
  if(!next||next===variant||dragging())return
  const old=$(`article[data-v=${variant}] figure`),x=old?.scrollLeft,y=old?.scrollTop
  main.dataset.plan=variant=next
  for(const b of $('#plans').children)b.setAttribute('aria-pressed',b.dataset.plan===variant)
  $(`article[data-v=${next}] figure`)?.scrollTo(x,y)
 }
 $('#plans').onclick=e=>{const before=variant;show(e.target.dataset.plan);if(before!==variant)finish()}
 $('#restore').onclick=$('#pad').onclick=e=>{
  if(dragging())return
  if(e.target.dataset.key)move(e.target.dataset.key)
  if(['undo','restore'].includes(e.target.id)&&stack.length)undo(stack.pop())
  if(e.target.id==='done')finish()
 }
 document.addEventListener('click',e=>{
  if(!narrow.matches)return
  if(e.target.closest('.dropdown summary'))toggle('options',false)
  const b=e.target.closest('button')
  if(!b)return
  if(dragging()||((['open','new-project'].includes(b.id)?dirty():['reset','edit'].includes(b.id)&&changed())&&
   !confirm(b.id==='edit'?'Новый расчёт заменит ручную расстановку. Продолжить?':'Правки будут потеряны. Продолжить?'))){
   e.preventDefault();e.stopPropagation();return
  }
  if(b.matches('#new-project,#open,#edit,#reset,#replay,nav button'))toggle('options',false)
 },true)
 window.addEventListener('beforeunload',e=>{
  if(narrow.matches&&dirty()){e.preventDefault();e.returnValue=true}
 })
 return {
  show,variant:()=>narrow.matches?variant:null,
  update(active,it){
   job=active
   $('#pad').hidden=!narrow.matches||!it
   if(!job)return
   if(job.work&&!history.has(job.work))history.set(job.work,{base:[],remodel:[]})
   stack=history.get(job.work)?.[variant]||[]
   $('#undo').disabled=!stack.length
   $('#restore').hidden=!narrow.matches||!!it||!!job.live||!stack.length
   const data=job.live||job.work,r=data?.reports[variant],issue=data?.fail?.[variant]||r?.violations[0]?.message
   $('#details').hidden=!$('#reports').childElementCount
   $('#details').textContent=issue?'Подробнее о проблеме':r?.wishes.length?`Пожелания: ${r.wishes.filter(w=>w.met).length} из ${r.wishes.length} · Отчёт`:'Проверка плана'
   if(narrow.matches){
    $('#hint').classList.toggle('warning',!!issue)
    const name=it&&(data.a.furniture.find(f=>f.id===it.id)?.name||it.id)
    let hint=document.body.classList.contains('nofurn')?'Мебель скрыта в настройках':''
    if(it)hint=`${name} · ${it.x}, ${it.y} см · ${it.angle}°`
    $('#hint').textContent=issue?(name?`${name} · ${issue}`:issue):hint
   }
  },
  remember({v,i},{x,y,angle}){
   const steps=history.get(job.work)[v]
   steps.push({v,i,pose:{x,y,angle}})
   if(steps.length>100)steps.shift()
  },
  magnify(el,e){
   if(!narrow.matches)return
   const scene=el.parentNode.parentNode
   scene.id='magnified'
   const matrix=el.ownerSVGElement.getScreenCTM(),p=new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse()),half=30/matrix.a
   lens.setAttribute('viewBox',`${p.x-half} ${p.y-half} ${2*half} ${2*half}`)
   lens.style.left=Math.max(4,Math.min(innerWidth-116,e.clientX-56))+'px'
   lens.style.top=(e.clientY>165?e.clientY-160:e.clientY+46)+'px'
   lens.removeAttribute('hidden')
  },
  release(e){
   lens.setAttribute('hidden','');$('#magnified')?.removeAttribute('id')
   if(!narrow.matches)return false
   const bounds=$('.chosen')?.closest('figure').getBoundingClientRect()
   if(!bounds)return true
   requestAnimationFrame(()=>$('#tools').scrollIntoView({block:'nearest'}))
   return e.clientY<bounds.top||e.clientY>bounds.bottom||e.clientX<bounds.left||e.clientX>bounds.right
  }
 }
}
