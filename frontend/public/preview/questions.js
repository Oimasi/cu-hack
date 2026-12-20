const unsure='Не знаю, выбери сама'
const filled=value=>typeof value==='string'&&value.trim().length>0

async function requestQuestions(body,signal){
 const response=await fetch('/api/clarify',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal})
 if(!response.ok)throw Error()
 const {questions}=await response.json()
 if(!Array.isArray(questions)||questions.length>5||questions.some(q=>!filled(q?.id)||!filled(q.question)||
  !Array.isArray(q.options)||q.options.length!==3||!q.options.every(filled))||new Set(questions.map(q=>q.id)).size!==questions.length)throw Error()
 return questions.map(({id,question,options})=>({id,question,options,draft:'',choice:null}))
}

export function mountQuestions($,create){
 const work=$('.work'),dialog=$('dialog'),panel=document.createElement('div')
 panel.className='clarify';panel.hidden=true
 panel.innerHTML=`<div class="step"><button id="back">← Назад</button><span id="counter"></span></div>
  <div id="status" role="status" tabindex="-1"></div><button id="retry" class="primary" hidden>Повторить</button>
  <form id="answers" hidden>
   <div class="track"><div></div></div>
   <div class="page">
    <h2 id="question" tabindex="-1" aria-describedby="counter"></h2>
    <div class="options" role="group" aria-labelledby="question"></div>
    <input id="own" aria-label="Свой ответ" placeholder="Свой ответ" maxlength="500" autocomplete="off">
    <button id="unsure" type="button"></button>
   </div>
   <button id="next" class="primary"></button>
  </form>`
 work.after(panel)
 const form=$('#answers'),own=$('#own'),next=$('#next'),status=$('#status'),retry=$('#retry'),title=$('#question'),skip=$('#unsure')
 skip.textContent=unsure
 let body,questions,index,controller
 function restore(){
  controller?.abort();panel.hidden=true;work.hidden=false
  dialog.setAttribute('aria-labelledby','start-title')
  $('#submit').focus({preventScroll:true});$('#submit').scrollIntoView({block:'nearest'})
 }
 function answer(q){return q.choice==='own'?q.draft.trim():q.choice}
 function select(value){
  const q=questions[index];q.choice=value
  for(const button of panel.querySelectorAll('.options button,#unsure'))button.setAttribute('aria-pressed',value===button.textContent)
  own.classList.toggle('chosen',value==='own')
  next.disabled=!answer(q)
 }
 function show(back=false){
  const q=questions[index]
  status.hidden=true;form.hidden=false;dialog.scrollTop=0
  $('#counter').textContent=`Вопрос ${index+1}/${questions.length}`
  $('.track div').style.width=`${100*(index+1)/questions.length}%`
  title.textContent=q.question
  $('.options').replaceChildren(...q.options.map(option=>{
   const button=document.createElement('button');button.type='button';button.textContent=option
   button.onclick=()=>select(option);return button
  }))
  own.value=q.draft;select(q.choice)
  next.textContent=index===questions.length-1?'Рассчитать варианты':'Далее →'
  dialog.setAttribute('aria-labelledby','question');title.focus({preventScroll:true})
  if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
   $('.page').animate([{opacity:.25,translate:back?'-12px 0':index?'18px 0':'0 14px'},{opacity:1,translate:'0 0'}],{duration:back?280:440,easing:'ease-out'})
  }
 }
 own.oninput=()=>{questions[index].draft=own.value;select('own')}
 own.onclick=()=>select('own')
 skip.onclick=()=>select(unsure)
 $('#back').onclick=()=>{if(index>0){index--;show(true)}else restore()}
 function finish(){
  if(panel.hidden)return
  const payload=questions.length?{...body,answers:questions.map(q=>({id:q.id,question:q.question,answer:answer(q)}))}:body
  restore();create(payload)
 }
 form.onsubmit=e=>{
  e.preventDefault()
  if(panel.hidden||form.hidden||next.disabled)return
  if(index===questions.length-1)finish()
  else{index++;show()}
 }
 async function start(input){
  if(!panel.hidden&&retry.hidden)return
  if(input.text!==body?.text||input.image!==body?.image){questions=null;index=0}
  body=input;work.hidden=true;panel.hidden=false;dialog.scrollTop=0
  if(questions)return questions.length?show():finish()
  form.hidden=retry.hidden=true;status.hidden=false;$('#counter').textContent=''
  status.textContent='Проверяем, что нужно уточнить…';dialog.setAttribute('aria-labelledby','status');status.focus()
  const request=controller=new AbortController()
  const {signal}=request,timer=setTimeout(()=>request.abort(),30000)
  try{
   const data=await requestQuestions(body,signal)
   if(signal.aborted)return
   questions=data
  }catch{
   if(signal!==controller.signal||panel.hidden)return
   status.textContent='Не удалось получить вопросы. Попробуйте ещё раз.';retry.hidden=false;return
  }finally{clearTimeout(timer)}
  if(questions.length)show();else finish()
 }
 retry.onclick=()=>start(body)
 return start
}
