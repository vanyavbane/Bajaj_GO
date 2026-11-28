/** Свои объекты редактора: сохранение, добавление, правка, импорт и экспорт. */
import * as THREE from 'three';
import {
  clamp,
  uid,
  normalizeScenePatch
} from './patch.js';
import {
  KEY,
  OVERRIDES_KEY,
  TYPES
} from './catalog.js';
import {
  defaultItem,
  makeMesh,
  applyTransform
} from './mesh.js';

export function attachStore(ed) {
  function save() { try { localStorage.setItem(KEY, JSON.stringify(ed.items)); } catch {} }

  function load() {
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) || '[]');
      if (Array.isArray(raw)) ed.items = raw.filter(x => x && typeof x === 'object').map(x => ({
        id: String(x.id || uid()),
        type: TYPES.some(t => t.id === x.type) ? x.type : 'box',
        x: Number(x.x) || 0, y: Number(x.y) || 0, z: Number(x.z) || 0,
        rx: Number(x.rx) || 0, ry: Number(x.ry) || 0, rz: Number(x.rz) || 0,
        sx: clamp(x.sx ?? 1, 0.05, 50), sy: clamp(x.sy ?? 1, 0.05, 50), sz: clamp(x.sz ?? 1, 0.05, 50),
        color: typeof x.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(x.color) ? x.color : '#7aa8c7',
        label: typeof x.label === 'string' ? x.label.slice(0, 60) : ''
      }));
    } catch { ed.items = []; }
  }

  function saveOverrides() {
    try { localStorage.setItem(OVERRIDES_KEY, JSON.stringify(ed.overrides)); } catch {}
  }

  function loadOverrides() {
    try {
      const raw = JSON.parse(localStorage.getItem(OVERRIDES_KEY) || '{}');
      ed.overrides = {};
      if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
        for (const [key, patch] of Object.entries(raw)) {
          if (typeof key === 'string' && key) ed.overrides[key] = normalizeScenePatch(patch);
        }
      }
    } catch { ed.overrides = {}; }
  }

  function addObject(type, extra = {}) {
    const p = ed.camTarget.clone(); p.y = Math.max(0, p.y);
    const item = defaultItem(type, { x: p.x, y: p.y, z: p.z }, extra);
    ed.items.push(item);
    const obj = makeMesh(item); applyTransform(obj, item);
    obj.userData.editorId = item.id; ed.group.add(obj);
    ed.byId.set(item.id, { item, obj });
    ed.selectedId = item.id; ed.save(); ed.syncSelectionVisual(); ed.renderUI();
  }

  function updateSelected(patch) {
    const item = ed.selected(); if (!item) return;
    Object.assign(item, patch);
    const entry = ed.byId.get(item.id);
    if (entry) {
      if (patch.color !== undefined) entry.obj.traverse?.(n => { if (n.isMesh && n.material?.color) n.material.color.set(item.color); });
      applyTransform(entry.obj, item);
    }
    ed.save(); ed.syncSelectionVisual(); ed.renderUI();
  }

  function deleteSelected() {
    const id = ed.selectedId; if (!id) return;
    const idx = ed.items.findIndex(i => i.id === id);
    if (idx >= 0) ed.items.splice(idx, 1);
    const entry = ed.byId.get(id);
    if (entry) { ed.group.remove(entry.obj); entry.obj.traverse?.(n => { if (n.geometry) n.geometry.dispose(); if (n.material) { if (Array.isArray(n.material)) n.material.forEach(m=>m.dispose()); else n.material.dispose(); } }); ed.byId.delete(id); }
    ed.selectedId = ed.items[idx]?.id || ed.items[idx - 1]?.id || null;
    ed.save(); ed.syncSelectionVisual(); ed.renderUI();
  }

  function duplicateSelected() {
    const item = ed.selected(); if (!item) return;
    const copy = { ...item, id: uid(), x: item.x + 1.5, z: item.z + 1.5, label: item.label ? item.label + ' copy' : '' };
    ed.items.push(copy);
    const obj = makeMesh(copy); applyTransform(obj, copy); obj.userData.editorId = copy.id; ed.group.add(obj);
    ed.byId.set(copy.id, { item: copy, obj }); ed.selectedId = copy.id; ed.save(); ed.syncSelectionVisual(); ed.renderUI();
  }

  function exportJson() {
    const data = JSON.stringify({ version: 2, items: ed.items, overrides: ed.overrides }, null, 2);
    const blob = new Blob([data], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'bajajgo-location-editor.json'; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  function importJson() {
    const input = document.createElement('input');
    input.type = 'file'; input.accept = '.json,application/json';
    input.onchange = async () => {
      const file = input.files?.[0]; if (!file) return;
      try {
        const parsed = JSON.parse(await file.text());
        const raw = Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.items) ? parsed.items : null);
        if (!raw) throw new Error('JSON должен быть массивом или {items:[...]}');
        ed.items = raw.filter(x => x && typeof x === 'object').map(x => ({
          id: String(x.id || uid()), type: TYPES.some(t => t.id === x.type) ? x.type : 'box',
          x: Number(x.x) || 0, y: Number(x.y) || 0, z: Number(x.z) || 0,
          rx: Number(x.rx) || 0, ry: Number(x.ry) || 0, rz: Number(x.rz) || 0,
          sx: clamp(x.sx ?? 1, 0.05, 50), sy: clamp(x.sy ?? 1, 0.05, 50), sz: clamp(x.sz ?? 1, 0.05, 50),
          color: typeof x.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(x.color) ? x.color : '#7aa8c7',
          label: typeof x.label === 'string' ? x.label.slice(0, 60) : ''
        }));
        ed.restoreSceneBases();
        ed.overrides = {};
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && parsed.overrides && typeof parsed.overrides === 'object' && !Array.isArray(parsed.overrides)) {
          for (const [key, patch] of Object.entries(parsed.overrides)) {
            if (typeof key === 'string' && key) ed.overrides[key] = normalizeScenePatch(patch);
          }
        }
        ed.selectedSceneKey = null;
        ed.selectedId = ed.items[0]?.id || null;
        ed.rebuild(); ed.save(); ed.saveOverrides(); ed.applyOverrides();
      } catch (e) { alert('Ошибка импорта: ' + (e?.message || e)); }
    };
    input.click();
  }

  function cloneSceneObjectToEditor(obj, hitPoint) {
    const p = hitPoint || ed.camTarget;
    const item = defaultItem('box', { x: p.x, y: p.y, z: p.z });
    item.label = 'clone';
    // try to estimate size/color
    try {
      const box = new THREE.Box3().setFromObject(obj);
      const size = new THREE.Vector3(); box.getSize(size);
      const center = new THREE.Vector3(); box.getCenter(center);
      item.x = center.x; item.y = Math.max(0, center.y - size.y / 2); item.z = center.z;
      item.sx = clamp(size.x / 1.4, 0.05, 50); item.sy = clamp(size.y / 1.4, 0.05, 50); item.sz = clamp(size.z / 1.4, 0.05, 50);
      const mat = obj.material;
      const c = (Array.isArray(mat) ? mat[0] : mat)?.color;
      if (c) item.color = '#' + c.getHexString();
    } catch {}
    ed.items.push(item);
    const mesh = makeMesh(item); applyTransform(mesh, item); mesh.userData.editorId = item.id; ed.group.add(mesh);
    ed.byId.set(item.id, { item, obj: mesh }); ed.selectedId = item.id; ed.save(); ed.syncSelectionVisual(); ed.renderUI();
  }

  function cloneSceneSelection() {
    if (!ed.selectedSceneKey) return;
    const obj = ed.findSceneObjectByKey(ed.selectedSceneKey);
    if (obj) ed.cloneSceneObjectToEditor(obj, obj.position);
    ed.selectedSceneKey = null;
    ed.syncSelectionVisual(); ed.renderUI();
  }

  ed.save = save;
  ed.load = load;
  ed.saveOverrides = saveOverrides;
  ed.loadOverrides = loadOverrides;
  ed.addObject = addObject;
  ed.updateSelected = updateSelected;
  ed.deleteSelected = deleteSelected;
  ed.duplicateSelected = duplicateSelected;
  ed.exportJson = exportJson;
  ed.importJson = importJson;
  ed.cloneSceneObjectToEditor = cloneSceneObjectToEditor;
  ed.cloneSceneSelection = cloneSceneSelection;
}
