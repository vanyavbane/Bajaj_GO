/** Камера редактора и перенос мира под неё. */
import {
  clamp
} from './patch.js';
import { G } from '../state.js';

export function attachView(ed) {
  function findBiomeS(biomeId) {
    const biomes = G.BIOMES || [];
    const idx = biomes.findIndex(b => b.id === biomeId);
    if (idx < 0) return G.playerS || 0;
    const start = Math.max(0, (G.playerS || 0) - 200);
    for (let s = start; s < start + 12000; s += 40) {
      if (G.roads) {
        const w = G.roads.weights(s); let dom = 0, best = -1;
        for (let i = 0; i < w.length; i++) if (w[i] > best) { best = w[i]; dom = i; }
        if (dom === idx && best > 0.55) return s;
      }
    }
    return G.playerS || 0;
  }

  function teleportToS(s) { const pose = G.roads ? G.roads.embed(s, 0) : null; ed.camTarget.set(pose ? pose.x : 0, 0, pose ? pose.z : s); }

  function teleportToBiome(id) { ed.teleportToS(ed.findBiomeS(id)); ed.renderUI(); }

  function teleportToPlayer() { if (G.bikeRoot) ed.camTarget.set(G.bikeRoot.position.x, 0, G.bikeRoot.position.z); else ed.teleportToS(G.playerS || 0); ed.renderUI(); }

  function updateEditorCam() {
    const h = clamp(ed.camHeight, 20, 1200); ed.camHeight = h;
    const back = Math.cos(ed.camPitch) * h * 0.35;
    const up = Math.sin(-ed.camPitch) * h;
    ed.editorCam.position.set(ed.camTarget.x + Math.sin(ed.camYaw) * back, Math.max(15, up), ed.camTarget.z + Math.cos(ed.camYaw) * back);
    ed.editorCam.lookAt(ed.camTarget.x, 0, ed.camTarget.z);
  }

  function nearestSForPoint(x, z) {
    let bestS = ed.editorS, bestD = Infinity;
    for (let s = ed.editorS - 1200; s <= ed.editorS + 1200; s += 80) { const p = G.roads ? G.roads.embed(s, 0) : null; if (!p) continue; const d = (p.x-x)*(p.x-x)+(p.z-z)*(p.z-z); if (d < bestD) { bestD=d; bestS=s; } }
    for (let s = bestS - 120; s <= bestS + 120; s += 10) { const p = G.roads ? G.roads.embed(s, 0) : null; if (!p) continue; const d = (p.x-x)*(p.x-x)+(p.z-z)*(p.z-z); if (d < bestD) { bestD=d; bestS=s; } }
    return bestS;
  }

  function tick(dt) {
    if (!ed.active) return;
    const speed = (ed.camHeight * 0.8) * dt;
    const cos = Math.cos(ed.camYaw), sin = Math.sin(ed.camYaw);
    let mx = 0, mz = 0;
    if (ed.keys['KeyW'] || ed.keys['ArrowUp']) mz -= 1;
    if (ed.keys['KeyS'] || ed.keys['ArrowDown']) mz += 1;
    if (ed.keys['KeyA'] || ed.keys['ArrowLeft']) mx -= 1;
    if (ed.keys['KeyD'] || ed.keys['ArrowRight']) mx += 1;
    if (mx || mz) { ed.camTarget.x += (mx*cos - mz*sin)*speed; ed.camTarget.z += (mx*sin + mz*cos)*speed; }
    if (ed.keys['KeyQ']) ed.camYaw -= dt * 1.2;
    if (ed.keys['KeyE']) ed.camYaw += dt * 1.2;
    if (ed.keys['KeyF']) ed.camHeight = clamp(ed.camHeight + speed * 40, 20, 1200);
    if (ed.keys['KeyC']) ed.camHeight = clamp(ed.camHeight - speed * 40, 20, 1200);

    ed.editorS = ed.nearestSForPoint(ed.camTarget.x, ed.camTarget.z);
    const savedS = G.playerS; G.playerS = ed.editorS;
    if (G.updateBiome) G.updateBiome(0);
    if (G.updateRoadSurface) G.updateRoadSurface(ed.editorS);
    if (G.updateAtmosphereAndTimeOfDay) G.updateAtmosphereAndTimeOfDay(0, ed.editorS);
    if (G.updateRoadside) G.updateRoadside();
    if (G.updateMegaStructures) G.updateMegaStructures(0);
    if (G.updateForest) G.updateForest();
    if (G.updateMountain) G.updateMountain();
    if (G.updateEmbankment) G.updateEmbankment(0);
    if (G.updateCableBridge) G.updateCableBridge(0);
    G.playerS = savedS;
    ed.updateEditorCam();
  }

  ed.findBiomeS = findBiomeS;
  ed.teleportToS = teleportToS;
  ed.teleportToBiome = teleportToBiome;
  ed.teleportToPlayer = teleportToPlayer;
  ed.updateEditorCam = updateEditorCam;
  ed.nearestSForPoint = nearestSForPoint;
  ed.tick = tick;
}
