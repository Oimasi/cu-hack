import {esc} from './plans.js'
import {rates} from './rates.js'
import {furnitureRates} from './furniture-rates.js'
import {downloadList} from './buy-all.js'

const samplePrices=[
 [/диван/i,45900],[/кроват/i,29900],[/шкаф/i,24900],[/стул/i,4900],
 [/кресл/i,14900],[/стол/i,12900],[/стеллаж|комод/i,9900],[/тумб/i,5900]
]

const diff=(a,b)=>[...a].filter(x=>!b.has(x))

function axis({line:[x,y,u,v]}){
 return x===u?{vertical:true,pos:x,start:y,end:v}:{vertical:false,pos:y,start:x,end:u}
}

// На сетке 10 см общие участки остаются на месте даже при переносе проёма.
function segments(walls){
 const parts=new Set()
 for(const wall of walls){
  const {vertical,pos,start,end}=axis(wall),i=vertical?1:0
  for(let n=start;n<end;n+=10){
   if(!wall.door||n<wall.door[i]||n>=wall.door[i+2])parts.add(`${vertical}:${pos}:${n}`)
  }
 }
 return parts
}

export function measure(walls,{remove,add}){
 const old=walls.filter(w=>remove.includes(w.id)),before=segments(old),after=segments(add)
 const lengths=[diff(before,after).length*10,diff(after,before).length*10]
 const shifts=[]
 function matches(w,list){
  const a=axis(w)
  return list.filter(other=>{
   const b=axis(other)
   return a.vertical===b.vertical&&a.start<b.end&&b.start<a.end
  })
 }
 for(const w of old){
  const pair=matches(w,add)
  if(pair.length!==1||matches(pair[0],old).length!==1)continue
  const offset=Math.abs(axis(w).pos-axis(pair[0]).pos)
  if(offset)shifts.push([w.id,offset])
 }
 return {lengths,shifts}
}

export function price(lengths,prices,heights=[1,1]){
 if(lengths.some((cm,i)=>cm&&(prices[i]===''||!(heights[i]>0))))return null
 return lengths.reduce((sum,cm,i)=>sum+Math.round(cm*Math.round(Number(prices[i])*100)*Math.round(heights[i]*100)/10000),0)/100
}

const kinds=['remove','add']
const rateKey=(data,k)=>data[k]!=null?k:k+'Area'
const defaults={addArea:rates.add,removeArea:rates.remove,height:rates.height}
export function labor(lengths,data){
 const keys=kinds.map(k=>rateKey(data,k))
 return price(lengths,keys.map(k=>data[k]??defaults[k]),keys.map((k,i)=>k===kinds[i]?1:data.height??rates.height))
}

export function inventory(work,settings={},original=work){
 const groups=new Map()
 for(const variant of ['remodel','base']){
  const {a,result,appearances}=variant==='base'?original:work
  const catalog=new Map(a.furniture.map(f=>[f.id,f]))
  const seen=new Set()
  for(const item of result[variant]?.items??[]){
   if(seen.has(item.id))continue
   seen.add(item.id)
   const f=catalog.get(item.id)??item,product=appearances?.[item.id]?.product
   const actual=Number.isFinite(product?.price)&&product.price>0?product.price:null
   const key=JSON.stringify([f.name??item.id,f.size,product?.id,product?.url,actual])
   if(!groups.has(key)){
    const rate=actual?null:furnitureRates.find(r=>r.pattern.test(f.name))
    const sample=samplePrices.find(([pattern])=>pattern.test(f.name))?.[1]??(f.name?7900:'')
    const initial=actual??rate?.price??sample,saved=settings[key]
    groups.set(key,{key,name:product?.name||f.name||item.id,product,size:f.size,rate,actual,initial,price:saved?.price??initial,owned:saved?.owned??false,base:0,remodel:0})
   }
   groups.get(key)[variant]++
  }
 }
 return [...groups.values()]
}

