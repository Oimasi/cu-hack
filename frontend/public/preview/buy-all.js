const kinds=[[/диван/i,'sofa'],[/кроват/i,'bed'],[/шкаф/i,'wardrobe'],[/кресл/i,'chair'],[/стеллаж/i,'shelf'],[/обед|кухонный стол/i,'table'],[/письмен|компьютер|рабоч|офис/i,'desk']]
const clean=s=>String(s).replace(/\s+/g,' ').trim()
const dimensions=size=>size?.length?size.join('×')+' см':'размер не указан'
function link(product){
 try{
  const url=new URL(product?.url)
  if(url.protocol==='https:'&&!url.username&&!url.password)return url.href
 }catch{}
}

function nearest({name,size},catalog){
 const kind=kinds.find(([pattern,k])=>pattern.test(name)&&(k!=='desk'||/стол/i.test(name)))?.[1]
 if(!kind||size?.length!==2)return
 let best,score=Infinity
 for(const p of catalog){
  if(p?.kind!==kind||!p.name||!link(p)||!Array.isArray(p.size)||p.size.length!==2)continue
  const gaps=p.size.map((n,i)=>Math.abs(n-size[i]))
  if(gaps.some((gap,i)=>gap>Math.min(20,size[i]*0.15)))continue
  const distance=gaps[0]+gaps[1]
  if(distance<score){score=distance;best=p}
 }
 return best
}

export function shoppingList(rows,catalog){
 const lines=['Список покупок · план «После»']
 if(!catalog)lines.push('Каталог недоступен. Вместо аналогов приведены ссылки на поиск.')
 for(const row of rows){
  if(row.owned||!row.remodel)continue
  const name=clean(row.name),size=dimensions(row.size)
  const selected=link(row.product),p=selected?row.product:nearest(row,catalog??[])
  lines.push('',`${name} · ${size} · ${row.remodel} шт.`)
  if(!p){
   lines.push('Подходящий аналог не найден. Поиск:',`https://market.yandex.ru/search?text=${encodeURIComponent(name+' '+size)}`)
   continue
  }
  lines.push(`${selected?'Выбранный товар':'Близкий аналог'}: ${clean(p.name||name)} · ${dimensions(p.size??row.size)}`)
  if(row.price>0&&row.price!==row.initial)lines.push(`Цена из сметы: ${row.price} ₽/шт.`)
  else if(Number.isFinite(p.price)&&p.price>0)lines.push(`${p.price} ₽/шт.`)
  lines.push(link(p))
 }
 return lines.join('\r\n')+'\r\n'
}

export async function downloadList(rows){
 let catalog
 try{
  const response=await fetch(new URL('./products.json',import.meta.url),{signal:AbortSignal.timeout(8000)})
  if(response.ok){
   const data=await response.json()
   if(Array.isArray(data))catalog=data
  }
 }catch{/* Поиск доступен и без каталога. */}
 const a=document.createElement('a')
 a.download='Покупки — После.txt'
 a.href=URL.createObjectURL(new Blob(['\uFEFF',shoppingList(rows,catalog)],{type:'text/plain;charset=utf-8'}))
 a.click()
 setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
