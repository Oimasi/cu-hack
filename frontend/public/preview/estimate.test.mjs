import {measure,price,changes,months,balance,labor,purchases,inventory,finishing} from './estimate.js'
import {restaurant} from './restaurant.js'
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
const items=restaurant.furniture.map(f=>({...f,name:f.name.replace(/^Банкетка$/,'Банкетка ресторанная')}))
const demo={a:{furniture:items},result:{base:{items:items.slice(1)},remodel:{items:[...items,items[0]]}}}
const rows=inventory(demo),all=purchases(rows,'remodel')
equal(rows.map(r=>r.remodel),[3,6,1,2,1,1])
equal([all.count,all.missing,all.sum>3726],[14,0,true])
equal(purchases(rows,'base').sum,all.sum-rows[0].price)
rows[1].owned=true
equal(purchases(rows,'remodel'),{sum:all.sum-6*rows[1].price,count:8,owned:6,missing:0})
demo.appearances={F1:{product:{price:1500}}}
equal(purchases(inventory(demo),'remodel').sum,all.sum-rows[0].price+1500)
const original={...demo,appearances:{},result:{base:demo.result.remodel}}
equal(purchases(inventory(demo,{},original),'base').sum,all.sum)
demo.result.remodel.items=[{id:'unknown'},{id:'unknown'}]
equal(purchases(inventory(demo),'remodel'),{sum:0,count:1,owned:0,missing:1})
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

equal(finishing([[0,0],[400,0],[400,300],[200,300],[200,200],[0,200]]),{area:10,rate:1800,sum:18000})
const apartment={a:{furniture:[{id:'D',name:'Письменный стол'}]},result:{remodel:{items:[{id:'D'}]}}}
equal(purchases(inventory(apartment),'remodel').sum,12900)
const product={name:'Стол партнёра',url:'https://example.org/desk',price:12200}
apartment.appearances={D:{product}}
const [desk]=inventory(apartment)
equal([desk.name,desk.product.url,desk.price],[product.name,product.url,12200])
equal(purchases(inventory(apartment,{[desk.key]:{owned:true}}),'remodel').sum,0)