export function purchases(rows,variant){
 let cents=0,missing=0,count=0,owned=0
 for(const row of rows){
  const n=row[variant]
  if(row.owned){owned+=n;continue}
  count+=n
  if(row.price>0)cents+=n*Math.round(row.price*100)
  else missing+=n
 }
 return {sum:cents/100,count,owned,missing}
}

export function finishing(outline){
 const area=Math.abs(outline.reduce((sum,[x,y],i)=>{
  const [u,v]=outline[(i+1)%outline.length]
  return sum+x*v-y*u
 },0))/20000
 const rate=1800
 return {area,rate,sum:Math.round(area*rate*100)/100}
}

const ready=(work,v)=>!work.result[v]?.reason&&work.result[v]?.items&&work.reports[v]?.valid
export function changes(work){
 if(!ready(work,'base')||!ready(work,'remodel'))return null
 const ids=v=>new Set(work.result[v].items.map(t=>t.id))
 const met=v=>new Set(work.reports[v].wishes.filter(t=>t.met).map(t=>t.id))
 const a=met('base'),b=met('remodel'),x=ids('base'),y=ids('remodel')
 return {gained:diff(b,a),lost:diff(a,b),added:diff(y,x),removed:diff(x,y)}
}

export function months(cost,loss,profit){
 if(cost==null||loss===''||!(profit>0))return null
 return Math.ceil((Math.round(cost*100)+Math.round(loss*100))/Math.round(profit*100))
}

export function balance(cost,budget){
 if(cost==null||budget==null||budget==='')return null
 return (Math.round(budget*100)-Math.round(cost*100))/100
}

const number=n=>n.toLocaleString('ru-RU',{maximumFractionDigits:2})
const rub=n=>number(n)+' ₽'
const metres=cm=>number(cm/100)+' м'
const amount='type="number" inputmode="decimal" step="0.01" max="999999999"'
const field=(key,label)=>`<label>${label}<input ${amount} min="${key==='height'?0.01:0}" data-value="${key}" placeholder="Укажите"></label>`
let button,panel,project,work,book,key,measurements,delta,storageError,rows,stages,cart,finish
const get=s=>panel.querySelector(s)

function save(){
 if(storageError)return
 try{localStorage.setItem(key,JSON.stringify(book))}
 catch{storageError=true;get('[role=alert]').textContent='Не удалось сохранить. Данные доступны только до смены проекта или перезагрузки.'}
}

function load(a){
 key='estimate:v1:'+JSON.stringify([a.id,a.name,a.outline,a.entry,a.windows,a.walls,a.furniture,a.wishes])
 storageError=false
 book={expenses:[],goods:{}}
 try{
  const data=JSON.parse(localStorage.getItem(key))
  if(!data)return
  for(const name of ['add','remove','budget','profit','loss',...Object.keys(defaults)]){
   const value=data[name]
   if(value!=null&&(typeof value!=='string'||!(Number(value)>=0&&Number(value)<=999999999)))throw Error()
  }
  if(!Array.isArray(data.expenses)||!data.expenses.every(e=>typeof e.note==='string'&&Number.isSafeInteger(e.cents)&&e.cents>0))throw Error()
  for(const k of [...kinds,...Object.keys(defaults)])if(data[k]==='')delete data[k]
  data.goods??={}
  if(typeof data.goods!=='object'||Array.isArray(data.goods)||!Object.values(data.goods).every(g=>typeof g?.owned==='boolean'&&(g.price===''||Number.isFinite(g.price)&&g.price>0&&g.price<=999999999)))throw Error()
  book=data
 }catch{storageError=true}
}

function effect(){
 if(!delta)return 'Сравнение недоступно'
 const {gained,added,lost,removed}=delta
 if(!gained.length&&!added.length)return 'Нет новых выполненных пожеланий или предметов'
 return [gained.length&&`Пожелания +${gained.length}`,added.length&&`Мебель +${added.length}`,(lost.length||removed.length)&&'Есть потери'].filter(Boolean).join(' · ')
}

