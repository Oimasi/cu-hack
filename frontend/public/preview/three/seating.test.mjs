import assert from 'node:assert/strict'
import {Group,Vector3} from './three.min.js'
import {chair as buildChair,seatAt} from './furniture.js'
import {navigation} from './walk.js'

for(const angle of [0,90,180,270]){
  const table=new Group(),chair=new Group()
  table.add(chair)
  table.position.set(301,0,-299)
  table.rotation.y=angle*Math.PI/180
  table.scale.set(.93,1,.87)
  const dx=-Math.round(Math.sin(table.rotation.y)),dy=Math.round(Math.cos(table.rotation.y))
  const x=300+60*dx,y=300+60*dy
  const block=seatAt(chair,{x:table.position.x,z:table.position.z,angle,sx:.93,sz:.87},
    {x:x-24,y:y-24,angle:(angle+180)%360,size:[48,48]})
  const center=chair.localToWorld(new Vector3())
  assert.ok(center.distanceTo(new Vector3(x,0,-y))<1e-6)
  for(const office of [true,false]){
    function part(parent,material,x,y,z){
      const node=new Group()
      node.position.set(x,y,z);parent.add(node)
      return node
    }
    chair.clear()
    buildChair(chair,48,48,office,{box:part,mesh:part,round:part,cushion:part})
    const backs=chair.children.filter(node=>node.position.y>65)
    assert.ok(backs.length)
    for(const node of backs){
      const back=node.getWorldPosition(new Vector3())
      assert.ok((back.x-x)*dx-(back.z+y)*dy>12)
    }
  }
  const {move}=navigation([[0,0],[600,0],[600,600],[0,600]],[block])
  const p={x:x+100*dx,y:y+100*dy}
  move(p,-170*dx,-170*dy)
  assert.ok((p.x-x)*dx+(p.y-y)*dy>=41)
}
