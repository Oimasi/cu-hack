// Only store JSON inputs, never solver responses, prompts or photos.
const key='metrazh.uploads.v3'
export const samePlan=(a,b)=>a.source===b.source&&a.input.id===b.input.id

export function addUploads(list,rows,inExamples){
 for(const row of rows){
  const i=list.findIndex(old=>samePlan(old,row))
  row.inExamples=inExamples||!!list[i]?.inExamples
  if(i<0)list.push(row)
  else list[i]=row
 }
}

export function saveUploads(list){
 localStorage.setItem(key,JSON.stringify(list.map(({input,source,fileCount,inExamples})=>({input,source,fileCount,inExamples}))))
}

function read(key){
 try{
  const rows=JSON.parse(localStorage.getItem(key))
  if(Array.isArray(rows))return rows.filter(r=>typeof r?.source==='string'&&r.source&&typeof r.input?.id==='string')
   .map(({input,source,fileCount,inExamples})=>({input,source,fileCount:Number.isInteger(fileCount)&&fileCount>0&&fileCount<=10?fileCount:undefined,inExamples:inExamples===true}))
 }catch{}
 return null
}

export function readUploads(){
 const saved=read(key)
 if(saved)return saved
 const list=read('metrazh.imports.v2.personal')||read('metrazh.imports.v1.personal')||[]
 addUploads(list,read('metrazh.imports.v1.examples')||[],true)
 return list
}