function compare(){
 const {a,result,reports}=work
 const cards=['base','remodel'].map((v,i)=>{
  const p=result[v],r=reports[v],w=r?.wishes||[]
  const goods=purchases(rows,v)
  const detail=ready(work,v)?`Пожелания: ${w.filter(t=>t.met).length} из ${w.length}<br>Купить: ${goods.count} шт.<br>Уже есть: ${goods.owned} шт.`:
   p?.reason?`Нет решения: ${esc(p.reason)}`:r?'Есть нарушения':'Нет проверки'
  return `<div><b>${i?'С ремонтом':'Без ремонта'}</b><div>${detail}</div><b data-total="${v}">—</b></div>`
 }).join('')
 let html=`<div class="est-cards">${cards}</div>`
 if(!delta)return html+'<p>Для сравнения нужны два допустимых варианта.</p>'
 const item=id=>a.furniture.find(f=>f.id===id)?.name||id
 const wish=id=>{
  const w=a.wishes.find(t=>t.id===id)
  const text=Object.values(reports).flatMap(r=>r?.wishes||[]).find(t=>t.id===id&&t.met)?.message
  return w?`${w.items.map(item).join(', ')} — ${text||id}`:id
 }
 const row=(title,ids,fn)=>ids.length?`<p><b>${title}:</b> ${ids.map(id=>esc(fn(id))).join('; ')}</p>`:''
 if(!delta.gained.length&&!delta.added.length)html+='<p>По числу выполненных пожеланий и предметов ремонт не даёт преимуществ.</p>'
 else html+=`<p>${effect()}. ${delta.lost.length||delta.removed.length?'Сравните, чем придётся поступиться.':'Ремонт имеет смысл, если эти изменения важны.'}</p>`
 return html+row('Теперь выполнено',delta.gained,wish)+row('Больше не выполнено',delta.lost,wish)+row('Поместилось дополнительно',delta.added,item)+row('Не поместилось',delta.removed,item)
}

const estimateText=(cost,goods)=>cost==null?'Уточните ставки':goods.missing?(goods.count===goods.missing&&!cost?'Нет цен':`От ${rub(cost)} · неполная сумма`):rub(cost)

function costs(){
 const jobs=measurements?labor(measurements.lengths,book):null
 const goods=purchases(rows,'remodel')
 const floor=book.floor===false?0:finish.sum
 const cost=jobs==null?null:Math.round((jobs+goods.sum+floor)*100)/100
 return {jobs,goods,floor,cost}
}

function totals(){
 const {jobs,goods,floor,cost}=costs()
 const paid=book.expenses.reduce((sum,e)=>sum+e.cents,0)/100
 const moved=measurements&&measurements.lengths.some(Boolean)
 button.textContent=['Смета',cost!=null?estimateText(cost,goods):'',moved?'Стоит ли переносить стену?':''].filter(Boolean).join(' · ')
 if(!panel.open)return
 get('[data-paid]').textContent=book.expenses.length?rub(paid):'Нет записей'
 const base=purchases(rows,'base')
 if(ready(work,'base'))get('[data-total=base]').textContent=estimateText(base.sum,base)
 if(!measurements)return
 get('[data-floor-sum]').textContent=rub(floor)
 const total=estimateText(cost,goods)
 get('[data-cost]').textContent=total
 get('[data-total=remodel]').textContent=total
 get('[data-parts]').textContent=`Оснащение · купить ${goods.count} шт.: ${estimateText(goods.sum,goods)}. Уже есть: ${goods.owned} шт.\nДоплата за перепланировку: ${jobs==null?'—':rub(jobs)}.`+(goods.missing?`\nБез цены: ${goods.missing} шт. — не учтены.`:'')
 const left=balance(paid,cost)
 get('[data-left]').textContent=left==null?'Проверьте ставки и высоту.':goods.missing?`Осталось по известным ценам: ${rub(Math.max(0,left))}`:left<0?`Перерасход: ${rub(-left)}`:left===0&&paid?'Оплачено полностью':`Осталось оплатить: ${rub(left)}`
 const mark=get('[data-mark]')
 mark.disabled=!(jobs>0)||book.expenses.some(e=>e.jobs===true)
 mark.textContent=jobs>0&&mark.disabled?'Оплата работ записана':`Отметить работы оплаченными${jobs?' · '+rub(jobs):''}`
 const gap=balance(cost,book.budget)
 get('[data-balance]').textContent=gap==null?'':(gap<0?`Сверх бюджета: ${rub(-gap)}`:`Остаток бюджета: ${rub(gap)}`)+(goods.missing?' · только известные цены':'')
 const term=months(jobs,book.loss??'',book.profit)
 get('[data-term]').textContent=term==null?'Введите дополнительную прибыль больше нуля и потери за простой (0, если их нет).':`Работы и простой: ${rub(jobs+Number(book.loss))}. Без учёта покупок окупятся за ${term} мес. (округлено вверх).`
}

