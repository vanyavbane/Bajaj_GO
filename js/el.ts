/* Поиск элементов с проверкой типа: вместо `as HTMLInputElement` — instanceof.
 * Нет элемента или тип не тот — сразу понятная ошибка, а не undefined дальше по коду. */

type ElementClass<T extends Element> = { new (): T; prototype: T };

/** Элемент по id нужного класса: `byId('cam-fov', HTMLInputElement)`. */
export function byId<T extends HTMLElement>(id: string, type: ElementClass<T>): T {
  const el = document.getElementById(id);
  if (!(el instanceof type)) throw new Error(`#${id}: ждали ${type.name}, нашли ${el ? el.tagName : 'ничего'}`);
  return el;
}

/** Первый потомок `root` по селектору нужного класса. */
export function within<T extends Element>(root: ParentNode, selector: string, type: ElementClass<T>): T {
  const el = root.querySelector(selector);
  if (!(el instanceof type)) throw new Error(`${selector}: ждали ${type.name}, нашли ${el ? el.tagName : 'ничего'}`);
  return el;
}
