export const showroom = {
  "id":"showroom", "name":"Мебельный шоурум",
  "outline":[[0,0],[1060,0],[1060,740],[0,740]], "entry":[380,0,520,0],
  "windows":[[20,0,350,0],[0,100,0,310],[0,420,0,680],[540,0,820,0]],
  "walls":[{"id":"stock","line":[860,0,860,740],"door":[860,490,860,580],"load_bearing":false}],
  "furniture":[
    {"id":"sofa","name":"Диван трёхместный","size":[230,100],"required":true},
    {"id":"coffee","name":"Журнальный стол","size":[110,60],"required":true},
    {"id":"lounge","name":"Кресло для чтения","size":[80,80],"required":true},
    {"id":"dining","name":"Обеденный стол","size":[160,90],"required":true},
    {"id":"chair1","name":"Стул обеденный","size":[60,60],"required":true},
    {"id":"chair2","name":"Стул обеденный","size":[60,60],"required":true},
    {"id":"chair3","name":"Стул обеденный","size":[60,60],"required":true},
    {"id":"chair4","name":"Стул обеденный","size":[60,60],"required":true},
    {"id":"bed","name":"Кровать двуспальная","size":[180,210],"required":true},
    {"id":"left","name":"Прикроватная тумба","size":[60,40],"required":true},
    {"id":"right","name":"Прикроватная тумба","size":[60,40],"required":true},
    {"id":"desk","name":"Стойка консультанта","size":[180,70],"required":true},
    {"id":"racks","name":"Стеллаж для заказов","size":[240,60],"required":true},
    {"id":"samples","name":"Стеллаж для образцов","size":[180,50],"required":true}
  ],
  "wishes":[
    {"id":"Диван в витрине","type":"near_window","items":["sofa"]},
    {"id":"Чтение при дневном свете","type":"near_window","items":["lounge"]},
    {"id":"Столовая у окна","type":"near_window","items":["dining"]},
    {"id":"Спальня в торговом зале","type":"same_room","items":["bed","desk"]},
    {"id":"Отдельный склад заказов и образцов","type":"exclusive_room","items":["racks","samples"]}
  ]
}
