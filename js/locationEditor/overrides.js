/** Правки уже стоящих объектов карты: сдвиг, масштаб, поворот, скрытие. */
import * as THREE from 'three';
import {
  clamp,
  emptyScenePatch,
  vecNear,
  quatNear
} from './patch.js';

export function attachOverrides(ed) {
  function scenePatch(key, create = false) {
    if (!ed.overrides[key] && create) ed.overrides[key] = emptyScenePatch();
    return ed.overrides[key] || null;
  }

  function applyOverrideFor(key, patch, force = false) {
    if (!key || !patch) return;
    const obj = ed.findSceneObjectByKey(key);
    if (!obj) return;
    let rt = ed.overrideRuntime.get(key);
    const cur = {
      p: obj.position.toArray(), q: obj.quaternion.toArray(),
      s: obj.scale.toArray(), v: obj.visible
    };
    const sameAsApplied = rt?.applied && vecNear(cur.p, rt.applied.p) && quatNear(cur.q, rt.applied.q)
      && vecNear(cur.s, rt.applied.s) && cur.v === rt.applied.v;
    if (!rt || (!force && !sameAsApplied)) {
      rt = { base: { p: cur.p, q: cur.q, s: cur.s, v: cur.v }, applied: null };
    }
    obj.position.set(
      rt.base.p[0] + patch.pos[0],
      rt.base.p[1] + patch.pos[1],
      rt.base.p[2] + patch.pos[2]
    );
    ed.qA.fromArray(rt.base.q).multiply(ed.qB.fromArray(patch.rot));
    obj.quaternion.copy(ed.qA);
    obj.scale.set(
      clamp(rt.base.s[0] * patch.scale[0], 0.01, 500),
      clamp(rt.base.s[1] * patch.scale[1], 0.01, 500),
      clamp(rt.base.s[2] * patch.scale[2], 0.01, 500)
    );
    obj.visible = !!rt.base.v && !patch.hidden;
    rt.applied = { p: obj.position.toArray(), q: obj.quaternion.toArray(), s: obj.scale.toArray(), v: obj.visible };
    ed.overrideRuntime.set(key, rt);
  }

  function applyOverrides() {
    for (const [key, patch] of Object.entries(ed.overrides)) ed.applyOverrideFor(key, patch);
  }

  function clearSceneOverride(key) {
    const rt = ed.overrideRuntime.get(key);
    const obj = ed.findSceneObjectByKey(key);
    if (rt && obj) {
      obj.position.fromArray(rt.base.p);
      obj.quaternion.fromArray(rt.base.q);
      obj.scale.fromArray(rt.base.s);
      obj.visible = rt.base.v;
    }
    delete ed.overrides[key];
    ed.overrideRuntime.delete(key);
    ed.saveOverrides();
  }

  function sceneBase(key) {
    return ed.overrideRuntime.get(key)?.base || {
      p: ed.findSceneObjectByKey(key)?.position.toArray() || [0, 0, 0],
      q: ed.findSceneObjectByKey(key)?.quaternion.toArray() || [0, 0, 0, 1],
      s: ed.findSceneObjectByKey(key)?.scale.toArray() || [1, 1, 1]
    };
  }

  function updateSceneOverride(key, patchPart) {
    const patch = ed.scenePatch(key, true);
    if (!patch) return;
    Object.assign(patch, patchPart);
    ed.applyOverrideFor(key, patch, true);
    ed.saveOverrides();
    if (key === ed.selectedSceneKey) { ed.syncSelectionVisual(); ed.renderUI(); }
  }

  function updateSceneSelected(patchPart) {
    if (!ed.selectedSceneKey) return;
    ed.updateSceneOverride(ed.selectedSceneKey, patchPart);
  }

  function setSceneRotation(axis, angle, baseRot) {
    if (!ed.selectedSceneKey) return;
    ed.qA.fromArray(baseRot || ed.scenePatch(ed.selectedSceneKey, true)?.rot || [0, 0, 0, 1]);
    ed.qB.setFromAxisAngle(axis, angle);
    ed.qA.multiply(ed.qB);
    ed.updateSceneSelected({ rot: ed.qA.toArray() });
  }

  function setSceneTilt(baseRot, rx, rz) {
    if (!ed.selectedSceneKey) return;
    ed.qA.fromArray(baseRot);
    ed.qB.setFromEuler(new THREE.Euler(rx, 0, rz, 'YXZ'));
    ed.qA.multiply(ed.qB);
    ed.updateSceneSelected({ rot: ed.qA.toArray() });
  }

  function rotateSceneSelected(axis, angle) {
    if (!ed.selectedSceneKey) return;
    const patch = ed.scenePatch(ed.selectedSceneKey, true);
    if (!patch) return;
    ed.qB.fromArray(patch.rot).multiply(ed.qA.setFromAxisAngle(axis, angle));
    ed.updateSceneSelected({ rot: ed.qB.toArray() });
  }

  function restoreSceneBases() {
    for (const [key, rt] of ed.overrideRuntime) {
      const obj = ed.findSceneObjectByKey(key);
      if (!obj) continue;
      obj.position.fromArray(rt.base.p);
      obj.quaternion.fromArray(rt.base.q);
      obj.scale.fromArray(rt.base.s);
      obj.visible = rt.base.v;
    }
    ed.overrideRuntime.clear();
  }

  function toggleSceneHidden() {
    if (!ed.selectedSceneKey) return;
    const patch = ed.scenePatch(ed.selectedSceneKey, true);
    patch.hidden = !patch.hidden;
    ed.applyOverrideFor(ed.selectedSceneKey, patch, true);
    ed.saveOverrides(); ed.syncSelectionVisual(); ed.renderUI();
  }

  ed.scenePatch = scenePatch;
  ed.applyOverrideFor = applyOverrideFor;
  ed.applyOverrides = applyOverrides;
  ed.clearSceneOverride = clearSceneOverride;
  ed.sceneBase = sceneBase;
  ed.updateSceneOverride = updateSceneOverride;
  ed.updateSceneSelected = updateSceneSelected;
  ed.setSceneRotation = setSceneRotation;
  ed.setSceneTilt = setSceneTilt;
  ed.rotateSceneSelected = rotateSceneSelected;
  ed.restoreSceneBases = restoreSceneBases;
  ed.toggleSceneHidden = toggleSceneHidden;
}
