/** Каталог фигур, которые редактор ставит сам. */

export const KEY = 'bajajgo.locationEditor.v1';
export const OVERRIDES_KEY = 'bajajgo.locationEditor.overrides.v1';

export const TYPES = [
  { id: 'box', label: 'Куб' },
  { id: 'cylinder', label: 'Цилиндр' },
  { id: 'sphere', label: 'Сфера' },
  { id: 'cone', label: 'Конус' },
  { id: 'sign', label: 'Знак' },
];

export const CATALOG = [
  { biome: 'Общее', items: [
    { id: 'box', label: 'Куб', color: '#7aa8c7' }, { id: 'cylinder', label: 'Цилиндр', color: '#8b8f96' },
    { id: 'sphere', label: 'Сфера', color: '#8cc3a8' }, { id: 'cone', label: 'Конус', color: '#d1b06a' }, { id: 'sign', label: 'Знак', color: '#2f7d4c' },
  ]},
  { biome: 'Город', items: [
    { id: 'box', label: 'Дом/блок', color: '#8f9399', sx: 6, sy: 10, sz: 6 },
    { id: 'box', label: 'Тротуар/плита', color: '#9aa0a6', sx: 4, sy: 0.3, sz: 4 },
    { id: 'cylinder', label: 'Фонарь/столб', color: '#555b63', sx: 0.4, sy: 3.5, sz: 0.4 },
  ]},
  { biome: 'Лес', items: [
    { id: 'cylinder', label: 'Ствол', color: '#6b4f2a', sx: 0.5, sy: 3, sz: 0.5 },
    { id: 'sphere', label: 'Крона', color: '#3f7a3f', sx: 2.2, sy: 2.2, sz: 2.2 },
    { id: 'cone', label: 'Ель', color: '#2f6b3a', sx: 1.8, sy: 4, sz: 1.8 },
  ]},
  { biome: 'Горы', items: [
    { id: 'cone', label: 'Скала/пик', color: '#7b8088', sx: 3, sy: 4, sz: 3 },
    { id: 'box', label: 'Барьер', color: '#8a8f96', sx: 3, sy: 0.8, sz: 0.6 },
  ]},
  { biome: 'Набережная', items: [
    { id: 'box', label: 'Фасад', color: '#8fbfb2', sx: 8, sy: 12, sz: 6 },
    { id: 'cylinder', label: 'Фонарь', color: '#39424d', sx: 0.35, sy: 3, sz: 0.35 },
    { id: 'box', label: 'Парапет', color: '#7d8288', sx: 4, sy: 0.8, sz: 0.5 },
  ]},
  { biome: 'МКАД', items: [
    { id: 'box', label: 'Шумовой экран', color: '#7f8790', sx: 8, sy: 3, sz: 0.4 },
    { id: 'cylinder', label: 'Мачта', color: '#606873', sx: 0.45, sy: 4, sz: 0.45 },
    { id: 'sign', label: 'Знак/указатель', color: '#1f6b3f' },
  ]},
];
