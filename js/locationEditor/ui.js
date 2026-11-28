/** Панель редактора: каталог, список и плитки карты. */
import * as THREE from 'three';
import {
  clamp,
  escapeHtml,
  escapeAttr,
  emptyScenePatch
} from './patch.js';
import {
  KEY,
  OVERRIDES_KEY,
  CATALOG
} from './catalog.js';
import { G } from '../state.js';

export function attachUi(ed) {
  function numInput(label, k, v, step) { return `<label class="le-num"><span>${label}</span><input data-k="${k}" type="number" step="${step}" value="${Number(v).toFixed(3)}"></label>`; }

  function sceneNumInput(label, kk, v, step) { return `<label class="le-num"><span>${label}</span><input data-sk="${escapeAttr(ed.selectedSceneKey)}" data-kk="${kk}" type="number" step="${step}" value="${Number(v).toFixed(3)}"></label>`; }

  function deg(v) { return (Number(v) || 0) * 180 / Math.PI; }

  function rad(v) { return (Number(v) || 0) * Math.PI / 180; }

  function sceneEuler(patch) {
    const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().fromArray(patch.rot), 'YXZ');
    return [ed.deg(e.x), ed.deg(e.y), ed.deg(e.z)];
  }

  function sceneObjectLabel(key) {
    const parts = String(key || '').split(':');
    if (parts[0] === 'roadside') {
      const names = {
        leftLamp: 'Левый фонарь', rightLamp: 'Правый фонарь',
        leftProp: 'Левое сооружение', rightProp: 'Правое сооружение',
        billboard: 'Билборд', portal: 'Портал / знак'
      };
      return `${names[parts[2]] || 'Объект'} · слот ${parts[1]}`;
    }
    if (parts[0] === 'scenery') {
      const biome = G.BIOMES?.[Number(parts[3])];
      return `${biome?.name || 'Биом'} · ${parts[2] === 'L' ? 'лево' : 'право'} · слот ${parts[1]}`;
    }
    if (parts[0] === 'mega') return `Крупная конструкция · ${parts[1]}`;
    if (parts[0] === 'ped') return `Пешеход · ${parts[1]}`;
    return String(key || 'Объект');
  }

  function listSceneObjects() {
    const out = [];
    const push = (key, obj) => {
      if (!obj) return;
      out.push({ key, obj, label: ed.sceneObjectLabel(key), dist: obj.position.distanceTo(ed.camTarget) });
    };
    const slots = G.roadsideSlots || [];
    for (let i = 0; i < slots.length; i++) {
      const s = slots[i];
      push(`roadside:${i}:leftLamp`, s.leftLamp);
      push(`roadside:${i}:rightLamp`, s.rightLamp);
      push(`roadside:${i}:leftProp`, s.leftProp);
      push(`roadside:${i}:rightProp`, s.rightProp);
      if (s.billboard) push(`roadside:${i}:billboard`, s.billboard.group);
      if (s.portal) push(`roadside:${i}:portal`, s.portal.group);
    }
    const scenery = G.biomeScenery || [];
    for (let i = 0; i < scenery.length; i++) {
      const slot = scenery[i];
      for (const entry of slot.left || []) push(`scenery:${i}:L:${entry.biome}`, entry.group);
      for (const entry of slot.right || []) push(`scenery:${i}:R:${entry.biome}`, entry.group);
    }
    const mega = G.megaStructures || [];
    for (let i = 0; i < mega.length; i++) push(`mega:${i}`, mega[i]);
    const peds = G.pedestrians || [];
    for (let i = 0; i < peds.length; i++) push(`ped:${i}`, peds[i]?.group);
    out.sort((a, b) => a.dist - b.dist);
    return out;
  }

  function sceneThumbnail(obj, key) {
    if (ed.thumbCache.has(key)) return ed.thumbCache.get(key);
    let url = '';
    let rt = null, captured = false;
    const hidden = [], tempLights = [];
    let savedTarget = null, savedBg = null, savedColor = null, savedAlpha = 1, savedExposure = 1, visibleWas = null;
    try {
      rt = new THREE.WebGLRenderTarget(96, 96, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format: THREE.RGBAFormat });
      rt.texture.colorSpace = THREE.SRGBColorSpace;
      const box = new THREE.Box3().setFromObject(obj);
      if (!box.isEmpty()) {
        const center = box.getCenter(new THREE.Vector3());
        const radius = Math.max(box.getBoundingSphere(new THREE.Sphere()).radius, 0.5);
        const cam = new THREE.PerspectiveCamera(38, 1, Math.max(0.05, radius * 0.02), radius * 30);
        cam.position.copy(center).add(new THREE.Vector3(radius * 1.25, radius * 0.9, radius * 1.55));
        cam.lookAt(center);
        cam.updateProjectionMatrix();

        let root = obj;
        while (root.parent && root.parent !== G.scene) root = root.parent;
        for (const child of G.scene.children) {
          if (child === root) continue;
          hidden.push([child, child.visible]);
          child.visible = false;
        }
        visibleWas = obj.visible;
        obj.visible = true;

        const ambient = new THREE.AmbientLight(0xffffff, 3.5);
        const keyLight = new THREE.DirectionalLight(0xffffff, 4.5);
        keyLight.position.copy(center).add(new THREE.Vector3(radius, radius * 2, radius));
        tempLights.push(ambient, keyLight);
        G.scene.add(ambient, keyLight);

        savedTarget = G.renderer.getRenderTarget();
        savedBg = G.scene.background;
        savedColor = new THREE.Color();
        G.renderer.getClearColor(savedColor);
        savedAlpha = G.renderer.getClearAlpha();
        savedExposure = G.renderer.toneMappingExposure;
        captured = true;

        G.scene.background = new THREE.Color(0x101824);
        G.renderer.toneMappingExposure = Math.max(savedExposure, 1.6);
        G.renderer.setRenderTarget(rt);
        G.renderer.setClearColor(0x101824, 1);
        G.renderer.clear();
        G.renderer.render(G.scene, cam);

        const px = new Uint8Array(96 * 96 * 4);
        G.renderer.readRenderTargetPixels(rt, 0, 0, 96, 96, px);
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 96;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const img = ctx.createImageData(96, 96);
          for (let y = 0; y < 96; y++) img.data.set(px.subarray((95 - y) * 96 * 4, (96 - y) * 96 * 4), y * 96 * 4);
          ctx.putImageData(img, 0, 0);
          url = canvas.toDataURL('image/png');
        }
      }
    } catch { url = ''; }
    finally {
      if (captured) {
        G.renderer.setRenderTarget(savedTarget);
        G.renderer.setClearColor(savedColor, savedAlpha);
        G.renderer.toneMappingExposure = savedExposure;
        G.scene.background = savedBg;
      }
      for (const light of tempLights) G.scene.remove(light);
      if (visibleWas !== null) obj.visible = visibleWas;
      for (const [child, visible] of hidden) child.visible = visible;
      rt?.dispose?.();
    }
    ed.thumbCache.set(key, url);
    return url;
  }

  function renderUI() {
    if (!ed.rootEl) return;
    const sel = ed.selected();
    const biomes = (G.BIOMES || []).map(b => `<button class="le-loc" data-loc="${escapeAttr(b.id)}">${escapeHtml(b.name || b.id)}</button>`).join('');
    const listHtml = ed.items.map(it => {
      const on = it.id === ed.selectedId;
      const name = it.label ? escapeHtml(it.label) : ed.typeLabel(it.type);
      return `<button class="le-item ${on ? 'is-on' : ''}" data-sel="${it.id}"><span>${name}${it.label ? ` <small>${escapeHtml(ed.typeLabel(it.type))}</small>` : ''}</span><small>${Number(it.x).toFixed(1)}, ${Number(it.y).toFixed(1)}, ${Number(it.z).toFixed(1)}</small></button>`;
    }).join('');

    const catalogHtml = CATALOG.map(cat => `
      <div class="le-cat">
        <div class="le-cat-name">${escapeHtml(cat.biome)}</div>
        <div class="le-adds">${cat.items.map((it, i) => `<button data-cat="${escapeAttr(cat.biome)}" data-cati="${i}">+ ${escapeHtml(it.label)}</button>`).join('')}</div>
      </div>`).join('');

    const selHtml = sel ? `
      <div class="le-sec">
        <div class="le-sec-title">Выбранный объект</div>
        <div class="le-row"><label>Тип</label><b>${escapeHtml(ed.typeLabel(sel.type))}</b></div>
        <div class="le-row"><label>Метка</label><input data-k="label" value="${escapeAttr(sel.label || '')}" maxlength="60"></div>
        <div class="le-row"><label>Цвет</label><input data-k="color" type="color" value="${escapeAttr(sel.color || '#7aa8c7')}"></div>
        <div class="le-sec-title">Позиция</div>
        <div class="le-grid">
          ${ed.numInput('X','x',sel.x,0.5)}${ed.numInput('Y','y',sel.y,0.5)}${ed.numInput('Z','z',sel.z,0.5)}
        </div>
        <div class="le-sec-title">Размер (масштаб)</div>
        <div class="le-grid">
          ${ed.numInput('Ширина','sx',sel.sx,0.1)}${ed.numInput('Высота','sy',sel.sy,0.1)}${ed.numInput('Глубина','sz',sel.sz,0.1)}
        </div>
        <div class="le-sec-title">Поворот / наклон (градусы)</div>
        <div class="le-grid">
          ${ed.numInput('RX','rxDeg',ed.deg(sel.rx),1)}${ed.numInput('RY','ryDeg',ed.deg(sel.ry),1)}${ed.numInput('RZ','rzDeg',ed.deg(sel.rz),1)}
        </div>
        <div class="le-hint">Инструмент «Размер»: тяните объект мышью. Shift — только ширина, Alt — высота, Ctrl — глубина.</div>
        <div class="le-actions"><button data-act="dup">Дублировать</button><button data-act="del" class="danger">Удалить</button></div>
      </div>` : `<div class="le-sec le-empty">Объект не выбран. Кликните по объекту редактора или по строке в списке — он выделится рамкой.</div>`;

    const sceneObj = ed.selectedSceneKey ? ed.findSceneObjectByKey(ed.selectedSceneKey) : null;
    const sceneP = sceneObj ? (ed.overrides[ed.selectedSceneKey] || emptyScenePatch()) : null;
    const sceneE = sceneP ? ed.sceneEuler(sceneP) : [0, 0, 0];
    const sceneHtml = sceneP ? `
      <div class="le-sec">
        <div class="le-sec-title">Объект карты</div>
        <div class="le-row"><label>Ключ</label><code class="le-key">${escapeHtml(ed.selectedSceneKey)}</code></div>
        <div class="le-hint">Правки применяются к существующему объекту на карте. Delete скрывает его, не удаляя из сцены. Изменения сохраняются между перезапусками. Доступны объекты дорог, декораций биомов, мостов и пешеходов; инстансные леса и горы пока не редактируются.</div>
        <div class="le-sec-title">Смещение от исходной позиции (м)</div>
        <div class="le-grid">
          ${ed.sceneNumInput('X','px',sceneP.pos[0],0.5)}${ed.sceneNumInput('Y','py',sceneP.pos[1],0.5)}${ed.sceneNumInput('Z','pz',sceneP.pos[2],0.5)}
        </div>
        <div class="le-sec-title">Масштаб к исходному</div>
        <div class="le-grid">
          ${ed.sceneNumInput('Ширина','sx',sceneP.scale[0],0.1)}${ed.sceneNumInput('Высота','sy',sceneP.scale[1],0.1)}${ed.sceneNumInput('Глубина','sz',sceneP.scale[2],0.1)}
        </div>
        <div class="le-sec-title">Поворот (градусы)</div>
        <div class="le-grid">
          ${ed.sceneNumInput('RX','rxDeg',sceneE[0],1)}${ed.sceneNumInput('RY','ryDeg',sceneE[1],1)}${ed.sceneNumInput('RZ','rzDeg',sceneE[2],1)}
        </div>
        <div class="le-hint">Инструменты работают и с объектами карты: G — перемещение, B — размер, R/T — поворот и наклон.</div>
        <div class="le-actions">
          <button data-sact="hide">${sceneP.hidden ? 'Показать' : 'Скрыть'}</button>
          <button data-sact="clone">Клонировать в редактор</button>
          <button data-sact="reset" class="danger">Сбросить правку</button>
        </div>
      </div>` : '';

    const sceneOverridesHtml = Object.keys(ed.overrides).map(key => `
      <button class="le-item ${key === ed.selectedSceneKey ? 'is-on' : ''}" data-selscene="${escapeAttr(key)}">
        <span>${escapeHtml(key)}</span><small>${ed.overrides[key].hidden ? 'скрыт' : 'правка'}</small>
      </button>`).join('');

    const q = ed.sceneSearch.trim().toLowerCase();
    const sceneEntries = ed.editorTab === 'map'
      ? ed.listSceneObjects().filter(e => !q || e.key.toLowerCase().includes(q) || e.label.toLowerCase().includes(q))
      : [];
    const sceneTilesHtml = sceneEntries.slice(0, 48).map(e => {
      const thumb = ed.sceneThumbnail(e.obj, e.key);
      const mark = e.key.startsWith('roadside:') ? 'Д' : e.key.startsWith('scenery:') ? 'Б'
        : e.key.startsWith('mega:') ? 'К' : 'П';
      const badge = ed.overrides[e.key]?.hidden ? 'скрыт' : ed.overrides[e.key] ? 'правка' : '';
      return `<button class="le-scene-tile ${e.key === ed.selectedSceneKey ? 'is-on' : ''}" data-selscene="${escapeAttr(e.key)}" title="${escapeAttr(e.label)}">
        <span class="le-thumb">${thumb ? `<img src="${escapeAttr(thumb)}" alt="">` : `<span class="le-thumb-fallback">${mark}</span>`}</span>
        <span class="le-tile-name">${escapeHtml(e.label)}</span>
        <small>${escapeHtml(e.key)}</small>
        ${badge ? `<small class="le-badge">${badge}</small>` : ''}
      </button>`;
    }).join('');

    const objectsTabHtml = ed.editorTab === 'objects' ? `
      <div class="le-sec">
        <div class="le-sec-title le-row-between"><span>Каталог объектов</span><button data-act="toggle-catalog">${ed.catalogOpen?'Скрыть':'Показать'}</button></div>
        ${ed.catalogOpen ? `<div class="le-catalog">${catalogHtml}</div>` : `<div class="le-empty">Объекты по категориям биомов — для ручного добавления на карту.</div>`}
      </div>
      <div class="le-sec">
        <div class="le-sec-title">Объекты редактора (${ed.items.length})</div>
        <div class="le-list">${listHtml || '<div class="le-empty">Пока нет объектов</div>'}</div>
      </div>
      ${selHtml}` : '';

    const mapTabHtml = ed.editorTab === 'map' ? `
      <div class="le-sec">
        <div class="le-sec-title">Объекты карты рядом с камерой (${sceneEntries.length})</div>
        <input class="le-search" data-scene-search type="search" placeholder="Поиск по типу или ключу" value="${escapeAttr(ed.sceneSearch)}">
        <div class="le-hint">Плитки показывают объекты рядом с камерой (до 48). Переместитесь или выберите локацию выше, чтобы увидеть другие. Клик по плитке открывает объект для правки.</div>
        <div class="le-scene-grid">${sceneTilesHtml || '<div class="le-empty">Ничего не найдено</div>'}</div>
      </div>
      <div class="le-sec">
        <div class="le-sec-title">Правки карты (${Object.keys(ed.overrides).length})</div>
        <div class="le-list">${sceneOverridesHtml || '<div class="le-empty">Правок пока нет. Откройте плитку объекта ниже.</div>'}</div>
      </div>
      ${sceneHtml}` : '';

    ed.rootEl.innerHTML = `
      <div class="le-ui le-topbar">
        <div class="le-topbar-left">
          <b>Редактор локаций</b>
          <span class="le-hint-inline">V — выделение · G — перемещение · B — размер · T — наклон · R — поворот +15° · Delete — удалить / скрыть объект карты · Ctrl+D — дублировать · WASD/QE — камера · колесо — zoom · Esc — выход</span>
        </div>
        <div class="le-topbar-right">
          ${sel ? `<button data-act="dup">Дублировать</button><button data-act="del" class="danger">Удалить</button>` : ''}
          ${sceneP ? `<button data-sact="clone">Клонировать</button><button data-sact="hide">${sceneP.hidden ? 'Показать' : 'Скрыть'}</button><button data-sact="reset" class="danger">Сбросить</button>` : ''}
          <button data-act="to-player">К игроку</button>
          <button data-act="export">Экспорт JSON</button>
          <button data-act="close" class="danger">Закрыть</button>
        </div>
      </div>
      <div class="le-ui le-sidebar">
        <div class="le-tabs">
          <button data-tab="objects" class="${ed.editorTab === 'objects' ? 'is-on' : ''}">Мои объекты</button>
          <button data-tab="map" class="${ed.editorTab === 'map' ? 'is-on' : ''}">Объекты карты</button>
        </div>
        <div class="le-sec">
          <div class="le-sec-title">Инструменты</div>
          <div class="le-tools">
            ${[
              ['select','Выделить (V)'],
              ['move','Переместить (G)'],
              ['scale','Размер (B)'],
              ['rotate','Повернуть'],
              ['tilt','Наклон (T)']
            ].map(([id, label]) => `<button data-tool="${id}" class="${ed.tool===id?'is-on':''}">${label}</button>`).join('')}
          </div>
          <div class="le-hint">Выделенный объект обведён рамкой и кольцом у основания. Тяните его выбранным инструментом или правьте числа ниже. Клик по объекту игры выделяет его для прямой правки.</div>
        </div>
        <div class="le-sec">
          <div class="le-sec-title">Локации</div>
          <div class="le-locs">${biomes}</div>
        </div>
        ${objectsTabHtml}
        ${mapTabHtml}
        <div class="le-sec le-actions">
          <button data-act="import">Импорт</button>
          <button data-act="clear" class="danger">Очистить</button>
        </div>
        <div class="le-sec le-hint">Объекты редактора: <code>${KEY}</code>. Правки карты: <code>${OVERRIDES_KEY}</code>. Экспорт JSON содержит оба раздела.</div>
      </div>
    `;
    ed.bindUI();
  }

  function bindUI() {
    if (!ed.rootEl) return;
    ed.rootEl.querySelectorAll('[data-tab]').forEach(btn => btn.addEventListener('click', () => {
      ed.editorTab = btn.getAttribute('data-tab') === 'map' ? 'map' : 'objects';
      ed.renderUI();
    }));
    ed.rootEl.querySelectorAll('[data-scene-search]').forEach(inp => inp.addEventListener('input', () => {
      ed.sceneSearch = inp.value || '';
      ed.renderUI();
      const next = ed.rootEl?.querySelector('[data-scene-search]');
      if (next) { next.focus(); next.setSelectionRange(ed.sceneSearch.length, ed.sceneSearch.length); }
    }));
    ed.rootEl.querySelectorAll('[data-tool]').forEach(btn => btn.addEventListener('click', () => { ed.tool = btn.getAttribute('data-tool') || 'select'; ed.renderUI(); }));
    ed.rootEl.querySelectorAll('[data-loc]').forEach(btn => btn.addEventListener('click', () => ed.teleportToBiome(btn.getAttribute('data-loc'))));
    ed.rootEl.querySelectorAll('[data-sel]').forEach(btn => btn.addEventListener('click', () => ed.select(btn.getAttribute('data-sel'))));
    ed.rootEl.querySelectorAll('[data-selscene]').forEach(btn => btn.addEventListener('click', () => ed.selectScene(btn.getAttribute('data-selscene'), true)));
    ed.rootEl.querySelectorAll('[data-sact]').forEach(btn => btn.addEventListener('click', () => {
      const act = btn.getAttribute('data-sact');
      const key = ed.selectedSceneKey;
      if (!key) return;
      if (act === 'hide') ed.toggleSceneHidden();
      else if (act === 'clone') ed.cloneSceneSelection();
      else if (act === 'reset') { ed.clearSceneOverride(key); ed.selectedSceneKey = null; ed.syncSelectionVisual(); ed.renderUI(); }
    }));
    ed.rootEl.querySelectorAll('[data-cat]').forEach(btn => btn.addEventListener('click', () => {
      const catName = btn.getAttribute('data-cat'); const idx = Number(btn.getAttribute('data-cati'));
      const cat = CATALOG.find(c => c.biome === catName); const proto = cat?.items[idx];
      if (!proto) return;
      ed.addObject(proto.id, { color: proto.color, sx: proto.sx ?? 1, sy: proto.sy ?? 1, sz: proto.sz ?? 1, label: proto.label });
    }));
    ed.rootEl.querySelectorAll('[data-act]').forEach(btn => btn.addEventListener('click', () => {
      const act = btn.getAttribute('data-act');
      if (act === 'close') ed.closeEditor();
      else if (act === 'to-player') ed.teleportToPlayer();
      else if (act === 'del') ed.deleteSelected();
      else if (act === 'dup') ed.duplicateSelected();
      else if (act === 'clear') { if (confirm('Удалить все объекты редактора?')) { ed.items = []; ed.selectedId = null; ed.rebuild(); ed.save(); } }
      else if (act === 'export') ed.exportJson();
      else if (act === 'import') ed.importJson();
      else if (act === 'toggle-catalog') { ed.catalogOpen = !ed.catalogOpen; ed.renderUI(); }
    }));
    ed.rootEl.querySelectorAll('input[data-k]').forEach(inp => {
      inp.addEventListener('change', () => {
        const k = inp.getAttribute('data-k'); if (!k) return;
        if (k === 'label' || k === 'color') ed.updateSelected({ [k]: inp.value });
        else if (k === 'rxDeg') ed.updateSelected({ rx: ed.rad(inp.value) });
        else if (k === 'ryDeg') ed.updateSelected({ ry: ed.rad(inp.value) });
        else if (k === 'rzDeg') ed.updateSelected({ rz: ed.rad(inp.value) });
        else ed.updateSelected({ [k]: Number(inp.value) });
      });
    });
    ed.rootEl.querySelectorAll('input[data-sk][data-kk]').forEach(inp => {
      inp.addEventListener('change', () => {
        const key = inp.getAttribute('data-sk');
        const kk = inp.getAttribute('data-kk');
        if (!key) return;
        const patch = ed.scenePatch(key, true);
        if (!patch) return;
        const value = Number(inp.value);
        if (kk === 'px' || kk === 'py' || kk === 'pz') {
          const pos = patch.pos.slice();
          pos[kk === 'px' ? 0 : kk === 'py' ? 1 : 2] = clamp(value, -10000, 10000);
          ed.updateSceneOverride(key, { pos });
        } else if (kk === 'sx' || kk === 'sy' || kk === 'sz') {
          const scale = patch.scale.slice();
          scale[kk === 'sx' ? 0 : kk === 'sy' ? 1 : 2] = clamp(value, 0.01, 50);
          ed.updateSceneOverride(key, { scale });
        } else if (kk === 'rxDeg' || kk === 'ryDeg' || kk === 'rzDeg') {
          const e = ed.sceneEuler(patch);
          if (kk === 'rxDeg') e[0] = value;
          else if (kk === 'ryDeg') e[1] = value;
          else e[2] = value;
          const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(ed.rad(e[0]), ed.rad(e[1]), ed.rad(e[2]), 'YXZ'));
          ed.updateSceneOverride(key, { rot: q.toArray() });
        }
      });
    });
  }

  ed.numInput = numInput;
  ed.sceneNumInput = sceneNumInput;
  ed.deg = deg;
  ed.rad = rad;
  ed.sceneEuler = sceneEuler;
  ed.sceneObjectLabel = sceneObjectLabel;
  ed.listSceneObjects = listSceneObjects;
  ed.sceneThumbnail = sceneThumbnail;
  ed.renderUI = renderUI;
  ed.bindUI = bindUI;
}
