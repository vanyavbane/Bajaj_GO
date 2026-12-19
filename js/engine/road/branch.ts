/**
 * Единая бесшовная система ветвления дорог (без разделения на AuxLane + отдельный Ramp).
 *
 * Каждый узел ветвления (ForkNode) задаётся декларативным BranchSpec и описывает
 * ОДНУ непрерывную геометрическую поверхность от входа (u = 0) до полного
 * разделения веток (u = splitLengthM):
 *   - 'exit-right' — правый съезд под произвольным углом (30°…90°), с мостом или без
 *   - 'exit-left'  — левый съезд под произвольным углом (30°…90°)
 *   - 'y-fork'     — симметричная Y-развилка, расходящаяся на две полноценные трассы
 *
 * На выходе обе ветки (leftBranch, rightBranch) стыкуются по точным вершинам
 * и касательным последнего ряда ForkNode — стык сварной, без щелей, без
 * polygonOffset-костылей и без эвристических разрывов.
 */

import { Path, bend, straight } from './path.ts';
import type { PathPose, PathStart } from './path.ts';

export type BranchKind = 'exit-right' | 'exit-left' | 'y-fork';

export interface BranchSpec {
  id: string;
  kind: BranchKind;
  /** Угол отвода ветки (для y-fork — угол каждой ветки от оси), рад. */
  angleRad: number;
  /** Длина зоны расхождения (от начала расширения до разделения веток), м. */
  splitLengthM: number;
  /** Ширина островка безопасности (gore) в конце зоны расхождения, м. */
  goreWidthM: number;
  /** Число полос входного шоссе. */
  inLanes: number;
  /** Число полос левой выходной ветки. */
  leftLanes: number;
  /** Число полос правой выходной ветки. */
  rightLanes: number;
  /** Ширина одной полосы, м. */
  laneWidthM: number;
  /** Длина выходного поворота после зоны расхождения, м. */
  turnLengthM: number;
  /** Подъём эстакады на прямом ходе (0 — без моста), м. */
  overpassRiseM: number;
}

export const BRANCH_PRESETS: Record<string, BranchSpec> = {
  rightExit90: {
    id: 'rightExit90',
    kind: 'exit-right',
    angleRad: Math.PI / 2,
    splitLengthM: 180,
    goreWidthM: 4.5,
    inLanes: 4,
    leftLanes: 4,
    rightLanes: 1,
    laneWidthM: 4.75,
    turnLengthM: 280,
    overpassRiseM: 7.5,
  },
  rightExit45: {
    id: 'rightExit45',
    kind: 'exit-right',
    angleRad: Math.PI / 4,
    splitLengthM: 150,
    goreWidthM: 4.2,
    inLanes: 4,
    leftLanes: 4,
    rightLanes: 2,
    laneWidthM: 4.75,
    turnLengthM: 180,
    overpassRiseM: 0,
  },
  leftExit45: {
    id: 'leftExit45',
    kind: 'exit-left',
    angleRad: Math.PI / 4,
    splitLengthM: 150,
    goreWidthM: 4.2,
    inLanes: 4,
    leftLanes: 2,
    rightLanes: 4,
    laneWidthM: 4.75,
    turnLengthM: 180,
    overpassRiseM: 0,
  },
  yFork: {
    id: 'yFork',
    kind: 'y-fork',
    angleRad: (28 * Math.PI) / 180,
    splitLengthM: 170,
    goreWidthM: 5.0,
    inLanes: 4,
    leftLanes: 2,
    rightLanes: 2,
    laneWidthM: 4.75,
    turnLengthM: 160,
    overpassRiseM: 0,
  },
};

/** Сглаживание C² (нулевые 1-я и 2-я производные на концах): плавный руль без рывков. */
function smootherstep(t: number): number {
  const u = Math.max(0, Math.min(1, t));
  return u * u * u * (u * (u * 6 - 15) + 10);
}

export interface WorldPoint {
  x: number;
  y: number;
  z: number;
}

