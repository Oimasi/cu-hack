export const restaurant = {
  "id":"restaurant", "name":"Ресторан на 14 гостей",
  "outline":[[0,0],[740,0],[740,1050],[0,1050]], "entry":[300,0,420,0],
  "windows":[[0,20,0,180],[0,240,0,480],[0,600,0,720],[490,0,710,0],[740,320,740,650]],
  "walls":[{"id":"service","line":[0,750,740,750],"door":[30,750,120,750],"load_bearing":false}],
  "furniture":[
    {"id":"F1","name":"Обеденный стол на четверых","size":[140,80],"required":true},
    {"id":"F2","name":"Банкетка ресторанная","size":[140,60],"required":true},
    {"id":"F3","name":"Банкетка ресторанная","size":[140,60],"required":true},
    {"id":"F4","name":"Обеденный стол на четверых","size":[140,80],"required":true},
    {"id":"F5","name":"Банкетка ресторанная","size":[140,60],"required":true},
    {"id":"F6","name":"Банкетка ресторанная","size":[140,60],"required":true},
    {"id":"F7","name":"Обеденный стол на четверых","size":[140,80],"required":true},
    {"id":"F8","name":"Банкетка ресторанная","size":[140,60],"required":true},
    {"id":"F9","name":"Банкетка ресторанная","size":[140,60],"required":true},
    {"id":"F10","name":"Барная стойка","size":[260,80],"required":true},
    {"id":"F11","name":"Барный стул","size":[60,50],"required":true},
    {"id":"F12","name":"Барный стул","size":[60,50],"required":true},
    {"id":"F13","name":"Стойка хостес","size":[100,60],"required":true},
    {"id":"F14","name":"Стойка выдачи","size":[200,60],"required":true}
  ],
  "wishes":[
    {"id":"front","type":"near_window","items":["F2"]},
    {"id":"middle","type":"near_window","items":["F5"]},
    {"id":"rear","type":"near_window","items":["F8"]},
    {"id":"hall","type":"same_room","items":["F1","F7"]},
    {"id":"bar","type":"same_room","items":["F4","F10"]},
    {"id":"service","type":"separate","items":["F10","F14"]}
  ]
}
