function detail(d){
 if(Array.isArray(d))return d.slice(0,3).map(e=>`${e.loc.slice(1).join('.')}: ${e.msg}`).join('; ')
 return d?.message||d||'Нет ответа от сервера'
}
async function post(path,data,signal){
 const response=await fetch('/api/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),signal:AbortSignal.any([signal,AbortSignal.timeout(60000)])})
  if(!response.ok){const body=await response.json().catch(()=>({}));throw Object.assign(Error(`HTTP ${response.status} · ${detail(body.detail)}`),{code:body.detail?.code})}
 return response
}
export async function solve(a,signal,event,endpoint='solve'){
 if(endpoint==='interpret'&&a.image){
  try{return await stream(a,signal,event,endpoint)}catch(error){
   if(signal.aborted||error.code==='too_large')throw error
   const {drawingDraft}=await import('./drawing-draft.js')
   const apartment=await drawingDraft(a.image)
   if(!apartment||signal.aborted)throw error
   event({type:'apartment',apartment})
   const data=await stream(apartment,signal,event,'custom')
   return {...data,apartment,warnings:['Черновик построен по линиям изображения. Размеры и двери приблизительные. Проверьте стены и добавьте окна и мебель через «Изменить план».']}
  }
 }
 return stream(a,signal,event,endpoint)
}
async function stream(a,signal,event,endpoint){
 const custom=endpoint==='custom'
 const res=await post(custom?'solve/stream?flexible=true':endpoint+'/stream',a,signal)
 let buffer=''
 for await(const part of res.body.pipeThrough(new TextDecoderStream())){
  const lines=(buffer+part).split('\n');buffer=lines.pop()
  for(const line of lines){
   if(!line.trim())continue
   const msg=JSON.parse(line)
    if(msg.type==='error')throw Object.assign(Error(detail(msg.detail)),{code:msg.detail?.code})
   if(msg.type==='done'){
    if(!msg.data?.result?.id||msg.data.result.id!==(custom||endpoint==='solve'?a.id:msg.data.apartment?.id)||!msg.data.reports||!msg.data.result.base||!msg.data.result.remodel)throw Error('Неполный ответ сервера')
    return msg.data
   }
   event(msg)
  }
 }
 throw Error('Расчёт прерван до получения результата')
}
export async function validate(apartment,variant,plan,signal){
 return (await post('validate?flexible=true',{apartment,variant,plan},signal)).json()
}
