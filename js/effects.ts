import * as THREE from 'three';
import { fxRandom } from './engine/random.js';
import { sfxRate } from './engine/sound/audio.js';
import { G } from './state.js';

export interface JumpParticle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
}

export interface FeedEvent {
  kind?: string;
  value: string;
  label?: string;
  key?: string;
  level?: number;
  long?: boolean;
  silent?: boolean;
}

interface FeedItem {
  el: HTMLElement;
  life: number;
  key: string;
}

export function initEffects(): void {
  const $ = G.$;

  /* =========================================================================
   * ЭФФЕКТЫ: ЧАСТИЦЫ ПРЫЖКА, ВСПЛЫВАЮЩИЕ ОЧКИ И ЗВУКИ
   * ========================================================================= */
  G.jumpParticles = [];
  const partGeo = new THREE.BoxGeometry(0.18, 0.18, 0.18);
  for (let i = 0; i < 24; i++) {
    const pm = new THREE.Mesh(partGeo, i % 2 === 0 ? G.M.neonCyan : G.M.neonYellow);
    pm.visible = false;
    G.scene.add(pm);
    G.jumpParticles.push({ mesh: pm, vx: 0, vy: 0, vz: 0, life: 0 });
  }

  function spawnOverflyParticles(worldPos: THREE.Vector3): void {
    let spawned = 0;
    for (const p of G.jumpParticles) {
      if (p.life <= 0) {
        p.life = 0.65;
        p.mesh.visible = true;
        p.mesh.position.copy(worldPos);
        p.mesh.position.y += 1.6;
        p.vx = (fxRandom() - 0.5) * 9;
        p.vy = 2.5 + fxRandom() * 5.5;
        p.vz = (fxRandom() - 0.5) * 9;
        if (++spawned >= 8) break;
      }
    }
  }
  G.spawnOverflyParticles = spawnOverflyParticles;

  // Звуком теперь управляет js/audio/: шины, громкость и заменяемые MP3.
  // Здесь остаются только игровые эффекты, которые не привязаны к файлам.
  let slowMoPitch = 1;

  function playJumpSound(type: 'launch' | 'overfly' = 'overfly', combo = 1): void {
    if (type === 'launch') {
      G.audio.playSfx('jump_launch');
      return;
    }
    G.audio.playSfx('jump_overfly', { rate: sfxRate(combo) });
  }
  G.playJumpSound = playJumpSound;

  // Короткий двухнотный отклик при въезде в маркерную зону съезда
  function playExitChime(isFood: boolean): void {
    const base = isFood ? 660 : 520;
    for (const [i, step] of [1, 1.5].entries()) {
      G.audio.playTone({
        freq: base * step,
        dur: 0.18,
        type: 'sine',
        level: 0.07,
        delay: i * 0.075,
      });
    }
  }
  G.playExitChime = playExitChime;

  /*
   * Лента событий заезда. Событие — одна плашка «значение + подпись»: крупное
   * значение («+120 ₽», «×5») читается краем глаза, подпись — не больше двух
   * слов. Плашка висит FEED_LIFE секунд (важные — дольше); событие с тем же
   * `key` не добавляет новую плашку, а обновляет старую и продлевает её.
   */
  const FEED_LIFE = 3.6;
  const FEED_LIFE_LONG = 5;
  const FEED_OUT = 0.35;
  const FEED_MAX = 3;
  const feedItems: FeedItem[] = [];

  function feedTone(freq: number, dur: number, type: OscillatorType, level: number, delay?: number): void {
    G.audio.playTone({ freq, dur, type, level, delay });
  }

  function playFeedSound(kind: string, level: number): void {
    if (kind === 'overfly') {
      playJumpSound('overfly', level);
      return;
    }
    if (kind === 'land') {
      feedTone(520, 0.16, 'sine', 0.035);
      feedTone(780, 0.18, 'sine', 0.025, 0.08);
      return;
    }
    if (kind === 'hard') {
      feedTone(180, 0.22, 'sine', 0.08);
      feedTone(110, 0.26, 'triangle', 0.06, 0.06);
      return;
    }
    if (kind === 'upgrade') {
      feedTone(523, 0.14, 'sine', 0.06);
      feedTone(659, 0.14, 'sine', 0.05, 0.09);
      feedTone(784, 0.2, 'sine', 0.05, 0.18);
      return;
    }
    if (kind === 'remove' || kind === 'bad') {
      feedTone(392, 0.12, 'sine', 0.05);
      feedTone(262, 0.2, 'sine', 0.05, 0.08);
      return;
    }
    feedTone(360 + Math.min(level, 6) * 70, 0.12, 'triangle', 0.07);
  }

  function pushEvent(ev: FeedEvent): void {
    const kind = ev.kind || 'combo';
    if (!ev.silent) playFeedSound(kind, ev.level || 1);
    const feed = $('event-feed');
    const life = ev.long ? FEED_LIFE_LONG : FEED_LIFE;
    const key = ev.key || '';
    let item = key ? feedItems.find((it) => it.key === key) : undefined;
    if (!item) {
      const el = document.createElement('div');
      el.className = 'feed-item ' + kind;
      feed.appendChild(el);
      item = { el, life, key };
      feedItems.push(item);
      while (feedItems.length > FEED_MAX) feedItems.shift()?.el.remove();
      requestAnimationFrame(() => el.classList.add('in'));
    } else {
      item.life = life;
      item.el.className = 'feed-item in ' + kind;
      item.el.classList.remove('bump');
      void item.el.offsetWidth;
      item.el.classList.add('bump');
    }
    item.el.innerHTML = '';
    const b = document.createElement('b');
    b.textContent = ev.value;
    item.el.appendChild(b);
    if (ev.label) {
      const span = document.createElement('span');
      span.textContent = ev.label;
      item.el.appendChild(span);
    }
  }

  /** Старый вызов (отладка): текст целиком — как подпись без значения. */
  function pushFeed(text: string | number, tone?: string, level?: number): void {
    pushEvent({ kind: tone, value: String(text), level });
  }

  function tickFeed(dt: number): void {
    if (G.uiModal || G.paused) return;
    for (let i = feedItems.length - 1; i >= 0; i--) {
      const it = feedItems[i];
      it.life -= dt;
      if (it.life <= FEED_OUT) it.el.classList.remove('in');
      if (it.life > 0) continue;
      it.el.remove();
      feedItems.splice(i, 1);
    }
  }

  function clearFeed(): void {
    feedItems.length = 0;
    $('event-feed').replaceChildren();
  }

  G.pushFeed = pushFeed;
  G.pushEvent = pushEvent;
  G.tickFeed = tickFeed;
  G.clearFeed = clearFeed;

  function tickJumpParticles(dt: number): void {
    for (const p of G.jumpParticles) {
      if (p.life > 0) {
        p.life -= dt;
        p.mesh.position.x += p.vx * dt;
        p.mesh.position.y += p.vy * dt;
        p.mesh.position.z += p.vz * dt;
        p.vy -= 14 * dt;
        p.mesh.rotation.x += 6 * dt;
        p.mesh.rotation.y += 6 * dt;
        if (p.life <= 0) p.mesh.visible = false;
      }
    }
  }
  G.tickJumpParticles = tickJumpParticles;

  /* ---------- Slow-Mo при перелётах через 3+ машины ---------- */
  const SLOWMO_TARGET = 0.4;      // время мира замедляется до 40%
  const SLOWMO_MAX_SECONDS = 6;   // страховка, чтобы эффект не завис
  let slowMoActive = false;
  let slowMoEnding = false;
  let slowMoUsedThisJump = false;
  let slowMoFactor = 1;
  let slowMoElapsed = 0;
  G.slowMoFactor = 1;

  function updateSlowMoVisuals(): void {
    const vig = document.getElementById('slowmo-vignette');
    if (vig) vig.classList.toggle('on', slowMoActive);
    const badge = document.getElementById('slowmo-badge');
    if (badge) badge.hidden = !slowMoActive;
  }

  function resetSlowMo(): void {
    slowMoActive = false;
    slowMoEnding = false;
    slowMoUsedThisJump = false;
    slowMoFactor = 1;
    slowMoElapsed = 0;
    slowMoPitch = 1;
    if (G.audio) G.audio.setPitch(1);
    G.slowMoFactor = 1;
    updateSlowMoVisuals();
  }
  G.resetSlowMo = resetSlowMo;

  // Новый прыжок: эффект можно запустить снова, но активный не обрываем.
  function resetSlowMoJump(): void {
    slowMoUsedThisJump = false;
  }
  G.resetSlowMoJump = resetSlowMoJump;

  function triggerSlowMo(): void {
    if (slowMoActive || slowMoUsedThisJump) return;
    slowMoUsedThisJump = true;
    slowMoActive = true;
    slowMoEnding = false;
    slowMoElapsed = 0;
    updateSlowMoVisuals();
    playSlowMoEnter();
  }
  G.triggerSlowMo = triggerSlowMo;

  function endSlowMo(): void {
    if (!slowMoActive || slowMoEnding) return;
    slowMoEnding = true;
    updateSlowMoVisuals();
  }
  G.endSlowMo = endSlowMo;

  function updateSlowMo(realDt: number): number {
    if (slowMoActive) {
      slowMoElapsed += realDt;
      if (!slowMoEnding) {
        slowMoFactor = G.lerp(slowMoFactor, SLOWMO_TARGET, Math.min(1, realDt * 9));
        if (slowMoElapsed > SLOWMO_MAX_SECONDS) slowMoEnding = true;
      } else {
        slowMoFactor = G.lerp(slowMoFactor, 1, Math.min(1, realDt * 2.4));
        if (slowMoFactor > 0.985) {
          slowMoFactor = 1;
          slowMoActive = false;
          slowMoEnding = false;
          updateSlowMoVisuals();
        }
      }
    } else {
      slowMoFactor = 1;
    }
    // Понижение тона звуков во время замедления (0.45…1.0)
    slowMoPitch = 0.45 + 0.55 * G.clamp(slowMoFactor, 0, 1);
    if (G.audio) G.audio.setPitch(slowMoPitch);
    G.slowMoFactor = slowMoFactor;
    return slowMoFactor;
  }
  G.updateSlowMo = updateSlowMo;

  // Низкий «вдох» при входе в замедление.
  function playSlowMoEnter(): void {
    G.audio.playTone({
      freq: 320,
      sweepTo: 92,
      dur: 1,
      type: 'sawtooth',
      level: 0.07,
      filterFrom: 1400,
      filterTo: 260,
    });
    G.audio.playTone({ freq: 160, sweepTo: 46, dur: 1, type: 'sine', level: 0.05 });
  }
}
