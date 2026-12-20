import {plan} from './plans.js'

export function phase(job,event){
 switch(event.type){
  case 'start':
   if(job.original)return 'Пересчитываем план'
   if(job.endpoint==='interpret')return job.input.image?'Распознаём план по фото':'Разбираем описание'
   return job.endpoint==='generate'?'Подбираем размеры квартиры':'Проверяем данные'
  case 'apartment':return 'Строим чертёж'
  case 'search':return event.variant==='base'?'Расставляем мебель':'Ищем вариант перепланировки'
  case 'variant':return event.variant==='base'?'Сравниваем варианты':'Получаем результат'
  default:return job.phase
 }
}

// До ответа сервера JSON ещё не проверен. Берём только числовой контур.
function source(box,input){
 if(typeof input.image==='string'&&/^data:image\/(jpeg|png|webp);base64,/.test(input.image)){
  const image=new Image()
  image.alt='Исходное фото';image.src=input.image;box.replaceChildren(image)
  return
 }
 const points=input.outline
 if(!Array.isArray(points)||points.length<3||points.length>1000||!points.every(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)))return
 const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]),x=Math.min(...xs),y=Math.min(...ys)
 const w=Math.max(...xs)-x,h=Math.max(...ys)-y,pad=Math.max(w,h)*.12
 if(!w||!h||!Number.isFinite(pad))return
 box.innerHTML=`<svg viewBox="${x-pad} ${y-pad} ${w+2*pad} ${h+2*pad}"><polygon transform="translate(0 ${2*y+h}) scale(1 -1)" points="${points.join(' ')}" pathLength="1"/></svg>`
}

function draw(box,a,result,partial){
 const current=result.remodel||result.base||{},items=current.items||[]
 const previous=box.querySelector('[data-plan]')
 const old=new Map([...box.querySelectorAll('.item')].map(node=>[node.dataset.id,node]))
 // Большая часть предметов между соседними кадрами не меняется.
 const changed=items.filter(it=>{
  const node=old.get(it.id),pose=node?.pose
  if(!pose||pose.x!==it.x||pose.y!==it.y||pose.angle!==it.angle)return true
  node.classList.remove('prior');old.delete(it.id)
  return false
 })
 const template=document.createElement('template')
 template.innerHTML=plan(a,{remodel:{...current,items:changed}},true)
 const next=template.content.firstChild
 next.dataset.plan=''
 next.querySelectorAll('.item').forEach((node,i)=>{
  const pose=changed[i],id=pose.id,prior=old.get(id)
  node.pose=pose
  node.dataset.id=id;node.removeAttribute('tabindex');node.removeAttribute('role')
  if(prior){
   if(prior.pose.angle!==pose.angle)prior.replaceWith(node)
   else{
    prior.pose=pose;prior.classList.remove('prior')
    prior.setAttribute('transform',node.getAttribute('transform'))
   }
   old.delete(id)
  }else if(previous)previous.querySelector('.furn').append(node)
 })
 if(!previous){box.replaceChildren(next);return}
 old.forEach(node=>partial?node.classList.add('prior'):node.remove())
 const walls=previous.querySelector('.structure'),updated=next.querySelector('.structure')
 if(!walls.isEqualNode(updated))walls.replaceWith(updated)
}

export function draft(main,job){
 let stage=main.querySelector('.draft')
 if(!stage||stage.job!==job||job.live&&stage.attempt&&stage.attempt!==job.live){
  main.innerHTML=`<div class="draft"><div class="draft-sheet" inert aria-hidden="true"><svg class="draft-mark" viewBox="0 0 32 32"><path d="M2 30V3H30V30H19V12H12V30Z" pathLength="1"/></svg></div><div role="status"></div><small></small></div>`
  stage=main.firstChild;stage.job=job
  source(stage.firstChild,job.input)
 }
 const live=job.live,a=live?.a,p=live?.result.remodel||live?.result.base
 if(live)stage.attempt=live
 const title=stage.querySelector('[role=status]')
 const text=job.error?'Расчёт остановлен':job.phase||'В очереди на расчёт'
 if(title.textContent!==text)title.textContent=text
 stage.classList.toggle('stopped',!!job.error||!live)
 if(!a||stage.apartment===a&&stage.snapshot===p)return
 if(stage.apartment&&stage.apartment!==a)stage.firstChild.replaceChildren()
 draw(stage.firstChild,a,live.result,!!live.result.remodel&&!p.reason&&!live.reports.remodel)
 stage.apartment=a;stage.snapshot=p
 stage.lastChild.textContent=p?.reason?'Нет решения для этого варианта':`${live.result.remodel?'С перепланировкой':'Без перепланировки'} · Мебель: ${p?.items?.length||0} из ${a.furniture.length}`
}
