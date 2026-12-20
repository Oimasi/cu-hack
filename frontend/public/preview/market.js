function https(value){
 if(typeof value!=='string'||!/^https:\/\//i.test(value))return null
 try{
  const u=new URL(value)
  return u.username||u.password?null:u.href
 }catch{return null}
}
const text=v=>typeof v==='string'?v.trim().slice(0,200):''
const dimension=v=>Number.isFinite(v)&&v>=0.1&&v<=2000?v:null
export const priceLabel=p=>p.price==null?'Цена не указана':p.price.toLocaleString('ru-RU')+' ₽'
export const modelNote='В 3D — похожая модель. Цвет на плане можно изменить.'

export function market(apply){
 const box=document.createElement('div')
 box.className='market'
 box.innerHTML=`<form><label>Примерить по ссылке<input type="url" required maxlength="2048" placeholder="https://www.divan.ru/…"></label><button>Загрузить</button></form><div></div>`
 const [search,result]=box.children
 const [input,submit]=search.elements
 let request
 input.oninput=()=>{
  request?.abort();submit.disabled=false;result.replaceChildren()
  input.setCustomValidity(input.value&&!https(input.value)?'Вставьте ссылку на товар, начинающуюся с https://':'')
 }
 search.onsubmit=async e=>{
  e.preventDefault()
  const url=https(input.value)
  if(!url||submit.disabled)return
  request=new AbortController()
  const {signal}=request
  submit.disabled=true
  result.textContent='Загружаем товар…'
  let product
  try{
   const response=await fetch('/api/product',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url}),signal:AbortSignal.any([signal,AbortSignal.timeout(15000)])})
   if(!response.ok)throw Error()
   const p=await response.json()
   if(https(p?.url)&&text(p.name))product={url:https(p.url),name:text(p.name),image:https(p.image),sku:text(p.sku)||null,
    price:Number.isFinite(p.price)&&p.price>=0?p.price:null,width:dimension(p.width),depth:dimension(p.depth),height:dimension(p.height)}
  }catch{ /* Магазин недоступен — оставляем исходную ссылку для ручного ввода. */ }
  if(signal.aborted)return
  submit.disabled=false
  review(product||{url,image:null,price:null,sku:null,manual:true})
 }
 function review(p){
  result.innerHTML=`<form class="market-review">
   <div class="market-info"><img alt="" referrerpolicy="no-referrer"><div><b></b><small></small><a target="_blank" rel="noopener noreferrer"></a></div></div>
   <label>Название товара<input required maxlength="200" pattern=".*\\S.*"></label>
   <div class="market-size"><label>Ширина, см<input required></label><label>Глубина, см<input required></label><label>Высота, см<input placeholder="Необяз."></label></div>
   <small></small><button class="primary">Применить и проверить</button></form>`
  const form=result.firstChild
  const [info,label,sizes,note]=form.children
  const [name,w,d,h]=form.elements
  const [photo,details]=info.children
  const [caption,price,link]=details.children
  photo.onerror=()=>photo.hidden=true
  if(p.image)photo.src=p.image
  else photo.hidden=true
  caption.textContent=p.manual?'Не удалось загрузить товар. Введите данные вручную.':p.name
  price.textContent=p.manual?'':priceLabel(p)+(p.sku?' · арт. '+p.sku:'')
  link.href=p.url
  p.shop=new URL(p.url).hostname
  link.textContent=p.shop+' ↗'
  label.hidden=name.disabled=!p.manual
  for(const [field,value] of [[w,p.width],[d,p.depth],[h,p.height]]){
   Object.assign(field,{type:'number',inputMode:'decimal',min:'0.1',max:'2000',step:'any',value:value??''})
  }
  function footprint(){
   const size=[w,d].map(f=>Math.ceil(f.valueAsNumber/10)*10)
   note.textContent=(w.validity.valid&&d.validity.valid?`На плане: ${size.join(' × ')} см (шаг 10 см, вверх). `:'Укажите ширину и глубину. ')+modelNote
   return size
  }
  sizes.oninput=footprint
  footprint()
  form.onsubmit=e=>{
   e.preventDefault()
   apply({...p,id:'market:'+p.url,imported:true,name:p.name||name.value.trim(),width:w.valueAsNumber,depth:d.valueAsNumber,height:h.valueAsNumber||null,size:footprint()})
  }
 }
 return box
}
