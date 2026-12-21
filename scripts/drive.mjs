// Водитель для проверок развязки (interchange, longrun): код страницы, вставляется
// в начало сценария. Рулит клавишами, как игрок.
export const DRIVER = `
  const B = window.__bajaj, G = B.G;
  /** Ставит байк за 150 м до отхода в нужную полосу и даёт газ. */
  const approach = (mode, speed) => {
    const ix = G.roads.interchange();
    const branch = ix.zone.branch;
    const lanes = G.roads.withLanes(G.playerS);
    const outer = lanes.at(-1).offset;
    const lat = mode === 'exit' ? (branch.side === -1 ? -Math.abs(outer) : outer) : lanes[0].offset;
    B.teleport(G.playerS + ix.divergeIn - 150, lat);
    G.speed = speed;
    B.setKeys({ gas: true, brake: false, left: false, right: false });
    return { ix, branch };
  };
  /** Держит полосу: на съезд — через полосу торможения, прямо — в левой попутной. */
  const steer = (mode, road) => {
    const sec = G.roads.section(G.playerS);
    const aux = sec.lanes.find((l) => l.aux);
    const core = sec.lanes.filter((l) => l.direction === 'with' && !l.aux);
    let want = mode === 'exit' ? (aux && aux.aux === 'decel' ? aux.offset : core.at(-1).offset) : core[0].offset;
    if (road.kind === 'ramp') want = 0;
    if (aux && aux.aux === 'accel') want = core.at(-1).offset;
    B.setKeys({ right: G.laneOffset < want - 0.35, left: G.laneOffset > want + 0.35 });
    return aux;
  };
`;
