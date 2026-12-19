/** Мышь, колесо и клавиши внутри редактора. */
import * as THREE from 'three';
import {
  EDITOR_TOOLS,
  editorKeyCode,
  isEditorDelete,
  isEditorDuplicate,
  isEditorRotate
} from './keys.js';
import {
  clamp,
  emptyScenePatch,
  AXIS_X,
  AXIS_Y,
  AXIS_Z
} from './patch.js';
import { G } from '../state.js';

export function attachPointer(ed) {
  function pickAt(clientX, clientY) {
    const rect = G.renderer.domElement.getBoundingClientRect();
    ed.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    ed.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    ed.raycaster.setFromCamera(ed.pointer, ed.editorCam);
    // First check editor objects
    const hits = ed.raycaster.intersectObjects(ed.group.children, true);
    for (const hit of hits) {
      let o = hit.object;
      while (o && !o.userData.editorId && o.parent) o = o.parent;
      if (o?.userData.editorId) return { type: 'editor', id: o.userData.editorId, hit };
    }
    // Затем редактируемые объекты самой игры (по стабильному ключу слота).
    const sceneHits = ed.raycaster.intersectObjects(G.scene.children, true);
    for (const hit of sceneHits) {
      const o = hit.object;
      if (o.isInstancedMesh || o === G.camera || o === ed.editorCam || o === G.bikeRoot || o.userData?.leHelper) continue;
      let inEditor = false, cur = o;
      while (cur) {
        if (cur === ed.group || cur.userData?.leHelper) { inEditor = true; break; }
        cur = cur.parent;
      }
      if (inEditor) continue;
      const found = ed.sceneRootForObject(o);
      if (found) return { type: 'scene', key: found.key, object: found.obj, hit };
    }
    return null;
  }

  function onWheel(e) { if (!ed.active) return; e.preventDefault(); ed.camHeight = clamp(ed.camHeight * (e.deltaY > 0 ? 1.08 : 0.92), 20, 1200); }

  function onPointerDown(e) {
    if (!ed.active) return; if (e.target.closest?.('.le-ui')) return;
    const pick = ed.pickAt(e.clientX, e.clientY);
    if (pick?.type === 'editor') {
      ed.sceneDrag = null;
      ed.select(pick.id);
      const item = ed.selected();
      if (ed.tool === 'move') {
        ed.moveDragging = true;
        ed.movePlane.set(new THREE.Vector3(0, 1, 0), -(item?.y || 0));
      } else if (ed.tool === 'rotate' || ed.tool === 'tilt') {
        ed.rotateDragging = true;
        ed.transformDrag = {
          x: e.clientX, y: e.clientY, mode: ed.tool,
          rx: Number(item?.rx) || 0, ry: Number(item?.ry) || 0, rz: Number(item?.rz) || 0
        };
      } else if (ed.tool === 'scale') {
        ed.scaleDragging = true;
        ed.transformDrag = {
          x: e.clientX,
          sx: Number(item?.sx) || 1, sy: Number(item?.sy) || 1, sz: Number(item?.sz) || 1
        };
      }
      return;
    }
    if (pick?.type === 'scene') {
      const key = pick.key || ed.keyForSceneRoot(pick.object);
      if (!key) return;
      ed.selectScene(key);
      if (ed.tool === 'select') return;
      const base = ed.sceneBase(key);
      const patch = ed.overrides[key] || emptyScenePatch();
      if (ed.tool === 'move') ed.movePlane.set(new THREE.Vector3(0, 1, 0), -base.p[1]);
      ed.sceneDrag = {
        key, mode: ed.tool, x: e.clientX, y: e.clientY,
        base: { p: base.p.slice(), q: base.q.slice(), s: base.s.slice() },
        rot: patch.rot.slice()
      };
      return;
    }
    ed.sceneDrag = null;
    ed.dragging = true; ed.dragLast = { x: e.clientX, y: e.clientY };
  }

  function onPointerMove(e) {
    if (!ed.active) return;
    if (ed.sceneDrag) {
      const key = ed.sceneDrag.key;
      if (ed.tool === 'move' && ed.sceneDrag.mode === 'move') {
        const rect = G.renderer.domElement.getBoundingClientRect();
        ed.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        ed.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        ed.raycaster.setFromCamera(ed.pointer, ed.editorCam);
        const pt = new THREE.Vector3();
        if (ed.raycaster.ray.intersectPlane(ed.movePlane, pt)) {
          ed.updateSceneOverride(key, {
            pos: [pt.x - ed.sceneDrag.base.p[0], pt.y - ed.sceneDrag.base.p[1], pt.z - ed.sceneDrag.base.p[2]]
          });
        }
        return;
      }
      if (ed.tool === 'scale' && ed.sceneDrag.mode === 'scale') {
        const factor = clamp(Math.exp((e.clientX - ed.sceneDrag.x) * 0.006), 0.02, 50);
        let scale = [factor, factor, factor];
        if (e.shiftKey) scale = [factor, 1, 1];
        else if (e.altKey) scale = [1, factor, 1];
        else if (e.ctrlKey || e.metaKey) scale = [1, 1, factor];
        ed.updateSceneOverride(key, { scale });
        return;
      }
      if (ed.tool === 'rotate' && ed.sceneDrag.mode === 'rotate') {
        const axis = e.shiftKey ? AXIS_X : e.altKey ? AXIS_Z : AXIS_Y;
        ed.qB.setFromAxisAngle(axis, (e.clientX - ed.sceneDrag.x) * 0.012);
        ed.qA.fromArray(ed.sceneDrag.rot).multiply(ed.qB);
        ed.updateSceneOverride(key, { rot: ed.qA.toArray() });
        return;
      }
      if (ed.tool === 'tilt' && ed.sceneDrag.mode === 'tilt') {
        ed.setSceneTilt(ed.sceneDrag.rot, (e.clientY - ed.sceneDrag.y) * 0.012, (e.clientX - ed.sceneDrag.x) * 0.012);
        return;
      }
      return;
    }
    if (ed.scaleDragging && ed.selectedId && ed.transformDrag) {
      const factor = Math.exp((e.clientX - ed.transformDrag.x) * 0.006);
      const next = (v) => clamp(v * factor, 0.05, 50);
      const patch = {};
      if (e.shiftKey) patch.sx = next(ed.transformDrag.sx);
      else if (e.ctrlKey || e.metaKey) patch.sz = next(ed.transformDrag.sz);
      else if (e.altKey) patch.sy = next(ed.transformDrag.sy);
      else {
        patch.sx = next(ed.transformDrag.sx);
        patch.sy = next(ed.transformDrag.sy);
        patch.sz = next(ed.transformDrag.sz);
      }
      ed.updateSelected(patch);
      return;
    }
    if (ed.rotateDragging && ed.selectedId && ed.transformDrag) {
      const dx = e.clientX - ed.transformDrag.x, dy = e.clientY - ed.transformDrag.y;
      if (ed.transformDrag.mode === 'rotate') ed.updateSelected({ ry: ed.transformDrag.ry + dx * 0.012 });
      else ed.updateSelected({ rx: ed.transformDrag.rx + dy * 0.012, rz: ed.transformDrag.rz + dx * 0.012 });
      return;
    }
    if (ed.moveDragging && ed.selectedId) {
      const rect = G.renderer.domElement.getBoundingClientRect();
      ed.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      ed.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      ed.raycaster.setFromCamera(ed.pointer, ed.editorCam);
      const pt = new THREE.Vector3();
      if (ed.raycaster.ray.intersectPlane(ed.movePlane, pt)) ed.updateSelected({ x: pt.x, z: pt.z });
      return;
    }
    if (!ed.dragging || !ed.dragLast) {
      if (!e.target.closest?.('.le-ui')) {
        const pick = ed.pickAt(e.clientX, e.clientY);
        const cursor = pick?.type === 'editor' || pick?.type === 'scene' ? (ed.tool === 'select' ? 'pointer' : 'grab') : 'default';
        G.renderer.domElement.style.cursor = cursor;
      }
      return;
    }
    const dx = e.clientX - ed.dragLast.x, dy = e.clientY - ed.dragLast.y;
    ed.dragLast = { x: e.clientX, y: e.clientY };
    const panScale = ed.camHeight * 0.0022;
    const cos = Math.cos(ed.camYaw), sin = Math.sin(ed.camYaw);
    ed.camTarget.x -= (dx * cos - dy * sin) * panScale;
    ed.camTarget.z -= (dx * sin + dy * cos) * panScale;
  }

  function onPointerUp() {
    ed.dragging = false; ed.dragLast = null;
    ed.moveDragging = false; ed.rotateDragging = false; ed.scaleDragging = false; ed.transformDrag = null; ed.sceneDrag = null;
    G.renderer.domElement.style.cursor = 'default';
  }

  function onKeyDown(e) {
    const code = editorKeyCode(e);
    ed.keys[code] = true;
    if (!ed.active) return;
    if (e.target && ['INPUT','TEXTAREA','SELECT'].includes(e.target.tagName)) return;
    if (code === 'Escape' || e.key === 'Escape') { ed.closeEditor(); e.preventDefault(); return; }
    if (isEditorDuplicate(e, code)) {
      if (ed.selectedSceneKey) ed.cloneSceneSelection();
      else ed.duplicateSelected();
      e.preventDefault(); return;
    }
    if (EDITOR_TOOLS[code]) { ed.tool = EDITOR_TOOLS[code]; ed.renderUI(); return; }
    if (isEditorRotate(code)) {
      if (ed.selectedSceneKey) { ed.rotateSceneSelected(AXIS_Y, Math.PI / 12); e.preventDefault(); }
      else {
        const item = ed.selected();
        if (item) { ed.updateSelected({ ry: (Number(item.ry) || 0) + Math.PI / 12 }); e.preventDefault(); }
      }
    }
    if (isEditorDelete(e, code)) {
      if (ed.selectedSceneKey) { ed.toggleSceneHidden(); e.preventDefault(); }
      else if (ed.selected()) { ed.deleteSelected(); e.preventDefault(); }
    }
  }

  function onKeyUp(e) { ed.keys[editorKeyCode(e)] = false; }

  ed.pickAt = pickAt;
  ed.onWheel = onWheel;
  ed.onPointerDown = onPointerDown;
  ed.onPointerMove = onPointerMove;
  ed.onPointerUp = onPointerUp;
  ed.onKeyDown = onKeyDown;
  ed.onKeyUp = onKeyUp;
}
