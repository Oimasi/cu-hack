const aptRestaurant = {
  "id":"restaurant", "name":"Ресторан на 8 гостей",
  "outline":[[0,0],[760,0],[760,660],[0,660]], "entry":[320,0,440,0],
  "windows":[[40,660,300,660],[460,660,720,660]], "walls":[],
  "furniture":[
    {"id":"F1","name":"Обеденный стол на четверых","size":[160,90],"required":true},
    {"id":"F2","name":"Стол на двоих","size":[90,80],"required":true},
    {"id":"F3","name":"Стол на двоих","size":[90,80],"required":true},
    {"id":"F4","name":"Стул","size":[60,50],"required":true},
    {"id":"F5","name":"Стул","size":[60,50],"required":true},
    {"id":"F6","name":"Стул","size":[60,50],"required":true},
    {"id":"F7","name":"Стул","size":[60,50],"required":true},
    {"id":"F8","name":"Стул","size":[60,50],"required":true},
    {"id":"F9","name":"Стул","size":[60,50],"required":true},
    {"id":"F10","name":"Стул","size":[60,50],"required":true},
    {"id":"F11","name":"Стул","size":[60,50],"required":true}
  ],
  "wishes":[{"id":"guests","type":"same_room","items":["F1","F3"]}]
}

const aptShowroom = {
  "id":"showroom", "name":"Мебельный шоурум",
  "outline":[[0,0],[840,0],[840,540],[0,540]], "entry":[360,0,480,0],
  "windows":[[0,80,0,380],[840,80,840,380]], "walls":[],
  "furniture":[
    {"id":"F1","name":"Диван трёхместный","size":[240,100],"required":true},
    {"id":"F2","name":"Журнальный стол","size":[120,60],"required":true},
    {"id":"F3","name":"Шкаф-витрина","size":[160,40],"required":true},
    {"id":"F4","name":"Диван двухместный","size":[180,90],"required":true},
    {"id":"F5","name":"Журнальный стол","size":[90,60],"required":true},
    {"id":"F6","name":"Стеллаж","size":[120,40],"required":true}
  ],
  "wishes":[{"id":"living","type":"same_room","items":["F1","F2"]},{"id":"lounge","type":"same_room","items":["F4","F5"]}]
}

export const commercial = [aptRestaurant, aptShowroom]
