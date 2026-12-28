import type * as THREE from 'three';
import { populateBackAndRightProps } from './backProps.js';
import { attachGarageBillboard, refreshGarageBillboard } from './billboard.js';
import { populateLeftProps } from './leftProps.js';
import { createGarageRoom } from './room.js';
import { registerGarageOccluders, updateGarageVisibility } from './visibility.js';

/** Собирает 3D-комнату гаража со всем декором, билбордом и окклюзией камеры. */
export function createGarageEnvironment(): THREE.Group {
  const room = createGarageRoom();
  const shellCount = room.children.length;
  populateBackAndRightProps(room);
  populateLeftProps(room);
  attachGarageBillboard(room);
  registerGarageOccluders(room, shellCount);
  return room;
}

export { refreshGarageBillboard, updateGarageVisibility };
