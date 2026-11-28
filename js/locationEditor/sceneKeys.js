/** Стабильный ключ объекта карты: слот дороги, декор биома, мост, пешеход. */
import { G } from '../state.js';

export function attachSceneKeys(ed) {
  function keyForSceneRoot(obj) {
    const slots = G.roadsideSlots || [];
    for (let i = 0; i < slots.length; i++) {
      const s = slots[i];
      if (obj === s.leftLamp) return `roadside:${i}:leftLamp`;
      if (obj === s.rightLamp) return `roadside:${i}:rightLamp`;
      if (obj === s.leftProp) return `roadside:${i}:leftProp`;
      if (obj === s.rightProp) return `roadside:${i}:rightProp`;
      if (s.billboard && obj === s.billboard.group) return `roadside:${i}:billboard`;
      if (s.portal && obj === s.portal.group) return `roadside:${i}:portal`;
    }
    const scenery = G.biomeScenery || [];
    for (let i = 0; i < scenery.length; i++) {
      const slot = scenery[i];
      for (const entry of slot.left || []) if (obj === entry.group) return `scenery:${i}:L:${entry.biome}`;
      for (const entry of slot.right || []) if (obj === entry.group) return `scenery:${i}:R:${entry.biome}`;
    }
    const mega = G.megaStructures || [];
    const mi = mega.indexOf(obj);
    if (mi >= 0) return `mega:${mi}`;
    const peds = G.pedestrians || [];
    for (let i = 0; i < peds.length; i++) if (peds[i]?.group === obj) return `ped:${i}`;
    return null;
  }

  function sceneRootForObject(obj) {
    let cur = obj;
    while (cur) {
      const key = ed.keyForSceneRoot(cur);
      if (key) return { key, obj: cur };
      if (cur === G.scene || cur === ed.group) break;
      cur = cur.parent;
    }
    return null;
  }

  function findSceneObjectByKey(key) {
    const parts = String(key || '').split(':');
    const idx = Number(parts[1]);
    if (parts[0] === 'roadside' && Number.isFinite(idx)) {
      const s = G.roadsideSlots?.[idx];
      if (!s) return null;
      if (parts[2] === 'leftLamp') return s.leftLamp;
      if (parts[2] === 'rightLamp') return s.rightLamp;
      if (parts[2] === 'leftProp') return s.leftProp;
      if (parts[2] === 'rightProp') return s.rightProp;
      if (parts[2] === 'billboard') return s.billboard?.group || null;
      if (parts[2] === 'portal') return s.portal?.group || null;
      return null;
    }
    if (parts[0] === 'scenery' && Number.isFinite(idx)) {
      const slot = G.biomeScenery?.[idx];
      if (!slot) return null;
      const list = parts[2] === 'L' ? slot.left : parts[2] === 'R' ? slot.right : null;
      if (!list) return null;
      const biome = Number(parts[3]);
      return list.find(e => Number(e.biome) === biome)?.group || null;
    }
    if (parts[0] === 'mega' && Number.isFinite(idx)) return G.megaStructures?.[idx] || null;
    if (parts[0] === 'ped' && Number.isFinite(idx)) return G.pedestrians?.[idx]?.group || null;
    return null;
  }

  ed.keyForSceneRoot = keyForSceneRoot;
  ed.sceneRootForObject = sceneRootForObject;
  ed.findSceneObjectByKey = findSceneObjectByKey;
}
