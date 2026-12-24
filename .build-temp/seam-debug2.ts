import { EXIT_LANE_HALF, exitClock, exitRibbonMid, sampleRoad } from '../js/engine/fork.ts';
import { createVectorField, EXIT_RIGHT } from '../js/engine/vectors.ts';

const clock = exitClock();
const field = createVectorField();
const spawn = {
  key: 'seam', nose: 0, yaw: EXIT_RIGHT.yaw, turnAt: clock.choiceAt, ownsFrom: clock.ownAfter, born: 10 + EXIT_LANE_HALF,
};
const road = (d: number) => sampleRoad({ forkDistance: d, half: 10, chosen: 1, baseOrigin: 0, endWeight: 1 });
const straight = () => ({ x: 0, dx: 0 });
const beforeS = clock.ownAfter - 0.02;
const afterS = clock.ownAfter + 0.02;
const beforeFrame = road(beforeS);
const afterFrame = road(afterS);
const beforeLat = exitRibbonMid(beforeFrame.local) ?? 0;
const common = { y: 0, nose: 0, branches: [spawn], turn: clock.turn };
const before = field.embed({ ...common, s: beforeS, lat: beforeLat, edges: beforeFrame.local, owned: [], origin: 0, ownedHere: false }, straight);
const after = field.embed({ ...common, s: afterS, lat: beforeLat, edges: afterFrame.local, owned: [spawn], origin: (beforeFrame.local.leftOuter + beforeFrame.local.leftInner) / 2, ownedHere: true }, straight);
console.log(JSON.stringify({ yaw: EXIT_RIGHT.yaw, beforeEdges: beforeFrame.local, beforeLat, before, after, dist: Math.hypot(after.x - before.x, after.z - before.z) }, null, 2));