function expenses(){
 get('[data-list]').innerHTML=book.expenses.map(({note,cents},i)=>`<div><span>${esc(note)}</span><b>${rub(cents/100)}</b><button data-delete="${i}" aria-label="Удалить: ${esc(note)}">Удалить</button></div>`).join('')
 totals()
}

function lineTotal(row){
 const n=measurements?row.remodel:row.base
 return !n?'Только без ремонта':row.owned?'Не покупаем':row.price>0?rub(n*Math.round(row.price*100)/100):'Нет цены'
}

function furniture(){
 return [false,true].map(owned=>{
  const lines=rows.map((r,i)=>{
   if(r.owned!==owned)return ''
   const source=r.actual?'Цена товара':r.rate?`Ориентир: <a href="${esc(r.rate.url)}" target="_blank" rel="noopener noreferrer">${esc(r.rate.source)}</a>`:r.initial?'Демо-цена':'Укажите цену за штуку'
   const quantity=delta&&r.base!==r.remodel?`Без ремонта: ${r.base} шт. · С ремонтом: ${r.remodel} шт.`:`${measurements?r.remodel:r.base} шт.`
   return `<div class="est-item"><b>${esc(r.name)}</b><strong data-subtotal="${i}">${lineTotal(r)}</strong>
   <small>${quantity}${owned?'':` · ${source}${r.initial?` (${rub(r.initial)})`:''}`}</small>
   ${owned?'':`<label><input ${amount} min="0.01" data-price="${i}" aria-label="${esc(r.name)}, ₽ за штуку" value="${r.price}" placeholder="Цена"> ₽/шт.</label>`}
   <label><input type="checkbox" data-owned="${i}" ${owned?'checked':''} aria-label="Уже есть: ${esc(r.name)}">Уже есть</label></div>`
  }).join('')
  return lines?`<h3>${owned?'Уже есть':'Покупки'} · ${measurements?'с ремонтом':'без ремонта'}</h3>${lines}`:''
 }).join('')
}

function floorField(){
 return `<label class="floor"><input type="checkbox" data-floor ${book.floor===false?'':'checked'}><span>Отделка пола<small>Покрытие и укладка · ${number(finish.area)} м² × ${rub(finish.rate)} · демо</small></span><b data-floor-sum></b></label>`
}

