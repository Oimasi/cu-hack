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
  let recognized
  try{
   recognized=await stream(a,signal,event,endpoint)
   if(recognized.result.base.items||recognized.result.remodel.items)return recognized
   throw Error(recognized.result.base.reason)
  }catch(error){
   if(signal.aborted||error.code==='too_large')throw error
   const {drawingDraft}=await import('./drawing-draft.js')
   const area=a.text?.match(/(\d{1,3}(?:[.,]\d+)?)\s*(?:м²|м2|кв\.?\s*м)/i)
   const apartment=await drawingDraft(a.image,{...recognized?.apartment,...area&&{area:Number(area[1].replace(',','.'))}})
   if(signal.aborted)throw error
   if(!apartment){if(recognized)return recognized;throw error}
   if(recognized){
    apartment.furniture=recognized.apartment.furniture.map(f=>({...f,required:false}))
    apartment.wishes=recognized.apartment.wishes
   }
   event({type:'apartment',apartment})
   const data=await stream(apartment,signal,event,'custom')
   if(!data.result.base.items&&recognized)return recognized
   return {...data,apartment,warnings:['Черновик построен по линиям изображения. Размеры и двери приблизительные. Проверьте стены, окна и мебель через «Изменить план».']}
  }
 }
 return stream(a,signal,event,endpoint)
}
async function stream(a,signal,event,endpoint){
 const custom=endpoint==='custom'
 const res=await post(custom?'solve/stream?flexible=true':endpoint+'/stream',a,signal)
 let buffer='',apartment,base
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
   if(msg.type==='apartment')apartment=msg.apartment
   if(msg.type==='variant'&&msg.variant==='base')base=msg
   // The final done packet repeats both plans and can stall on mobile connections.
   if(msg.type==='variant'&&msg.variant==='remodel'&&base?.report?.valid&&msg.report?.valid&&
      Array.isArray(base.plan?.items)&&Array.isArray(msg.plan?.items)&&apartment?.id&&
      ((endpoint==='interpret'&&Array.isArray(msg.warnings))||(endpoint==='solve'&&apartment.id===a.id))){
    const data={result:{id:apartment.id,base:base.plan,remodel:msg.plan},reports:{base:base.report,remodel:msg.report}}
    return endpoint==='interpret'?{...data,apartment,warnings:msg.warnings}:data
   }
   event(msg)
  }
 }
 throw Error('Расчёт прерван до получения результата')
}
export async function validate(apartment,variant,plan,signal){
 return (await post('validate?flexible=true',{apartment,variant,plan},signal)).json()
}