/** Поперечное сечение узла ветвления в точке u ∈ [0, splitLengthM]. */
export interface ForkSlice {
  u: number;
  /** Левая и правая мировые кромки левой (или основной) ветки. */
  leftL: WorldPoint;
  leftR: WorldPoint;
  /** Левая и правая мировые кромки правой (или отходящей) ветки. */
  rightL: WorldPoint;
  rightR: WorldPoint;
  /** Координаты в локальной системе узла (lat от входной оси). */
  leftLatL: number;
  leftLatR: number;
  rightLatL: number;
  rightLatR: number;
  /** Зазор островка безопасности (gore): >0, когда ветки уже разошлись. */
  goreGapM: number;
  /** Ось середины островка в локальных метрах от входной оси. */
  goreMidLat: number;
  /** True, если ветки ещё соприкасаются (единый сплошной асфальт). */
  merged: boolean;
}

export interface BranchExit {
  side: 'left' | 'right';
  start: PathStart;
  widthM: number;
  lanes: number;
  path: Path;
}

/**
 * Бесшовный узел ветвления дорог.
 * Хранит единую параметризацию расхождения [0, splitLengthM] и две
 * сварные выходные ветки (leftBranch, rightBranch), начинающиеся точно
 * на выходных позах узла.
 */
export class ForkNode {
  readonly spec: BranchSpec;
  readonly origin: PathStart;
  /** u, на котором зазор островка безопасности впервые превышает 0.1 м. */
  readonly goreOpenU: number;
  /** u, на котором зазор достигает половины goreWidthM (точка выбора и тумбы). */
  readonly noseU: number;
  readonly leftBranch: BranchExit;
  readonly rightBranch: BranchExit;

  private readonly fx: number;
  private readonly fz: number;
  private readonly rx: number;
  private readonly rz: number;

  constructor(origin: PathStart, spec: BranchSpec) {
    this.origin = { ...origin };
    this.spec = { ...spec };
    this.fx = Math.sin(origin.heading);
    this.fz = -Math.cos(origin.heading);
    this.rx = -this.fz;
    this.rz = this.fx;

    // Находим точные u открытия зазора и носа островка бисекцией.
    this.goreOpenU = this.findUForGap(0.15);
    this.noseU = this.findUForGap(Math.min(2.2, spec.goreWidthM * 0.55));

    // Выходные позы обеих веток — строго из последнего среза u = splitLengthM.
    const end = this.slice(spec.splitLengthM);
    const prev = this.slice(Math.max(0, spec.splitLengthM - 1));

    const buildExit = (
      side: 'left' | 'right',
      lEnd: WorldPoint,
      rEnd: WorldPoint,
      lPrev: WorldPoint,
      rPrev: WorldPoint,
      lanes: number,
      turnSign: number,
    ): BranchExit => {
      const cx = (lEnd.x + rEnd.x) * 0.5;
      const cz = (lEnd.z + rEnd.z) * 0.5;
      const px = (lPrev.x + rPrev.x) * 0.5;
      const pz = (lPrev.z + rPrev.z) * 0.5;
      const heading = Math.atan2(cx - px, -(cz - pz));
      const start: PathStart = { x: cx, z: cz, heading };
      const turnAngle = turnSign * this.remainingTurnAngle(side, heading);
      const pieces = Math.abs(turnAngle) > 0.02
        ? [bend(turnAngle, spec.turnLengthM), straight(180)]
        : [straight(spec.turnLengthM + 180)];
      return {
        side,
        start,
        widthM: lanes * spec.laneWidthM,
        lanes,
        path: Path.build(start, pieces),
      };
    };

    const leftTurnSign = spec.kind === 'exit-left' || spec.kind === 'y-fork' ? -1 : 0;
    const rightTurnSign = spec.kind === 'exit-right' || spec.kind === 'y-fork' ? 1 : 0;

    this.leftBranch = buildExit('left', end.leftL, end.leftR, prev.leftL, prev.leftR, spec.leftLanes, leftTurnSign);
    this.rightBranch = buildExit('right', end.rightL, end.rightR, prev.rightL, prev.rightR, spec.rightLanes, rightTurnSign);
  }

