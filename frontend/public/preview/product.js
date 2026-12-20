import {meetingKind} from './plans.js'
import {market,priceLabel,modelNote} from './market.js'
const css=document.createElement('link')
css.rel='stylesheet'
css.href=new URL('./product.css',import.meta.url).href
document.head.append(css)

const kinds=[[/диван/i,'sofa'],[/кроват/i,'bed'],[/шкаф/i,'wardrobe'],[/кресл|стул|стуль/i,'chair'],[/стеллаж|полк/i,'shelf'],[/обед|кухонный стол/i,'table'],[/письмен|компьютер|рабоч|офис/i,'desk']]
const cloth=[['Лён','#ede1ca'],['Песок','#c7aa91'],['Пыльная роза','#b98280'],['Терракота','#bd6548'],['Шалфей','#8da68d'],['Хвоя','#236454'],['Индиго','#40567d'],['Графит','#41464c']]
const wood=[['Белёный ясень','#f4e9d8'],['Берёза','#eacda4'],['Дуб','#cca576'],['Тик','#ad7246'],['Орех','#774933'],['Венге','#48332e'],['Олива','#79806a'],['Морёный дуб','#343839']]
const enamel=[['Фарфор','#f5f2e9'],['Кашемир','#c6b8aa'],['Охра','#d19a4a'],['Глина','#bd674b'],['Бордо','#773946'],['Эвкалипт','#618980'],['Балтика','#395675'],['Антрацит','#303437']]
const isHex=value=>typeof value==='string'&&/^#[a-f\d]{6}$/i.test(value)
const measure=size=>size.join(' × ')+' см'
const fitsGrid=p=>p.size.every(n=>n%10===0)
function safeURL(value,base){
 try{
  const url=new URL(value,base)
  return url.protocol==='https:'||(base&&url.protocol==='http:'&&url.origin===location.origin)
 }catch{return false}
}
function valid(p){
 return p&&['id','kind','name','shop','sku','color','url','image'].every(k=>typeof p[k]==='string'&&p[k].trim())&&
  isHex(p.hex)&&Array.isArray(p.size)&&p.size.length===2&&p.size.every(n=>Number.isFinite(n)&&n>0)&&
  safeURL(p.url)&&safeURL(p.image,import.meta.url)
}
async function load(){
 const response=await fetch(new URL('./products.json',import.meta.url),{signal:AbortSignal.timeout(8000)})
 if(!response.ok)throw Error('catalog')
 const data=await response.json()
 if(!Array.isArray(data)||!data.every(valid))throw Error('catalog')
 return data
}

