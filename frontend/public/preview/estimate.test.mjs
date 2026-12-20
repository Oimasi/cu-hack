import {measure,price,changes,months,balance,labor,purchases} from './estimate.js'
import {rates} from './rates.js'

function equal(actual,expected){
 if(JSON.stringify(actual)!==JSON.stringify(expected))throw Error(`${JSON.stringify(actual)} != ${JSON.stringify(expected)}`)
}
const wall=(x,y=100)=>({id:`W${x}`,line:[x,0,x,450],door:[x,y,x,y+90]})
const move=measure([wall(100)],{remove:['W100'],add:[wall(200)]})
equal(move,{lengths:[360,360],shifts:[['W100',100]]})
equal(price(move.lengths,['1000','2000']),10800)
equal(price(move.lengths,['','2000']),null)
equal(price([0,360],['','100.25']),360.9)
equal(labor([0,670],{}),Math.round(1809*rates.add)/100)
equal(labor([0,670],{addArea:'1000',height:'2.7'}),18090)
equal(labor([100,670],{remove:'500',addArea:'1000',height:'3'}),20600)
equal(labor([0,670],{add:'500',height:'3'}),3350)
equal(labor([0,670],{height:''}),null)
equal(purchases([{id:'A'},{id:'A'},{id:'B'},{id:'C'}],{A:{product:{price:1500}},B:{product:{price:null}}}),{sum:1500,missing:1})
equal(measure([wall(100)],{remove:['W100'],add:[wall(100,140)]}),{lengths:[40,40],shifts:[]})
equal(measure([wall(100)],{remove:['W100'],add:[wall(200),wall(300)]}).shifts,[])
const work={a:{furniture:[{id:'D',name:'Стол'},{id:'K',name:'Кресло'}],wishes:[{id:'x'},{id:'y'}]},
 result:{base:{items:[{id:'D'}]},remodel:{items:[{id:'K'}]}},
 reports:{base:{valid:true,wishes:[{id:'x',met:true},{id:'y',met:false}]},remodel:{valid:true,wishes:[{id:'y',met:true},{id:'x',met:false}]}}}
equal(changes(work),{gained:['y'],lost:['x'],added:['K'],removed:['D']})
work.result.base={reason:'Нет решения'}
equal(changes(work),null)
equal(months(10800,'1200','3000'),4)
equal(months(10800,'1201','3000'),5)
equal(months(null,'0','3000'),null)
equal(months(10800,'','3000'),null)
equal(months(10800,'0','0'),null)
equal(balance(10800,'10000'),-800)
equal(balance(10800,'11000'),200)
equal(balance(10800,''),null)
