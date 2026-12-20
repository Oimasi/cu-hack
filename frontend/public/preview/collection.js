import {plan} from './plans.js'

const prefix='metrazh.plan.', token=/^[\w-]{22}$/
function requireValue(ok){if(!ok)throw Error('Повреждены данные плана')}
function text(s){requireValue(typeof s==='string'&&s.length&&s.length<=500&&!/[<>\x00]/.test(s));return s}
function id(s){requireValue(!(text(s) in Object.prototype));return s}
function bool(b){requireValue(typeof b==='boolean');return b}
function color(s){requireValue(/^#[\da-f]{6}$/i.test(text(s)));return s}
function number(n,min=0,max=2000){requireValue(Number.isInteger(n)&&n>=min&&n<=max&&n%10===0);return n}
function list(a,max,read,min=0){requireValue(Array.isArray(a)&&a.length>=min&&a.length<=max);return a.map(x=>read(x))}
function line(s){const [x,y,u,v]=list(s,4,number,4);requireValue((x===u)!==(y===v));return [x,y,u,v]}
const partition=w=>({line:line(w.line),door:line(w.door)})
function unique(rows){requireValue(new Set(rows.map(x=>x.id)).size===rows.length);return rows}

// Rebuild every nested record: a solver response or a product can contain private fields.
function state({a,result}){
 const furniture=unique(list(a.furniture,14,f=>({id:id(f.id),name:text(f.name),size:list(f.size,2,n=>number(n,10,10000),2),required:bool(f.required)})))
 const known=s=>{requireValue(furniture.some(f=>f.id===s));return s}
 const walls=unique(list(a.walls,12,w=>({id:id(w.id),load_bearing:bool(w.load_bearing),...partition(w)})))
 const wishes=unique(list(a.wishes,8,w=>{
  requireValue(['near_window','same_room','separate','exclusive_room'].includes(w.type))
  return {id:id(w.id),type:w.type,items:list(w.items,14,known,1)}
 }))
 const outline=list(a.outline,10200,p=>list(p,2,number,2),4)
 outline.forEach((p,i)=>line([...p,...outline[(i+1)%outline.length]]))
 const apartment={id:id(a.id),name:text(a.name),entry:line(a.entry),windows:list(a.windows,10200,line),outline,walls,furniture,wishes}
 function variant(p,after){
  if(p.reason)return {reason:text(p.reason)}
  const items=unique(list(p.items,14,it=>{
   requireValue([0,90,180,270].includes(it.angle))
   return {id:known(it.id),angle:it.angle,x:number(it.x,-10000,10000),y:number(it.y,-10000,10000)}
  }))
  if(!after)return {items}
  const remove=list(p.remove,3,s=>{requireValue(walls.some(w=>w.id===s));return s})
  return {items,remove,add:list(p.add,3,partition)}
 }
 requireValue(result.id===a.id)
 return {a:apartment,result:{id:a.id,base:variant(result.base,false),remodel:variant(result.remodel,true)}}
}
export function readSnapshot(d){
 requireValue(d.version===1&&d.appearances&&typeof d.appearances==='object'&&!Array.isArray(d.appearances))
 const original=state(d.original),work=state(d.work),appearances=Object.create(null)
 for(const [key,value] of Object.entries(d.appearances)){
  requireValue(work.a.furniture.some(f=>f.id===key)||original.a.furniture.some(f=>f.id===key))
  appearances[key]={hex:color(value.hex)}
 }
 const data={version:1,original,work,appearances}
 if(d.wallColor!=null)data.wallColor=color(d.wallColor)
 return data
}
export function snapshot({original,work}){
 const appearances=Object.create(null)
 for(const {id} of work.a.furniture){
  const hex=work.appearances?.[id]?.hex
  if(hex!=null)appearances[id]={hex}
 }
 // The editor always renders “До” from original; catalog edits can leave work.base outdated.
 const changed=!work.result.remodel.reason&&JSON.stringify(original.a)!==JSON.stringify(work.a)
 const result=changed?{...work.result,base:{reason:'См. исходный план'}}:work.result
 return readSnapshot({version:1,original,work:{a:work.a,result},appearances,wallColor:work.wallColor})
}
export function unsaved(job){
 if(!job.dirty||!job.savedData)return !!job.dirty
 try{return JSON.stringify(snapshot(job))!==job.savedData}catch{return true}
}
function record(r){
 requireValue(typeof r.title==='string'&&r.title.trim()&&r.title.length<=100&&typeof r.comment==='string'&&r.comment.length<=500)
 return {title:r.title,comment:r.comment,data:readSnapshot(r.data)}
}
async function request(path,signal,body){
 const response=await fetch('/api/shares'+path,{signal:AbortSignal.any([signal,AbortSignal.timeout(15000)]),redirect:'error',
  ...(body&&{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})})
 if(!response.ok)throw Error(({404:'План по этой ссылке не найден.',413:'План слишком большой для ссылки.',422:'Проверьте расстановку перед отправкой.',429:'Слишком много запросов. Повторите позже.'})[response.status]||'Сервис ссылок недоступен.')
 return response.json()
}

export function setupCollection(getJob,open){
 const css=document.createElement('link')
 css.rel='stylesheet';css.href=new URL('./collection.css',import.meta.url);document.head.append(css)
 const dialog=document.createElement('dialog')
 dialog.id='collection';dialog.setAttribute('aria-labelledby','collection-title')
 dialog.innerHTML='<div class="row"><h2 id="collection-title"></h2><button aria-label="Закрыть">×</button></div><div class="contents"></div><p role="status"></p>'
 document.body.append(dialog)
 const body=dialog.querySelector('.contents'),status=dialog.querySelector('[role=status]')
 let controller
 dialog.querySelector('button').onclick=()=>dialog.close()
 dialog.onclose=()=>{if(!dialog.open)controller?.abort()}
 function page(title){
  controller?.abort();controller=new AbortController()
  dialog.querySelector('h2').textContent=title;body.replaceChildren();status.textContent=''
  if(!dialog.open)dialog.showModal()
  dialog.scrollTop=0
  return controller.signal
 }
 function add(parent,tag,value=''){
  const el=document.createElement(tag);el.textContent=value;parent.append(el);return el
 }
 function button(parent,title,action,primary=false){
  const b=add(parent,'button',title);b.type='button';b.onclick=action
  if(primary)b.className='primary'
  return b
 }
 function field(title,value){
  const input=add(add(body,'label',title),'input');input.maxLength=100;input.value=value.slice(0,100);return input
 }
 function preview(parent,r){
  const row=add(parent,'div'),{a,result}=r.data.work;row.className='thumbnail'
  row.innerHTML=plan(a,result,true,true);add(row,'b',r.title)
 }
 function load(r){
  if(open(r)!==false)dialog.close()
 }
 function listPlans(editor=false,note=''){
  page('Мои планы')
  const job=editor&&getJob()
  if(job?.work&&!job.live){
   const name=field('Название плана',job.title||job.work.a.name)
   const actions=add(body,'div');actions.className='buttons'
   function current(action){
    if(!name.value.trim()){status.textContent='Введите название плана.';name.focus();return}
    let data
    try{data=snapshot(job)}catch{status.textContent='Не удалось сохранить план. Проверьте данные.';return}
    action({title:name.value.trim(),comment:'',data})
   }
   button(actions,'Сохранить копию',()=>current(r=>{
    try{localStorage.setItem(prefix+crypto.randomUUID(),JSON.stringify(r))}
    catch{status.textContent='Не удалось записать план. Проверьте свободное место и доступ к хранилищу.';return}
    job.savedData=JSON.stringify(r.data)
    listPlans(true,'Копия сохранена.')
   }),true)
   button(actions,job.received?'Отправить ответ':'Поделиться',()=>current(r=>share(r,editor)))
  }
  add(body,'p','Планы хранятся только в этом браузере. Сохранение создаёт новую копию.')
  status.textContent=note
  let keys
  try{keys=Object.keys(localStorage).filter(k=>k.startsWith(prefix))}catch{status.textContent='Хранилище браузера недоступно.';return}
  if(!keys.length&&!job)add(body,'p','Здесь пока нет планов. Откройте проект и выберите «Мои планы» в меню.')
  for(const key of keys){
   const card=add(body,'div');card.className='saved'
   let r
   try{r=record(JSON.parse(localStorage.getItem(key)))}catch{add(card,'p','Повреждённая запись')}
   if(r)preview(card,r)
   const actions=add(card,'div');actions.className='buttons'
   if(r){
    button(actions,'Открыть',()=>load(r),true)
    button(actions,'Поделиться',()=>share(r,editor))
   }
   button(actions,'Удалить',()=>{
    if(!confirm(`Удалить «${r?.title||'Повреждённая запись'}» из этого браузера? Отправленные ссылки останутся доступны.`))return
    try{localStorage.removeItem(key);card.remove();status.textContent='План удалён.'}catch{status.textContent='Не удалось удалить план.'}
   }).className='delete'
  }
 }
 document.querySelector('#share').onclick=()=>{
  const job=getJob()
  if(!job?.work||job.live)return
  let data
  try{data=snapshot(job)}catch{listPlans(true,'Не удалось подготовить план. Проверьте данные.');return}
  share({title:job.title||job.work.a.name,comment:'',data},true)
 }
 function share(r,editor){
  const signal=page('Поделиться планом')
  preview(body,r)
  add(body,'p','Любой, у кого есть ссылка, сможет открыть и изменить копию. Фото, история и расходы не отправляются.')
  const comment=add(add(body,'label','Комментарий к плану'),'textarea');comment.maxLength=500;comment.rows=4
  const actions=add(body,'div');actions.className='buttons'
  button(actions,'Назад',()=>listPlans(editor))
  const send=button(actions,'Создать ссылку',async()=>{
   send.disabled=comment.disabled=true;status.textContent='Создаём ссылку…'
   try{
    const result=await request('',signal,{...r,comment:comment.value})
    if(signal.aborted)return
    requireValue(typeof result.token==='string'&&token.test(result.token))
    send.remove();status.textContent=''
    const url=field('Ссылка на копию',location.origin+'/#plan='+result.token);url.readOnly=true
    button(body,'Скопировать ссылку',async()=>{
     try{await navigator.clipboard.writeText(url.value);status.textContent='Ссылка скопирована.'}
     catch{url.select();status.textContent='Скопируйте выделенную ссылку.'}
    },true)
    url.focus();url.select()
   }catch(e){if(!signal.aborted){send.disabled=comment.disabled=false;status.textContent=e.name==='Error'?e.message:'Не удалось создать ссылку. Попробуйте ещё раз.'}}
  },true)
  comment.focus()
 }
 async function receive(){
  if(!location.hash.startsWith('#plan='))return
  const key=location.hash.slice(6),signal=page('Вам отправили план')
  status.textContent='Открываем ссылку…'
  try{
   requireValue(token.test(key))
   const r=record(await request('/'+key,signal))
   if(signal.aborted)return
   status.textContent='';preview(body,r)
   if(r.comment)add(body,'blockquote',r.comment)
   add(body,'p','Можно изменить копию и отправить ответ через «Мои планы». Оригинал останется у отправителя.')
   button(body,'Открыть копию',()=>load({...r,received:true}),true)
  }catch(e){if(!signal.aborted)status.textContent=e.name==='Error'?e.message:'Не удалось открыть ссылку. Проверьте подключение.'}
 }
 const brand=[...document.body.children].map(el=>el.shadowRoot?.querySelector('.brand')).find(Boolean)
 if(brand)button(brand,'Мои планы',()=>listPlans()).style.cssText='margin-left:auto;min-height:40px;font-size:14px;letter-spacing:normal'
 const menu=document.querySelector('.menu-main')
 menu.prepend(button(menu,'Мои планы',()=>{menu.closest('details').open=false;listPlans(true)}))
 window.addEventListener('hashchange',receive);receive()
}
