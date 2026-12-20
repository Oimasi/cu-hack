import {inventory} from './estimate.js'
import {shoppingList} from './buy-all.js'
import catalog from './products.json' with {type:'json'}

const furniture=['a','b','c','d','e'].map(id=>({id,name:'Рабочий стол',size:[120,60]}))
furniture[3].size=[300,100]
furniture[4].name='Удалённый стол'
const product={...catalog[1],price:12345}
const work={a:{furniture},appearances:{c:{product}},result:{base:{items:furniture},remodel:{items:[...furniture.slice(0,4),furniture[0]]}}}
const rows=inventory(work)
const text=shoppingList(rows,catalog)
if(!text.includes(product.url)||!text.includes('12345 ₽')||!text.includes('аналог')||!text.includes(catalog[0].url)||!text.includes('2 шт.')||text.includes('Удалённый')||!decodeURIComponent(text).includes('Рабочий стол 300×100 см')||text.split('https://').length!==4)throw Error(text)
rows[0].owned=true
rows[1].price=555
if(shoppingList(rows,catalog).includes(catalog[0].url)||!shoppingList(rows,catalog).includes('555 ₽'))throw Error('Правки сметы')
if(shoppingList([rows[2]],catalog).includes('₽'))throw Error('Цена без товара')
