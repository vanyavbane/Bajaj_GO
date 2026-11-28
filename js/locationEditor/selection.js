/** Меши своих объектов и рамка выделения. */
import * as THREE from 'three';
import {
  emptyScenePatch
} from './patch.js';
import {
  TYPES
} from './catalog.js';
import {
  makeMesh,
  applyTransform
} from './mesh.js';
import { G } from '../state.js';

export function attachSelection(ed) {
  function rebuild() {
    ed.disposeSelectionHelpers();
    for (const entry of ed.byId.values()) {
      ed.group.remove(entry.obj);
      entry.obj.traverse?.(n => { if (n.geometry) n.geometry.dispose(); if (n.material) { if (Array.isArray(n.material)) n.material.forEach(m=>m.dispose()); else n.material.dispose(); } });
    }
    ed.byId.clear();
    for (const item of ed.items) {
      const obj = makeMesh(item);
      applyTransform(obj, item);
      obj.userData.editorId = item.id;
      ed.group.add(obj);
      ed.byId.set(item.id, { item, obj });
    }
    ed.syncSelectionVisual(); ed.renderUI();
  }

  function disposeSelectionHelpers() {
    for (const helper of [ed.selectionBox, ed.selectionRing]) {
      if (!helper) continue;
      G.scene.remove(helper);
      helper.geometry?.dispose?.();
      if (Array.isArray(helper.material)) helper.material.forEach(m => m.dispose?.());
      else helper.material?.dispose?.();
    }
    ed.selectionBox = null;
    ed.selectionRing = null;
  }

  function selectionSource() {
    if (ed.selectedSceneKey) {
      const obj = ed.findSceneObjectByKey(ed.selectedSceneKey);
      if (!obj) return null;
      return { kind: 'scene', obj, key: ed.selectedSceneKey, item: ed.overrides[ed.selectedSceneKey] || emptyScenePatch() };
    }
    const entry = ed.byId.get(ed.selectedId);
    if (!entry) return null;
    return { kind: 'editor', obj: entry.obj, id: ed.selectedId, item: entry.item };
  }

  function updateSelectionHelpers() {
    const src = ed.active ? ed.selectionSource() : null;
    if (!src) { ed.disposeSelectionHelpers(); return; }
    if (!ed.selectionBox || ed.selectionBox.object !== src.obj) {
      ed.disposeSelectionHelpers();
      ed.selectionBox = new THREE.BoxHelper(src.obj, 0x6fd3ff);
      ed.selectionBox.material.depthTest = false;
      ed.selectionBox.material.transparent = true;
      ed.selectionBox.material.opacity = 0.95;
      ed.selectionBox.renderOrder = 999;
      ed.selectionBox.userData.leHelper = true;
      G.scene.add(ed.selectionBox);

      ed.selectionRing = new THREE.Mesh(
        new THREE.RingGeometry(1.05, 1.22, 40),
        new THREE.MeshBasicMaterial({
          color: 0x6fd3ff, transparent: true, opacity: 0.8,
          side: THREE.DoubleSide, depthTest: false
        })
      );
      ed.selectionRing.rotation.x = -Math.PI / 2;
      ed.selectionRing.renderOrder = 998;
      ed.selectionRing.userData.leHelper = true;
      G.scene.add(ed.selectionRing);
    }
    ed.selectionBox.update();
    if (src.kind === 'editor') {
      const item = src.item;
      const radius = Math.max(0.6, Math.max(Number(item.sx) || 1, Number(item.sz) || 1) * 0.9);
      ed.selectionRing.position.set(Number(item.x) || 0, Math.max(0.08, (Number(item.y) || 0) + 0.06), Number(item.z) || 0);
      ed.selectionRing.scale.set(radius, radius, 1);
    } else {
      const box = new THREE.Box3().setFromObject(src.obj);
      const size = new THREE.Vector3(); box.getSize(size);
      const radius = Math.max(0.6, Math.max(size.x, size.z) * 0.7);
      ed.selectionRing.position.set(src.obj.position.x, Math.max(0.08, src.obj.position.y + 0.06), src.obj.position.z);
      ed.selectionRing.scale.set(radius, radius, 1);
    }
  }

  function syncSelectionVisual() {
    for (const [id, entry] of ed.byId.entries()) {
      const on = id === ed.selectedId;
      entry.obj.traverse?.(n => {
        if (n.isMesh && n.material && n.material.emissive) {
          n.material.emissive.set(on ? 0x446688 : 0x000000);
          n.material.emissiveIntensity = on ? 0.45 : 0;
        }
      });
    }
    ed.updateSelectionHelpers();
  }

  function typeLabel(type) {
    return TYPES.find(t => t.id === type)?.label || String(type || 'box');
  }

  function selected() { return ed.selectedSceneKey ? null : ed.items.find(i => i.id === ed.selectedId) || null; }

  function select(id) {
    ed.selectedSceneKey = null;
    ed.selectedId = id;
    ed.syncSelectionVisual(); ed.renderUI();
  }

  function selectScene(key, focus = false) {
    const obj = ed.findSceneObjectByKey(key);
    if (!obj) return;
    ed.selectedId = null;
    ed.selectedSceneKey = key;
    if (focus) { ed.camTarget.set(obj.position.x, 0, obj.position.z); ed.updateEditorCam(); }
    ed.syncSelectionVisual(); ed.renderUI();
  }

  ed.rebuild = rebuild;
  ed.disposeSelectionHelpers = disposeSelectionHelpers;
  ed.selectionSource = selectionSource;
  ed.updateSelectionHelpers = updateSelectionHelpers;
  ed.syncSelectionVisual = syncSelectionVisual;
  ed.typeLabel = typeLabel;
  ed.selected = selected;
  ed.select = select;
  ed.selectScene = selectScene;
}