  private remainingTurnAngle(side: 'left' | 'right', exitHeading: number): number {
    const delta = Math.abs(Math.atan2(Math.sin(exitHeading - this.origin.heading), Math.cos(exitHeading - this.origin.heading)));
    if (this.spec.kind === 'y-fork') return Math.max(0, this.spec.angleRad - delta);
    if (this.spec.kind === 'exit-right' && side === 'right') return Math.max(0, this.spec.angleRad - delta);
    if (this.spec.kind === 'exit-left' && side === 'left') return Math.max(0, this.spec.angleRad - delta);
    return 0;
  }

  private findUForGap(targetGap: number): number {
    let lo = 0;
    let hi = this.spec.splitLengthM;
    for (let i = 0; i < 30; i++) {
      const mid = (lo + hi) * 0.5;
      if (this.slice(mid).goreGapM < targetGap) lo = mid;
      else hi = mid;
    }
    return (lo + hi) * 0.5;
  }

  private toWorld(u: number, lat: number, y = 0): WorldPoint {
    return {
      x: this.origin.x + this.fx * u + this.rx * lat,
      y,
      z: this.origin.z + this.fz * u + this.rz * lat,
    };
  }

  /**
   * Поперечный срез узла в точке u ∈ [0, splitLengthM].
   * Обе ветки непрерывно раскрываются и расходятся с C²-гладкостью.
   */
  slice(u: number): ForkSlice {
    const s = this.spec;
    const clampedU = Math.max(0, Math.min(s.splitLengthM, u));
    const t = clampedU / Math.max(1, s.splitLengthM);
    const openT = smootherstep(Math.min(1, t / 0.42));
    const peelT = smootherstep(Math.max(0, (t - 0.28) / 0.72));

    const inHalf = (s.inLanes * s.laneWidthM) * 0.5;
    const leftW = s.leftLanes * s.laneWidthM;
    const rightW = s.rightLanes * s.laneWidthM;

    let leftLatL = -inHalf;
    let leftLatR = inHalf;
    let rightLatL = inHalf;
    let rightLatR = inHalf;

    if (s.kind === 'exit-right') {
      // Левая ветка — основное шоссе прямо, правая плавно раскрывается и отходит вправо.
      leftLatL = -inHalf;
      leftLatR = inHalf;
      const gap = peelT * s.goreWidthM;
      rightLatL = inHalf + gap;
      rightLatR = rightLatL + rightW * openT;
    } else if (s.kind === 'exit-left') {
      // Правая ветка — основное шоссе прямо, левая плавно раскрывается и отходит влево.
      rightLatL = -inHalf;
      rightLatR = inHalf;
      const gap = peelT * s.goreWidthM;
      leftLatR = -inHalf - gap;
      leftLatL = leftLatR - leftW * openT;
    } else {
      // Симметричная Y-развилка: шоссе расходится влево и вправо от центральной оси.
      const halfGap = peelT * s.goreWidthM * 0.5;
      leftLatR = -halfGap;
      leftLatL = leftLatR - leftW;
      rightLatL = halfGap;
      rightLatR = rightLatL + rightW;
    }

    const goreGapM = Math.max(0, rightLatL - leftLatR);
    const goreMidLat = (leftLatR + rightLatL) * 0.5;
    return {
      u: clampedU,
      leftL: this.toWorld(clampedU, leftLatL),
      leftR: this.toWorld(clampedU, leftLatR),
      rightL: this.toWorld(clampedU, rightLatL),
      rightR: this.toWorld(clampedU, rightLatR),
      leftLatL,
      leftLatR,
      rightLatL,
      rightLatR,
      goreGapM,
      goreMidLat,
      merged: goreGapM < 0.08,
    };
  }

  /** Выбор ветки по боковому смещению lat на выходе узла. */
  chooseBranch(lat: number): 'left' | 'right' {
    const end = this.slice(this.spec.splitLengthM);
    return lat < end.goreMidLat ? 'left' : 'right';
  }

  /** Мировая поза на выбранной ветке после узла (u >= splitLengthM). */
  branchPose(side: 'left' | 'right', sAfterSplit: number): PathPose {
    const b = side === 'left' ? this.leftBranch : this.rightBranch;
    return b.path.pose(Math.max(0, sAfterSplit));
  }
}