function draw(){
 const fields=measurements?`${measurements.lengths.some(Boolean)?`<h3>${measurements.lengths[0]&&measurements.lengths[0]===measurements.lengths[1]&&!measurements.shifts.length?'Перенос проёма':'Перегородки'} · работы по ГКЛ</h3>
 ${measurements.shifts.map(([id,n])=>`<p>Смещение стены ${esc(id)}: <b>${metres(n)}</b></p>`).join('')}
 <small>Только демонтаж и монтаж ГКЛ на изменённых участках. Ставки не включают отделку стен, усиление проёма и материалы. Ставки: <a href="${esc(rates.url)}" target="_blank" rel="noopener noreferrer">${esc(rates.source)}</a>.</small>
 ${measurements.lengths.map((n,i)=>{
  const k=rateKey(book,kinds[i])
  return n?field(k,`${i?'Монтаж':'Демонтаж'} · ${metres(n)}, ₽/${k===kinds[i]?'пог. м':'м²'}`):''
 }).join('')}
 ${measurements.lengths.some((n,i)=>n&&rateKey(book,kinds[i])!==kinds[i])?field('height','Высота перегородок, м'):''}`:''}
 ${field('budget','Бюджет с покупками, ₽')}
 <p data-balance aria-live="polite"></p>
 <details><summary>Для бизнеса · срок окупаемости</summary>
 ${field('profit','Доп. чистая прибыль, ₽/мес.')}${field('loss','Разовые потери от простоя, ₽')}
 <p data-term aria-live="polite"></p></details>`:''
 get('[data-finish]').innerHTML=measurements?floorField():''
 get('[data-content]').innerHTML=`<h3>Стоит ли делать ремонт?</h3>${compare()}${fields}${furniture()}`
 get('[data-cost]').textContent='Нет расчёта'
 get('[data-parts]').textContent=get('[data-left]').textContent=''
 get('[data-mark]').hidden=!measurements?.lengths.some(Boolean)
 get('[data-buy]').disabled=!!work.result.remodel?.reason||!rows.some(r=>r.remodel&&!r.owned)
 for(const el of panel.querySelectorAll('[data-value]'))el.value=book[el.dataset.value]??defaults[el.dataset.value]??''
 get('[role=alert]').textContent=storageError?'Хранилище недоступно. Изменения не сохранятся.':''
 expenses()
}

function stageControls(shopping){
 const back=shopping?'К планировке':'На главную'
 const arrow='<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12h16m-7-7 7 7-7 7"/></svg>'
 return `<div class="stages" role="group" aria-label="Этап проекта">
 <button value="close" title="${back}" aria-label="${back}">${arrow}</button>
 <b aria-current="step">${shopping?'Покупки':'Планировка'}</b>
 <button value="next" title="К покупкам" aria-label="К покупкам" ${shopping?'disabled':''}>${arrow}</button></div>`
}

