import {esc} from './plans.js'
export const types={near_window:'У окна',same_room:'В одной комнате',separate:'В разных комнатах',exclusive_room:'Вместе в отдельной комнате'}
const dialog=document.querySelector('dialog'),fields=dialog.querySelector('#fields'),error=dialog.querySelector('#formError')
const uid=(list,p)=>{let n=1;while(list.some(x=>x.id===p+n))n++;return p+n}
export function edit(source,submit){
 const draft=structuredClone(source),f=draft.furniture,w=draft.wishes
 const button=(act,text,disabled=false)=>`<button type="button" data-action="${act}" ${disabled?'disabled':''}>${text}</button>`
 function draw(){
  fields.innerHTML=`<h3>Мебель · ${f.length} из 14</h3><p>Ширина × глубина в сантиметрах. Шаг 10 см.</p>`+f.map((it,i)=>`<fieldset data-f="${i}"><legend>${esc(it.id)}</legend>
   <div class="row"><input aria-label="Название ${esc(it.id)}" required maxlength="500" value="${esc(it.name)}" data-name>${button('del','Удалить')}</div>
   <div class="row">${it.size.map((n,k)=>`<input aria-label="${k?'Глубина':'Ширина'} ${esc(it.id)}" type="number" min="10" max="10000" step="10" required value="${n}" data-size="${k}">`).join(' × ')}<label><input type="checkbox" data-required ${it.required?'checked':''}>Обязательно</label></div></fieldset>`).join('')+button('add','+ Предмет',f.length>=14)+`<h3>Пожелания · ${w.length} из 8</h3>`+w.map((wish,i)=>`<fieldset data-w="${i}"><legend>${esc(wish.id)}</legend><div class="row"><select aria-label="Тип пожелания ${esc(wish.id)}">${Object.entries(types).map(([k,v])=>`<option value="${k}" ${wish.type===k?'selected':''}>${v}</option>`).join('')}</select>${button('drop','Удалить')}</div>${f.map((it,k)=>`<label><input type="checkbox" data-it="${k}" ${wish.items.includes(it.id)?'checked':''}><span>${esc(it.name)} (${esc(it.id)})</span></label>`).join('')}</fieldset>`).join('')+button('wish','+ Пожелание',!f.length||w.length>=8)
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
  draw();if(op==='add')fields.querySelector('[data-f]:last-of-type input')?.focus();if(op==='wish')fields.querySelector('[data-w]:last-of-type select')?.focus()
 }
 dialog.querySelector('form').onsubmit=e=>{
  e.preventDefault();const invalid=w.find(q=>q.type==='near_window'?q.items.length!==1:q.type==='exclusive_room'?!q.items.length:q.items.length!==2)
  if(invalid){error.textContent=`${invalid.id}: выберите ${invalid.type==='near_window'?'один предмет':invalid.type==='exclusive_room'?'хотя бы один предмет':'два предмета'}.`;return}
  if(f.some(it=>!it.name.trim())){error.textContent='Укажите название каждого предмета.';return}
  dialog.close();submit(draft)
 }
 dialog.querySelector('#close').onclick=()=>dialog.close();error.textContent='';draw();dialog.showModal();dialog.scrollTop=0
}
