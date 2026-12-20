import {seats} from './seat-layout.js'

const ink='#283331', linen='#fffaf1'
export const isLamp=name=>/светильник|ламп[аыуеой]|торшер|ночник|lamp/i.test(name)
export function meetingKind(name){
 const meeting=/конферен|переговор|совещан|митинг|conference|meeting/i.test(name)
 if(/кресл|стул|стуль|chair/i.test(name))return meeting||/офис|компьютер|рабоч|office/i.test(name)?'officeChair':null
 if(meeting&&/стол|table/i.test(name))return 'conference'
}
export const esc=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const rect=(x,y,w,h,c,r=2)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${c}"/>`
const line=(d,c=ink,w=2,extra='')=>`<path d="${d}" stroke="${c}" stroke-width="${w}" fill="none" ${extra}/>`
const repeat=(n,f)=>Array.from({length:n},(_,i)=>f(i)).join('')
function chair({x,y,angle,size:[s]}){
 const desk=s===48
 return `<g class="seat" transform="translate(${x+s/2} ${y+s/2}) rotate(${angle}) translate(${-s/2} ${-s/2})">`+
  rect(3,3,s-6,s-4,desk?'#939b9e':'#9ab5a5',9)+rect(1,1,s-2,8,desk?'#505b60':'#876947',4)+
  (desk?repeat(2,i=>rect(1+i*(s-6),14,5,22,'#434b50',2)):'')+'</g>'
}
function item(a,{id,x,y,angle=0},index,bad,chosen,after,finish,chairs){
 const {size:[w,h],name}=a.furniture.find(f=>f.id===id)
 const kind=meetingKind(name)||[[/банкетк/i,'booth'],[/барный стул/i,'barSeat'],[/барная стойка|стойка (выдачи|хостес)/i,'counter'],[/односпал/i,'S'],[/кроват/i,'B'],[/кресл/i,'A'],[/стул|стуль/i,'officeChair'],[/диван/i,'C'],[/обед|кухонный стол/i,'T'],[/стол|парт[аы]/i,'D'],[/пианино|фортепиано/i,'P'],[/стеллаж|полк/i,'R'],[/комод|тумб/i,'K']].find(([re])=>re.test(name))?.[1]
 const [bw,bh]=({S:[90,200],B:[160,200],A:[80,80],C:[200,90],T:[140,80],D:[Math.max(120,w),60],P:[150,70],R:[90,40],K:[100,50]})[kind]||[Math.max(30,w),Math.max(30,h)]
 function draw(w,h){
 const tint=finish?.hex,wood=tint||'#d8b792'
 if(isLamp(name)){
  const radius=Math.min(18,w/2,h/2)
  return `<g transform="translate(${w/2} ${h/2}) scale(${radius/18})" stroke="#97652e">
   <circle r="28" fill="#ffce5b36" stroke="none"/>
   <circle r="18" fill="${tint||'#ffda8b'}"/>
   ${repeat(16,i=>line('M0 12V17','#fff5d5',1.2,`transform="rotate(${i*22.5})"`))}
   <circle r="12" fill="#fff1bb"/><circle r="6" fill="#fffefa" stroke="#e7af45"/>
  </g>`
 }
 let s=rect(2,2,w-4,h-4,wood,4)
 switch(kind){
 case 'booth':
  return rect(1,1,w-2,h-2,tint||'#23594e',6)+repeat(2,i=>rect(3+i*(w-6)/2,14,(w-6)/2,h-16,tint?'#ffffff33':'#82a99c',6))+rect(1,1,w-2,12,tint||'#23594e',5)
 case 'barSeat':
  return rect(4,4,w-8,h-6,tint||'#65988b',10)+rect(2,1,w-4,9,wood,4)
 case 'counter':
  return rect(1,1,w-2,h-2,tint||'#eee6d6',4)+rect(2,h-8,w-4,6,wood,2)+rect(w*.1,h*.2,w*.25,h*.42,'#526065',3)
 case 'conference':{
 const length=Math.min(56,Math.max(w,h)*.3),depth=Math.min(12,Math.min(w,h)*.2)
 return rect(1,1,w-2,h-2,finish?.hex||'#fffefa',Math.min(w,h)*.22)+
 `<g transform="translate(${w/2} ${h/2}) rotate(${h>w?90:0})">${rect(-length/2,-depth/2,length,depth,'#586064',3)+line(`M${-length*.4} 0h${length*.8}`,'#c7cdce')}</g>`}
 case 'officeChair':{
 const seat=finish?.hex||'#939b9e'
 return rect(w*.09,h*.08,w*.82,h*.9,seat,w*.18)+rect(w*.05,1,w*.9,h*.19,seat,h*.09)+repeat(2,i=>rect(i*w*.9,h*.29,w*.1,h*.49,'#434b50',3))}
 case 'S':case 'B':{
 const n=w>100?2:1
 s=rect(2,2,w-4,h-4,tint||'#a59888',7)+rect(6,10,w-12,h-16,linen,7)+repeat(n,i=>`<g transform="translate(${13+i*(w-20)/n} 19) rotate(${i?3:-3})">${rect(0,0,(w-20)/n-6,32,linen,7)}</g>`)+rect(4,61,w-8,134,tint||'#acbfb4',6)+rect(4,58,w-8,21,tint?'#ffffff55':'#d7e2db',5)+rect(4,146,w-8,41,tint?'#00000033':'#758e82')+repeat(7,i=>line(`M6 ${149+i*5}h${w-12}`,'#c7d5ca',1));break}
 case 'R':s+=rect(6,5,78,30,'#95795e')+repeat(10,i=>rect(8+7.5*i,7+i%4,7,24-i%4,['#e7d8b8','#967460','#859e92','#ce987a'][i%4],1));break
 case 'K':s+=rect(6,5,88,40,tint||'#edcda2')+line('M16 40h24m20 0h24','#736047',3)+`<circle cx="23" cy="21" r="11" fill="ivory"/><circle cx="23" cy="21" r="4" fill="#dbb580"/>`;break
 case 'A':case 'C':{
 const n=w>100?3:1
 s=rect(2,2,w-4,h-4,tint||'#bd795c',14)+repeat(n,i=>rect(13+i*(w-26)/n,13,(w-26)/n,h-17,tint?'#ffffff26':'#e1a98a',7)+rect(13+i*(w-26)/n,4,(w-26)/n,18,tint?'#0000001c':'#cf906e',6))+[3,w-14].map(u=>rect(u,10,11,h-15,tint?'#ffffff33':'#e2af90',5)).join('')+`<g transform="rotate(-14 32 33)">${rect(18,19,29,28,linen,5)+line('M22 22l21 21M43 22L22 43','#d4c2aa',1)}</g>`;break}
 case 'D':case 'L':s+=rect(w/2-22,13,44,28,'#586260')+rect(w/2-24,39,48,6,'#e9ece9')+rect(12,18,19,25,linen)+line('M16 24h11m-11 5h8','#aeaba1',1)+`<circle cx="${w-19}" cy="25" r="10" fill="#698777"/>`+repeat(6,i=>`<ellipse cx="${w-19}" cy="19" rx="3" ry="7" transform="rotate(${60*i} ${w-19} 25)" stroke="none" fill="#aac19a"/>`);break
 case 'T':s=rect(2,2,w-4,h-4,wood,18)+repeat(4,i=>`<circle cx="${i%2?108:32}" cy="${i<2?21:59}" r="14" fill="ivory"/><circle cx="${i%2?108:32}" cy="${i<2?21:59}" r="10" fill="none"/>`);break
 case 'P':s=rect(2,2,w-4,h-4,tint||ink)+repeat(24,i=>rect(9+i*5.5,38,5.5,25,linen,0)+(i%7===2||i%7===6?'':rect(13+i*5.5,38,3,14,ink)));break
 default:s+=repeat(3,i=>rect(4+i*(w-8)/3,4,(w-8)/3,h-8,tint||'#e2c7a5')+line(`M${6+i*(w-8)/3} 6l${(w-8)/3-4} ${h-12}m0 -${h-12}l-${(w-8)/3-4} ${h-12}`,'#ad8e6e',1.2))
 }
 return s+`<rect x="3" y="3" width="${w-6}" height="${h-6}" fill="url(#light${after})" stroke="none" rx="6"/>`}
 const dx=x+(angle===90?h:angle===180?w:0),dy=y+(angle===180?h:angle===270?w:0)
 // Keep seats inside the draggable group, undoing its initial pose only.
 const children=chairs.filter(c=>c.id===id).map(chair).join('')
 const content=draw(bw,bh)
 const title=esc(`${kind==='conference'?name:finish?.product?.name||name} · ${w} × ${h} см · ${id}`)
 return `<g class="item ${bad?'bad':''} ${chosen?'chosen':''}" data-i="${index}" tabindex="0" role="button" aria-label="${title}" transform="translate(${dx} ${dy}) rotate(${angle})" stroke="#625e54" stroke-width="1.6"><title>${title}</title>${children?`<g transform="rotate(${-angle}) translate(${-dx} ${-dy})">${children}</g>`:''}<g transform="scale(${w/bw} ${h/bh})">${content}</g><rect class="hit" width="${w}" height="${h}" fill="transparent" stroke="none"/></g>`
}
function segment([x,y,X,Y],draw){return `<g transform="translate(${x} ${y}) rotate(${x===X?90:0})">${draw(X-x+Y-y)}</g>`}
function door(d,side=1,color=ink){return segment(d,n=>`<g transform="scale(1 ${side})">${line(`M0 0V${n}`,color,4)+line(`M0 ${n}A${n} ${n} 0 0 0 ${n} 0`,color,1.8)}</g>`)}
function wall({line:l,door:d,load_bearing},mode=''){
 const c=mode==='add'?'var(--green)':mode==='del'?'var(--red)':'var(--wall,#283331)'
 return line(`M${l[0]} ${l[1]}L${d[0]} ${d[1]}M${d[2]} ${d[3]}L${l[2]} ${l[3]}`,c,load_bearing?17:mode?11:8,mode==='del'?'class="diff" stroke-dasharray="15 8"':mode?'class="new"':'')+(mode==='del'?'':door(d,1,ink))
}
export const metres=cm=>(cm/100).toFixed(2).replace('.',',')+' м'