export function setupProduct({onColor,onReplace,onClose}){
 const root=document.createElement('div')
 root.className='product-bar'
 root.setAttribute('role','region')
 root.setAttribute('aria-label','Выбранная мебель')
 root.innerHTML=`<div class="product-line">
  <button class="product-title" aria-expanded="false"><b></b><small></small></button>
  <button class="product-color" aria-expanded="false">Цвет</button>
  <button class="product-models" aria-expanded="false">Заменить</button>
  <button class="product-close" aria-label="Закрыть карточку">×</button>
 </div><div class="product-fold"><div><div class="product-body" aria-live="polite"></div></div></div>`
 const [title,color,models,close]=root.querySelectorAll('button')
 const body=root.querySelector('.product-body')
 let item,kind,hex,selected,active,catalog,draft,failed=false

 function summary(){
  const name=selected?.name||item.name
  title.firstElementChild.textContent=name
  title.lastElementChild.textContent=measure(item.size)+(selected?' · Магазин':'')
  title.title=name+' — '+(selected?'О товаре и магазине':'Подобрать модель')
  color.style.setProperty('--finish',hex||'linear-gradient(120deg,#cca576 33%,#8caa91 33% 66%,#547290 66%)')
 }
 function finishes(){
  const [material,palette]=kind==='bed'?['Текстиль',cloth]:['chair','sofa'].includes(kind)?['Обивка',cloth]:
   kind==='conference'||/пианино|фортепиано|растени|горшке/i.test(item.name)?['Покрытие',enamel]:['Дерево',wood]
  const original=selected?.hex?.toLowerCase()
  const tools=document.createElement('div')
  tools.className='finish-tools'
  tools.innerHTML='<span></span><label><input type="color">Свой</label><button>Исходный</button>'
  const [caption,custom,reset]=tools.querySelectorAll('span,input,button')
  const row=document.createElement('div')
  row.className='product-swatches'
  function update(){
   const current=palette.find(([,value])=>value===hex)
   caption.textContent=material+' · '+(hex===original?selected?.color||'Исходный':current?.[0]||hex.toUpperCase())
   custom.value=hex||palette[0][1]
   reset.disabled=hex===original
   for(const button of row.children)button.setAttribute('aria-pressed',String(button.value===hex))
  }
  function apply(value){
   item.hex=hex=value
   update();summary();onColor(hex)
  }
  custom.oninput=()=>apply(custom.value)
  reset.onclick=()=>apply(original)
  for(const [name,value] of palette){
   const button=document.createElement('button')
   button.title=name
   button.setAttribute('aria-label',name)
   button.value=value
   button.style.setProperty('--finish',value)
   button.onclick=()=>apply(value)
   row.append(button)
  }
  update()
  body.append(row,tools)
  if(selected){
   const note=document.createElement('small')
   note.textContent=selected.imported?modelNote:'Цвет на плане для примера. В магазине: '+selected.color+'.'
   body.append(note)
  }
 }
 function card(p){
  const row=document.createElement('div')
  row.className='product-card'
  row.innerHTML=`<img loading="lazy" alt="" referrerpolicy="no-referrer"><div><b></b><small></small><small></small></div>
   <div><button class="primary">Применить</button><a target="_blank" rel="noopener noreferrer">В магазин ↗</a></div>`
  const [photo,info,actions]=row.children
  photo.onerror=()=>photo.hidden=true
  if(p.image&&safeURL(p.image,p.imported?undefined:import.meta.url))photo.src=new URL(p.image,import.meta.url).href
  else photo.hidden=true
  info.children[0].textContent=p===selected?p.name:`Вариант замены: ${p.name}`
  info.children[1].textContent=p.imported?`${measure([p.width,p.depth,p.height].filter(Boolean))} · ${priceLabel(p)}`:`${measure(p.size)} · ${p.color}`
  info.children[2].textContent=p.shop+(p.sku?` · арт. ${p.sku}`:'')
  const [apply,link]=actions.children
  link.href=p.url
  link.setAttribute('aria-label',`В магазин: ${p.name}, ${p.shop}`)
  if(!fitsGrid(p)){
   apply.disabled=true
   const reason=document.createElement('small')
   reason.textContent='Для замены оба размера должны быть кратны 10 см.'
   row.append(reason)
  }else if(p===selected){
   apply.textContent='На плане'
   apply.disabled=true
  }else apply.onclick=()=>{
   expand(null)
   models.focus({preventScroll:true})
   onReplace(p)
  }
  if(p.imported||p===selected&&hex!==p.hex.toLowerCase()){
   const note=document.createElement('small')
   note.textContent=p.imported?modelNote:`На плане другой оттенок. В магазине: ${p.color}.`
   row.append(note)
  }
  return row
 }
 function render(){
  if(!active)return
  if(active===models&&draft?.parentElement===body)return renderCatalog(body.lastChild)
  body.replaceChildren()
  body.scrollTop=0
  if(active===color)return finishes()
  if(active===title){
   if(selected)return body.append(card(selected))
   body.textContent='Предмет из плана. Модель магазина не выбрана.'
   return
  }
  const list=document.createElement('div')
  draft??=market(p=>{
   draft=null
   expand(null)
   models.focus({preventScroll:true})
   onReplace({...p,kind,hex,color:hex||null})
  })
  body.append(draft,list)
  renderCatalog(list)
 }
 function renderCatalog(list){
  list.replaceChildren()
  if(failed){
   const retry=document.createElement('button')
   retry.textContent='Повторить'
   retry.onclick=request
   return list.append('Не удалось загрузить каталог. ',retry)
  }
  if(!catalog&&kind){list.textContent='Загружаем модели…';return}
  const choices=catalog?.filter(p=>p.kind===kind&&p!==selected)||[]
  if(!choices.length)list.textContent=selected?'Других моделей в каталоге нет.':'Для этого предмета нет подходящей модели в каталоге.'
  else list.append(...choices.map(card))
 }
 function expand(button){
  active=button
  for(const b of [title,color,models])b.setAttribute('aria-expanded',String(active===b))
  root.classList.toggle('expanded',!!active)
  body.inert=!active
  render()
 }
 function sync(){
  selected=item.product?.imported&&safeURL(item.product.url)?item.product:catalog?.find(p=>p.kind===kind&&p.id===item.product?.id&&p.size.every((n,i)=>n===item.size[i]))
  hex=item.hex||selected?.hex?.toLowerCase()
  summary()
 }
 let pending=false
 async function request(){
  if(pending)return
  pending=true
  failed=false
  if(active!==color)render()
  try{catalog=await load()}catch{failed=true}
  pending=false
  if(!root.isConnected)return
  sync()
  if(active!==color||selected)render()
 }
 function show(data,appearance,container){
  if(container===document.body)container=document.querySelector('main')
  const same=root.parentElement===container&&item?.id===data.id
  item={...data,product:appearance?.product,hex:isHex(appearance?.hex)?appearance.hex.toLowerCase():undefined}
  const special=meetingKind(item.name)
  kind=special==='officeChair'?'chair':special||kinds.find(([pattern,k])=>pattern.test(item.name)&&(k!=='desk'||/стол/i.test(item.name)))?.[1]
  sync()
  if(!same){
   draft=null
   body.replaceChildren()
   expand(null)
   container.append(root)
   const chosen=container.querySelector('.chosen')?.getBoundingClientRect()
   const plan=container.getBoundingClientRect()
   root.classList.toggle('above',!!chosen&&chosen.top+chosen.height/2>plan.top+plan.height/2)
  }else if(active!==color)render()
  if(kind&&!catalog&&!failed)request()
 }
 function hide(){draft=null;root.remove();expand(null);body.replaceChildren()}
 for(const b of [title,color,models])b.onclick=()=>expand(active===b?null:b)
 close.onclick=()=>{hide();onClose()}
 root.onkeydown=e=>{
  if(e.key!=='Escape'){if(e.target.matches('input'))e.stopPropagation();return}
  e.preventDefault()
  e.stopPropagation()
  if(active){active.focus();expand(null)}else close.click()
 }
 return {show,hide}
}
