import {esc} from './plans.js'
export const types={near_window:'У окна',same_room:'В одной комнате',separate:'В разных комнатах',exclusive_room:'Вместе в отдельной комнате'}
const dialog=document.querySelector('dialog'),fields=dialog.querySelector('#fields'),error=dialog.querySelector('#formError')
const uid=(list,p)=>{let n=1;while(list.some(x=>x.id===p+n))n++;return p+n}
const css=document.createElement('link')
css.rel='stylesheet';css.href=new URL('./quick.css',import.meta.url);document.head.append(css)
const groups={
 'Основное':[
 ['Письменный стол',120,60,'<rect x="3" y="10" width="50" height="25" rx="3" fill="#dfbd96"/><rect x="18" y="14" width="20" height="12" rx="1" fill="#506361"/><path d="M16 28h24"/><circle cx="46" cy="18" r="4" fill="#96b386"/>'],
 ['Двуспальная кровать',160,200,'<rect x="12" y="2" width="32" height="40" rx="3" fill="#afc6bc"/><path d="M12 16h32M12 33h32"/><rect x="15" y="5" width="12" height="8" rx="2"/><rect x="29" y="5" width="12" height="8" rx="2"/>'],
 ['Шкаф',150,60,'<rect x="3" y="12" width="50" height="20" rx="2" fill="#e2c7a5"/><path d="M20 12v20m16-20v20M3 12l17 20 16-20 17 20M3 32l17-20 16 20 17-20" fill="none"/>'],
 ['Кресло',80,80,'<rect x="10" y="4" width="36" height="36" rx="8" fill="#cd8c70"/><rect x="16" y="13" width="24" height="25" rx="5" fill="#edbca0"/><rect x="16" y="6" width="24" height="9" rx="4" fill="#e3a284"/>'],
 ['Диван',200,90,'<rect x="2" y="10" width="52" height="24" rx="5" fill="#dd9e7d"/><rect x="6" y="16" width="44" height="16" rx="3" fill="#f0c2aa"/><path d="M21 10v22m14-22v22"/>'],
 ['Обеденный стол',140,80,'<rect x="4" y="8" width="48" height="28" rx="7" fill="#dfbd96"/><circle cx="15" cy="16" r="5"/><circle cx="41" cy="16" r="5"/><circle cx="15" cy="28" r="5"/><circle cx="41" cy="28" r="5"/>']
 ],
 'Столы и стулья':[
 ['Переговорный стол',240,100,'<rect x="2" y="11" width="52" height="22" rx="8" fill="#be976d"/><rect x="21" y="20" width="14" height="4" rx="2"/>'],
 ['Офисное кресло',70,70,'<rect x="15" y="10" width="26" height="28" rx="6" fill="#849997"/><rect x="12" y="5" width="32" height="9" rx="4" fill="#526866"/><path d="M11 18v12m34-12v12" stroke-width="4"/>'],
 ['Стул',50,50,'<rect x="12" y="8" width="32" height="31" rx="6" fill="#e2c7a5"/><path d="M12 12Q28 3 44 12" stroke-width="5" fill="none"/>'],
 ['Компьютерный стол',160,70,'<rect x="2" y="10" width="52" height="24" rx="2" fill="#e2c7a5"/><rect x="13" y="12" width="30" height="7" fill="#506361"/><rect x="16" y="24" width="19" height="6"/><circle cx="41" cy="27" r="3"/>'],
 ['Обеденный стол на двоих',80,80,'<rect x="10" y="4" width="36" height="36" rx="4" fill="#dfbd96"/><circle cx="19" cy="22" r="6"/><circle cx="37" cy="22" r="6"/>'],
 ['Журнальный стол',90,50,'<rect x="4" y="9" width="48" height="26" rx="11" fill="#c49370"/><path d="M16 12l12 4-4 14-12-4z"/><circle cx="37" cy="22" r="5"/>']
 ],
 'Хранение и интерьер':[
 ['Комод',100,50,'<rect x="3" y="10" width="50" height="24" rx="2" fill="#d5b08a"/><path d="M3 28h50M28 28v6M12 31h7m18 0h7"/>'],
 ['Прикроватная тумба',50,40,'<rect x="8" y="6" width="40" height="32" rx="2" fill="#dfbd96"/><path d="M8 32h40m-23 3h6"/><circle cx="20" cy="17" r="7"/>'],
 ['Тумба под ТВ',160,40,'<rect x="2" y="16" width="52" height="13" fill="#dfbd96"/><rect x="8" y="19" width="40" height="4" fill="#506361"/>'],
 ['Стеллаж',90,40,'<rect x="3" y="11" width="50" height="22" fill="#dfbd96"/><path d="M6 14h44v16H6zM17 14v16m11-16v16m11-16v16"/>'],
 ['Напольное растение',50,50,'<circle cx="28" cy="22" r="14" fill="#b97958"/><g fill="#89a97a"><ellipse cx="28" cy="22" rx="20" ry="7" transform="rotate(40 28 22)"/><ellipse cx="28" cy="22" rx="20" ry="7" transform="rotate(-40 28 22)"/><circle cx="28" cy="22" r="6" fill="#547459"/></g>'],
 ['Односпальная кровать',90,200,'<rect x="19" y="2" width="18" height="40" rx="3" fill="#afc6bc"/><path d="M19 16h18M19 33h18"/><rect x="22" y="5" width="12" height="8" rx="2"/>']
 ]
}
const catalog=Object.values(groups).flat()
export function edit(source,submit){
 const draft=structuredClone(source),f=draft.furniture,w=draft.wishes
 const counts=catalog.map(()=>0),apply=dialog.querySelector('form>.primary')
 const quick=document.createElement('div');quick.id='quick'
 dialog.querySelector('#quick')?.remove();fields.before(quick)
 quick.innerHTML=`<div class="quick-head"><h3>Добавить мебель</h3><span role="status"></span></div>
 <select aria-label="Категория типовых предметов">${Object.keys(groups).map(name=>`<option>${name}</option>`).join('')}</select>
 <div class="quick-list">${catalog.map(([name,width,height,svg],i)=>`<div class="quick-card">
  <svg aria-hidden="true" viewBox="0 0 56 44" stroke="#685f54" fill="#fffcf5">${svg}</svg>
  <div>${name}<small>${width} × ${height} см</small></div>
  <div class="quantity"><button type="button" aria-label="Убрать: ${name}" data-index="${i}" data-step="-1">−</button><output>0</output><button type="button" aria-label="Добавить: ${name}" data-index="${i}" data-step="1">+</button></div>
 </div>`).join('')}</div><small>Новые предметы обязательны. Изменить это можно после расстановки.</small>`
 const category=quick.querySelector('select')
 category.onchange=update
 function update(){
  const count=counts.reduce((sum,n)=>sum+n,0),full=f.length+count>=14
  quick.querySelector('[role=status]').textContent=`Всего: ${f.length+count} из 14`
  quick.querySelectorAll('.quick-card').forEach((card,i)=>{
   card.hidden=!groups[category.value].includes(catalog[i])
   card.classList.toggle('picked',counts[i]>0)
   card.querySelector('output').value=counts[i]
   card.querySelector('[data-step="-1"]').disabled=!counts[i]
   card.querySelector('[data-step="1"]').disabled=full
  })
  fields.querySelector('[data-action=add]').disabled=full
  apply.textContent=count?`Добавить и расставить · ${count}`:'Пересчитать квартиру'
 }
 quick.onclick=({target:t})=>{
  if(!t.dataset.step||t.disabled)return
  counts[t.dataset.index]+=Number(t.dataset.step);update()
 }
 const button=(act,text,disabled=false)=>`<button type="button" data-action="${act}" ${disabled?'disabled':''}>${text}</button>`
 function draw(){
  fields.innerHTML=`<h3>Мебель · ${f.length} из 14</h3><p>Ширина × глубина в сантиметрах. Шаг 10 см.</p>`+f.map((it,i)=>`<fieldset data-f="${i}"><legend>${esc(it.id)}</legend>
   <div class="row"><input aria-label="Название ${esc(it.id)}" required maxlength="500" value="${esc(it.name)}" data-name>${button('del','Удалить')}</div>
   <div class="row">${it.size.map((n,k)=>`<input aria-label="${k?'Глубина':'Ширина'} ${esc(it.id)}" type="number" min="10" max="10000" step="10" required value="${n}" data-size="${k}">`).join(' × ')}<label><input type="checkbox" data-required ${it.required?'checked':''}>Обязательно</label></div></fieldset>`).join('')+button('add','+ Предмет',f.length>=14)+`<h3>Пожелания · ${w.length} из 8</h3>`+w.map((wish,i)=>`<fieldset data-w="${i}"><legend>${esc(wish.id)}</legend><div class="row"><select aria-label="Тип пожелания ${esc(wish.id)}">${Object.entries(types).map(([k,v])=>`<option value="${k}" ${wish.type===k?'selected':''}>${v}</option>`).join('')}</select>${button('drop','Удалить')}</div>${f.map((it,k)=>`<label><input type="checkbox" data-it="${k}" ${wish.items.includes(it.id)?'checked':''}><span>${esc(it.name)} (${esc(it.id)})</span></label>`).join('')}</fieldset>`).join('')+button('wish','+ Пожелание',!f.length||w.length>=8)
  update()
 }
 fields.oninput=({target:t})=>{
  const d=t.dataset,idx=t.closest('fieldset').dataset,it=f[idx.f],wish=w[idx.w]
  if(it){
   if('name'in d){it.name=t.value;fields.querySelectorAll(`[data-it="${idx.f}"]`).forEach(el=>el.nextElementSibling.textContent=`${it.name} (${it.id})`)}
   if('required'in d)it.required=t.checked
   if('size'in d)it.size[d.size]=+t.value
  }else if(t.tagName==='SELECT')wish.type=t.value
  else{const id=f[d.it].id;wish.items=t.checked?[...wish.items,id]:wish.items.filter(x=>x!==id)}
 }
 fields.onclick=({target:t})=>{
  const op=t.dataset.action;if(!op)return
  const idx=t.closest('fieldset')?.dataset
  if(op==='add')f.push({id:uid(f,'F'),name:'Новый предмет',size:[60,60],required:true})
  if(op==='del'){
   const [it]=f.splice(idx.f,1);w.forEach(q=>q.items=q.items.filter(id=>id!==it.id))
  }
  if(op==='wish')w.push({id:uid(w,'p'),type:'near_window',items:[f[0].id]})
  if(op==='drop')w.splice(idx.w,1)
  draw();if(op==='add')fields.querySelector(`[data-f="${f.length-1}"] input`)?.focus();if(op==='wish')fields.querySelector('[data-w]:last-of-type select')?.focus()
 }
 dialog.querySelector('form').onsubmit=e=>{
  e.preventDefault();const invalid=w.find(q=>q.type==='near_window'?q.items.length!==1:q.type==='exclusive_room'?!q.items.length:q.items.length!==2)
  if(invalid){error.textContent=`${invalid.id}: выберите ${invalid.type==='near_window'?'один предмет':invalid.type==='exclusive_room'?'хотя бы один предмет':'два предмета'}.`;return}
  if(f.some(it=>!it.name.trim())){error.textContent='Укажите название каждого предмета.';return}
  if(f.length+counts.reduce((sum,n)=>sum+n,0)>14){error.textContent='Допустимо не более 14 предметов.';return}
  catalog.forEach(([name,width,height],i)=>{
   for(let n=0;n<counts[i];n++)f.push({id:uid(f,'F'),name,size:[width,height],required:true})
  })
  dialog.close();submit(draft)
 }
 dialog.querySelector('#close').onclick=()=>dialog.close();error.textContent='';draw();dialog.showModal();dialog.scrollTop=0
}
