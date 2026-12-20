export function setupExport({currentJob,downloadJSON}){
 const css=document.createElement('link')
 css.rel='stylesheet';css.href=new URL('./export-menu.css',import.meta.url).href;document.head.append(css)
 const save=document.querySelector('#save')
 const dialog=document.createElement('dialog')
 dialog.id='export-menu'
 dialog.setAttribute('aria-labelledby','export-title')
 dialog.innerHTML=`
  <h2 id="export-title">Скачать план<button aria-label="Закрыть" autofocus>×</button></h2>
  <div class="export-body">
   <div class="export-sheet">
    <img hidden alt="Предпросмотр плана">
    <div role="status"></div>
   </div>
   <form>
    <fieldset><legend>Планировка</legend>
     <label><input type="radio" name="variant" value="base">До</label>
     <label><input type="radio" name="variant" value="remodel" checked>После</label>
    </fieldset>
    <fieldset><legend>Формат изображения</legend>
     <label><input type="radio" name="format" value="png" checked>PNG</label>
     <label><input type="radio" name="format" value="jpeg">JPEG</label>
    </fieldset>
    <div class="export-layers">
     <label><input type="checkbox" name="furniture" checked>Мебель</label>
     <label><input type="checkbox" name="dimensions" checked>Размеры</label>
    </div>
    <small class="warning" hidden>Размеры приблизительные. Сверьте их с замерами.</small>
    <button class="primary" disabled>Скачать PNG</button>
    <button type="button">Скачать исходный JSON</button>
   </form>
  </div>`
 document.body.append(dialog)
 const form=dialog.querySelector('form'),fields=form.elements
 const image=dialog.querySelector('img'),status=dialog.querySelector('[role=status]')
 const download=form.querySelector('.primary')
 let revision=0,url,filename

 function reset(){
  revision++
  image.hidden=true
  image.removeAttribute('src')
  if(url)URL.revokeObjectURL(url)
  url=null
  download.disabled=true
 }
 async function preview(){
  reset()
  const request=revision,job=currentJob()
  const variant=fields.variant.value,format=fields.format.value
  const data=variant==='base'?job.original:job.work
  const {a,result,appearances,wallColor}=data,plan=result[variant]
  const dimensions=fields.dimensions.checked,furniture=fields.furniture.checked
  form.querySelector('small').hidden=!job.original.warnings?.some(t=>/приблиз|оценоч|без замер/i.test(t))
  download.textContent=`Скачать ${format.toUpperCase()}`
  if(!plan||plan.reason){
   status.textContent=plan?.reason||'Этот вариант планировки недоступен.'
   return
  }
  status.textContent='Готовим изображение…'
  try{
   const {planImage}=await import('./print-plan.js')
   if(request!==revision)return
   const blob=await planImage({a,plan,appearances,wallColor,variant,format,dimensions,furniture})
   if(request!==revision)return
   url=URL.createObjectURL(blob)
   image.src=url
   await image.decode()
   if(request!==revision)return
   filename=`${a.id||'plan'}-${variant}.${format}`
   image.alt=`План ${variant==='base'?'до':'после'} перепланировки, ${furniture?'с мебелью':'без мебели'}, ${dimensions?'с размерами':'без размеров'}`
   image.hidden=false
   status.textContent=''
   download.disabled=false
  }catch(error){
   if(request!==revision)return
   reset()
   console.error(error)
   status.textContent='Не удалось подготовить изображение.'
   download.textContent='Повторить'
   download.disabled=false
  }
 }
 form.onchange=preview
 form.onsubmit=e=>{
  e.preventDefault()
  if(!url)return preview()
  const link=document.createElement('a')
  link.download=filename
  link.href=url
  link.click()
 }
 form.querySelector('[type=button]').onclick=()=>downloadJSON()
 dialog.querySelector('h2 button').onclick=()=>dialog.close()
 dialog.onclose=()=>{if(!dialog.open)reset()}
 save.setAttribute('aria-haspopup','dialog')
 save.onclick=()=>{
  if(!currentJob()?.work)return
  form.reset()
  dialog.showModal()
  preview()
 }
}
