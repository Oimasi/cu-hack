const css=document.createElement('link')
css.rel='stylesheet'
css.href=new URL('./product.css',import.meta.url).href
document.head.append(css)

const kinds=[[/диван/i,'sofa'],[/кроват/i,'bed'],[/шкаф/i,'wardrobe'],[/кресл|стул/i,'chair'],[/стеллаж|полк/i,'shelf'],[/обед|журнальн/i,'table'],[/стол(?!иц|ов)/i,'desk']]
const palette=[['Лён','#eee5d5'],['Дуб','#cca576'],['Орех','#88593e'],['Глина','#c57255'],['Шалфей','#8caa91'],['Хвоя','#235e52'],['Джинс','#547290'],['Графит','#41464c']]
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
 let item,kind,hex,selected,active,catalog,failed=false

 function summary(){
  const name=selected?.name||item.name
  title.firstElementChild.textContent=name
  title.lastElementChild.textContent=measure(item.size)+(selected?' · Магазин':'')
  title.title=name+' — '+(selected?'О товаре и магазине':'Подобрать модель')
  color.style.setProperty('--finish',hex||'linear-gradient(120deg,#cca576 33%,#8caa91 33% 66%,#547290 66%)')
 }
 function finishes(){
  const note=document.createElement('small')
  note.textContent='Цвет только для визуализации.'+(selected?' В магазине: '+selected.color+'.':'')
  const row=document.createElement('div')
  row.className='product-swatches'
  const options=selected?[[`Как в магазине: ${selected.color}`,selected.hex],...palette.filter(([,v])=>v!==selected.hex.toLowerCase())]:palette
  for(const [name,value] of options){
   const button=document.createElement('button')
   button.title=name
   button.setAttribute('aria-label',name)
   button.setAttribute('aria-pressed',String(value.toLowerCase()===hex))
   button.style.setProperty('--finish',value)
   button.onclick=()=>{
    item.hex=hex=value.toLowerCase()
    for(const child of row.children)child.setAttribute('aria-pressed',String(child===button))
    summary()
    onColor(hex)
   }
   row.append(button)
  }
  body.append(row,note)
 }
 function card(p){
  const row=document.createElement('div')
  row.className='product-card'
  row.innerHTML=`<img loading="lazy" alt="" referrerpolicy="no-referrer"><div><b></b><small></small><small></small></div>
   <div><button class="primary">Применить</button><a target="_blank" rel="noopener noreferrer">В магазин ↗</a></div>`
  const [photo,info,actions]=row.children
  photo.onerror=()=>photo.hidden=true
  photo.src=new URL(p.image,import.meta.url).href
  info.children[0].textContent=p.name
  info.children[1].textContent=`${measure(p.size)} · ${p.color}`
  info.children[2].textContent=`${p.shop} · арт. ${p.sku}`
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
  if(p===selected&&hex!==p.hex.toLowerCase()){
   const note=document.createElement('small')
   note.textContent=`На плане другой оттенок. В магазине: ${p.color}.`
   row.append(note)
  }
  return row
 }
 function render(){
  if(!active)return
  body.replaceChildren()
  body.scrollTop=0
  if(active===color)return finishes()
  if(active===title&&selected)return body.append(card(selected))
  if(failed){
   const retry=document.createElement('button')
   retry.textContent='Повторить'
   retry.onclick=request
   return body.append('Не удалось загрузить каталог. ',retry)
  }
  if(!catalog&&kind){body.textContent='Загружаем модели…';return}
  const choices=catalog?.filter(p=>p.kind===kind&&p!==selected)||[]
  if(!choices.length)body.textContent=selected?'Других моделей в каталоге нет.':'Для этого предмета нет подходящей модели в каталоге.'
  else body.append(...choices.map(card))
 }
 function expand(button){
  active=button
  for(const b of [title,color,models])b.setAttribute('aria-expanded',String(active===b))
  root.classList.toggle('expanded',!!active)
  body.inert=!active
  render()
 }
 function sync(){
  selected=catalog?.find(p=>p.kind===kind&&p.id===item.productId&&p.size.every((n,i)=>n===item.size[i]))
  hex=item.hex||selected?.hex.toLowerCase()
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
  const same=root.parentElement===container&&item?.id===data.id
  item={...data,productId:appearance?.product?.id,hex:isHex(appearance?.hex)?appearance.hex.toLowerCase():undefined}
  kind=kinds.find(([pattern])=>pattern.test(item.name))?.[1]
  sync()
  if(!same){
   expand(null)
   container.insertBefore(root,container.querySelector(':scope > main, :scope > .view-stage'))
  }else if(active!==color)render()
  if(kind&&!catalog&&!failed)request()
 }
 function hide(){root.remove();expand(null);body.replaceChildren()}
 for(const b of [title,color,models])b.onclick=()=>expand(active===b?null:b)
 close.onclick=()=>{hide();onClose()}
 root.onkeydown=e=>{
  if(e.key!=='Escape')return
  e.preventDefault()
  e.stopPropagation()
  if(active){active.focus();expand(null)}else close.click()
 }
 return {show,hide}
}
