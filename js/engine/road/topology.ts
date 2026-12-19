/**
 * Декларативный граф дорог (RoadTopology) на базе бесшовных узлов ForkNode.
 *
 * Заменяет жёсткую схему «только правый 90° съезд + AuxLane + Ramp» на
 * масштабируемый граф, где любая трасса может ветвиться вправо, влево или
 * симметричной Y-развилкой, а каждая выходная ветка — снова переходить
 * в шоссе и следующие развилки.
 */

import { ForkNode } from './branch.ts';
import type { BranchSpec } from './branch.ts';
import { Path, straight } from './path.ts';
import type { PathPiece, PathPose, PathStart } from './path.ts';

export interface SegmentNode {
  kind: 'segment';
  id: string;
  path: Path;
  lanes: number;
  laneWidthM: number;
  biome: number;
  /** Следующий узел (сегмент или развилка), если подключён. */
  nextId: string | null;
}

export interface ForkGraphNode {
  kind: 'fork';
  id: string;
  fork: ForkNode;
  biome: number;
  /** Подключённые выходные сегменты (левая и правая ветки). */
  leftNextId: string | null;
  rightNextId: string | null;
}

export type TopologyNode = SegmentNode | ForkGraphNode;

export interface TopologyRide {
  nodeId: string;
  s: number;
  lat: number;
}

export interface TopologyTransition {
  fromNodeId: string;
  toNodeId: string;
  branch?: 'left' | 'right';
}

export interface AdvanceResult {
  ride: TopologyRide;
  transitions: TopologyTransition[];
}

export class RoadTopology {
  private readonly nodes = new Map<string, TopologyNode>();
  private serial = 0;

  private nextId(prefix: string): string {
    this.serial += 1;
    return `${prefix}_${this.serial}`;
  }

  get(id: string): TopologyNode {
    const node = this.nodes.get(id);
    if (!node) throw new Error(`RoadTopology: неизвестный узел ${id}`);
    return node;
  }

  all(): TopologyNode[] {
    return [...this.nodes.values()];
  }

  forks(): ForkGraphNode[] {
    return this.all().filter((n): n is ForkGraphNode => n.kind === 'fork');
  }

  segments(): SegmentNode[] {
    return this.all().filter((n): n is SegmentNode => n.kind === 'segment');
  }

  /** Добавляет дорожный сегмент (прямой или с поворотами) от заданного старта. */
  addSegment(opts: {
    start: PathStart;
    pieces: PathPiece[];
    lanes: number;
    laneWidthM?: number;
    biome?: number;
    id?: string;
  }): SegmentNode {
    const id = opts.id ?? this.nextId('seg');
    const path = Path.build(opts.start, opts.pieces);
    const node: SegmentNode = {
      kind: 'segment',
      id,
      path,
      lanes: opts.lanes,
      laneWidthM: opts.laneWidthM ?? 4.75,
      biome: opts.biome ?? 0,
      nextId: null,
    };
    this.nodes.set(id, node);
    return node;
  }

  /**
   * Подключает бесшовный ForkNode к концу сегмента `fromSegmentId` и сразу
   * создаёт выходные сварные сегменты для левой и правой веток.
   */
  attachFork(
    fromSegmentId: string,
    spec: BranchSpec,
    opts?: {
      leftBiome?: number;
      rightBiome?: number;
      leftTailM?: number;
      rightTailM?: number;
      id?: string;
    },
  ): { forkNode: ForkGraphNode; left: SegmentNode; right: SegmentNode } {
    const prev = this.get(fromSegmentId);
    if (prev.kind !== 'segment') {
      throw new Error(`RoadTopology: attachFork ожидает segment, получен ${prev.kind}`);
    }
    if (prev.nextId !== null) {
      throw new Error(`RoadTopology: у сегмента ${fromSegmentId} уже есть продолжение ${prev.nextId}`);
    }

    const endPose = prev.path.pose(prev.path.length);
    const forkStart: PathStart = {
      x: endPose.x,
      z: endPose.z,
      heading: endPose.heading,
    };
    const fork = new ForkNode(forkStart, spec);
    const forkId = opts?.id ?? this.nextId('fork');

    const leftId = this.nextId('seg');
    const rightId = this.nextId('seg');

    const leftSeg: SegmentNode = {
      kind: 'segment',
      id: leftId,
      path: fork.leftBranch.path,
      lanes: spec.leftLanes,
      laneWidthM: spec.laneWidthM,
      biome: opts?.leftBiome ?? prev.biome,
      nextId: null,
    };
    const rightSeg: SegmentNode = {
      kind: 'segment',
      id: rightId,
      path: fork.rightBranch.path,
      lanes: spec.rightLanes,
      laneWidthM: spec.laneWidthM,
      biome: opts?.rightBiome ?? prev.biome,
      nextId: null,
    };

    const forkNode: ForkGraphNode = {
      kind: 'fork',
      id: forkId,
      fork,
      biome: prev.biome,
      leftNextId: leftId,
      rightNextId: rightId,
    };

    prev.nextId = forkId;
    this.nodes.set(forkId, forkNode);
    this.nodes.set(leftId, leftSeg);
    this.nodes.set(rightId, rightSeg);

    // Если запрошен дополнительный прямой хвост после выхода — достраиваем его отдельным сегментом.
    let finalLeft = leftSeg;
    if (opts?.leftTailM && opts.leftTailM > 0) {
      const tailEnd = leftSeg.path.pose(leftSeg.path.length);
      const tail = this.addSegment({
        start: { x: tailEnd.x, z: tailEnd.z, heading: tailEnd.heading },
        pieces: [straight(opts.leftTailM)],
        lanes: leftSeg.lanes,
        laneWidthM: leftSeg.laneWidthM,
        biome: leftSeg.biome,
      });
      leftSeg.nextId = tail.id;
      finalLeft = tail;
    }

    let finalRight = rightSeg;
    if (opts?.rightTailM && opts.rightTailM > 0) {
      const tailEnd = rightSeg.path.pose(rightSeg.path.length);
      const tail = this.addSegment({
        start: { x: tailEnd.x, z: tailEnd.z, heading: tailEnd.heading },
        pieces: [straight(opts.rightTailM)],
        lanes: rightSeg.lanes,
        laneWidthM: rightSeg.laneWidthM,
        biome: rightSeg.biome,
      });
      rightSeg.nextId = tail.id;
      finalRight = tail;
    }

    return { forkNode, left: finalLeft, right: finalRight };
  }

