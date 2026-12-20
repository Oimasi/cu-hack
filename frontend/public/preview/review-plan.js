import {plan} from './plans.js'

export function reviewPlan(fig,summary,a,after){
 fig.hidden=false
 fig.classList.remove('loading')
 fig.innerHTML=plan(a,{},after)
 const number=summary.textContent.match(/про[её]м\s*№?\s*(\d+)/i)?.[1]
 const door=a.walls[Number(number)-1]?.door
 if(door){
  const [x,y,u,v]=door
  fig.querySelector('.structure').insertAdjacentHTML('beforeend',
   `<g stroke="#b6321c" stroke-width="9"><title>Проём ${number}</title>
    <path d="M${x} ${y}L${u} ${v}" stroke-linecap="round"/>
    <circle cx="${(x+u)/2}" cy="${(y+v)/2}" r="${Math.hypot(u-x,v-y)/2+16}" fill="#ff542322"/></g>`)
 }
 summary.classList.remove('warning')
 const reason=document.createElement('div')
 reason.className='warning'
 reason.textContent=summary.textContent
 const button=document.createElement('button')
 button.textContent='Исправить план'
 button.style.cssText='margin-top:8px;background:var(--pine);color:white;min-height:44px'
 button.onclick=()=>document.querySelector('#redraw').click()
 summary.replaceChildren('Исходный план · Расстановка не найдена',reason,button)
}
