/**
 * Редактор локаций.
 * Общее состояние — один объект. Ключи карты, правки, выделение, камера,
 * мышь и панель лежат в соседних файлах и пишут в него.
 */
import * as THREE from 'three';
import './editor.css';
import { G } from '../state.js';
import { attachOverrides } from './overrides.js';
import { attachPointer } from './pointer.js';
import { attachSceneKeys } from './sceneKeys.js';
import { attachSelection } from './selection.js';
import { attachSession } from './session.js';
import { attachStore } from './store.js';
import { attachUi } from './ui.js';
import { attachView } from './view.js';

export function initLocationEditor() {
  const ed = /** @type {any} */ ({
    items: [],
    selectedId: null,
    tool: 'select',
    catalogOpen: true,
    active: false,
    rootEl: null,
    camTarget: new THREE.Vector3(0, 0, 0),
    camHeight: 180,
    camYaw: 0,
    camPitch: -1.25,
    dragging: false,
    dragLast: null,
    keys: {},
    moveDragging: false,
    movePlane: new THREE.Plane(new THREE.Vector3(0, 1, 0), 0),
    rotateDragging: false,
    scaleDragging: false,
    transformDrag: null,
    sceneDrag: null,
    selectionBox: null,
    selectionRing: null,
    hiddenUi: [],
    selectedSceneKey: null,
    editorTab: 'objects',
    sceneSearch: '',
    overrides: {},
    overrideRuntime: new Map(),
    thumbCache: new Map(),
    qA: new THREE.Quaternion(),
    qB: new THREE.Quaternion(),
    raycaster: new THREE.Raycaster(),
    pointer: new THREE.Vector2(),
    editorS: G.playerS || 0,
    byId: new Map()
  });

  ed.group = new THREE.Group();
  ed.group.name = 'location-editor';
  G.scene.add(ed.group);

  ed.editorCam = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.5, 5000);
  ed.editorCam.position.set(0, 180, 0);
  G.editorCamera = ed.editorCam;

  attachSceneKeys(ed);
  attachStore(ed);
  attachOverrides(ed);
  attachSelection(ed);
  attachView(ed);
  attachPointer(ed);
  attachUi(ed);
  attachSession(ed);

  ed.load();
  ed.loadOverrides();
  ed.rebuild();
  G.applyLocationEditorOverrides = ed.applyOverrides;
  G.openLocationEditor = () => ed.openEditor();
  G.updateLocationEditor = (dt) => ed.tick(dt);
  G.onEditorResize = (w, h) => {
    ed.editorCam.aspect = w / h;
    ed.editorCam.updateProjectionMatrix();
  };
}
