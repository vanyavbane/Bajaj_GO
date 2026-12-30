/* Ключи локализации для таблицы достижений (js/engine/progress/achievements.ts). */
import type { AchievementId } from '../engine/progress/achievements.js';
import type { Key } from './types.js';

export const ACHIEVEMENT_KEYS: Record<AchievementId, { title: Key; description: Key }> = {
  pilot: { title: 'achPilot', description: 'achPilotDesc' },
  closeCall: { title: 'achCloseCall', description: 'achCloseCallDesc' },
  dealer: { title: 'achDealer', description: 'achDealerDesc' },
  towCalled: { title: 'achTowCalled', description: 'achTowCalledDesc' },
  towRefused: { title: 'achTowRefused', description: 'achTowRefusedDesc' },
  collector: { title: 'achCollector', description: 'achCollectorDesc' },
  courier: { title: 'achCourier', description: 'achCourierDesc' },
  trucker: { title: 'achTrucker', description: 'achTruckerDesc' },
  petersburger: { title: 'achPetersburger', description: 'achPetersburgerDesc' },
  forester: { title: 'achForester', description: 'achForesterDesc' },
  disturber: { title: 'achDisturber', description: 'achDisturberDesc' },
  mountaineer: { title: 'achMountaineer', description: 'achMountaineerDesc' },
  mkadWarrior: { title: 'achMkadWarrior', description: 'achMkadWarriorDesc' },
  speedDemon: { title: 'achSpeedDemon', description: 'achSpeedDemonDesc' },
  leftTurner: { title: 'achLeftTurner', description: 'achLeftTurnerDesc' },
  wheelieRider: { title: 'achWheelieRider', description: 'achWheelieRiderDesc' },
  stoppieRider: { title: 'achStoppieRider', description: 'achStoppieRiderDesc' },
  flipper: { title: 'achFlipper', description: 'achFlipperDesc' },
  worm: { title: 'achWorm', description: 'achWormDesc' },
  mirrorWorld: { title: 'achMirrorWorld', description: 'achMirrorWorldDesc' },
  overdriveMaster: { title: 'achOverdriveMaster', description: 'achOverdriveMasterDesc' },
  traveler: { title: 'achTraveler', description: 'achTravelerDesc' },
};