function mount(){
 const css=document.createElement('link')
 css.rel='stylesheet';css.href=new URL('./estimate.css',import.meta.url);document.head.append(css)
 let actions=document.querySelector('#estimate-actions')
 if(!actions){actions=document.createElement('div');actions.id='estimate-actions';document.querySelector('#command').after(actions)}
 button=document.createElement('button');button.id='estimate-open';button.onclick=openEstimate
 actions.append(button)
 const apartments=document.querySelector('#apartments')
 apartments.insertAdjacentHTML('beforebegin',stageControls(false))
 stages=apartments.previousElementSibling
 stages.querySelector('[value=close]').onclick=()=>document.querySelector('header strong').click()
 stages.querySelector('[value=next]').onclick=openCart
 cart=document.createElement('dialog');cart.id='cart';cart.setAttribute('aria-labelledby','cart-title')
 cart.innerHTML=`<div class="checkout-header">${stageControls(true)}<b></b></div><div class="checkout"></div>`
 document.body.append(cart)
 cart.onclick=cartClick
 cart.onchange=({target})=>{
  if(target.matches('[data-floor]')){
   book.floor=target.checked;save();totals();showCart('remodel',false,'[data-floor]')
  }
 }
 panel=document.createElement('dialog');panel.id='estimate';panel.setAttribute('aria-labelledby','estimate-title')
 panel.innerHTML=`<div class="est-head"><h2 id="estimate-title">Смета</h2><button aria-label="Закрыть смету">×</button></div>
 <div role="alert" class="warning"></div>
 <div class="est-summary" aria-live="polite"><div>С ремонтом · ориентир <b data-cost></b></div><div>Уже оплачено <b data-paid></b></div></div>
 <button class="primary" data-buy aria-describedby="buy-info">Купить всё</button>
 <small id="buy-info">Скачать TXT со ссылками на мебель из плана «После»</small>
 <p data-parts></p><div data-finish></div><button class="primary" data-review>Перейти к покупкам</button><p data-left></p><button data-mark></button>
 <div data-content></div>
 <h3>Оплачено</h3>
 <small>Фактические расходы хранятся в этом браузере и не прибавляются к смете.</small>
 <form><input name="note" aria-label="Назначение" placeholder="На что потратили?" required maxlength="120" pattern=".*\\S.*">
 <input name="sum" aria-label="Сумма, ₽" placeholder="Сумма, ₽" ${amount} min="0.01" required><button class="primary">Записать</button></form><div data-list></div>`
 document.body.append(panel)
 get('button').onclick=()=>panel.close()
 get('[data-review]').onclick=()=>{panel.close();if(!cart.open)openCart()}
 panel.onclose=()=>{if(cart.open)showCart(cart.dataset.variant,false,'[value=edit]')}
 get('[data-buy]').onclick=()=>downloadList(rows)
 get('[data-mark]').onclick=()=>{
  if(!measurements||book.expenses.some(e=>e.jobs===true))return
  const jobs=labor(measurements.lengths,book)
  if(!(jobs>0))return
  book.expenses.unshift({note:'Работы по смете',cents:Math.round(jobs*100),jobs:true})
  save();expenses()
 }
 panel.oninput=({target:t})=>{
  if(t.matches('[data-floor]')){book.floor=t.checked;save();totals();return}
  const index=t.dataset.price??t.dataset.owned
  if(index!==undefined){
   const row=rows[index]
   if(t.type==='checkbox')row.owned=t.checked
   else row.price=t.validity.valid&&t.value?t.valueAsNumber:''
   book.goods[row.key]={owned:row.owned,price:row.price}
   save()
   if(t.type==='checkbox'){
    draw();get(`[data-owned="${index}"]`).focus({preventScroll:true})
   }else{
    get(`[data-subtotal="${index}"]`).textContent=lineTotal(row)
    totals()
   }
   return
  }
  if(!t.dataset.value)return
  book[t.dataset.value]=t.validity.valid?t.value:''
  save();totals()
 }
 get('form').onsubmit=e=>{
  e.preventDefault()
  const {note,sum}=e.target.elements
  book.expenses.unshift({note:note.value.trim(),cents:Math.round(sum.valueAsNumber*100)})
  e.target.reset();save();expenses();note.focus()
 }
 get('[data-list]').onclick=({target:t})=>{
  if(t.dataset.delete===undefined)return
  book.expenses.splice(Number(t.dataset.delete),1);save();expenses()
 }
}

export function updateEstimate(active){
 if(!button)mount()
 button.hidden=!active?.work||!!active.live
 stages.hidden=button.hidden
 if(button.hidden){panel.close();cart.close();return}
 if(project!==active){
  cart.close();panel.close();get('form').reset();project=active;load(active.original?.a||active.work.a)
 }
 const original=active.original??active.work
 work={...active.work,result:{...active.work.result,base:original.result.base},reports:{...active.work.reports,base:original.reports.base}}
 finish=finishing(work.a.outline)
 rows=inventory(work,book.goods,original)
 measurements=ready(work,'remodel')?measure(work.a.walls,work.result.remodel):null
 delta=changes(work)
 if(panel.open)draw();else totals()
 if(cart.open)showCart(cart.dataset.variant,!!cart.dataset.added&&book.cart===cartOrder(cart.dataset.variant))
}

export function openEstimate(){
 if(!button||button.hidden||panel.open)return
 panel.showModal();draw();panel.scrollTop=0
}

function cartLine(row,variant){
 const n=row[variant],p=row.product
 const link=/^https:\/\//i.test(p?.url)?`<a href="${esc(p.url)}" target="_blank" rel="noopener noreferrer">${esc(p.shop||'Магазин')} ↗</a>`:''
 const info=[link,row.size?.join(' × ')&&esc(row.size.join(' × '))+' см',row.price===row.initial&&!row.actual&&!row.rate?'Демо-цена':''].filter(Boolean)
 return `<div class="purchase"><div><b>${esc(row.name)}</b><small>${info.join(' · ')}</small></div>
 <div><b>${row.price?rub(n*Math.round(row.price*100)/100):'Нет цены'}</b><small>${n} шт.${row.price?' × '+rub(row.price):''}</small></div></div>`
}

