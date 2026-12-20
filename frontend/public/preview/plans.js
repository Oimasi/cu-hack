const $=s=>document.querySelector(s), ink='#283331', wood='#d8b792', linen='#fffaf1'
const rect=(x,y,w,h,c,r=2)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${c}"/>`
const line=(d,c=ink,w=2,extra='')=>`<path d="${d}" stroke="${c}" stroke-width="${w}" fill="none" ${extra}/>`
const repeat=(n,f)=>Array.from({length:n},(_,i)=>f(i)).join('')
function item(a,{id,x,y,angle}){
 const {size:[w,h],name}=a.furniture.find(f=>f.id===id)
 let s=rect(2,2,w-4,h-4,wood,4)
 switch(id[0]){
 case 'S':case 'B':{
 const n=w>100?2:1
 s=rect(2,2,w-4,h-4,'#a59888',7)+rect(6,10,w-12,h-16,linen,7)+repeat(n,i=>`<g transform="translate(${13+i*(w-20)/n} 19) rotate(${i?3:-3})">${rect(0,0,(w-20)/n-6,32,linen,7)}</g>`)+rect(4,61,w-8,134,'#acbfb4',6)+rect(4,58,w-8,21,'#d7e2db',5)+rect(4,146,w-8,41,'#758e82')+repeat(7,i=>line(`M6 ${149+i*5}h${w-12}`,'#c7d5ca',1));break}
 case 'A':case 'C':{
 const n=w>100?3:1
 s=rect(2,2,w-4,h-4,'#bd795c',14)+repeat(n,i=>rect(13+i*(w-26)/n,13,(w-26)/n,h-17,'#e1a98a',7)+rect(13+i*(w-26)/n,4,(w-26)/n,18,'#cf906e',6))+[3,w-14].map(u=>rect(u,10,11,h-15,'#e2af90',5)).join('');break}
 case 'D':case 'L':s+=rect(w/2-22,13,44,28,'#586260')+rect(w/2-24,39,48,6,'#e9ece9')+rect(12,18,19,25,linen)+line('M16 24h11m-11 5h8','#aeaba1',1)+`<circle cx="${w-19}" cy="25" r="10" fill="#698777"/>`+repeat(6,i=>`<ellipse cx="${w-19}" cy="19" rx="3" ry="7" transform="rotate(${60*i} ${w-19} 25)" stroke="none" fill="#aac19a"/>`);break
 case 'T':s=rect(2,2,w-4,h-4,wood,18)+repeat(4,i=>`<circle cx="${i%2?108:32}" cy="${i<2?21:59}" r="14" fill="ivory"/><circle cx="${i%2?108:32}" cy="${i<2?21:59}" r="10" fill="none"/>`);break
 case 'P':s=rect(2,2,w-4,h-4,ink)+repeat(24,i=>rect(9+i*5.5,38,5.5,25,linen,0)+(i%7===2||i%7===6?'':rect(13+i*5.5,38,3,14,ink)));break
 default:s+=repeat(3,i=>rect(4+i*(w-8)/3,4,(w-8)/3,h-8,'#e2c7a5')+line(`M${6+i*(w-8)/3} 6l${(w-8)/3-4} ${h-12}m0 -${h-12}l-${(w-8)/3-4} ${h-12}`,'#ad8e6e',1.2))
 }
 return `<g class="item" transform="translate(${x+(angle===90?h:0)} ${y}) rotate(${angle})" stroke="#625e54" stroke-width="1.6"><title>${name} · ${w} × ${h} см</title>${s}</g>`
}
function segment([x,y,X,Y],draw){return `<g transform="translate(${x} ${y}) rotate(${x===X?90:0})">${draw(X-x+Y-y)}</g>`}
function door(d,side=1,color=ink){return segment(d,n=>`<g transform="scale(1 ${side})">${line(`M0 0V${n}`,color,4)+line(`M0 ${n}A${n} ${n} 0 0 0 ${n} 0`,color,1.8)}</g>`)}
function wall({line:l,door:d,load_bearing},mode=''){
 const c=mode==='add'?'var(--green)':mode==='del'?'var(--red)':ink
 return line(`M${l[0]} ${l[1]}L${d[0]} ${d[1]}M${d[2]} ${d[3]}L${l[2]} ${l[3]}`,c,load_bearing?17:mode?11:8,mode==='del'?'class="diff" stroke-dasharray="15 8"':mode?'class="new"':'')+(mode==='del'?'':door(d,1,ink))
}
function plan(a,r,after,mini=false){
 const W=Math.max(...a.outline.map(p=>p[0])),H=Math.max(...a.outline.map(p=>p[1])),[ex,ey,X]=a.entry
 const {items=[],reason}=after?r.remodel:r.base,{remove,add}=r.remodel
 const size=Math.max(W,H)/35, pad=mini?24:Math.ceil(56+size*1.35)
 const dim=n=>line(`M0 10V54M${n} 10V54M-8 42H${n+8}M-6 36l12 12M${n-6} 36l12 12`,'#63736e',1.4)+`<text x="${n/2}" y="-50" transform="scale(1 -1)" font-family="Consolas,monospace" font-size="${size}" text-anchor="middle" fill="#40524c">${n}</text>`
 const defs=`<defs><pattern id="oak${after}" width="220" height="40" patternUnits="userSpaceOnUse"><rect width="220" height="40" fill="#f2e7d6"/><path d="M0 20H220V40H0V20M90 0V20" fill="#ebdecc" stroke="#dacbb5" stroke-width=".8"/></pattern></defs>`
 const svg=`<svg viewBox="${-pad} ${-pad} ${W+2*pad} ${H+2*pad}">${mini?'':defs}<g transform="translate(0 ${H}) scale(1 -1)">
 <polygon points="${a.outline.join(' ')}" fill="${mini?'#e7eae5':`url(#oak${after})`}" stroke="${ink}" stroke-width="${mini?32:19}"/>
 ${mini?'':`<g class="furn" style="filter:drop-shadow(3px -4px 3px #52331738)">${items.map(i=>item(a,i)).join('')}</g>`}
 ${a.walls.map(w=>wall(w,after&&remove.includes(w.id)?'del':'')).join('')}${after?add.map(w=>wall(w,'add')).join(''):''}
 ${a.windows.map(d=>segment(d,n=>rect(0,-11,n,22,'#f9f9f6',0)+line(`M0 -6H${n}M0 6H${n}M${n/2} -6v12`,'#517982',3)+line(`M0 0H${n}`,'#a4ced3',7))).join('')}
 ${segment(a.entry,n=>rect(0,-11,n,22,'#f9f9f6',0))}${door(a.entry,ex===X?(ex?1:-1):(ey?-1:1))}
 ${mini?'':`<g class="dim"><g transform="translate(0 ${H})">${dim(W)}</g><g transform="rotate(90)">${dim(H)}</g></g>`}</g></svg>`
 if(mini)return svg
 const edits=[remove.length?`<em>Демонтаж: ${remove.length}</em>`:'',add.length?`<b>Новых перегородок: ${add.length}</b>`:''].filter(Boolean).join('　·　')
 return `<article><h2>${after?'Перепланировка':'Без перепланировки'}<span>${reason?'Нет решения':`Мебель: ${items.length} из ${a.furniture.length}`}</span></h2><figure>${svg}</figure><p>${reason?`<em>${reason} — рабочий стол 320 × 80 см</em>`:after?edits:'Исходные стены сохранены'}</p></article>`
}
async function load(path){const res=await fetch(path,{signal:AbortSignal.timeout(6000)});if(!res.ok)throw Error(path);return res.json()}
try{
 const [{apartments},{results}]=await Promise.all([load('../docs/Metrazh_Start_Data/batch.json'),load('../results.json')])
 const nav=$('nav');let current=1
 function show(i){
 const a=apartments[i],r=results.find(v=>v.id===a.id)
 const area=Math.abs(a.outline.reduce((sum,[x,y],j)=>{const [u,v]=a.outline[(j+1)%a.outline.length];return sum+x*v-y*u},0))/20000
 $('h1').textContent=a.name;$('#area').textContent=`${a.id} · ${area.toLocaleString('ru-RU')} м²`
 $('main').style.cssText=i<current?'--shift:-10px;--duration:230ms':''
 $('main').innerHTML=plan(a,r,false)+plan(a,r,true)
 nav.children[current].removeAttribute('aria-current');current=i;nav.children[i].setAttribute('aria-current','true')
 if(nav.scrollWidth>nav.clientWidth)nav.scrollLeft=nav.children[i].offsetLeft-nav.clientWidth/2+nav.children[i].offsetWidth/2
 }
 apartments.forEach((a,i)=>{const el=document.createElement('button');el.title=a.name;el.innerHTML=plan(a,results.find(v=>v.id===a.id),false,true)+`<span><small>${a.id}</small>${a.name}</span>`;el.onclick=()=>show(i);nav.append(el)})
 document.onkeydown=e=>{if(['ArrowRight','ArrowLeft'].includes(e.key))show((current+(e.key==='ArrowRight'?1:-1)+apartments.length)%apartments.length)}
 document.querySelectorAll('input').forEach(el=>el.onchange=()=>document.body.classList.toggle('no'+el.value,!el.checked))
 show(current)
}catch(error){console.error(error);$('main').textContent='Не удалось открыть планы. Проверьте batch.json и results.json и обновите страницу.'}
