import '@awesome.me/webawesome/dist/components/icon/icon.js';
import { registerIconLibrary } from '@awesome.me/webawesome/dist/webawesome.js';

/**
 * Иконки интерфейса — Bootstrap Icons (пакет bootstrap-icons, MIT). Библиотека
 * Web Awesome по умолчанию — Font Awesome с CDN; здесь она заменена своей.
 * В сборку попадают только перечисленные файлы, без запросов к CDN:
 * одиночный HTML игры должен открываться офлайн.
 */
const files = import.meta.glob<string>(
  '../../node_modules/bootstrap-icons/icons/{arrow-counterclockwise,arrow-down,arrow-left,arrow-left-right,arrow-right,arrow-up,arrows-fullscreen,backpack,bandaid,basket,basket2,buildings,bullseye,cake,cake2,camera-video,cart3,check-lg,circle,cup-hot,droplet,egg-fried,ev-front,exclamation-triangle-fill,flower1,fuel-pump,funnel,gear,geo-alt,hospital,hourglass-split,joystick,lightbulb,lightbulb-fill,lightning-charge,link-45deg,lock-fill,moisture,moon,pause-fill,play-fill,rocket-takeoff,screwdriver,signpost-2,signpost-split,sliders,stop-circle,sun,sunset,tools,train-front,tree,trophy,truck-front,vinyl,water,wind,wrench,x-lg}.svg',
  { eager: true, query: '?raw', import: 'default' }
);

const svgByName: Record<string, string> = {};
for (const [path, svg] of Object.entries(files)) {
  const name = path.slice(path.lastIndexOf('/') + 1, -4);
  svgByName[name] = svg;
}

const urls = new Map<string, string>();

function urlFor(name: string): string {
  const cached = urls.get(name);
  if (cached) return cached;
  const svg = svgByName[name];
  if (!svg) return '';
  const url = `data:image/svg+xml,${encodeURIComponent(svg)}`;
  urls.set(name, url);
  return url;
}

registerIconLibrary('default', {
  resolver: (name) => urlFor(name),
  mutator: (svg) => {
    svg.setAttribute('fill', 'currentColor');
    svg.removeAttribute('width');
    svg.removeAttribute('height');
  },
});

/** Экранирует текст для вставки в HTML и атрибуты. */
export function esc(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function icon(name: string, label = ''): string {
  const labelled = label ? ` label="${esc(label)}"` : '';
  return `<wa-icon name="${esc(name)}"${labelled}></wa-icon>`;
}

/** Контуры для холста: Path2D рисует ту же фигуру, что и wa-icon. */
export function iconPaths(name: string): string[] {
  const svg = svgByName[name] || '';
  return [...svg.matchAll(/\sd="([^"]+)"/g)].map((match) => match[1]);
}