  /** Возвращает мировую позу (позицию и базис) для состояния поездки. */
  poseOf(ride: TopologyRide): PathPose {
    const node = this.get(ride.nodeId);
    if (node.kind === 'segment') {
      const p = node.path.pose(ride.s);
      return {
        x: p.x + p.rx * ride.lat,
        y: p.y,
        z: p.z + p.rz * ride.lat,
        heading: p.heading,
        fx: p.fx,
        fz: p.fz,
        rx: p.rx,
        rz: p.rz,
        curvature: p.curvature,
      };
    }
    const u = Math.max(0, Math.min(node.fork.spec.splitLengthM, ride.s));
    const o = node.fork.origin;
    const fx = Math.sin(o.heading);
    const fz = -Math.cos(o.heading);
    const rx = -fz;
    const rz = fx;
    return {
      x: o.x + fx * u + rx * ride.lat,
      y: 0,
      z: o.z + fz * u + rz * ride.lat,
      heading: o.heading,
      fx,
      fz,
      rx,
      rz,
      curvature: 0,
    };
  }

  /**
   * Продвигает поездку на `ds` метров вперёд по графу с бесшовным переходом
   * через ForkNode и точным пересчётом поперечной координаты `lat` в систему
   * выбранной выходной ветки.
   */
  advance(ride: TopologyRide, ds: number): AdvanceResult {
    let current: TopologyRide = { ...ride };
    let remaining = ds;
    const transitions: TopologyTransition[] = [];

    for (let guard = 0; guard < 16 && remaining > 0; guard++) {
      const node = this.get(current.nodeId);
      if (node.kind === 'segment') {
        const len = node.path.length;
        if (current.s + remaining < len || !node.nextId) {
          current = {
            ...current,
            s: Math.min(len, current.s + remaining),
          };
          remaining = 0;
        } else {
          const used = Math.max(0, len - current.s);
          remaining -= used;
          const nextId = node.nextId;
          transitions.push({ fromNodeId: current.nodeId, toNodeId: nextId });
          current = { nodeId: nextId, s: 0, lat: current.lat };
        }
      } else {
        const len = node.fork.spec.splitLengthM;
        if (current.s + remaining < len) {
          current = { ...current, s: current.s + remaining };
          remaining = 0;
        } else {
          const used = Math.max(0, len - current.s);
          remaining -= used;
          const side = node.fork.chooseBranch(current.lat);
          const nextId = side === 'left' ? node.leftNextId : node.rightNextId;
          if (!nextId) {
            current = { ...current, s: len };
            remaining = 0;
          } else {
            const endSlice = node.fork.slice(len);
            const branchCenter =
              side === 'left'
                ? (endSlice.leftLatL + endSlice.leftLatR) * 0.5
                : (endSlice.rightLatL + endSlice.rightLatR) * 0.5;
            const localLat = current.lat - branchCenter;
            transitions.push({ fromNodeId: current.nodeId, toNodeId: nextId, branch: side });
            current = { nodeId: nextId, s: 0, lat: localLat };
          }
        }
      }
    }

    return { ride: current, transitions };
  }
}
