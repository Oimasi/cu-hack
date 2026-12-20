import {esc} from './plans.js'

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

export function price(lengths,rates){
 if(lengths.some((cm,i)=>cm&&rates[i]===''))return null
 return lengths.reduce((sum,cm,i)=>sum+Math.round(cm*Math.round(Number(rates[i])*100)/100),0)/100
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
const field=(key,label)=>`<label>${label}<input ${amount} min="0" data-value="${key}" placeholder="Укажите"></label>`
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
  for(const name of ['add','remove','budget','profit','loss']){
   const value=data[name]
   if(value!=null&&(typeof value!=='string'||!(Number(value)>=0&&Number(value)<=999999999)))throw Error()
  }
  if(!Array.isArray(data.expenses)||!data.expenses.every(e=>typeof e.note==='string'&&Number.isSafeInteger(e.cents)&&e.cents>0))throw Error()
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
  return `<div><b>${i?'С ремонтом':'Без ремонта'}</b><div>${detail}</div><b data-total>${ready(work,v)&&!i?'0 ₽':'—'}</b></div>`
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
 if(!delta.gained.length&&!delta.added.length)html+=`<p>${effect()}. По этим показателям выигрыша нет.</p>`
 return html+row('Теперь выполнено',delta.gained,wish)+row('Больше не выполнено',delta.lost,wish)+row('Поместилось дополнительно',delta.added,item)+row('Не поместилось',delta.removed,item)
}

function totals(){
 const cost=measurements?price(measurements.lengths,[book.remove??'',book.add??'']):null
 const paid=book.expenses.reduce((sum,e)=>sum+e.cents,0)/100
 const moved=measurements&&measurements.lengths.some(Boolean)
 button.textContent=[moved?'Стоит ли переносить стену?':'Смета',moved?'Смета':'',cost!=null?rub(cost):delta?effect():'Мои траты'].filter(Boolean).join(' · ')
 if(!panel.open)return
 get('[data-paid]').textContent=rub(paid)
 if(!measurements)return
 panel.querySelectorAll('[data-total]')[1].textContent=cost==null?'Нет ставок':rub(cost)
 const gap=balance(cost,book.budget)
 get('[data-balance]').textContent=cost==null?'Введите ставки за нужные работы.':`Работы: ${rub(cost)}. `+(gap==null?'Укажите бюджет для сравнения.':gap<0?`Сверх бюджета: ${rub(-gap)}`:`Остаток бюджета: ${rub(gap)}`)
 const term=months(cost,book.loss??'',book.profit)
 get('[data-term]').textContent=term==null?'Для расчёта нужны все ставки, прибыль больше нуля и потери за простой (0, если их нет).':`Работы и простой: ${rub(cost+Number(book.loss))}. При такой прибыли затраты покроются за ${term} мес. (округлено вверх).`
}

function expenses(){
 get('[data-list]').innerHTML=book.expenses.map(({note,cents},i)=>`<div><span>${esc(note)}</span><b>${rub(cents/100)}</b><button data-delete="${i}" aria-label="Удалить: ${esc(note)}">Удалить</button></div>`).join('')
 totals()
}

function draw(){
 const rates=measurements?`<h3>Перегородки</h3>
 ${measurements.shifts.map(([id,n])=>`<p>Смещение стены ${esc(id)}: <b>${metres(n)}</b></p>`).join('')}
 <small>Длина работ без проёмов и совпадающих участков. Мебель и отделка не включены.</small>
 ${measurements.lengths.map((n,i)=>n?field(i?'add':'remove',`${i?'Монтаж':'Демонтаж'} · ${metres(n)} × ₽/пог. м`):'').join('')}
 ${field('budget','Бюджет на работы, ₽')}
 <p data-balance aria-live="polite"></p>
 <details><summary>Для бизнеса · срок окупаемости</summary>
 ${field('profit','Доп. чистая прибыль, ₽/мес.')}${field('loss','Разовые потери от простоя, ₽')}
 <p data-term aria-live="polite"></p></details>`:''
 get('[data-content]').innerHTML=compare()+rates
 for(const el of panel.querySelectorAll('[data-value]'))el.value=book[el.dataset.value]??''
 get('[role=alert]').textContent=storageError?'Хранилище недоступно. Изменения не сохранятся.':''
 expenses()
}

function mount(){
 const css=document.createElement('link')
 css.rel='stylesheet';css.href=new URL('./estimate.css',import.meta.url);document.head.append(css)
 const actions=document.createElement('div')
 actions.id='estimate-actions'
 document.querySelector('#command').after(actions)
 button=document.createElement('button');button.id='estimate-open';button.onclick=openEstimate
 actions.append(button)
 panel=document.createElement('dialog');panel.id='estimate';panel.setAttribute('aria-labelledby','estimate-title')
 panel.innerHTML=`<div class="est-head"><h2 id="estimate-title">Смета</h2><button aria-label="Закрыть смету">×</button></div>
 <div role="alert" class="warning"></div><div data-content></div>
 <h3>Мои траты <b data-paid aria-live="polite"></b></h3>
 <small>Фактические расходы хранятся в этом браузере и не прибавляются к смете.</small>
 <form><input name="note" aria-label="Назначение" placeholder="На что потратили?" required maxlength="120" pattern=".*\\S.*">
 <input name="sum" aria-label="Сумма, ₽" placeholder="Сумма, ₽" ${amount} min="0.01" required><button class="primary">Записать</button></form><div data-list></div>`
 document.body.append(panel)
 get('button').onclick=()=>panel.close()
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
