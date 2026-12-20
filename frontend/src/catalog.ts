/** Каталог типовых предметов: для генератора, голосовых команд и ссылок на покупку. */
export interface CatalogItem { kind: string; name: string; size: [number, number]; re: RegExp; emoji: string }

// порядок важен: сначала более узкие названия
export const CATALOG: CatalogItem[] = [
  { kind: 'single', name: 'Односпальная кровать', size: [90, 200], re: /односпал|детск[а-яё]* кроват/i, emoji: '🛏' },
  { kind: 'bed', name: 'Двуспальная кровать', size: [160, 200], re: /кроват|двуспал/i, emoji: '🛏' },
  { kind: 'dining', name: 'Обеденный стол', size: [140, 80], re: /обеден|кухонн[а-яё]* стол/i, emoji: '🍽' },
  { kind: 'long', name: 'Длинный рабочий стол', size: [320, 80], re: /длинн[а-яё]* (рабоч[а-яё]* )?стол|верстак/i, emoji: '🛠' },
  { kind: 'desk', name: 'Письменный стол', size: [120, 60], re: /письмен|рабоч[а-яё]* стол|стол/i, emoji: '💻' },
  { kind: 'wardrobe', name: 'Шкаф', size: [150, 60], re: /шкаф|гардероб/i, emoji: '🚪' },
  { kind: 'armchair', name: 'Кресло', size: [80, 80], re: /кресл/i, emoji: '💺' },
  { kind: 'sofa', name: 'Диван', size: [200, 90], re: /диван|софа/i, emoji: '🛋' },
  { kind: 'shelving', name: 'Стеллаж', size: [90, 40], re: /стеллаж|книжн|полк/i, emoji: '📚' },
  { kind: 'dresser', name: 'Комод', size: [100, 50], re: /комод/i, emoji: '🗄' },
  { kind: 'nightstand', name: 'Тумбочка', size: [50, 40], re: /тумб/i, emoji: '◻️' },
  { kind: 'piano', name: 'Пианино', size: [150, 70], re: /пианин|фортепиан|рояль/i, emoji: '🎹' },
]

export const VARIANTS: { kind: string; sizes: [number, number][] }[] = [
  { kind: 'single', sizes: [[80, 190], [90, 200], [100, 200]] },
  { kind: 'bed', sizes: [[140, 200], [160, 200], [180, 200]] },
  { kind: 'dining', sizes: [[100, 70], [140, 80], [180, 90]] },
  { kind: 'long', sizes: [[240, 70], [280, 80], [320, 80]] },
  { kind: 'desk', sizes: [[100, 50], [120, 60], [160, 80]] },
  { kind: 'wardrobe', sizes: [[100, 60], [150, 60], [200, 60]] },
  { kind: 'armchair', sizes: [[70, 70], [80, 80], [90, 100]] },
  { kind: 'sofa', sizes: [[160, 80], [200, 90], [240, 160]] },
  { kind: 'shelving', sizes: [[60, 30], [90, 40], [120, 40]] },
  { kind: 'dresser', sizes: [[80, 40], [100, 50], [140, 50]] },
  { kind: 'nightstand', sizes: [[40, 40], [50, 40], [60, 50]] },
  { kind: 'piano', sizes: [[130, 60], [150, 70], [160, 80]] },
]

export function catalogFor(text: string): CatalogItem | undefined {
  return CATALOG.find(c => c.re.test(text))
}

export interface ShopLink { label: string; url: string }

const enc = encodeURIComponent

/** Поиск предмета нужного размера на маркетплейсах. */
export function shopLinks(name: string, size: [number, number]): ShopLink[] {
  const q = `${name} ${size[0]}x${size[1]} см`
  return [
    { label: 'Яндекс Маркет', url: `https://market.yandex.ru/search?text=${enc(q)}` },
    { label: 'Ozon', url: `https://www.ozon.ru/search/?text=${enc(q)}` },
    { label: 'Wildberries', url: `https://www.wildberries.ru/catalog/0/search.aspx?search=${enc(q)}` },
  ]
}

/** Идеи декора для комнаты по тому, что в ней стоит. */
export function decorIdeas(names: string[], hasWindow: boolean): string[] {
  const kinds = new Set(names.map(n => catalogFor(n)?.kind ?? ''))
  const out: string[] = []
  if (kinds.has('bed') || kinds.has('single')) out.push('Прикроватный светильник', 'Плед')
  if (kinds.has('desk') || kinds.has('long')) out.push('Настольная лампа', 'Органайзер для стола')
  if (kinds.has('sofa') || kinds.has('armchair')) out.push('Торшер', 'Ковёр')
  if (kinds.has('dining')) out.push('Подвесной светильник', 'Стулья')
  if (kinds.has('shelving')) out.push('Корзины для хранения')
  if (hasWindow) out.push('Шторы блэкаут')
  out.push('Комнатное растение')
  return [...new Set(out)].slice(0, 5)
}

export function decorLink(idea: string): string {
  return `https://market.yandex.ru/search?text=${enc(idea)}`
}
