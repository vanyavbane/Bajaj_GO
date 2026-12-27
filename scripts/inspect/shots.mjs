/**
 * Декларативные ракурсы съёмки для визуального инспектора развязок и дорог.
 * Чтобы добавить новый ракурс — достаточно дописать один объект в SHOT_PRESETS.
 * Каждая функция `camera(ctx)` выполняется в браузере и возвращает `{ pos, look, fov?, up? }`.
 */

/** @type {Record<string, { title: string, desc: string, camera: string, atMerge?: boolean }>} `atMerge` — снимать, когда байк доехал до слияния */
export const SHOT_PRESETS = {
  'gore-closeup': {
    title: 'Клин вблизи',
    desc: 'Вид сзади-справа прямо на стык полосы торможения H1 и съезда R2',
    camera: `(ctx) => ({
      pos: ctx.rel(ctx.pGore, ctx.pPose, -18, 4.0, 2.5),
      look: ctx.rel(ctx.pGore, ctx.pPose, 4, 0.2, 2.5),
      fov: 52,
    })`,
  },
  'gore-overhead': {
    title: 'Клин сверху (ортогонально)',
    desc: 'Строго сверху над стыком H1→R2: видны все швы, разметка и штриховка',
    camera: `(ctx) => ({
      pos: ctx.rel(ctx.pGore, ctx.pPose, 1, 28, 2),
      look: ctx.rel(ctx.pGore, ctx.pPose, 1, 0, 2),
      fov: 50,
      up: [ctx.pPose.fx, 0, ctx.pPose.fz],
    })`,
  },
  'gore-angle': {
    title: 'Развязка 3/4',
    desc: 'Высокий общий вид на развилку, клин, щит, отбойники и начало съезда',
    camera: `(ctx) => ({
      pos: ctx.rel(ctx.pGore, ctx.pPose, -28, 16, 12),
      look: ctx.rel(ctx.pGore, ctx.pPose, 16, 0.5, 4),
      fov: 56,
    })`,
  },
  'ramp-mid': {
    title: 'Середина съезда',
    desc: 'Вид по ходу однополосного съезда R2 в повороте',
    camera: `(ctx) => {
      if (!ctx.ramp) return null;
      const s = ctx.rampGoreS + 160;
      const p = ctx.ramp.embed(s, 0);
      const pose = ctx.ramp.pose(s);
      return {
        pos: ctx.rel(p, pose, -14, 3.6, 0),
        look: ctx.rel(p, pose, 18, 0.5, 0),
        fov: 55,
      };
    }`,
  },
  'merge-overhead': {
    atMerge: true,
    title: 'Слияние R2 → B сверху',
    desc: 'Вид строго сверху на выход съезда R2 в разгонную полосу шоссе B',
    camera: `(ctx) => {
      if (!ctx.ramp) return null;
      const s = ctx.ix.zone.ix.mergeS;
      const p = ctx.ramp.embed(s, 0);
      const pose = ctx.ramp.pose(s);
      return {
        pos: ctx.rel(p, pose, 0, 34, 0),
        look: ctx.rel(p, pose, 0, 0, 0),
        fov: 50,
        up: [pose.fx, 0, pose.fz],
      };
    }`,
  },
  'bridge-side': {
    title: 'Мост развязки',
    desc: 'Вид 3/4 на путепровод шоссе A над шоссе B, опоры и просвет',
    camera: `(ctx) => {
      const { over, overS } = ctx.ix.zone.laid.crossing;
      const p = over.embed(overS, 0);
      const pose = over.pose(overS);
      return {
        pos: ctx.rel(p, pose, -32, 14, 24),
        look: ctx.rel(p, pose, 0, 3.5, 0),
        fov: 54,
      };
    }`,
  },
};

export const DEFAULT_SHOTS = Object.keys(SHOT_PRESETS);

export const TOD_PRESETS = {
  day: 0.12,
  sunset: 0.44,
  night: 0.72,
};
