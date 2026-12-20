import {snapshot,readSnapshot} from './collection.js'
import batch from '../docs/Metrazh_Start_Data/batch.json' with {type:'json'}
import results from '../results.json' with {type:'json'}

const ok=x=>{if(!x)throw Error('Неверный снимок')}
const original={a:batch.apartments[0],result:results.results[0]}
const work=structuredClone(original),item=work.result.remodel.items[0]
item.x+=10
work.a.furniture[0].name='Другой стол'
work.wallColor='#112233'
work.appearances={[item.id]:{hex:'#ccddee',product:{url:'javascript:secret'}}}
work.a.photo=work.history=work.expenses='secret'
const data=snapshot({original,work})
ok(!JSON.stringify(data).includes('secret'))
const copy=readSnapshot(JSON.parse(JSON.stringify(data)))
ok(copy.work.result.remodel.items[0].x===original.result.remodel.items[0].x+10)
ok(copy.work.a.furniture[0].name==='Другой стол'&&copy.original.a.furniture[0].name!=='Другой стол')
ok(copy.wallColor==='#112233'&&copy.appearances[item.id].hex==='#ccddee')
for(const change of [d=>d.version=0,d=>d.wallColor='url(x)',d=>d.work.a.outline[0][0]='<svg>',d=>d.original.a.furniture[0].id='__proto__',d=>d.work.result.remodel.items[0].id='unknown']){
 const broken=structuredClone(data);change(broken)
 let rejected=false
 try{readSnapshot(broken)}catch{rejected=true}
 ok(rejected)
}
