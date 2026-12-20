import {plan,metres,esc} from './plans.js'
import {rooms,placeLabels} from './zones.js'
import {groups} from './editor.js'
import {mountQuestions} from './questions.js'

const icons={
 upload:'M4 15v5h16v-5M12 15V3m-6 6 6-6 6 6',
 arrow:'M3 12h17m-7-7 7 7-7 7',
 photo:'M3 4h18v16H3zM3 17l5-5 4 4 4-6 5 6M8 8h1',
 mic:'M9 6a3 3 0 0 1 6 0v5a3 3 0 0 1-6 0zM5 10v1a7 7 0 0 0 14 0v-1M12 18v4',
 room:'M3 4h18v16h-7M8 20H3V4m5 0v5H3',
 pen:'M4 16 17 3l4 4L8 20l-5 1zM14 6l4 4',
 chair:'M6 11V7q0-3 3-3h6q3 0 3 3v4M3 13a2 2 0 0 1 4 0v1h10v-1a2 2 0 0 1 4 0v5H3zM6 18v3m12-3v3'
}
const icon=name=>`<svg width="20" height="20" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" fill="none" aria-hidden="true"><path d="${icons[name]}"/></svg>`

async function shrink(file){
 if(!['image/jpeg','image/webp','image/png'].includes(file.type)||file.size>25e6)throw Error('Выберите JSON до 5 МБ или JPG, PNG, WebP до 25 МБ.')
 const image=await createImageBitmap(file).catch(()=>{throw Error('Не удалось прочитать изображение. Выберите другой файл.')})
 try{
  const c=document.createElement('canvas'), ctx=c.getContext('2d')
  for(let max=2000;max>=500;max*=.78){
   const k=Math.min(1,max/Math.max(image.width,image.height))
   c.width=Math.max(1,Math.round(image.width*k)); c.height=Math.max(1,Math.round(image.height*k))
   ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(image,0,0,c.width,c.height)
   const data=c.toDataURL('image/jpeg',.87)
   if(data.length<930000)return data
  }
  throw Error('Фото слишком большое. Обрежьте его до границ плана.')
 }finally{image.close()}
}

const photoLimit=4

// /interpret accepts one image. Fit each photo into a separate cell without cropping.
async function photoSheet(photos){
 if(photos.length<2)return photos[0]
 const images=await Promise.all(photos.map(async src=>{
  const img=new Image()
  img.src=src
  await img.decode()
  return img
 }))
 const vertical=images.length===2&&images.every(img=>img.width>img.height)
 const cols=vertical?1:2, rows=Math.ceil(images.length/cols)
 const canvas=document.createElement('canvas'), ctx=canvas.getContext('2d')
 canvas.width=cols*1000;canvas.height=rows*1000
 ctx.fillStyle='#e3e9e6';ctx.fillRect(0,0,canvas.width,canvas.height)
 images.forEach((img,i)=>{
  const scale=Math.min(984/img.width,984/img.height)
  const w=img.width*scale,h=img.height*scale
  ctx.drawImage(img,i%cols*1000+(1000-w)/2,Math.floor(i/cols)*1000+(1000-h)/2,w,h)
 })
 const blob=await new Promise(resolve=>canvas.toBlob(resolve))
 if(!blob)throw Error('Не удалось объединить фото. Попробуйте выбрать меньше снимков.')
 return shrink(blob)
}