function openCart(){
 if(cart.open)return
 cart.querySelector('.checkout-header>b').textContent=work.a.name||work.a.id
 showCart(measurements?'remodel':'base')
 cart.showModal()
 cart.scrollTop=0
}

function cartOrder(variant){
 return JSON.stringify([variant,rows.filter(r=>!r.owned&&r[variant]).map(r=>[r.key,r[variant],r.price])])
}

function cartClick(e){
 const action=e.target.closest('button')?.value
 if(action==='close')cart.close()
 if(action==='edit')openEstimate()
 if(action==='base'||action==='remodel')showCart(action,false,'[aria-pressed=true]')
 if(action==='add'){
  book.cart=cartOrder(cart.dataset.variant)
  save()
  showCart(cart.dataset.variant,true,'[value=back]')
  cart.scrollTop=0
 }
 if(action==='back')showCart(cart.dataset.variant,false,'[value=add]')
}

function showCart(variant,added=false,focus){
 if(!measurements)variant='base'
 const remodel=variant==='remodel',valid=ready(work,variant)
 const items=rows.filter(r=>!r.owned&&r[variant])
 const goods=purchases(items,variant)
 const {cost,floor}=costs()
 const line=(name,value)=>`<div class="bill"><span>${name}</span><b>${value==null?'Уточните ставку':rub(value)}</b></div>`
 const jobs=remodel?measurements.lengths.map((cm,i)=>cm?line((i?'Монтаж':'Демонтаж')+' перегородок · '+metres(cm),labor(i?[0,cm]:[cm,0],book)):'').join(''):''
 const shifts=remodel?measurements.shifts.map(([id,n])=>`<small>Смещение стены ${esc(id)} на ${metres(n)}</small>`).join(''):''
 const total=added||!remodel?goods.sum:cost
 cart.dataset.variant=variant
 cart.dataset.added=added?'yes':''
 const order=cartOrder(variant)
 const inCart=book.cart===order
 cart.querySelector('.checkout').innerHTML=`<div class="cart-head"><h2 id="cart-title">${added?'Корзина':'Покупки и ремонт'}</h2></div>
 ${added?'<p role="status">Товары в демо-корзине. Заказ не отправлен.</p><button value="back">Вернуться к расчёту</button>':`<div class="cart-tabs">
 <button value="base" aria-pressed="${!remodel}" ${ready(work,'base')?'':'disabled'}>Без ремонта</button>
 <button value="remodel" aria-pressed="${remodel}" ${measurements?'':'disabled'}>С ремонтом</button></div>`}
 ${valid?`<div class="cart-body">
 ${!added&&remodel?`<h3>Изменения</h3>${shifts}${jobs||'<small>Перегородки остаются на месте</small>'}${floorField()}`:''}
 <h3>Мебель · ${goods.count} шт.<b>${estimateText(goods.sum,goods)}</b></h3>
 ${items.map(r=>cartLine(r,variant)).join('')||'<p>Нет мебели для покупки.</p>'}
 ${!added?'<button value="edit">Изменить цены и отметить свою мебель</button>':''}
 </div>
 <div class="cart-bottom"><div class="bill"><b>${added?'Товары в корзине':'Итого по проекту'}</b><b>${estimateText(total,goods)}</b></div>
 <small>${added?'Работы и отделка оплачиваются отдельно.':'В корзину попадёт только мебель. Цены ориентировочные.'}</small>
 ${added?'':`<button class="primary" value="add" ${goods.count?'':'disabled'}>${inCart?'Открыть корзину':book.cart?'Обновить корзину':'Добавить в корзину'} · ${estimateText(goods.sum,goods)}</button>`}</div>`:'<p>Для расчёта нужен проверенный вариант планировки.</p>'}`
 if(cart.querySelector('[data-floor-sum]'))cart.querySelector('[data-floor-sum]').textContent=rub(floor)
 if(focus)cart.querySelector(focus)?.focus({preventScroll:true})
}
