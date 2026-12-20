import {seats} from './seat-layout.js'
import {plan} from './plans.js'

const a={outline:[[0,0],[600,0],[600,600],[0,600]],walls:[],entry:[0,0,90,0],windows:[],
 furniture:[{id:'D',name:'Письменный стол',size:[120,60]},{id:'T',name:'Обеденный стол',size:[140,80]},
 {id:'W',name:'Шкаф',size:[60,60]},{id:'C',name:'Банкетка',size:[140,60]}]}
a.furniture.push({...a.furniture[0],id:'D2'})
const desk={id:'D',x:200,y:200,angle:0},table={...desk,id:'T'}
function check(items,expected,change={}){
 const p={items,...change},before=JSON.stringify(p)
 const result=seats(a,p).map(({x,y,angle,size})=>[x,y,angle,...size])
 if(JSON.stringify(result)!==JSON.stringify(expected))throw Error(JSON.stringify(result))
 const svg=plan(a,{remodel:p},true)
 if(svg.split('class="seat"').length-1!==expected.length||JSON.stringify(p)!==before)throw Error('SVG / mutation')
}
for(const [angle,x,y] of [[0,236,266],[90,146,236],[180,236,146],[270,266,236]])
 check([{...desk,angle}],[[x,y,(angle+180)%360,48,48]])
check([table],[[213,283,180,44,44],[283,283,180,44,44],[213,153,0,44,44],[283,153,0,44,44]])
check([{...table,angle:90}],[[153,213,270,44,44],[153,283,270,44,44],[283,213,90,44,44],[283,283,90,44,44]])
check([table,{id:'C',x:0,y:300,angle:0}],[])
check([desk,{id:'W',x:230,y:310,angle:0}],[])
check([{...desk,y:500}],[])
check([desk],[],{add:[{line:[0,300,600,300],door:[0,300,90,300]}]})
check([desk],[],{add:[{line:[0,260,600,260],door:[210,260,300,260]}]})
check([desk,{...desk,id:'D2',y:320,angle:180}],[[236,266,180,48,48]])
a.furniture.push({id:'U',name:'Учебный стол на 3 места',size:[210,70]})
check([{...desk,id:'U'}],[[211,276,180,48,48],[281,276,180,48,48],[351,276,180,48,48]])