export function mountStart({onFile,onDemo,onCreate,onReady,onPersonal,hasPersonal}){
 const host=document.createElement('div'), root=host.attachShadow({mode:'open'})
 const $=selector=>root.querySelector(selector), all=selector=>[...root.querySelectorAll(selector)]
 const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition
 root.innerHTML=`<link rel="stylesheet" href="${new URL('./start.css',import.meta.url)}">
 <dialog aria-labelledby="start-title"><div class="layout">
  <div class="desk">
   <div class="brand"><svg width="32" height="32" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="3"><path d="M2 30V3H30V30H19V12H12V30Z"/></svg>Метраж</div>
   <div class="work">
    <h1 id="start-title" tabindex="-1" autofocus>Планировка <br>квартиры</h1>
    <p>Сравните варианты с&nbsp;перепланировкой и&nbsp;без неё.</p>
    <div class="tabs" role="group" aria-label="Способ создания плана">
     <button data-mode="text" aria-pressed="true">${icon('pen')}Описание</button>
     <button id="builder">${icon('room')}Конструктор</button>
     <button data-mode="items" aria-pressed="false">${icon('chair')}Мебель</button>
    </div>
    <form>
     <div class="prompt">
      <textarea id="text" aria-label="Опишите квартиру и пожелания" rows="3" maxlength="4000" placeholder="Студия 6 × 4 м, вход снизу, окно сверху. Хочу стол у окна и отдельную зону для сна."></textarea>
      <div id="dictation" hidden>
       <div class="mic-line"><span>${icon('mic')}</span><strong role="status"></strong><time>00:00</time></div>
       <div id="heard" tabindex="0" aria-label="Расшифровка"></div>
       <div class="mic-actions"><button type="button" id="discard">Отмена</button><button type="button" id="pause"></button><button type="button" class="primary" id="finish">Закончить</button></div>
      </div>
      <div id="photos" role="group" aria-label="Прикреплённые фото"></div>
      <div class="tools"><button type="button" id="attach">${icon('photo')}<span>Фото или JSON</span><kbd>${/Mac/.test(navigator.platform)?"⌘V":"Ctrl+V"}</kbd></button><button type="button" id="voice" aria-label="Надиктовать описание" title="Надиктовать описание" ${Recognition?'':'hidden'}>${icon('mic')}Голос</button>
       <input type="file" id="image" multiple accept="image/jpeg,image/png,image/webp,.json,application/json" hidden></div>
     </div>
     <div class="custom" hidden>
      <small id="explain" role="status"></small>
      <div class="filters"><input type="search" placeholder="Поиск по мебели" aria-label="Поиск по мебели"><select aria-label="Группа мебели">${Object.keys(groups).map(g=>`<option>${g}</option>`).join('')}<option>Свои предметы</option><option>Все группы</option></select></div>
      <div class="filters"><button type="button" id="picked" aria-pressed="false">Выбранное</button><button type="button" id="add-own">+ Свой предмет</button></div>
      <div id="dimensions" hidden>
       <input form="custom-item" required maxlength="500" aria-label="Название предмета" placeholder="Название предмета">
       ${['Ширина','Глубина'].map(label=>`<label>${label}, см<input form="custom-item" type="number" required min="10" max="10000" step="10" value="60"></label>`).join('')}
       <small>Шаг 10 см. Для подхода нужна сторона от 60 см.</small>
       <button form="custom-item">Добавить в выбранное</button>
      </div>
      <div class="list"></div><small id="empty" hidden></small>
     </div>
     <small id="privacy" hidden>Для распознавания отправим описание и фото сервису ИИ. Не указывайте личные данные.</small>
     <div id="issue" role="alert"></div><button class="primary" id="submit">Рассчитать варианты ${icon('arrow')}</button>
    </form>
    <div class="actions"><button id="upload">${icon('upload')}Загрузить</button><button id="demo">Примеры ${icon('arrow')}</button></div>
    <form id="custom-item"></form>
    <div class="actions" id="saved-plans" hidden><button id="personal">Загруженные планы</button></div>
    <div class="business"><small>Для бизнеса</small><button>Ресторан</button><button>Шоурум</button></div>
    <input id="json" type="file" accept=".json,application/json" hidden>
   </div>
  </div>
  <div class="board">
   <div class="legend"><span id="sheet"></span><span id="area"></span></div>
   <div class="drawing" role="img"></div>
   <div class="switch" role="group" aria-label="Вариант примера"><button aria-pressed="true">Без изменений</button><button aria-pressed="false">С перепланировкой</button></div>
  </div>
 </div><iframe hidden title="Конструктор квартиры"></iframe></dialog>`
 root.querySelector('.actions').append(root.querySelector('#builder'))
 document.body.append(host)
 const dialog=$('dialog'), drawing=$('.drawing'), error=$('#issue'), text=$('#text'), submit=$('#submit')
 let mode='text', sample, result, after=false, photos=[], speech, resizing=false, sending=false
 const catalog=Object.entries(groups).flatMap(([group,items])=>items.map(([name,w,h,svg])=>({group,name,size:[w,h],svg,count:Number(group==='Основное'&&['Письменный стол','Двуспальная кровать','Шкаф'].includes(name))})))
 const list=$('.list'), search=$('.filters input'), category=$('.filters select'), picked=$('#picked'), dimensions=$('#dimensions')
 const choices=()=>catalog.filter(it=>it.count).map(({name,size,count})=>({name,size,count}))
 function addRow({name,size,svg}){
  list.insertAdjacentHTML('beforeend',`<div><svg aria-hidden="true" viewBox="0 0 56 44" stroke="#685f54" fill="#fffcf5">${svg}</svg><span>${esc(name)}<small>${size.join(' × ')} см</small></span><button type="button" aria-label="Убрать: ${esc(name)}">−</button><output></output><button type="button" aria-label="Добавить: ${esc(name)}">+</button></div>`)
 }
 catalog.forEach(addRow)
 function filter(){
  const query=search.value.trim().toLowerCase(),selected=picked.getAttribute('aria-pressed')==='true'
  catalog.forEach(({name,group,count},i)=>{
   list.children[i].hidden=selected?!count:query?!name.toLowerCase().includes(query):category.value!=='Все группы'&&category.value!==group
  })
  $('#empty').hidden=!!list.querySelector('div:not([hidden])')
  $('#empty').textContent=selected?'Пока ничего не выбрано.':query?'Не нашли предмет. Попробуйте другое название.':'Добавьте свой предмет с размерами.'
 }
 search.oninput=()=>{picked.setAttribute('aria-pressed','false');category.value='Все группы';filter()}
 search.onkeydown=e=>{if(e.key==='Enter')e.preventDefault()}
 category.onchange=()=>{search.value='';picked.setAttribute('aria-pressed','false');filter()}
 picked.onclick=()=>{picked.setAttribute('aria-pressed',picked.getAttribute('aria-pressed')!=='true');filter()}
 $('#add-own').onclick=()=>{dimensions.hidden=!dimensions.hidden;if(!dimensions.hidden)dimensions.querySelector('input').focus()}
 const [title,width,depth]=all('#dimensions input')
 dimensions.oninput=()=>{title.setCustomValidity('');width.setCustomValidity('')}
 $('#custom-item').onsubmit=e=>{
  e.preventDefault()
  const name=title.value.trim(),size=[width.valueAsNumber,depth.valueAsNumber]
  if(!name){title.setCustomValidity('Введите название');title.reportValidity();return}
  if(Math.max(...size)<60){width.setCustomValidity('Хотя бы одна сторона должна быть от 60 см');width.reportValidity();return}
  if(sending||$('#dimensions button').disabled)return
  const existing=catalog.find(it=>it.name===name&&it.size[0]===size[0]&&it.size[1]===size[1])
  if(existing)existing.count++
  else{
   const item={name,size,count:1,group:'Свои предметы',svg:'<rect x="6" y="7" width="44" height="30" rx="4" fill="#dfbd96"/>'}
   catalog.push(item);addRow(item)
  }
  dimensions.hidden=true;e.target.reset();search.value='';category.value='Все группы';picked.setAttribute('aria-pressed','true');refresh()
 }
 function draw(animate=true){
  const a=sample
  $('.switch').hidden=false
  const [w,h]=[0,1].map(i=>Math.max(...a.outline.map(p=>p[i])))
  $('#sheet').textContent='Пример  /  '+a.id
  const zones=rooms(a,after?result.remodel:undefined)
  $('#area').textContent=(zones.reduce((sum,z)=>sum+z.area,0)/10000).toLocaleString('ru')+' м²'
  drawing.setAttribute('aria-label',`${a.name}, ${metres(w)} на ${metres(h)}`)
  drawing.innerHTML=plan(a,result,after)
  const svg=$('.drawing svg')
  svg.setAttribute('inert','')
  svg.classList.toggle('build',animate)
  all('.item').forEach((el,i)=>{el.removeAttribute('tabindex');el.style.setProperty('--i',i)})
  const light=a.windows.filter(([,y])=>!y).map(([x,,end])=>`<path d="M${x} 10h${end-x}l70 245h-${end-x}Z" fill="url(#sun)"/>`).join('')
  $('.furn').insertAdjacentHTML('beforebegin',`<defs><linearGradient id="sun" x2="0%" y2="100%"><stop stop-color="#fffef4" stop-opacity=".84"/><stop offset="1" stop-color="#fffef4" stop-opacity="0"/></linearGradient></defs>${light}`)
  queueMicrotask(()=>placeLabels(svg,zones,a,after?result.remodel:undefined))
 }
 async function example(){
  const [batch,results]=await Promise.all(['../docs/Metrazh_Start_Data/batch.json','../results.json'].map(async path=>{
   const res=await fetch(new URL(path,import.meta.url),{signal:AbortSignal.timeout(10000)})
   if(!res.ok)throw Error();return res.json()
  }))
  // ВИТРИНА ГЛАВНОЙ: показываем, как должно работать, а не вывод солвера. Решение владельца (Jafarkor): A02, перепланировка составлена вручную и проверена /api/validate. Не менять без согласования.
  sample=batch.apartments.find(a=>a.id==='A02');result=results.results.find(r=>r.id==='A02')
  if(!result?.base.items||!sample)throw Error()
  result={...result,remodel:{items:[{id:'B',x:560,y:200,angle:90},{id:'W',x:700,y:10,angle:90},{id:'C',x:0,y:110,angle:270},{id:'D1',x:0,y:480,angle:180},{id:'D2',x:120,y:480,angle:180},{id:'R',x:290,y:500,angle:180}],remove:['w1'],add:[{line:[460,0,460,540],door:[460,400,460,490]}]}}
  if(dialog.open)draw()
 }
 $('.switch').hidden=true
 example().catch(()=>{drawing.textContent='Не удалось загрузить чертёж примера.'})
 all('.switch button').forEach((b,i)=>b.onclick=()=>{
  if(after===!!i)return
  const previous=new Map(all('.item').map(el=>[el.getAttribute('aria-label'),getComputedStyle(el).transform]))
  after=!!i
  all('.switch button').forEach(el=>el.setAttribute('aria-pressed',el===b))
  draw(false)
  if(matchMedia('(prefers-reduced-motion: reduce)').matches)return
  all('.item').forEach((el,index)=>{
   const from=previous.get(el.getAttribute('aria-label'))
   const to=getComputedStyle(el).transform
   if(!from||from===to)return
   const timing={duration:after?1200:760,delay:index*(after?48:20),fill:'backwards',easing:'cubic-bezier(.36,0,.19,1)'}
   el.animate([{transform:from},{transform:to}],timing)
   el.querySelector('g')?.animate([{scale:'1',opacity:1},{scale:'.56',opacity:.6},{scale:'1',opacity:1}],timing)
  })
 })
 const builder=$('#builder'), studio=$('iframe'), layout=$('.layout')
 builder.onclick=()=>{
  speech?.abort();error.textContent=''
  layout.hidden=true;studio.hidden=false
  if(!studio.src)studio.src='/studio/#builder'
  studio.focus()
 }
 function closeStudio(){
  studio.hidden=true;layout.hidden=false;builder.focus()
 }
 window.addEventListener('message',({origin,source,data})=>{
  if(origin!==location.origin||source!==studio.contentWindow||studio.hidden||!dialog.open)return
  if(data?.type==='metrazh:close')closeStudio()
  if(data?.type==='metrazh:solve'){
   const a=data.apartment
   if(typeof a?.id!=='string'||!a.id.trim()||!Array.isArray(a.outline)||!Array.isArray(a.furniture))return
   closeStudio()
   run(()=>onCreate('custom',a))
  }
 })
 function refresh(){
  builder.disabled=sending
  const total=catalog.reduce((sum,it)=>sum+it.count,0)
  catalog.forEach(({count},i)=>{
   const row=list.children[i],out=row.querySelector('output')
   out.value=count;row.classList.toggle('chosen',!!count)
   out.previousElementSibling.disabled=sending||!count;out.nextElementSibling.disabled=sending||total>=14
  })
  $('#dimensions button').disabled=sending||total>=14
  filter()
  $('#attach').disabled=sending||photos.length>=photoLimit
  $('#attach span').textContent=photos.length?`Фото · ${photos.length} из ${photoLimit}`:'Фото или JSON'
  all('.remove-photo').forEach(button=>button.disabled=sending)
  submit.disabled=sending||(mode==='text'?resizing||!!speech:!total)
  $('#privacy').hidden=mode!=='text'||(!photos.length&&!text.value.trim())
  $('#explain').textContent=`Размер комнаты подберём по мебели. Выбрано: ${total} из 14.`
 }
 list.onclick=({target})=>{
  if(target.tagName!=='BUTTON'||target.disabled)return
  const row=target.parentElement
  catalog[Array.from(list.children).indexOf(row)].count+=target===row.lastElementChild?1:-1
  refresh()
 }
 all('[data-mode]').forEach(b=>b.onclick=()=>{
  if(mode===b.dataset.mode)return
  mode=b.dataset.mode;error.textContent='';speech?.abort()
  all('[data-mode]').forEach(el=>el.setAttribute('aria-pressed',el===b))
  $('.prompt').hidden=mode!=='text';$('.custom').hidden=mode==='text'
  refresh()
 })
 text.oninput=refresh
 refresh()
 const attach=$('#attach'), voice=$('#voice')
 const gallery=$('#photos'), picker=$('#image'), prompt=$('.prompt')
 const viewer=document.createElement('dialog')
 viewer.className='viewer'
 viewer.setAttribute('aria-label','Просмотр фото')
 viewer.innerHTML='<img alt=""><button type="button" aria-label="Закрыть фото">×</button>'
 root.append(viewer)
 viewer.onclick=()=>viewer.close()
 viewer.onclose=()=>viewer.querySelector('img').removeAttribute('src')
 function renderPhotos(){
  gallery.replaceChildren(...photos.map((src,i)=>{
   const tile=document.createElement('div')
   tile.innerHTML=`<button type="button" aria-label="Увеличить фото ${i+1}"><img alt=""></button>
    <button class="remove-photo" type="button" aria-label="Удалить фото ${i+1}">×</button>`
   tile.querySelector('img').src=src
   tile.firstElementChild.onclick=()=>{
    viewer.querySelector('img').src=src
    viewer.showModal()
   }
   tile.lastElementChild.onclick=()=>{
    photos.splice(i,1)
    error.textContent=''
    renderPhotos()
    ;(all('.remove-photo')[Math.min(i,photos.length-1)]||attach).focus()
   }
   return tile
  }))
  refresh()
 }
 const queue=[]
 async function addPhotos(files){
  if(sending||!files.length)return
  if(!resizing)error.textContent=''
  for(const file of files){
   if(photos.length+queue.length>=photoLimit){
    error.textContent='Можно добавить до четырёх фото.'
    break
   }
   queue.push(file)
  }
  if(resizing)return
  resizing=true
  refresh()
  while(queue.length){
   try{
    const src=await shrink(queue[0])
    if(photos.includes(src))error.textContent='Это фото уже добавлено.'
    else{photos.push(src);renderPhotos()}
   }catch(err){error.textContent=err.message}
   queue.shift()
  }
  resizing=false
  refresh()
 }
 const isPlan=file=>/\.json$/i.test(file.name)||file.type==='application/json'
 function importFiles(files){
  if(sending||!files.length)return
  if(!files.some(isPlan))return addPhotos(files)
  if(files.length!==1||photos.length||resizing){
   error.textContent='Загрузите один JSON отдельно от фотографий.'
   return
  }
  run(()=>onFile(files[0]))
 }
 attach.onclick=()=>picker.click()
 picker.onchange=()=>{
  importFiles([...picker.files])
  picker.value=''
 }
 dialog.onpaste=e=>{
  if(mode!=='text')return
  const files=[...e.clipboardData.files].filter(file=>isPlan(file)||file.type.startsWith('image/'))
  if(!files.length)return
  e.preventDefault()
  importFiles(files)
 }
 dialog.ondragover=e=>{
  if(!e.dataTransfer.types.includes('Files'))return
  e.preventDefault()
  prompt.classList.add('dragging')
 }
 dialog.ondragleave=e=>{
  if(!dialog.contains(e.relatedTarget))prompt.classList.remove('dragging')
 }
 dialog.ondrop=e=>{
  prompt.classList.remove('dragging')
  if(!e.dataTransfer.files.length)return
  e.preventDefault()
  importFiles([...e.dataTransfer.files])
 }
 const panel=$('#dictation'), heard=$('#heard'), pause=$('#pause'), finish=$('#finish'), discard=$('#discard')
 voice.onclick=()=>{
  if(speech||sending)return
  let active, transcript='', elapsed=0, started, timer, timeout, finishing=false
  function display(open){
   panel.hidden=!open
   text.hidden=$('label[for=text]').hidden=$('.tools').hidden=submit.hidden=open
   refresh()
  }
  function tick(){
   const seconds=Math.floor((elapsed+(started==null?0:performance.now()-started))/1000)
   $('time').textContent=[Math.floor(seconds/60),seconds%60].map(n=>String(n).padStart(2,'0')).join(':')
  }
  function freeze(){
   clearInterval(timer);clearTimeout(timeout)
   if(started!=null)elapsed+=performance.now()-started
   started=null;tick()
  }
  function state(name,label){
   panel.dataset.state=name
   $('.mic-line strong').textContent=label
   pause.hidden=name==='access'||name==='stopping'
   pause.textContent=name==='live'?'Пауза':name==='error'?'Повторить':'Продолжить'
   finish.disabled=pause.hidden
  }
  function close(save){
   freeze()
   const old=active;active=null;speech=null
   old?.abort()
   if(save&&transcript){
    const value=text.value+(/\S$/.test(text.value)?' ':'')+transcript
    text.value=value.slice(0,text.maxLength)
    if(value.length>text.maxLength)error.textContent='Добавлена только часть записи: лимит 4000 символов.'
   }
   display(false)
  }
  function edit(){close(true);text.focus();text.setSelectionRange(text.value.length,text.value.length)}
  function settle(message){
   freeze();active=null
   if(finishing){edit();return}
   state(message?'error':'paused',message||'Пауза')
   heard.textContent=transcript||'Речь пока не распознана.'
  }
  function listen(){
   state('access','Жду доступа к микрофону')
   heard.textContent=transcript||'Разрешите доступ, если браузер спросит.'
   const previous=transcript
   try{
    const rec=active=new Recognition()
    rec.lang='ru-RU';rec.continuous=true;rec.interimResults=true
    rec.onstart=()=>{
     if(active!==rec)return
     started=performance.now();timer=setInterval(tick,250)
     state('live','Слушаю')
     heard.textContent=transcript||'Говорите — здесь появится текст.'
    }
    rec.onresult=e=>{
     if(active!==rec)return
     transcript=[previous,...Array.from(e.results,r=>r[0].transcript.trim())].filter(Boolean).join(' ')
     heard.textContent=transcript;heard.scrollTop=heard.scrollHeight
    }
    rec.onend=()=>{if(active===rec)settle()}
    rec.onerror=e=>{
     if(active!==rec)return
     if(e.error==='no-speech'){settle();return}
     settle(['not-allowed','service-not-allowed'].includes(e.error)?'Нет доступа к микрофону':'Ошибка распознавания')
    }
    rec.start()
   }catch{settle('Не удалось включить микрофон')}
  }
  function stop(done){
   finishing=done
   freeze();state('stopping','Завершаю запись…')
   const rec=active
   timeout=setTimeout(()=>{settle();rec.abort()},2000)
   try{rec.stop()}catch{settle();rec.abort()}
  }
  speech={abort:()=>close(false)}
  discard.onclick=()=>{close(false);text.focus()}
  pause.onclick=()=>active?stop(false):listen()
  finish.onclick=()=>active?stop(true):edit()
  error.textContent='';display(true);tick();listen();discard.focus()
 }
 async function run(action){
  if(sending)return
  sending=true;error.textContent='';speech?.abort();refresh()
  try{await action()}catch(e){error.textContent=e.message||'Не удалось начать расчёт.'}
  finally{sending=false;refresh()}
 }
 $('#upload').onclick=()=>$('#json').click()
 $('#json').onchange=e=>{const file=e.target.files[0];e.target.value='';if(file)run(()=>onFile(file))}
 $('#demo').onclick=()=>run(onDemo)
 $('#personal').onclick=()=>run(onPersonal)
 all('.business button').forEach((button,index)=>button.onclick=async()=>{
  try{
   const {commercial}=await import('./commercial.js')
   run(()=>onCreate('solve',commercial[index]))
  }catch{error.textContent='Не удалось загрузить пример для бизнеса.'}
 })
 const clarify=mountQuestions($,body=>run(()=>onCreate('interpret',body)))
 $('form').onsubmit=e=>{
  e.preventDefault()
  if(mode==='text'){
   const value=text.value.trim()
   if(!photos.length&&!value){error.textContent='Опишите квартиру или прикрепите фото плана.';text.focus();return}
   if(resizing||speech)return
   run(async()=>{
    const image=await photoSheet(photos)
    if(image)return onCreate('interpret',{text:value,image,allow_estimates:true})
    clarify({text:value})
   })
  }else run(()=>onCreate('generate',{furniture:choices()}))
 }
 dialog.oncancel=e=>{e.preventDefault();if(!studio.hidden)closeStudio()}
 function show(){$('#saved-plans').hidden=!hasPersonal?.();if(!dialog.open){dialog.showModal();dialog.scrollTop=0}}
 function hide(){speech?.abort();dialog.close()}
 const stylesheet=$('link')
 function openStart(){
  document.body.hidden=false
  show()
  if(sample&&result?.base.items)draw()
  queueMicrotask(()=>onReady?.())
 }
 if(stylesheet.sheet)openStart()
 else stylesheet.onload=stylesheet.onerror=openStart
 return {show,hide}
}
