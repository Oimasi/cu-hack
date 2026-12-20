import {rooms} from './zones.js'

const flat={outline:[[0,0],[600,0],[600,400],[300,400],[300,600],[0,600]],
 walls:[{id:'w',line:[300,0,300,400],door:[300,50,300,140]}]}
function check(change,expected){
 const areas=rooms(flat,change).map(z=>z.area/10000).sort((a,b)=>a-b)
 if(String(areas)!==String(expected))throw Error(`Expected ${expected}, got ${areas}`)
}
check(undefined,[12,18])
check({remove:['w']},[30])
check({remove:['w'],add:[{line:[0,200,600,200],door:[120,200,210,200]}]},[12,18])
check({add:[{line:[0,200,300,200],door:[120,200,210,200]}]},[6,12,12])