export function plan(a,r,after,mini=false,bad=[],chosen=-1,appearances){
 const W=Math.max(...a.outline.map(p=>p[0])),H=Math.max(...a.outline.map(p=>p[1])),[ex,ey,X]=a.entry
 const {items=[]}=(after?r.remodel:r.base)||{},{remove=[],add=[]}=r.remodel||{}
 const chairs=mini?[]:seats(a,{items,remove:after?remove:[],add:after?add:[]})
 const size=Math.max(W,H)/35, pad=mini?24:Math.ceil(56+size*1.35)
 const dim=n=>line(`M0 10V54M${n} 10V54M-8 42H${n+8}M-6 36l12 12M${n-6} 36l12 12`,'#63736e',1.4)+`<text x="${n/2}" y="-50" transform="scale(1 -1)" font-family="Consolas,monospace" font-size="${size}" text-anchor="middle" fill="#40524c">${metres(n)}</text>`
 const defs=`<defs><pattern id="oak${after}" width="220" height="40" patternUnits="userSpaceOnUse"><rect width="220" height="40" fill="#f2e7d6"/><path d="M0 20H220V40H0V20M90 0V20" fill="#ebdecc" stroke="#dacbb5" stroke-width=".8"/>${repeat(16,i=>line(`M0 ${i*2.5}q40 ${i%5-2} 100 0t120 0`,'#b8996f33',.55))}</pattern></defs>`
 const light=`<defs><linearGradient id="light${after}" x2="25%" y2="100%"><stop stop-color="#71411a" stop-opacity=".19"/><stop offset=".35" stop-color="#fff" stop-opacity=".02"/><stop offset="1" stop-color="#fff" stop-opacity=".24"/></linearGradient></defs>`
 const svg=`<svg viewBox="${-pad} ${-pad} ${W+2*pad} ${H+2*pad}">${mini?'':defs+light}<g transform="translate(0 ${H}) scale(1 -1)">
 <polygon pathLength="1" points="${a.outline.join(' ')}" fill="${mini?'#e7eae5':`url(#oak${after})`}" stroke="var(--wall,#283331)" stroke-width="${mini?32:19}"/>
 ${mini?'':`<g class="furn">${items.map((it,i)=>item(a,it,i,bad.includes(it.id),chosen===i,after,appearances?.[it.id],chairs)).join('')}</g>`}
 <g class="structure">${a.walls.map(w=>wall(w,after&&remove.includes(w.id)?'del':'')).join('')}${after?add.map(w=>wall(w,'add')).join(''):''}
 ${a.windows.map(d=>segment(d,n=>rect(0,-11,n,22,'#f9f9f6',0)+line(`M0 -6H${n}M0 6H${n}M${n/2} -6v12`,'#517982',3)+line(`M0 0H${n}`,'#a4ced3',7))).join('')}
 ${segment(a.entry,n=>rect(0,-11,n,22,'#f9f9f6',0))}${door(a.entry,ex===X?(ex?1:-1):(ey?-1:1))}
 </g>${mini?'':`<g class="dim"><g transform="translate(0 ${H})">${dim(W)}</g><g transform="rotate(90)">${dim(H)}</g></g>`}</g></svg>`
 return svg
}
