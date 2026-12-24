import { EXIT_LANE_HALF, exitClock, exitRibbonMid, sampleRoad } from '../js/engine/fork.ts';
import { createVectorField, openCourse, RIGHT_FORK, courseLayoutOf } from '../js/engine/vectors.ts';

const clock = exitClock();
const field = createVectorField();
const spawn = {
  key: 'seam', nose: 0, yaw: 0.18, turnAt: clock.choiceAt, ownsFrom: clock.ownAfter, born: 10 + EXIT_LANE_HALF,
};
const road = (d: number) => sampleRoad({ forkDistance: d, half: 10, chosen: 1, baseOrigin: 0, endWeight: 1 });
const centerAt = (s: number) => exitRibbonMid(road(s).local) ?? 0;
const straight = () => ({ x: 0, dx: 0 });
const beforeS = clock.ownAfter - 0.02;
const afterS = clock.ownAfter + 0.02;
const beforeFrame = road(beforeS);
const afterFrame = road(afterS);
const common = { y: 0, nose: 0, branches: [spawn], turn: clock.turn, centerAt };
const before = field.embed({ ...common, s: beforeS, lat: centerAt(beforeS), edges: beforeFrame.local, owned: [], origin: 0, ownedHere: false }, straight);
const after = field.embed({ ...common, s: afterS, lat: centerAt(afterS), edges: afterFrame.local, owned: [spawn], origin: centerAt(afterS), ownedHere: true }, straight);
console.log(JSON.stringify({
  clock,
  beforeEdges: beforeFrame.local,
  afterEdges: afterFrame.local,
  centers: [centerAt(beforeS), centerAt(afterS)],
  before, after,
  dist: Math.hypot(after.x - before.x, after.z - before.z),
}, null, 2));
