function https(value){
 if(typeof value!=='string'||!/^https:\/\//i.test(value))return null
 try{
  const u=new URL(value)
  return u.username||u.password||u.port?null:u.href
 }catch{return null}
}
const text=v=>typeof v==='string'?v.trim().slice(0,200):''
const dimension=v=>Number.isFinite(v)&&v>=0.1&&v<=2000?v:null
function shopURL(value){
 const href=https(value)
 if(!href)return null
 const {hostname,pathname}=new URL(href)
 return /^(?:www\.|m\.)?(?:ozon\.ru|wildberries\.ru|wb\.ru|market\.yandex\.ru|lenta\.com|vseinstrumenti\.ru|divan\.ru)$/.test(hostname)&&pathname!=='/'?href:null
}
function sharedURL(message){
 const link=message.match(/https:\/\/[^\s<>"«»]+/i)?.[0].replace(/[.,!;:)\]]+$/,'')
 return link?.length<=2048?shopURL(link):null
}
function copiedFields(source){
 const raw=source.replace(/https?:\/\/\S+/gi,'').trim()
 const price=raw.match(/(?:^|[^\d.,-])(\d{1,3}(?:[ \u00a0\u202f]\d{3})+|\d+)([.,]\d{1,2})?\s*(?:₽|руб|р\.)/i)
  ||raw.match(/цена\s*:?\s*(\d[ \u00a0\u202f\d]*)([.,]\d{1,2})?\s*$/im)
 const amount=price?Number((price[1]+(price[2]||'')).replace(/\s/g,'').replace(',','.')):null
 const dims=raw.match(/(\d+(?:[.,]\d+)?)\s*[xх×*]\s*(\d+(?:[.,]\d+)?)(?:\s*[xх×*]\s*(\d+(?:[.,]\d+)?))?\s*(мм|см|м)?/i)
 const cm=(v,unit)=>dimension(parseFloat(v?.replace(',','.'))/({мм:10,м:0.01}[unit?.toLowerCase()]||1))
 const sizes=['ширина','глубина','высота'].map((key,i)=>{
  const field=raw.match(new RegExp(key+'[\\s:—-]*(\\d+(?:[.,]\\d+)?)\\s*(мм|см|м)?','i'))
  return field?cm(field[1],field[2]):cm(dims?.[i+1],dims?.[4])
 })
 const title=raw.split(/\r?\n/).map(line=>line.trim().replace(/^название\s*:\s*/i,'')).find(line=>/^[а-яёa-z]/i.test(line)&&!/^(цена|ширина|глубина|высота|размеры|габариты|артикул)/i.test(line))
 const name=title?.split(/цена|размеры|ширина|габариты|\d[.,\d ]*(?:₽|руб|[хx×*])/i)[0]
 return [text(name).replace(/[,;:—-]+$/,'').trim(),Number.isFinite(amount)?amount:null,...sizes]
}
export const priceLabel=p=>p.price==null?'Цена не указана':p.price.toLocaleString('ru-RU')+' ₽'
export const modelNote='В 3D — похожая модель. Цвет на плане можно изменить.'

export function market(apply){
 const box=document.createElement('div')
 box.className='market'
 box.innerHTML=`<form><label>Примерить по ссылке<input required maxlength="8192" placeholder="Ссылка или сообщение «Поделиться»"></label><button>Загрузить</button></form><small>Ozon, Wildberries, Яндекс Маркет, Лента, ВсеИнструменты.ру и Диван.ру</small><div></div>`
 const [search,,result]=box.children
 const [input,submit]=search.elements
 let request
 input.onpaste=e=>{
  const url=sharedURL(e.clipboardData.getData('text/plain'))
  if(url){e.preventDefault();input.value=url;input.oninput()}
 }
 input.oninput=()=>{
  request?.abort();submit.disabled=false;result.replaceChildren()
  input.setCustomValidity(input.value&&!sharedURL(input.value)?'Вставьте HTTPS-ссылку на товар из одного из указанных магазинов.':'')
 }
 search.onsubmit=async e=>{
  e.preventDefault()
  const url=sharedURL(input.value)
  if(!url||submit.disabled)return
  request=new AbortController()
  const {signal}=request
  submit.disabled=true
  result.textContent='Загружаем товар…'
  let product,reason='Не удалось загрузить товар. Заполните данные вручную.'
  try{
   const response=await fetch('/api/product',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url}),signal:AbortSignal.any([signal,AbortSignal.timeout(15000)])})
   const p=await response.json()
   if(!response.ok)reason=text(p?.detail?.message)||reason
   else if(shopURL(p?.url)&&(text(p.name)||p.partial===true))product={url:shopURL(p.url),name:text(p.name),image:https(p.image),sku:text(p.sku)||null,
    price:Number.isFinite(p.price)&&p.price>=0?p.price:null,width:dimension(p.width),depth:dimension(p.depth),height:dimension(p.height)}
  }catch{ /* Магазин недоступен — оставляем исходную ссылку для ручного ввода. */ }
  if(signal.aborted)return
  submit.disabled=false
  review(product||{url,image:null,price:null,sku:null,manual:true},product?'':reason)
 }
 function review(p,reason){
  result.innerHTML=`<form class="market-review">
   <div class="market-info"><img alt="" referrerpolicy="no-referrer"><div><b></b><small></small><a target="_blank" rel="noopener noreferrer"></a></div></div>
   <details><summary>Вставить текст из карточки</summary><label>Название, цена и размеры (Ш × Г × В)<textarea rows="3" maxlength="10000" placeholder="Стол Лофт&#10;12 990 ₽&#10;120 × 60 × 75 см"></textarea></label><button type="button">Заполнить из текста</button><small role="status"></small></details>
   <label>Название товара<input required maxlength="200" pattern=".*\\S.*"></label>
   <label>Цена, ₽<input type="number" min="0" step="0.01" inputmode="decimal" placeholder="Не указана"></label>
   <div class="market-size"><label>Ширина, см<input required></label><label>Глубина, см<input required></label><label>Высота, см<input placeholder="Необяз."></label></div>
   <small></small><button class="primary">Применить и проверить</button></form>`
  const form=result.firstChild
  const [info,copy,,,sizes,note]=form.children
  const [source,parse,name,cost,w,d,h]=form.elements
  copy.open=!!p.manual
  source.onkeydown=e=>{if(e.key!=='Escape')e.stopPropagation()}
  parse.onclick=()=>{
   const fields=copiedFields(source.value)
   fields.forEach((value,i)=>{if(value!=null&&value!=='')[name,cost,w,d,h][i].value=value})
   copy.lastElementChild.textContent=fields.some(v=>v!=null&&v!=='')?'Проверьте заполненные поля перед применением.':'Не удалось распознать данные. Заполните поля вручную.'
   footprint()
  }
  const [photo,details]=info.children
  const [caption,price,link]=details.children
  photo.onerror=()=>photo.hidden=true
  if(p.image)photo.src=p.image
  else photo.hidden=true
  caption.textContent=reason||'Проверьте данные товара'
  price.textContent=p.sku?'Арт. '+p.sku:''
  link.href=p.url
  p.shop=new URL(p.url).hostname
  link.textContent=p.shop+' ↗'
  name.value=p.name||''
  cost.value=p.price??''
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
   apply({...p,id:'market:'+p.url,imported:true,name:name.value.trim(),price:cost.value===''?null:cost.valueAsNumber,width:w.valueAsNumber,depth:d.valueAsNumber,height:h.valueAsNumber||null,size:footprint()})
  }
 }
 return box
}
