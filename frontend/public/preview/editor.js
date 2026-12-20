import {esc} from './plans.js'
export const types={near_window:'У окна',same_room:'В одной комнате',separate:'В разных комнатах',exclusive_room:'Вместе в отдельной комнате'}
const dialog=document.querySelector('dialog'),fields=dialog.querySelector('#fields'),error=dialog.querySelector('#formError')
const uid=(list,p)=>{let n=1;while(list.some(x=>x.id===p+n))n++;return p+n}
const css=document.createElement('link')
css.rel='stylesheet';css.href=new URL('./quick.css',import.meta.url);document.head.append(css)
const bed=(name,width,height)=>[name,width,height,`<g transform="translate(28 2) scale(${width/height} 1)"><rect x="-20" width="40" height="40" rx="3" fill="#afc6bc"/><path d="M-20 14h40M-20 32h40"/><rect x="-15" y="3" width="30" height="8" rx="2"/>${width>=140?'<path d="M0 3v8"/>':''}</g>`]
const keys='<rect x="3" y="11" width="50" height="22" rx="2" fill="#506361"/><path d="M6 20h44v10H6z"/><path stroke-width="3" d="M10 20v6m5-6v6m10-6v6m5-6v6m5-6v6m9-6v6"/>'
const variants=(kind,svg,options)=>options.map(([label,w,d])=>[`${kind} ${label}`,w,d,`<g transform="translate(0 ${22-25*d/w}) scale(1 ${50*d/w})">${svg}</g>`])
export const groups={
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
 ['Стул',50,60,'<rect x="12" y="8" width="32" height="31" rx="6" fill="#e2c7a5"/><path d="M12 12Q28 3 44 12" stroke-width="5" fill="none"/>'],
 ['Компьютерный стол',160,70,'<rect x="2" y="10" width="52" height="24" rx="2" fill="#e2c7a5"/><rect x="13" y="12" width="30" height="7" fill="#506361"/><rect x="16" y="24" width="19" height="6"/><circle cx="41" cy="27" r="3"/>'],
 ['Обеденный стол на двоих',80,80,'<rect x="10" y="4" width="36" height="36" rx="4" fill="#dfbd96"/><circle cx="19" cy="22" r="6"/><circle cx="37" cy="22" r="6"/>'],
 ['Журнальный стол',90,50,'<rect x="4" y="9" width="48" height="26" rx="11" fill="#c49370"/><path d="M16 12l12 4-4 14-12-4z"/><circle cx="37" cy="22" r="5"/>']
 ],
 'Письменные столы':variants('Письменный стол','<rect x="3" width="50" height="1" rx=".1" fill="#dfbd96" stroke-width=".04"/><path d="M16 .12h24v.4H16z" fill="#506361" stroke="none"/><path d="M20 .65h16v.18H20z" stroke="none"/>',[
  ['мини',80,50],['для ноутбука',100,50],['с тумбой',110,60],['глубокий',120,80],['для монитора',140,70],['для черчения',180,90]
 ]),
 'Обеденные столы':variants('Обеденный стол','<rect x="3" width="50" height="1" fill="#dfbd96" stroke-width=".03"/><path d="M9 .15h9v.28H9zM38 .15h9v.28H38zM9 .57h9v.28H9zM38 .57h9v.28H38z" stroke="none"/>',[
  ['у стены',90,60],['кухонный',100,70],['на четверых',120,80],['на шестерых',160,90],['на восьмерых',200,100],['на десятерых',240,110]
 ]),
 'Диваны':variants('Диван','<rect x="3" width="50" height="1" fill="#dd9e7d" stroke-width=".04"/><path d="M8 .25h40v.65H8zM28 .25v.65" fill="#f0c2aa" stroke-width=".04"/>',[
  ['мини',120,70],['компактный',140,80],['двухместный',160,90],['с подлокотниками',180,90],['трёхместный',220,100],['модульный',260,110]
 ]),
 'Хранение и интерьер':[
 ['Комод',100,50,'<rect x="3" y="10" width="50" height="24" rx="2" fill="#d5b08a"/><path d="M3 28h50M28 28v6M12 31h7m18 0h7"/>'],
 ['Тумба у изголовья',60,40,'<rect x="8" y="6" width="40" height="32" rx="2" fill="#dfbd96"/><path d="M8 32h40m-23 3h6"/><circle cx="20" cy="17" r="7"/>'],
 ['Тумба под ТВ',160,40,'<rect x="2" y="16" width="52" height="13" fill="#dfbd96"/><rect x="8" y="19" width="40" height="4" fill="#506361"/>'],
 ['Стеллаж',90,40,'<rect x="3" y="11" width="50" height="22" fill="#dfbd96"/><path d="M6 14h44v16H6zM17 14v16m11-16v16m11-16v16"/>'],
 ['Напольное растение',60,60,'<circle cx="28" cy="22" r="14" fill="#b97958"/><g fill="#89a97a"><ellipse cx="28" cy="22" rx="20" ry="7" transform="rotate(40 28 22)"/><ellipse cx="28" cy="22" rx="20" ry="7" transform="rotate(-40 28 22)"/><circle cx="28" cy="22" r="6" fill="#547459"/></g>'],
 ['Шкаф-купе',240,60,'<rect x="2" y="15" width="52" height="14" fill="#dfbd96"/><path d="M19 15v14m18-14v14M2 26h52"/>']
 ],
 'Кровати':[
 bed('Узкая кровать',80,190),bed('Односпальная кровать',90,200),bed('Полуторная кровать',120,200),
 bed('Компактная двуспальная кровать',140,200),bed('Широкая кровать',180,200),bed('Кровать кинг-сайз',200,200)
 ],
 'Детская':[
 bed('Детская кроватка',60,120),bed('Детская кровать',80,160),bed('Двухъярусная кровать',100,210),
 ['Парта',100,60,'<rect x="5" y="8" width="46" height="28" rx="4" fill="#afc6bc"/><path d="M17 15h22v15H17zM28 15v15M44 15v12"/>'],
 ['Ящик для игрушек',80,40,'<rect x="5" y="10" width="46" height="24" rx="4" fill="#dfbd96"/><circle cx="17" cy="21" r="8" fill="#dd9e7d"/><path d="M28 15h15v14H28z" fill="#afc6bc"/>'],
 ['Игровой манеж',120,120,'<rect x="9" y="3" width="38" height="38" rx="6" fill="#afc6bc"/><rect x="13" y="7" width="30" height="30" rx="4"/><circle cx="23" cy="17" r="6" fill="#dd9e7d"/>']
 ],
 'Кабинет и мастерская':[
 ['Узкий рабочий стол',90,50,'<rect x="4" y="9" width="48" height="26" fill="#dfbd96"/><path d="M17 14h22v14H17z"/><path d="M14 30h28"/>'],
 ['Стол на два рабочих места',220,80,'<rect x="2" y="12" width="52" height="20" fill="#dfbd96"/><path d="M6 15h18v9H6zM32 15h18v9H32z" fill="#506361"/><path d="M9 28h12m14 0h12"/>'],
 ['Книжный шкаф',120,40,'<rect x="4" y="14" width="48" height="16" fill="#dfbd96"/><path d="M10 16v12m4-12v12m5-12v12m4-12 5 12m8-12v12m4-12v12m4-12v12"/>'],
 ['Тумба для принтера',70,50,'<rect x="7" y="7" width="42" height="30" fill="#dfbd96"/><rect x="14" y="13" width="28" height="16" rx="3" fill="#506361"/><path d="M19 23h18v10H19z"/>'],
 ['Верстак',180,80,'<rect x="3" y="11" width="50" height="22" fill="#c49370"/><path d="M8 25h10v11H8zM27 16h20v4H27z"/>'],
 ['Швейный стол',130,70,'<rect x="3" y="9" width="50" height="26" fill="#dfbd96"/><rect x="15" y="14" width="26" height="13" rx="4"/><circle cx="35" cy="20" r="3"/>']
 ],
 'Кухня':[
 ['Холодильник',60,70,'<rect x="12" y="4" width="32" height="36" rx="4" fill="#afc6bc"/><path d="M12 34h32m-26 3h9"/>'],
 ['Плита',60,60,'<rect x="10" y="4" width="36" height="36" rx="2" fill="#506361"/><circle cx="20" cy="14" r="6"/><circle cx="36" cy="14" r="5"/><circle cx="20" cy="30" r="5"/><circle cx="36" cy="30" r="7"/>'],
 ['Тумба с мойкой',80,60,'<rect x="6" y="6" width="44" height="32" fill="#dfbd96"/><rect x="11" y="11" width="26" height="22" rx="5" fill="#afc6bc"/><path d="M24 7v11m17-6v20m4-20v20"/>'],
 ['Кухонный остров',180,90,'<rect x="2" y="9" width="52" height="26" rx="3" fill="#dfbd96"/><rect x="6" y="13" width="17" height="16" rx="3"/><circle cx="43" cy="21" r="6" fill="#89a97a"/>'],
 ['Барная стойка',160,50,'<rect x="2" y="14" width="52" height="16" rx="6" fill="#c49370"/><circle cx="15" cy="22" r="4"/><circle cx="41" cy="22" r="4"/>'],
 ['Шкаф-пенал',60,60,'<rect x="10" y="4" width="36" height="36" fill="#dfbd96"/><path d="M10 4l36 36M10 40 46 4"/>']
 ],
 'Музыка и спорт':[
 ['Пианино',150,70,keys],['Цифровое фортепиано',140,40,`<g transform="translate(0 7) scale(1 .68)">${keys}</g>`],
 ['Ударная установка',160,140,'<g fill="#dd9e7d"><circle cx="28" cy="14" r="12"/><circle cx="13" cy="26" r="9"/><circle cx="42" cy="29" r="11"/></g><circle cx="27" cy="32" r="7"/>'],
 ['Беговая дорожка',80,180,'<rect x="18" y="2" width="20" height="40" rx="3" fill="#849997"/><rect x="21" y="12" width="14" height="28" fill="#506361"/><path d="M15 5h26v6H15z"/>'],
 ['Велотренажёр',60,120,'<rect x="23" y="4" width="10" height="36" rx="5" fill="#849997"/><path d="M17 12V8h22v4M17 38h22" stroke-width="3"/><ellipse cx="28" cy="29" rx="8" ry="6" fill="#506361"/>'],
 ['Бильярдный стол',260,150,'<rect x="2" y="7" width="52" height="30" rx="3" fill="#bf946c"/><path d="M6 11h44v22H6z" fill="#547459"/><circle cx="16" cy="22" r="2"/><path d="M34 22l8-5v10z" fill="#dfbd96"/>']
 ]
}
const catalog=Object.values(groups).flat()
console.assert(catalog.every(([,w,d])=>w>0&&d>0&&w%10===0&&d%10===0&&Math.max(w,d)>=60),'Проверьте шаг 10 см и сторону для доступа 60 см')
export function edit(source,submit){
 const draft=structuredClone(source),f=draft.furniture,w=draft.wishes
 const counts=catalog.map(()=>0),apply=dialog.querySelector('form>.primary')
 const quick=document.createElement('div');quick.id='quick'
 dialog.querySelector('#quick')?.remove();fields.before(quick)
 quick.innerHTML=`<div class="quick-head"><h3>Добавить мебель</h3><span role="status"></span></div>
 <input type="search" style="width:100%;margin-bottom:8px;font-size:16px" aria-label="Поиск по мебели" placeholder="Поиск по всем группам">
 <select aria-label="Категория типовых предметов">${Object.keys(groups).map(name=>`<option>${name}</option>`).join('')}<option>Все группы</option></select>
 <small id="no-matches" hidden>Ничего не найдено. Ниже можно добавить свой предмет.</small>
 <div class="quick-list" style="max-height:52dvh;overflow:auto">${catalog.map(([name,width,height,svg],i)=>`<div class="quick-card">
  <svg aria-hidden="true" viewBox="0 0 56 44" stroke="#685f54" fill="#fffcf5">${svg}</svg>
  <div>${name}<small>${width} × ${height} см</small></div>
  <div class="quantity"><button type="button" aria-label="Убрать: ${name}" data-index="${i}" data-step="-1">−</button><output>0</output><button type="button" aria-label="Добавить: ${name}" data-index="${i}" data-step="1">+</button></div>
  </div>`).join('')}</div><button type="button" style="width:100%;font-size:15px;min-height:44px">+ Свой предмет</button><small>Новые предметы обязательны. Изменить это можно после расстановки.</small>`
 quick.querySelector(':scope > button').onclick=()=>fields.querySelector('[data-action=add]').click()
 const category=quick.querySelector('select'),search=quick.querySelector('input')
 category.onchange=()=>{search.value='';update()}
 search.oninput=()=>{category.value='Все группы';update()}
 search.onkeydown=e=>{if(e.key==='Enter')e.preventDefault()}
 function update(){
  const count=counts.reduce((sum,n)=>sum+n,0),full=f.length+count>=14
  quick.querySelector('[role=status]').textContent=`Всего: ${f.length+count} из 14`
  Array.from(category.options).forEach(option=>{
   const n=groups[option.value]?.reduce((sum,item)=>sum+counts[catalog.indexOf(item)],0)
   option.label=option.value+(n?` · +${n}`:'')
  })
  quick.querySelectorAll('.quick-card').forEach((card,i)=>{
   card.hidden=category.value==='Все группы'?!catalog[i][0].toLowerCase().includes(search.value.trim().toLowerCase()):!groups[category.value].includes(catalog[i])
   card.classList.toggle('picked',counts[i]>0)
   card.querySelector('output').value=counts[i]
   card.querySelector('[data-step="-1"]').disabled=!counts[i]
   card.querySelector('[data-step="1"]').disabled=full
  })
  quick.querySelector('#no-matches').hidden=!!quick.querySelector('.quick-card:not([hidden])')
  quick.querySelector(':scope > button').disabled=fields.querySelector('[data-action=add]').disabled=full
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
