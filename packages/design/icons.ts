/**
 * Иконки HUD, тостов и 2D-холста — Bootstrap Icons (MIT), локально без CDN.
 * Лёгкий нативный custom element <wa-icon name="..."> заменяет тяжёлый пакет
 * Web Awesome (~266 КБ JS) и реагирует на смену атрибута name (exit-hint-ico).
 */
const files = import.meta.glob<string>(
  '../../node_modules/bootstrap-icons/icons/{arrow-counterclockwise,arrow-down,arrow-left,arrow-left-right,arrow-right,arrow-up,arrows-fullscreen,backpack,bandaid,basket,basket2,buildings,bullseye,cake,cake2,camera-video,cart3,check-lg,chevron-down,chevron-left,chevron-right,chevron-up,circle,cup-hot,droplet,egg-fried,ev-front,exclamation-triangle-fill,flower1,fuel-pump,funnel,gear,geo-alt,hospital,hourglass-split,info-circle,journal-text,joystick,lightbulb,lightbulb-fill,lightning-charge,link-45deg,lock-fill,moisture,moon,pause-fill,play-fill,rocket-takeoff,screwdriver,signpost-2,signpost-split,sliders,stop-circle,sun,sunset,tools,train-front,tree,trophy,truck-front,vinyl,water,wind,wrench,x-lg}.svg',
  { eager: true, query: '?raw', import: 'default' }
);

const svgByName: Record<string, string> = {};
for (const [path, svg] of Object.entries(files)) {
  const name = path.slice(path.lastIndexOf('/') + 1, -4);
  svgByName[name] = svg
    .replace(/\s(?:width|height)="[^"]*"/g, '')
    .replace('<svg ', '<svg width="1em" height="1em" fill="currentColor" style="display:block" ');
}

if (typeof customElements !== 'undefined' && !customElements.get('wa-icon')) {
  class WaIconElement extends HTMLElement {
    static observedAttributes = ['name'];

    connectedCallback(): void {
      this.sync();
    }

    attributeChangedCallback(): void {
      this.sync();
    }

    private sync(): void {
      const name = this.getAttribute('name') || '';
      this.innerHTML = svgByName[name] || '';
    }
  }
  customElements.define('wa-icon', WaIconElement);
}

/** SVG path-контуры для Path2D на 2D-холсте (знаки и маркеры остановок). */
export function iconPaths(name: string): string[] {
  const svg = svgByName[name] || '';
  return [...svg.matchAll(/\sd="([^"]+)"/g)].map((match) => match[1]);
}
