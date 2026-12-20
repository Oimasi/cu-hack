import {esc} from './plans.js'
import {rates} from './rates.js'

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

export function purchases(items,appearances){
 let cents=0,missing=0
 for(const id of new Set(items.map(item=>item.id))){
  const product=appearances?.[id]?.product
  if(!product)continue
  if(Number.isFinite(product.price)&&product.price>0)cents+=Math.round(product.price*100)
  else missing++
 }
 return {sum:cents/100,missing}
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
let button,panel,project,work,book,key,measurements,delta,storageError
const get=s=>panel.querySelector(s)

function save(){
 if(storageError)return
 try{localStorage.setItem(key,JSON.stringify(book))}
 catch{storageError=true;get('[role=alert]').textContent='Не удалось сохранить. Данные доступны только до смены проекта или перезагрузки.'}
}

function load(a){
 key='estimate:v1:'+JSON.stringify([a.id,a.name,a.outline,a.entry,a.windows,a.walls,a.furniture,a.wishes])
 storageError=false
 book={expenses:[]}
 try{
  const data=JSON.parse(localStorage.getItem(key))
  if(!data)return
  for(const name of ['add','remove','budget','profit','loss',...Object.keys(defaults)]){
   const value=data[name]
   if(value!=null&&(typeof value!=='string'||!(Number(value)>=0&&Number(value)<=999999999)))throw Error()
  }
  if(!Array.isArray(data.expenses)||!data.expenses.every(e=>typeof e.note==='string'&&Number.isSafeInteger(e.cents)&&e.cents>0))throw Error()
  for(const k of [...kinds,...Object.keys(defaults)])if(data[k]==='')delete data[k]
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
  const detail=ready(work,v)?`Пожелания: ${w.filter(t=>t.met).length} из ${w.length}<br>Предметы: ${p.items.length}`:
   p?.reason?`Нет решения: ${esc(p.reason)}`:r?'Есть нарушения':'Нет проверки'
  return `<div><b>${i?'С ремонтом':'Без ремонта'}</b><div>${detail}</div><b data-total>${ready(work,v)&&!i?rub(purchases(p.items,work.appearances).sum):'—'}</b></div>`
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

function totals(){
 const jobs=measurements?labor(measurements.lengths,book):null
 const goods=purchases(work.result.remodel?.items??[],work.appearances)
 const cost=jobs==null?null:jobs+goods.sum
 const paid=book.expenses.reduce((sum,e)=>sum+e.cents,0)/100
 const moved=measurements&&measurements.lengths.some(Boolean)
 button.textContent=['Смета',cost!=null?rub(cost):'',moved?'Стоит ли переносить стену?':''].filter(Boolean).join(' · ')
 if(!panel.open)return
 get('[data-paid]').textContent=book.expenses.length?rub(paid):'Нет записей'
 if(!measurements)return
 const total=cost==null?'Уточните данные':rub(cost)
 get('[data-cost]').textContent=total
 panel.querySelectorAll('[data-total]')[1].textContent=total
 get('[data-parts]').textContent=`Работы: ${jobs==null?'—':rub(jobs)} · Покупки: ${rub(goods.sum)}`+(goods.missing?` · Без цены: ${goods.missing} шт. (не учтены)`:'')
 const left=balance(paid,cost)
 get('[data-left]').textContent=left==null?'Проверьте ставки и высоту.':left<0?`Перерасход: ${rub(-left)}`:left===0&&paid?'Оплачено полностью':`Осталось оплатить: ${rub(left)}`
 const mark=get('[data-mark]')
 mark.disabled=!(jobs>0)||book.expenses.some(e=>e.jobs===true)
 mark.textContent=jobs>0&&mark.disabled?'Оплата работ записана':`Отметить работы оплаченными${jobs?' · '+rub(jobs):''}`
 const gap=balance(cost,book.budget)
 get('[data-balance]').textContent=gap==null?'':gap<0?`Сверх бюджета: ${rub(-gap)}`:`Остаток бюджета: ${rub(gap)}`
 const term=months(jobs,book.loss??'',book.profit)
 get('[data-term]').textContent=term==null?'Введите дополнительную прибыль больше нуля и потери за простой (0, если их нет).':`Работы и простой: ${rub(jobs+Number(book.loss))}. Без учёта покупок окупятся за ${term} мес. (округлено вверх).`
}

function expenses(){
 get('[data-list]').innerHTML=book.expenses.map(({note,cents},i)=>`<div><span>${esc(note)}</span><b>${rub(cents/100)}</b><button data-delete="${i}" aria-label="Удалить: ${esc(note)}">Удалить</button></div>`).join('')
 totals()
}

function draw(){
 const fields=measurements?`<h3>Перегородки</h3>
 ${measurements.shifts.map(([id,n])=>`<p>Смещение стены ${esc(id)}: <b>${metres(n)}</b></p>`).join('')}
 <small>Без проёмов, совпадающих участков и отделки. Начальные ставки: <a href="${esc(rates.url)}" target="_blank" rel="noopener noreferrer">${esc(rates.source)}</a>.</small>
 ${measurements.lengths.map((n,i)=>{
  const k=rateKey(book,kinds[i])
  return n?field(k,`${i?'Монтаж':'Демонтаж'} · ${metres(n)}, ₽/${k===kinds[i]?'пог. м':'м²'}`):''
 }).join('')}
 ${measurements.lengths.some((n,i)=>n&&rateKey(book,kinds[i])!==kinds[i])?field('height','Высота перегородок, м'):''}
 ${field('budget','Бюджет с покупками, ₽')}
 <p data-balance aria-live="polite"></p>
 <details><summary>Для бизнеса · срок окупаемости</summary>
 ${field('profit','Доп. чистая прибыль, ₽/мес.')}${field('loss','Разовые потери от простоя, ₽')}
 <p data-term aria-live="polite"></p></details>`:''
 get('[data-content]').innerHTML=`<h3>Стоит ли делать ремонт?</h3>${compare()}${fields}`
 get('[data-cost]').textContent='Нет расчёта'
 get('[data-parts]').textContent=get('[data-left]').textContent=''
 get('[data-mark]').hidden=!measurements?.lengths.some(Boolean)
 for(const el of panel.querySelectorAll('[data-value]'))el.value=book[el.dataset.value]??defaults[el.dataset.value]??''
 get('[role=alert]').textContent=storageError?'Хранилище недоступно. Изменения не сохранятся.':''
 expenses()
}

function mount(){
 const css=document.createElement('link')
 css.rel='stylesheet';css.href=new URL('./estimate.css',import.meta.url);document.head.append(css)
 let actions=document.querySelector('#estimate-actions')
 if(!actions){actions=document.createElement('div');actions.id='estimate-actions';document.querySelector('#command').after(actions)}
 button=document.createElement('button');button.id='estimate-open';button.onclick=openEstimate
 actions.append(button)
 panel=document.createElement('dialog');panel.id='estimate';panel.setAttribute('aria-labelledby','estimate-title')
 panel.innerHTML=`<div class="est-head"><h2 id="estimate-title">Смета</h2><button aria-label="Закрыть смету">×</button></div>
 <div role="alert" class="warning"></div>
 <div class="est-summary" aria-live="polite"><div>Предварительная стоимость <b data-cost></b></div><div>Уже оплачено <b data-paid></b></div></div>
 <p data-parts></p><p data-left></p><button data-mark></button>
 <div data-content></div>
 <h3>Оплачено</h3>
 <small>Фактические расходы хранятся в этом браузере и не прибавляются к смете.</small>
 <form><input name="note" aria-label="Назначение" placeholder="На что потратили?" required maxlength="120" pattern=".*\\S.*">
 <input name="sum" aria-label="Сумма, ₽" placeholder="Сумма, ₽" ${amount} min="0.01" required><button class="primary">Записать</button></form><div data-list></div>`
 document.body.append(panel)
 get('button').onclick=()=>panel.close()
 get('[data-mark]').onclick=()=>{
  if(!measurements||book.expenses.some(e=>e.jobs===true))return
  const jobs=labor(measurements.lengths,book)
  if(!(jobs>0))return
  book.expenses.unshift({note:'Работы по смете',cents:Math.round(jobs*100),jobs:true})
  save();expenses()
 }
 panel.oninput=({target:t})=>{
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
 if(button.hidden){panel.close();return}
 if(project!==active){
  panel.close();get('form').reset();project=active;load(active.original?.a||active.work.a)
 }
 work=active.work
 measurements=ready(work,'remodel')?measure(work.a.walls,work.result.remodel):null
 delta=changes(work)
 if(panel.open)draw();else totals()
}

export function openEstimate(){
 if(!button||button.hidden||panel.open)return
 panel.showModal();draw();panel.scrollTop=0
}
