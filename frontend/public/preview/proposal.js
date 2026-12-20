import {plan,esc} from './plans.js'
import {types} from './editor.js'

const css=document.createElement('link')
css.rel='stylesheet';css.href=new URL('./proposal.css',import.meta.url);document.head.append(css)
const button=document.createElement('button'),dialog=document.createElement('dialog')
button.type='button';button.id='proposal-open';button.textContent='Предложение'
button.setAttribute('aria-haspopup','dialog')
dialog.id='proposal';dialog.setAttribute('aria-label','Коммерческое предложение')
dialog.innerHTML=`<div class="proposal-tools">
 <select aria-label="План для предложения"><option value="base">Без перепланировки</option><option value="remodel">Перепланировка</option></select>
 <button class="primary">Печать / PDF</button><button aria-label="Закрыть предложение">×</button>
</div><div id="proposal-sheet"></div>`
const [variant,print,close,sheet]=dialog.querySelectorAll('select,button,#proposal-sheet')
const owned=new WeakMap()
const money=value=>value.toLocaleString('ru-RU',{maximumFractionDigits:2})+' ₽'
let work

export function updateProposal(active){
 const command=document.querySelector('#estimate-actions')
 if(!button.isConnected){command.append(button);document.body.append(dialog)}
 const next=active?.live?null:active?.work
 if(work!==next&&dialog.open)dialog.close()
 work=next
 for(const option of variant.options)option.disabled=!Array.isArray(work?.result[option.value]?.items)
 button.hidden=![...variant.options].some(o=>!o.disabled)
 if(dialog.open)render()
}

button.onclick=()=>{
 const current=document.querySelector('#command select').value
 variant.value=Array.from(variant.options).find(o=>!o.disabled&&o.value===current)?.value||[...variant.options].find(o=>!o.disabled).value
 if(!owned.has(work))owned.set(work,new Set())
 render();dialog.showModal();dialog.scrollTop=0
}
variant.onchange=()=>{render();dialog.scrollTop=0}
close.onclick=()=>dialog.close()
print.onclick=()=>window.print()
// Печать из фиксированного модального окна обрезает длинные спецификации.
window.addEventListener('beforeprint',()=>{if(dialog.open)document.body.append(sheet)})
window.addEventListener('afterprint',()=>{if(sheet.parentNode===document.body)dialog.append(sheet)})

function productLink(product){
 if(!product)return ''
 const label=esc([product.shop,product.sku].filter(Boolean).join(' · ')||'Карточка товара')
 try{
  const url=new URL(product.url)
  if(url.protocol==='https:')return `<a href="${esc(url.href)}" target="_blank" rel="noopener noreferrer">${label}</a>`
 }catch{}
 return label
}

function render(){
 const {a,result,appearances,reports}=work,v=variant.value,report=reports?.[v],items=result[v].items
 const own=owned.get(work),byId=new Map(a.furniture.map(f=>[f.id,f]))
 const area=Math.abs(a.outline.reduce((sum,[x,y],i)=>{const [u,w]=a.outline[(i+1)%a.outline.length];return sum+x*w-y*u},0))/20000
 const wishes=a.wishes.map(w=>{
  const met=report?.wishes?.find(t=>t.id===w.id)?.met
  return `<li>${esc(types[w.type]||w.type)}: ${esc(w.items.map(id=>byId.get(id)?.name||id).join(', '))} <b class="${met===false?'warning':''}">${met==null?'Не проверено':met?'Выполнено':'Не выполнено'}</b></li>`
 }).join('')
 const rows=items.map(({id})=>{
  const f=byId.get(id),finish=appearances?.[id],p=finish?.product
  const color=finish?.hex&&finish.hex.toLowerCase()!==p?.hex?.toLowerCase()?finish.hex:p?.color
  return `<tr><td><b>${esc(p?.name||f.name)}</b><small>${esc([f.size.join(' × ')+' см',color].filter(Boolean).join(' · '))}</small>${productLink(p)}</td>
   <td>1</td><td></td><td><label><input type="checkbox" aria-label="Уже есть: ${esc(f.name)}" ${own.has(id)?'checked':''}></label></td></tr>`
 }).join('')
 sheet.innerHTML=`<div class="proposal-date">Коммерческое предложение <time>${new Date().toLocaleDateString('ru-RU')}</time></div>
  <h2>${esc(a.name||a.id)}</h2>${area.toLocaleString('ru-RU')} м² · ${esc(variant.selectedOptions[0].text)}
  ${report?.valid?'':`<p class="warning">${report?'Нарушений в плане: '+report.violations.length:'План ещё не проверен'}</p>`}
  <div class="proposal-overview"><div class="proposal-plan" role="img" aria-label="Чертёж расстановки"></div>
  <div><h3>Пожелания</h3>${wishes?`<ul>${wishes}</ul>`:'Не указаны'}
  ${v==='remodel'?`<p>Перегородки: демонтаж — ${result[v].remove?.length||0}, монтаж — ${result[v].add?.length||0}</p>`:''}</div></div>
  <h3>Спецификация мебели · ${items.length} шт.</h3>
  ${rows?`<table><thead><tr><th>Предмет и размеры</th><th>Шт.</th><th>Стоимость</th><th>Уже есть</th></tr></thead><tbody>${rows}</tbody></table>`:'На плане нет мебели.'}
  <div class="proposal-total" role="status"></div>`
 const drawing=sheet.querySelector('.proposal-plan')
 drawing.style.setProperty('--wall',work.wallColor||'')
 drawing.innerHTML=plan(a,result,v==='remodel',false,report?.violations.flatMap(t=>t.items)||[],-1,appearances)
  .replaceAll(`oak${v==='remodel'}`,'proposalOak').replaceAll(`light${v==='remodel'}`,'proposalLight')
 for(const node of drawing.querySelectorAll('.item')){
  node.classList.remove('item');node.removeAttribute('tabindex');node.removeAttribute('role')
 }
 function total(){
  let count=0,unknown=0,sum=0
  sheet.querySelectorAll('tbody tr').forEach((row,i)=>{
   const {id}=items[i],price=appearances?.[id]?.product?.price
   if(own.has(id)){row.cells[2].textContent='Своя мебель';return}
   count++
   if(Number.isFinite(price)&&price>0){sum+=Math.round(price*100);row.cells[2].textContent=money(price)}
   else{unknown++;row.cells[2].textContent='Уточнить'}
  })
  sheet.querySelector('.proposal-total').textContent=!count?'Покупки не требуются':[
   `К покупке: ${count} шт.`,sum?`${unknown?'По известным ценам':'Итого'}: ${money(sum/100)}`:'',unknown?`Без цены: ${unknown} шт.`:''
  ].filter(Boolean).join(' · ')
 }
 sheet.querySelectorAll('input').forEach((input,i)=>input.onchange=()=>{
  const id=items[i].id
  if(input.checked)own.add(id);else own.delete(id)
  total()
 })
 total()
}
