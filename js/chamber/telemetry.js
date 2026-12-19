/* =========================================================================
 * ЧЕМБЕР: ВИЗУАЛИЗАЦИЯ ТЕЛЕМЕТРИИ (КРУГ СЦЕПЛЕНИЯ G-G + ОСЦИЛЛОГРАФ)
 * ========================================================================= */

const HISTORY_LEN = 220;

export function createTelemetryViz(ggCanvas, scopeCanvas) {
  const ggCtx = ggCanvas.getContext('2d');
  const scCtx = scopeCanvas.getContext('2d');
  /** @type {{ speed: number, lean: number, frontMm: number, rearMm: number }[]} */
  const history = [];

  function push(t) {
    history.push({
      speed: t.speedKmh,
      lean: t.leanDeg,
      frontMm: t.frontTravelMm,
      rearMm: t.rearTravelMm,
    });
    if (history.length > HISTORY_LEN) history.shift();
  }

  function clear() {
    history.length = 0;
  }

  function drawGG(t) {
    if (!ggCtx) return;
    const w = ggCanvas.width;
    const h = ggCanvas.height;
    const cx = w * 0.5;
    const cy = h * 0.52;
    const scale = 54; // пикселей на 1g
    ggCtx.clearRect(0, 0, w, h);

    // Сетка 0.5g и 1.0g.
    ggCtx.strokeStyle = 'rgba(148,163,184,0.22)';
    ggCtx.lineWidth = 1;
    for (const r of [0.5, 1.0]) {
      ggCtx.beginPath();
      ggCtx.arc(cx, cy, r * scale, 0, Math.PI * 2);
      ggCtx.stroke();
    }
    // Круг предельного сцепления μ.
    ggCtx.strokeStyle = 'rgba(56,189,248,0.55)';
    ggCtx.setLineDash([4, 3]);
    ggCtx.beginPath();
    ggCtx.arc(cx, cy, t.effectiveMu * scale, 0, Math.PI * 2);
    ggCtx.stroke();
    ggCtx.setLineDash([]);

    // Оси.
    ggCtx.strokeStyle = 'rgba(148,163,184,0.25)';
    ggCtx.beginPath();
    ggCtx.moveTo(cx - 75, cy);
    ggCtx.lineTo(cx + 75, cy);
    ggCtx.moveTo(cx, cy - 72);
    ggCtx.lineTo(cx, cy + 72);
    ggCtx.stroke();

    // Вектор текущих перегрузок.
    const px = cx + t.latG * scale;
    const py = cy - t.longG * scale;
    const color = t.tireUtilization > 0.9 ? '#ef4444' : t.tireUtilization > 0.7 ? '#f59e0b' : '#22c55e';
    ggCtx.strokeStyle = color;
    ggCtx.lineWidth = 2;
    ggCtx.beginPath();
    ggCtx.moveTo(cx, cy);
    ggCtx.lineTo(px, py);
    ggCtx.stroke();

    ggCtx.fillStyle = color;
    ggCtx.beginPath();
    ggCtx.arc(px, py, 4.5, 0, Math.PI * 2);
    ggCtx.fill();

    ggCtx.fillStyle = '#94a3b8';
    ggCtx.font = '10px monospace';
    ggCtx.fillText(`μ=${t.effectiveMu.toFixed(2)}`, 8, 14);
    ggCtx.fillText(`Шина ${(t.tireUtilization * 100).toFixed(0)}%`, w - 76, 14);
    ggCtx.fillText('ГАЗ', cx - 10, 14);
    ggCtx.fillText('ТОРМОЗ', cx - 20, h - 5);
  }

  function drawScope() {
    if (!scCtx) return;
    const w = scopeCanvas.width;
    const h = scopeCanvas.height;
    scCtx.clearRect(0, 0, w, h);

    // Три полосы: скорость (верх), крен (середина), подвеска F/R (низ).
    const bands = [
      { y: 0, bh: 58, label: 'Скорость (0–200 км/ч)', color: '#38bdf8', get: (p) => p.speed / 200 },
      { y: 62, bh: 58, label: 'Крен (−50…+50°)', color: '#a78bfa', get: (p) => 0.5 + p.lean / 100 },
      { y: 124, bh: 60, label: 'Вилка (зел) / Зад (оранж) 0–130 мм', color: '#22c55e', get: (p) => p.frontMm / 130 },
    ];

    scCtx.font = '10px monospace';
    for (const b of bands) {
      scCtx.strokeStyle = 'rgba(148,163,184,0.16)';
      scCtx.beginPath();
      scCtx.moveTo(0, b.y + b.bh);
      scCtx.lineTo(w, b.y + b.bh);
      scCtx.stroke();
      scCtx.fillStyle = '#94a3b8';
      scCtx.fillText(b.label, 6, b.y + 11);

      if (history.length < 2) continue;
      scCtx.strokeStyle = b.color;
      scCtx.lineWidth = 1.6;
      scCtx.beginPath();
      for (let i = 0; i < history.length; i++) {
        const x = (i / (HISTORY_LEN - 1)) * w;
        const v = Math.max(0, Math.min(1, b.get(history[i])));
        const y = b.y + b.bh - 3 - v * (b.bh - 16);
        if (i === 0) scCtx.moveTo(x, y);
        else scCtx.lineTo(x, y);
      }
      scCtx.stroke();
    }

    // Вторая кривая в нижней полосе — задний амортизатор.
    if (history.length >= 2) {
      scCtx.strokeStyle = '#f59e0b';
      scCtx.lineWidth = 1.4;
      scCtx.beginPath();
      for (let i = 0; i < history.length; i++) {
        const x = (i / (HISTORY_LEN - 1)) * w;
        const v = Math.max(0, Math.min(1, history[i].rearMm / 130));
        const y = 124 + 60 - 3 - v * (60 - 16);
        if (i === 0) scCtx.moveTo(x, y);
        else scCtx.lineTo(x, y);
      }
      scCtx.stroke();
    }
  }

  return {
    update(t) {
      push(t);
      drawGG(t);
      drawScope();
    },
    clear,
  };
}
