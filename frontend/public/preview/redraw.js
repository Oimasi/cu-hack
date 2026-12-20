export function updateRedraw(active,onFile){
 let button=document.querySelector('#redraw')
 if(!button){
  button=document.createElement('button')
  button.id='redraw'
  button.textContent='Изменить план'
  button.style.order='2'
  document.querySelector('#estimate-actions').append(button)
 }
 button.hidden=!active?.work || !!active.live
 button.onclick=()=>edit(active,onFile)
}

function edit(active,onFile){
 const {a,result}=active.work
 const dialog=document.createElement('dialog')
 dialog.setAttribute('aria-label','Изменить план')
 const remodel=result?.remodel
 const {remove=[],add=[]}=Array.isArray(remodel?.items)?remodel:{}
 const walls=a.walls.filter(w=>!remove.includes(w.id)).concat(add.map(w=>({...w,load_bearing:false})))
 const frame=document.createElement('iframe')
 frame.title='Изменить план'
 frame.src='/studio/#builder'
 frame.style.cssText='width:100%;height:100%;border:0;display:block'
 const cancel=document.createElement('button')
 cancel.textContent='Отмена'
 cancel.onclick=()=>dialog.close()
 dialog.style.cssText='width:100%;height:100dvh;padding:0;display:grid;grid-template-rows:auto minmax(0,1fr)'
 cancel.style.cssText='justify-self:end;margin:6px 12px'
 dialog.replaceChildren(cancel,frame)
 function receive({origin,source,data}){
  if(origin!==location.origin || source!==frame.contentWindow || !dialog.open)return
  if(data?.type==='redraw:ready'){
   frame.contentWindow.postMessage({type:'redraw:init',name:a.name,outline:a.outline,entry:a.entry,windows:a.windows,walls},location.origin)
  }
  if(data?.type==='redraw:cancel'||data?.type==='metrazh:close')dialog.close()
  if(data?.type!=='redraw:done')return
  const {name,outline,entry,windows,walls:edited}=data.apt
  const apartment={...a,name,outline,entry,windows,walls:edited}
  const batch={version:1,unit:'cm',grid:10,apartments:[apartment]}
  dialog.close()
  onFile(new File([JSON.stringify(batch)],'batch.json',{type:'application/json'}))
 }
 window.addEventListener('message',receive)
 dialog.onclose=()=>{
  window.removeEventListener('message',receive)
  dialog.remove()
 }
 document.body.append(dialog)
 dialog.showModal()
}
