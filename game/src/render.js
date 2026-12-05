// KESTREL REACH II — THE ECHO LOOP. Every pixel: the starfield and nebula,
// the sun, the six bodies and their gimmicks (sand, cracks, cyclones, fog,
// ice), the ship and its thrust, asteroids, the survey pulse, and the whole
// interface: fuel and hull bars, the loop countdown, the logbook, the minimap,
// the ship log, and the title, pause, reading, lost and solved screens. One
// canvas, one logical size (1280 x 720); the page scales it to the window.

import {
  FIELD, FROST, LOOP_SECONDS, LOOP_WARN_AT, MAZE, PALETTE, SHATTER,
  SOLVED_LINES, SUN, TEMPEST, TWINS, VIEW,
} from './config.js';
import {
  LOG_DATA, REFITS, formatFlightTime, flightSeconds, fuelCost, maxFuel,
  refitPrice, scanRange,
} from './economy.js';
import { formatLoopLeft, shatterStage } from './world.js';

export const SCREEN_TITLE = 0;
export const SCREEN_PLAY = 1;
export const SCREEN_PAUSED = 2;
export const SCREEN_OVER = 3;
export const SCREEN_COMPLETE = 4;

const TAU = Math.PI * 2;

/** Deterministic specks for one parallax layer. */
function makeStars(count, seed, width, height) {
  const stars = [];
  let value = seed >>> 0;
  const next = () => {
    value = (value + 0x6d2b79f5) >>> 0;
    let t = value;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let i = 0; i < count; i += 1) {
    stars.push({ x: next() * width, y: next() * height, r: 0.6 + next() * 1.7, tw: next() * TAU, sp: 0.4 + next() * 1.6 });
  }
  return stars;
}

/** A soft nebula painted once, then drawn tiled with a slow parallax. */
function makeNebula() {
  const off = document.createElement('canvas');
  off.width = 1600;
  off.height = 1000;
  const c = off.getContext('2d');
  const blobs = [
    { x: 300, y: 260, r: 420, color: 'rgba(88, 60, 180, 0.20)' },
    { x: 1150, y: 700, r: 520, color: 'rgba(24, 120, 140, 0.18)' },
    { x: 800, y: 180, r: 300, color: 'rgba(190, 90, 60, 0.12)' },
    { x: 1400, y: 300, r: 360, color: 'rgba(60, 90, 200, 0.16)' },
    { x: 420, y: 820, r: 340, color: 'rgba(150, 60, 140, 0.13)' },
  ];
  for (const b of blobs) {
    const g = c.createRadialGradient(b.x, b.y, 0, b.x, b.y, b.r);
    g.addColorStop(0, b.color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g;
    c.fillRect(b.x - b.r, b.y - b.r, b.r * 2, b.r * 2);
  }
  return off;
}

/** A jagged rock outline, fixed per asteroid seed. */
function rockPoints(seed, radius) {
  const pts = [];
  let value = seed >>> 0;
  const next = () => {
    value = (value + 0x6d2b79f5) >>> 0;
    let t = value;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const n = 9;
  for (let i = 0; i < n; i += 1) {
    const a = (i / n) * TAU;
    const r = radius * (0.72 + next() * 0.45);
    pts.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  return pts;
}

function craterPoints(seed, radius, count) {
  const pts = [];
  let value = seed >>> 0;
  const next = () => {
    value = (value + 0x6d2b79f5) >>> 0;
    let t = value;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let i = 0; i < count; i += 1) {
    const a = next() * TAU;
    const d = next() * radius * 0.62;
    pts.push({ x: Math.cos(a) * d, y: Math.sin(a) * d, r: radius * (0.08 + next() * 0.14) });
  }
  return pts;
}

/** Deterministic numbers in [0, 1) from a seed, for cracks and fragments. */
function seededValues(seed, count) {
  const out = [];
  let value = seed >>> 0;
  for (let i = 0; i < count; i += 1) {
    value = (value + 0x6d2b79f5) >>> 0;
    let t = value;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    out.push(((t ^ (t >>> 14)) >>> 0) / 4294967296);
  }
  return out;
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  canvas.width = VIEW.width;
  canvas.height = VIEW.height;
  const nebula = makeNebula();
  const layers = [
    { stars: makeStars(150, 11, 1600, 1000), par: 0.15, alpha: 0.55 },
    { stars: makeStars(110, 23, 1600, 1000), par: 0.35, alpha: 0.8 },
    { stars: makeStars(60, 47, 1600, 1000), par: 0.6, alpha: 1 },
  ];
  const rockCache = new Map();
  const craterCache = new Map();

  function camera(state) {
    const s = state.ship;
    let x = s.x - VIEW.width / 2;
    let y = s.y - VIEW.height / 2;
    x = Math.min(Math.max(x, 0), FIELD.width - VIEW.width);
    y = Math.min(Math.max(y, 0), FIELD.height - VIEW.height);
    if (state.shake > 0) {
      x += (Math.random() - 0.5) * state.shake * 14;
      y += (Math.random() - 0.5) * state.shake * 14;
    }
    return { x, y };
  }

  function drawBackground(cam, now) {
    const g = ctx.createLinearGradient(0, 0, 0, VIEW.height);
    g.addColorStop(0, PALETTE.spaceEdge);
    g.addColorStop(1, PALETTE.space);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    const nx = -((cam.x * 0.2) % 1600);
    const ny = -((cam.y * 0.2) % 1000);
    ctx.drawImage(nebula, nx, ny);
    ctx.drawImage(nebula, nx + 1600, ny);
    ctx.drawImage(nebula, nx, ny + 1000);
    ctx.drawImage(nebula, nx + 1600, ny + 1000);
    for (const layer of layers) {
      ctx.globalAlpha = layer.alpha;
      for (const star of layer.stars) {
        const sx = (((star.x - cam.x * layer.par) % 1600) + 1600) % 1600;
        const sy = (((star.y - cam.y * layer.par) % 1000) + 1000) % 1000;
        const twinkle = 0.65 + 0.35 * Math.sin(now / 1000 * star.sp + star.tw);
        ctx.globalAlpha = layer.alpha * twinkle;
        ctx.fillStyle = PALETTE.star;
        ctx.beginPath();
        ctx.arc(sx, sy, star.r, 0, TAU);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  /** The sun: a burning heart that reddens as the loop runs out. */
  function drawSun(state, cam, now) {
    const x = SUN.x - cam.x;
    const y = SUN.y - cam.y;
    const r = SUN.radius;
    if (x < -r * 3 || x > VIEW.width + r * 3 || y < -r * 3 || y > VIEW.height + r * 3) return;
    const dying = state.loopTime >= LOOP_WARN_AT;
    const pulse = 0.5 + 0.5 * Math.sin(now / 300);
    const glow = ctx.createRadialGradient(x, y, r * 0.5, x, y, r * 2.6);
    glow.addColorStop(0, dying ? `rgba(255, 70, 40, ${0.5 + pulse * 0.2})` : `rgba(255, 150, 50, ${0.42 + pulse * 0.15})`);
    glow.addColorStop(1, 'rgba(255, 90, 40, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x, y, r * 2.6, 0, TAU);
    ctx.fill();
    // Corona: slow rays around the disc.
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(now / 20000);
    ctx.strokeStyle = dying ? 'rgba(255, 90, 50, 0.5)' : 'rgba(255, 176, 58, 0.45)';
    ctx.lineWidth = 4;
    for (let i = 0; i < 10; i += 1) {
      ctx.rotate(TAU / 10);
      ctx.beginPath();
      ctx.moveTo(0, -r * 1.05);
      ctx.lineTo(0, -r * (1.35 + (i % 2) * 0.25));
      ctx.stroke();
    }
    ctx.restore();
    const body = ctx.createRadialGradient(x - r * 0.2, y - r * 0.25, r * 0.1, x, y, r);
    body.addColorStop(0, PALETTE.sunCore);
    body.addColorStop(0.55, dying ? '#ff7a3c' : PALETTE.sunMid);
    body.addColorStop(1, PALETTE.sunEdge);
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
    // Restless surface: darker blotches drifting around the disc.
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.clip();
    ctx.fillStyle = 'rgba(200, 60, 20, 0.35)';
    for (let i = 0; i < 5; i += 1) {
      const a = now / 6000 + i * 1.3;
      ctx.beginPath();
      ctx.arc(x + Math.cos(a) * r * 0.5, y + Math.sin(a * 1.3) * r * 0.45, r * 0.16, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  /** A round world: gradient sphere, craters, night side. */
  function drawRoundWorld(x, y, r, color, seed, now) {
    const glow = ctx.createRadialGradient(x, y, r * 0.7, x, y, r * 1.7);
    glow.addColorStop(0, color + '44');
    glow.addColorStop(1, color + '00');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x, y, r * 1.7, 0, TAU);
    ctx.fill();
    const body = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
    body.addColorStop(0, '#ffffff');
    body.addColorStop(0.25, color);
    body.addColorStop(1, '#101018');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
    let craters = craterCache.get(seed);
    if (!craters) { craters = craterPoints(seed, r, 7); craterCache.set(seed, craters); }
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    for (const c of craters) {
      ctx.beginPath();
      ctx.arc(x + c.x, y + c.y, c.r, 0, TAU);
      ctx.fill();
    }
    const night = ctx.createRadialGradient(x - r * 0.5, y - r * 0.55, r * 0.2, x + r * 0.2, y + r * 0.25, r * 1.25);
    night.addColorStop(0, 'rgba(0,0,0,0)');
    night.addColorStop(1, 'rgba(2,4,14,0.55)');
    ctx.fillStyle = night;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
  }

  function drawCracks(x, y, r, seed, alpha) {
    const v = seededValues(seed, 12);
    ctx.strokeStyle = `rgba(10, 12, 24, ${alpha})`;
    ctx.lineWidth = 3;
    for (let i = 0; i < 3; i += 1) {
      const a0 = v[i * 4] * TAU;
      ctx.beginPath();
      let px = x + Math.cos(a0) * r * 0.9;
      let py = y + Math.sin(a0) * r * 0.9;
      ctx.moveTo(px, py);
      for (let j = 1; j <= 3; j += 1) {
        const a = a0 + (v[i * 4 + j] - 0.5) * 1.2;
        px = x + Math.cos(a) * r * (0.9 - j * 0.25);
        py = y + Math.sin(a) * r * (0.9 - j * 0.25);
        ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
  }

  function drawRockBlob(x, y, radius, seed, color) {
    let pts = rockCache.get(seed);
    if (!pts) { pts = rockPoints(seed, radius); rockCache.set(seed, pts); }
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = color;
    ctx.strokeStyle = '#8d8a9c';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  function drawPlanet(site, cam, now, state) {
    const x = site.x - cam.x;
    const y = site.y - cam.y;
    if (x < -320 || x > VIEW.width + 320 || y < -320 || y > VIEW.height + 320) return;
    const r = site.radius;
    if (site.kind === 'station') {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(now / 9000);
      ctx.strokeStyle = '#bfe9ff';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.72, 0, TAU);
      ctx.stroke();
      ctx.strokeStyle = '#5f87b8';
      ctx.lineWidth = 4;
      for (let i = 0; i < 4; i += 1) {
        ctx.rotate(Math.PI / 2);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(0, -r * 0.72);
        ctx.stroke();
      }
      ctx.rotate(-now / 9000);
      ctx.fillStyle = '#d9f6ff';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.26, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#37c8f5';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.14, 0, TAU);
      ctx.fill();
      ctx.restore();
      return;
    }
    if (site.kind === 'twin') {
      drawRoundWorld(x, y, r, site.color, site.craterSeed, now);
      // The sand: Ash's mound grows as the loop runs; Cinder's shrinks away.
      const frac = site.id === 'ash'
        ? Math.min(1, state.loopTime / TWINS.sandTurnsAt)
        : Math.max(0, 1 - state.loopTime / TWINS.sandTurnsAt);
      if (frac > 0.03) {
        ctx.fillStyle = `rgba(232, 196, 130, ${0.25 + frac * 0.55})`;
        ctx.beginPath();
        ctx.ellipse(x, y + r * 0.72, r * (0.55 + frac * 0.35), r * 0.28 * frac + 4, 0, 0, TAU);
        ctx.fill();
      }
      return;
    }
    if (site.kind === 'brittle') {
      const stage = shatterStage(state.loopTime);
      if (stage === 0) {
        drawRoundWorld(x, y, r, site.color, site.craterSeed, now);
      } else if (stage === 1) {
        drawRoundWorld(x, y, r, site.color, site.craterSeed, now);
        drawCracks(x, y, r, site.craterSeed, 0.8);
      } else if (stage === 2) {
        drawRoundWorld(x, y, r * 0.85, site.color, site.craterSeed, now);
        drawCracks(x, y, r * 0.85, site.craterSeed, 0.9);
        const v = seededValues(site.craterSeed, 6);
        for (let i = 0; i < 3; i += 1) {
          const a = v[i * 2] * TAU + state.loopTime * 0.02;
          drawRockBlob(x + Math.cos(a) * r * 1.15, y + Math.sin(a) * r * 1.15, r * 0.22, site.craterSeed + i * 17, '#6a8a96');
        }
      } else {
        // Only the core is left, drifting on its own, glowing from within.
        const pulse = 0.5 + 0.5 * Math.sin(now / 400);
        const glow = ctx.createRadialGradient(x, y, r * 0.2, x, y, r * 1.4);
        glow.addColorStop(0, `rgba(120, 220, 255, ${0.35 + pulse * 0.2})`);
        glow.addColorStop(1, 'rgba(120, 220, 255, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(x, y, r * 1.4, 0, TAU);
        ctx.fill();
        drawRockBlob(x, y, r * 0.5, site.craterSeed, '#7fa8b5');
        ctx.fillStyle = '#bfe9ff';
        ctx.beginPath();
        ctx.arc(x, y, r * 0.16, 0, TAU);
        ctx.fill();
        const v = seededValues(site.craterSeed, 8);
        for (let i = 0; i < 4; i += 1) {
          const a = v[i * 2] * TAU + state.loopTime * 0.05;
          drawRockBlob(x + Math.cos(a) * r * 1.35, y + Math.sin(a) * r * 1.35, r * 0.18, site.craterSeed + i * 31, '#5c7a86');
        }
      }
      return;
    }
    if (site.kind === 'giant') {
      // Banded water giant, its ring, and the cyclones turning on it.
      const glow = ctx.createRadialGradient(x, y, r * 0.7, x, y, r * 1.7);
      glow.addColorStop(0, site.color + '44');
      glow.addColorStop(1, site.color + '00');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(x, y, r * 1.7, 0, TAU);
      ctx.fill();
      const body = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
      body.addColorStop(0, '#ffffff');
      body.addColorStop(0.25, site.color);
      body.addColorStop(1, '#0e1428');
      ctx.fillStyle = body;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.fill();
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.clip();
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 10;
      for (let i = -2; i <= 2; i += 1) {
        ctx.beginPath();
        ctx.ellipse(x, y + i * r * 0.34, r * 1.05, r * 0.3, 0, Math.PI * 0.08, Math.PI * 0.92);
        ctx.stroke();
      }
      ctx.restore();
      // The floating island, riding the clouds.
      const islandAngle = (state.loopTime / TEMPEST.islandPeriod) * TAU + 0.8;
      const ix = x + Math.cos(islandAngle) * r * 0.85;
      const iy = y + Math.sin(islandAngle) * r * 0.85;
      ctx.fillStyle = '#4d7a4a';
      ctx.beginPath();
      ctx.ellipse(ix, iy, 26, 12, islandAngle * 0.2, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#ffc857';
      ctx.beginPath();
      ctx.moveTo(ix, iy - 16);
      ctx.lineTo(ix + 6, iy - 4);
      ctx.lineTo(ix - 6, iy - 4);
      ctx.closePath();
      ctx.fill();
      // Cyclones: white rings turning on the surface.
      for (let i = 0; i < TEMPEST.cycloneCount; i += 1) {
        const a = (i * TAU) / TEMPEST.cycloneCount + state.loopTime * TEMPEST.cycloneSpeed;
        const cx = x + Math.cos(a) * r * TEMPEST.cycloneOrbit;
        const cy = y + Math.sin(a) * r * TEMPEST.cycloneOrbit;
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(cx, cy, 22, now / 300 + i, now / 300 + i + Math.PI * 1.4);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.4)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(cx, cy, 12, now / 240 + i * 2, now / 240 + i * 2 + Math.PI * 1.2);
        ctx.stroke();
      }
      const night = ctx.createRadialGradient(x - r * 0.5, y - r * 0.55, r * 0.2, x + r * 0.2, y + r * 0.25, r * 1.25);
      night.addColorStop(0, 'rgba(0,0,0,0)');
      night.addColorStop(1, 'rgba(2,4,14,0.5)');
      ctx.fillStyle = night;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.fill();
      return;
    }
    if (site.kind === 'dark') {
      // A near-black world with a violet rim and a dim heart.
      const pulse = 0.5 + 0.5 * Math.sin(now / 600);
      const glow = ctx.createRadialGradient(x, y, r * 0.4, x, y, r * 1.5);
      glow.addColorStop(0, `rgba(120, 80, 200, ${0.16 + pulse * 0.1})`);
      glow.addColorStop(1, 'rgba(120, 80, 200, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(x, y, r * 1.5, 0, TAU);
      ctx.fill();
      const body = ctx.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.1, x, y, r);
      body.addColorStop(0, '#3a2d63');
      body.addColorStop(0.6, '#1c1436');
      body.addColorStop(1, '#0a0618');
      ctx.fillStyle = body;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(150, 110, 230, 0.5)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, r - 2, 0, TAU);
      ctx.stroke();
      ctx.fillStyle = `rgba(190, 140, 255, ${0.35 + pulse * 0.35})`;
      ctx.beginPath();
      ctx.arc(x, y, 9 + pulse * 4, 0, TAU);
      ctx.fill();
      return;
    }
    if (site.kind === 'moon') {
      drawRoundWorld(x, y, r, site.color, site.craterSeed, now);
      // Ice streaks.
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
      ctx.lineWidth = 2;
      const v = seededValues(site.craterSeed, 6);
      for (let i = 0; i < 3; i += 1) {
        const a = v[i * 2] * TAU;
        ctx.beginPath();
        ctx.moveTo(x + Math.cos(a) * r * 0.8, y + Math.sin(a) * r * 0.8);
        ctx.lineTo(x + Math.cos(a + 0.7) * r * 0.8, y + Math.sin(a + 0.7) * r * 0.8);
        ctx.stroke();
      }
      if (!site.revealed) {
        // Something sleeps under the ice: a slow heartbeat of light.
        const pulse = 0.5 + 0.5 * Math.sin(now / 700);
        ctx.fillStyle = `rgba(87, 217, 255, ${0.3 + pulse * 0.5})`;
        ctx.beginPath();
        ctx.arc(x, y, 7 + pulse * 5, 0, TAU);
        ctx.fill();
      } else {
        // The ruin, cracked open: an obelisk on the ice.
        ctx.fillStyle = '#ffc857';
        ctx.beginPath();
        ctx.moveTo(x, y - r * 0.55);
        ctx.lineTo(x + 8, y - r * 0.1);
        ctx.lineTo(x - 8, y - r * 0.1);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(20, 30, 50, 0.8)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x - r * 0.7, y + r * 0.4);
        ctx.lineTo(x + r * 0.5, y - r * 0.2);
        ctx.stroke();
      }
      return;
    }
    drawRoundWorld(x, y, r, site.color, site.craterSeed, now);
  }

  /** The sand stream between the Hourglass Twins. */
  function drawTwinSand(state, cam, now) {
    const ash = state.sites.find((s) => s.id === 'ash');
    const cinder = state.sites.find((s) => s.id === 'cinder');
    if (!ash || !cinder) return;
    const ax = ash.x - cam.x;
    const ay = ash.y - cam.y;
    const cx = cinder.x - cam.x;
    const cy = cinder.y - cam.y;
    if ((ax < -100 && cx < -100) || (ax > VIEW.width + 100 && cx > VIEW.width + 100)) return;
    ctx.fillStyle = 'rgba(232, 196, 130, 0.85)';
    for (let i = 0; i < 22; i += 1) {
      const t = ((i / 22) + state.loopTime * 0.04) % 1;
      const px = ax + (cx - ax) * t + Math.sin(t * Math.PI * 3 + i) * 9;
      const py = ay + (cy - ay) * t + Math.cos(t * Math.PI * 2 + i * 1.7) * 9;
      ctx.beginPath();
      ctx.arc(px, py, 2.2 + (i % 3) * 0.7, 0, TAU);
      ctx.fill();
    }
  }

  function drawShip(state, cam, now) {
    const s = state.ship;
    const x = s.x - cam.x;
    const y = s.y - cam.y;
    ctx.save();
    ctx.translate(x, y);
    if (s.invulnerable > 0 && Math.floor(now / 120) % 2 === 0) ctx.globalAlpha = 0.45;
    ctx.rotate(s.angle + Math.PI / 2);
    if (s.thrusting) {
      const flick = 26 + Math.random() * 16;
      const flame = ctx.createLinearGradient(0, 12, 0, 12 + flick + 18);
      flame.addColorStop(0, PALETTE.thrustCore);
      flame.addColorStop(0.5, PALETTE.thrust);
      flame.addColorStop(1, 'rgba(255,90,40,0)');
      ctx.fillStyle = flame;
      ctx.beginPath();
      ctx.moveTo(-7, 12);
      ctx.lineTo(0, 12 + flick + 14);
      ctx.lineTo(7, 12);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = '#0e2438';
    ctx.beginPath();
    ctx.moveTo(0, -22);
    ctx.lineTo(13, 12);
    ctx.lineTo(6, 7);
    ctx.lineTo(0, 11);
    ctx.lineTo(-6, 7);
    ctx.lineTo(-13, 12);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = PALETTE.shipTrim;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#bfe9ff';
    ctx.beginPath();
    ctx.moveTo(0, -14);
    ctx.lineTo(5, 2);
    ctx.lineTo(-5, 2);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Docking ring and hints around the ship.
    const near = nearestSiteInRange(state);
    if (near && !near.read) {
      const speed = Math.hypot(s.vx, s.vy);
      ctx.save();
      ctx.translate(x, y);
      if (near.dockProgress > 0) {
        ctx.strokeStyle = PALETTE.amber;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(0, 0, 34, -Math.PI / 2, -Math.PI / 2 + TAU * near.dockProgress);
        ctx.stroke();
      }
      ctx.restore();
      ctx.font = 'bold 15px ' + "'system-ui', sans-serif";
      ctx.textAlign = 'center';
      ctx.fillStyle = near.id === 'haven' ? PALETTE.green : PALETTE.amber;
      const label = near.id === 'haven'
        ? 'HAVEN STATION — refuelling…'
        : (speed < 70 ? 'READING THE RUIN…' : 'SLOW DOWN TO LAND — under 70 speed');
      ctx.fillText(label, x, y - 44);
    }
  }

  function nearestSiteInRange(state) {
    const s = state.ship;
    let best = null;
    let bestD = Infinity;
    for (const site of state.sites) {
      const d = Math.hypot(s.x - site.x, s.y - site.y);
      if (d < site.radius + 44 && d < bestD) { bestD = d; best = site; }
    }
    return best;
  }

  function drawAsteroids(state, cam) {
    for (const rock of state.asteroids) {
      const x = rock.x - cam.x;
      const y = rock.y - cam.y;
      if (x < -60 || x > VIEW.width + 60 || y < -60 || y > VIEW.height + 60) continue;
      let pts = rockCache.get(rock.seed);
      if (!pts) { pts = rockPoints(rock.seed, rock.radius); rockCache.set(rock.seed, pts); }
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rock.angle);
      ctx.fillStyle = '#5c5a68';
      ctx.strokeStyle = '#8d8a9c';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawPickups(state, cam, now) {
    for (const p of state.pickups) {
      if (!p.active) continue;
      const x = p.x - cam.x;
      const y = p.y - cam.y + Math.sin(now / 500 + p.bob) * 4;
      if (x < -40 || x > VIEW.width + 40 || y < -40 || y > VIEW.height + 40) continue;
      const isFuel = p.kind === 'fuel';
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = isFuel ? PALETTE.amber : PALETTE.green;
      ctx.shadowColor = isFuel ? PALETTE.amber : PALETTE.green;
      ctx.shadowBlur = 14;
      ctx.fillRect(-9, -9, 18, 18);
      ctx.shadowBlur = 0;
      ctx.rotate(-Math.PI / 4);
      ctx.fillStyle = '#0a0f1e';
      ctx.font = 'bold 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(isFuel ? 'F' : '+', 0, 1);
      ctx.restore();
    }
  }

  /** The survey pulse: a bright expanding ring that answers with a lock. */
  function drawScan(state, cam) {
    const scan = state.scan;
    if (!scan.active) return;
    const s = state.ship;
    const x = s.x - cam.x;
    const y = s.y - cam.y;
    const range = scanRange(state.economy.refits);
    const alpha = Math.max(0, 1 - scan.radius / range);
    // Outer ring, thick and bright; inner ring chasing it; filled wash.
    ctx.strokeStyle = `rgba(87, 217, 255, ${0.55 + 0.45 * alpha})`;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(x, y, scan.radius, 0, TAU);
    ctx.stroke();
    ctx.strokeStyle = `rgba(190, 240, 255, ${0.5 + 0.5 * alpha})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(x, y, Math.max(0, scan.radius * 0.62), 0, TAU);
    ctx.stroke();
    ctx.fillStyle = `rgba(87, 217, 255, ${0.10 * alpha + 0.03})`;
    ctx.beginPath();
    ctx.arc(x, y, scan.radius, 0, TAU);
    ctx.fill();
    // The lock point: a bright crosshair on the ship while the pulse runs.
    ctx.strokeStyle = `rgba(255, 255, 255, ${0.6 + 0.4 * alpha})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, 30, 0, TAU);
    ctx.stroke();
  }

  function drawBeacon(state, cam) {
    const beacon = state.beacon;
    if (!beacon) return;
    const s = state.ship;
    const x0 = s.x - cam.x;
    const y0 = s.y - cam.y;
    const x1 = beacon.x - cam.x;
    const y1 = beacon.y - cam.y;
    ctx.save();
    ctx.strokeStyle = PALETTE.beacon;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 8]);
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
    ctx.fillStyle = PALETTE.beacon;
    ctx.beginPath();
    ctx.arc(x1, y1, 5, 0, TAU);
    ctx.fill();
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`${Math.round(Math.hypot(beacon.x - s.x, beacon.y - s.y))} km`, x1 + 10, y1 - 8);
    ctx.restore();
  }

  /** The Maze's fog: darkness closes in, lit only by the ship and the spores. */
  function drawMazeFog(state, cam, now) {
    const maze = state.sites.find((s) => s.id === 'maze');
    if (!maze) return;
    const d = Math.hypot(state.ship.x - maze.x, state.ship.y - maze.y);
    const reach = maze.radius + MAZE.fogRange;
    if (d >= reach) return;
    const strength = Math.min(1, (reach - d) / MAZE.fogRange);
    const sx = state.ship.x - cam.x;
    const sy = state.ship.y - cam.y;
    const g = ctx.createRadialGradient(sx, sy, 150, sx, sy, 520);
    g.addColorStop(0, 'rgba(2, 4, 10, 0)');
    g.addColorStop(0.55, `rgba(2, 4, 10, ${0.55 * strength})`);
    g.addColorStop(1, `rgba(2, 4, 10, ${0.93 * strength})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    // The spores remember the way in: a glowing path to the centre.
    const mx = maze.x - cam.x;
    const my = maze.y - cam.y;
    ctx.save();
    ctx.strokeStyle = `rgba(183, 255, 106, ${0.35 * strength})`;
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 8]);
    ctx.beginPath();
    for (let i = 0; i < MAZE.sporeCount; i += 1) {
      const a = 0.8 + i * 1.25;
      const rr = maze.radius * (0.95 - i * 0.17);
      const px = mx + Math.cos(a) * rr;
      const py = my + Math.sin(a) * rr;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.lineTo(mx, my);
    ctx.stroke();
    ctx.setLineDash([]);
    for (let i = 0; i < MAZE.sporeCount; i += 1) {
      const a = 0.8 + i * 1.25;
      const rr = maze.radius * (0.95 - i * 0.17);
      const px = mx + Math.cos(a) * rr;
      const py = my + Math.sin(a) * rr;
      const pulse = 0.6 + 0.4 * Math.sin(now / 500 + i * 1.4);
      ctx.fillStyle = PALETTE.spore;
      ctx.shadowColor = PALETTE.spore;
      ctx.shadowBlur = 18 * pulse;
      ctx.beginPath();
      ctx.arc(px, py, 5 + pulse * 2, 0, TAU);
      ctx.fill();
    }
    ctx.shadowBlur = 0;
    ctx.restore();
  }

  function siteStatus(site, state) {
    if (site.id === 'haven') return { text: 'HOME — REFUEL & REPAIR', color: PALETTE.cyan };
    if (site.read) return { text: 'LOGGED ✓', color: PALETTE.green };
    if (site.id === 'frost' && !site.revealed) return { text: 'SOMETHING UNDER THE ICE', color: PALETTE.cyan };
    if (site.id === 'ash') {
      return state.loopTime < TWINS.sandTurnsAt
        ? { text: 'RUIN OPEN — LAND TO READ', color: PALETTE.amber }
        : { text: 'BURIED IN SAND', color: PALETTE.muted };
    }
    if (site.id === 'cinder') {
      return state.loopTime >= TWINS.sandTurnsAt
        ? { text: 'RUIN OPEN — LAND TO READ', color: PALETTE.amber }
        : { text: 'GATE SHUT UNDER SAND', color: PALETTE.muted };
    }
    return { text: 'RUIN — LAND TO READ', color: PALETTE.amber };
  }

  function drawSiteLabels(state, cam, now) {
    ctx.textAlign = 'center';
    for (const site of state.sites) {
      const x = site.x - cam.x;
      const y = site.y - cam.y;
      if (x < -200 || x > VIEW.width + 200 || y < -200 || y > VIEW.height + 200) continue;
      const d = Math.hypot(state.ship.x - site.x, state.ship.y - site.y);
      if (!site.charted) {
        if (d < 700) {
          ctx.font = 'bold 20px system-ui, sans-serif';
          ctx.fillStyle = 'rgba(200, 210, 235, 0.75)';
          ctx.fillText('?', x, y - site.radius - 14);
        }
        continue;
      }
      ctx.font = 'bold 16px system-ui, sans-serif';
      ctx.fillStyle = site.read ? 'rgba(150, 200, 170, 0.9)' : '#eef3ff';
      const mark = site.read ? ' ✓' : '';
      // Every destination is a priced choice: the live fuel cost from the ship.
      const cost = fuelCost(state.ship.x, state.ship.y, site.x, site.y);
      ctx.fillText(`${site.name}${mark} · ~${cost} FUEL`, x, y - site.radius - 16);
      const status = siteStatus(site, state);
      ctx.font = '13px system-ui, sans-serif';
      ctx.fillStyle = status.color;
      ctx.fillText(status.text, x, y - site.radius + 2);
    }
    // The sun gets a name too.
    const sx = SUN.x - cam.x;
    const sy = SUN.y - cam.y;
    if (sx > -300 && sx < VIEW.width + 300 && sy > -300 && sy < VIEW.height + 300) {
      ctx.font = 'bold 16px system-ui, sans-serif';
      ctx.fillStyle = state.loopTime >= LOOP_WARN_AT ? PALETTE.red : '#ffd9a0';
      ctx.fillText('THE SUN', sx, sy - SUN.radius - 16);
      ctx.font = '13px system-ui, sans-serif';
      ctx.fillStyle = state.loopTime >= LOOP_WARN_AT ? PALETTE.red : 'rgba(255, 200, 120, 0.8)';
      ctx.fillText(state.loopTime >= LOOP_WARN_AT ? 'DYING' : 'DO NOT FLY TOO CLOSE', sx, sy - SUN.radius + 2);
    }
  }

  function bar(x, y, w, h, frac, color, label, valueText) {
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = color;
    ctx.fillRect(x + 2, y + 2, Math.max(0, (w - 4) * Math.min(1, Math.max(0, frac))), h - 4);
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.lineWidth = 1;
    ctx.strokeRect(x, y, w, h);
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.fillStyle = PALETTE.text;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x + 8, y + h / 2);
    ctx.textAlign = 'right';
    ctx.fillText(valueText, x + w - 8, y + h / 2);
    ctx.textAlign = 'left';
  }

  /** The nearest unread log, for the objective line under the bar. */
  function nextUnread(state) {
    const s = state.ship;
    let best = null;
    let bestD = Infinity;
    for (const site of state.sites) {
      if (site.id === 'haven' || site.read || !site.log) continue;
      const d = Math.hypot(s.x - site.x, s.y - site.y);
      if (d < bestD) { bestD = d; best = site; }
    }
    return best;
  }

  /** The beacon as a priced route, for the HUD route line. */
  function routeLine(state) {
    if (!state.beacon) return null;
    let target = null;
    let bestD = Infinity;
    for (const site of state.sites) {
      const d = Math.hypot(state.beacon.x - site.x, state.beacon.y - site.y);
      if (d < site.radius + 200 && d < bestD) { bestD = d; target = site; }
    }
    const tx = target ? target.x : state.beacon.x;
    const ty = target ? target.y : state.beacon.y;
    const name = target ? target.name : 'BEACON';
    const fuel = fuelCost(state.ship.x, state.ship.y, tx, ty);
    const seconds = flightSeconds(state.ship.x, state.ship.y, tx, ty);
    return `ROUTE → ${name} · ~${fuel} FUEL · ~${formatFlightTime(seconds)}`;
  }

  function drawHud(state, now) {
    const s = state.ship;
    const economy = state.economy;
    const cap = maxFuel(economy.refits);
    ctx.fillStyle = PALETTE.panel;
    ctx.fillRect(0, 0, VIEW.width, 56);
    ctx.fillStyle = PALETTE.panelEdge;
    ctx.fillRect(0, 56, VIEW.width, 1);
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.font = 'bold 18px system-ui, sans-serif';
    ctx.fillStyle = PALETTE.cyan;
    ctx.fillText('KESTREL REACH II', 16, 29);
    bar(196, 16, 200, 24, s.fuel / cap, s.fuel < 25 ? PALETTE.red : PALETTE.amber, 'FUEL', `${Math.round(s.fuel)}/${cap}`);
    bar(408, 16, 150, 24, s.hull / 100, s.hull < 30 ? PALETTE.red : PALETTE.green, 'HULL', `${Math.round(s.hull)}`);
    // DATA: the accumulating resource, big and amber; best total under it.
    ctx.font = 'bold 21px system-ui, sans-serif';
    ctx.fillStyle = PALETTE.amber;
    ctx.fillText(`DATA ${economy.data}`, 574, 22);
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText(`BEST ${economy.bestData}`, 574, 44);
    ctx.font = 'bold 19px system-ui, sans-serif';
    ctx.fillStyle = PALETTE.text;
    ctx.fillText(`LOGS ${state.logbook.length}/7`, 700, 29);
    // Owned refits, as small green pips between the logs and the loop clock.
    const owned = REFITS.filter((r) => economy.refits[r.id]);
    if (owned.length > 0) {
      ctx.font = 'bold 13px system-ui, sans-serif';
      ctx.fillStyle = PALETTE.green;
      ctx.fillText(`REFITS: ${owned.map((r) => r.short).join(' · ')}`, 800, 29);
    }
    // The loop countdown: the number the whole game is about.
    const left = LOOP_SECONDS - state.loopTime;
    const urgent = left <= 60;
    ctx.font = 'bold 22px system-ui, sans-serif';
    ctx.fillStyle = urgent ? PALETTE.red : PALETTE.amber;
    ctx.textAlign = 'right';
    ctx.fillText(`LOOP ${state.loop} · ${formatLoopLeft(state.loopTime)}`, VIEW.width - 16, 29);
    ctx.textAlign = 'left';
    // Objective line under the bar: the nearest unread log, one-line hint.
    const next = nextUnread(state);
    ctx.font = 'bold 15px system-ui, sans-serif';
    if (next) {
      const hint = next.blurb.length > 64 ? next.blurb.slice(0, 63) + '…' : next.blurb;
      ctx.fillStyle = '#d7e6ff';
      ctx.fillText(`NEXT LOG: ${next.name} — ${hint}`, 16, 76);
    } else {
      ctx.fillStyle = PALETTE.green;
      ctx.fillText('ALL 7 LOGS READ — THE MYSTERY IS SOLVED', 16, 76);
    }
    const route = routeLine(state);
    if (route) {
      ctx.font = 'bold 15px system-ui, sans-serif';
      ctx.fillStyle = PALETTE.beacon;
      ctx.textAlign = 'right';
      ctx.fillText(route, VIEW.width - 16, 76);
      ctx.textAlign = 'left';
    }
    if (state.loopTime >= LOOP_WARN_AT && state.supernova === 0) {
      ctx.font = 'bold 16px system-ui, sans-serif';
      ctx.fillStyle = PALETTE.red;
      ctx.textAlign = 'center';
      ctx.fillText(`⚠ THE SUN IS DYING — ${formatLoopLeft(state.loopTime)} LEFT IN THE LOOP`, VIEW.width / 2, 100);
      ctx.textAlign = 'left';
    }
    if (state.toast) {
      ctx.font = 'bold 19px system-ui, sans-serif';
      const w = Math.min(VIEW.width - 40, ctx.measureText(state.toast).width + 44);
      ctx.fillStyle = 'rgba(20, 16, 4, 0.85)';
      ctx.strokeStyle = PALETTE.amber;
      ctx.lineWidth = 2;
      const tx = (VIEW.width - w) / 2;
      ctx.beginPath();
      ctx.roundRect(tx, 118, w, 40, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = PALETTE.amber;
      ctx.textAlign = 'center';
      ctx.fillText(state.toast, VIEW.width / 2, 139);
      ctx.textAlign = 'left';
    }
    // Ship log, right side.
    const lx = VIEW.width - 316;
    const ly = 150;
    ctx.fillStyle = PALETTE.panel;
    ctx.beginPath();
    ctx.roundRect(lx, ly, 300, 196, 8);
    ctx.fill();
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.fillStyle = PALETTE.cyan;
    ctx.fillText('▸ SHIP LOG', lx + 14, ly + 22);
    ctx.font = '14px system-ui, sans-serif';
    const entries = state.log.slice(-5);
    entries.forEach((entry, i) => {
      const y = ly + 48 + i * 30;
      ctx.fillStyle = PALETTE.muted;
      ctx.fillText(entry.time, lx + 14, y);
      ctx.fillStyle = PALETTE.logText;
      const text = entry.text.length > 34 ? entry.text.slice(0, 33) + '…' : entry.text;
      ctx.fillText(text, lx + 14, y + 15);
    });
    // Minimap, bottom-left.
    const mw = 220;
    const mh = 165;
    const mx = 16;
    const my = VIEW.height - mh - 16;
    ctx.fillStyle = PALETTE.panel;
    ctx.beginPath();
    ctx.roundRect(mx, my, mw, mh, 8);
    ctx.fill();
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.stroke();
    const sx = mw / FIELD.width;
    const sy = mh / FIELD.height;
    // The sun, burning at the centre of the map.
    ctx.fillStyle = '#ffb03a';
    ctx.beginPath();
    ctx.arc(mx + SUN.x * sx, my + SUN.y * sy, 7, 0, TAU);
    ctx.fill();
    for (const site of state.sites) {
      if (!site.charted) continue;
      ctx.fillStyle = site.read ? '#7fc8a0' : site.color;
      ctx.beginPath();
      ctx.arc(mx + site.x * sx, my + site.y * sy, site.id === 'haven' ? 5 : 4, 0, TAU);
      ctx.fill();
    }
    ctx.fillStyle = '#ffffff';
    const px = mx + s.x * sx;
    const py = my + s.y * sy;
    ctx.beginPath();
    ctx.moveTo(px, py - 6);
    ctx.lineTo(px + 5, py + 5);
    ctx.lineTo(px - 5, py + 5);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.strokeRect(mx + (camX(state) * sx), my + (camY(state) * sy), VIEW.width * sx, VIEW.height * sy);
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText('SYSTEM MAP', mx + 8, my + 16);
    // Bottom hints.
    ctx.font = '14px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(220, 230, 255, 0.75)';
    ctx.textAlign = 'center';
    const scanReady = state.scan.cooldown <= 0;
    ctx.fillText(
      `W thrust · A/D turn · S brake · E survey${scanReady ? '' : ' (recharging)'} · land slow to read the ruins · dock at Haven, 1/2/3 refits · P pause`,
      VIEW.width / 2, VIEW.height - 14,
    );
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
  }

  function camX(state) {
    return Math.min(Math.max(state.ship.x - VIEW.width / 2, 0), FIELD.width - VIEW.width);
  }
  function camY(state) {
    return Math.min(Math.max(state.ship.y - VIEW.height / 2, 0), FIELD.height - VIEW.height);
  }

  /** The reading panel, as a discovery card: the reward lands first, then the log. */
  function drawReading(state) {
    const site = state.sites.find((s) => s.id === state.reading);
    if (!site || !site.log) return;
    const reward = LOG_DATA[site.id] || { data: 0, unlock: '' };
    ctx.fillStyle = 'rgba(4, 7, 18, 0.66)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    const w = 780;
    const h = 210 + site.log.lines.length * 32 + 76;
    const x = (VIEW.width - w) / 2;
    const y = (VIEW.height - h) / 2;
    ctx.fillStyle = 'rgba(10, 16, 36, 0.97)';
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 14);
    ctx.fill();
    ctx.strokeStyle = PALETTE.amber;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.font = 'bold 20px system-ui, sans-serif';
    ctx.fillStyle = PALETTE.amber;
    ctx.fillText('★ NEW DISCOVERY ★', VIEW.width / 2, y + 40);
    ctx.font = 'bold 30px system-ui, sans-serif';
    ctx.fillText(`LOG — ${site.log.title}`, VIEW.width / 2, y + 78);
    ctx.font = 'bold 28px system-ui, sans-serif';
    ctx.fillStyle = PALETTE.amber;
    ctx.fillText(`+${reward.data} DATA`, VIEW.width / 2, y + 116);
    ctx.font = '16px system-ui, sans-serif';
    ctx.fillStyle = PALETTE.cyan;
    ctx.fillText(`Unlocks: ${reward.unlock}`, VIEW.width / 2, y + 144);
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x + 40, y + 164);
    ctx.lineTo(x + w - 40, y + 164);
    ctx.stroke();
    ctx.font = '19px system-ui, sans-serif';
    ctx.fillStyle = PALETTE.text;
    site.log.lines.forEach((line, i) => ctx.fillText(line, VIEW.width / 2, y + 196 + i * 32));
    ctx.font = '16px system-ui, sans-serif';
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText(`LOG ${state.logbook.length}/7 · DATA ${state.economy.data} · LOOP ${state.loop} · SUN ${formatLoopLeft(state.loopTime)} LEFT`, VIEW.width / 2, y + h - 52);
    ctx.font = 'bold 18px system-ui, sans-serif';
    ctx.fillStyle = state.solved ? PALETTE.green : PALETTE.amber;
    ctx.fillText(
      state.solved ? 'THE MYSTERY IS SOLVED — PRESS SPACE' : 'SPACE / CLICK TO KEEP FLYING',
      VIEW.width / 2, y + h - 24,
    );
    ctx.textAlign = 'left';
  }

  /** The Haven refit menu: three one-time purchases, bought with keys 1/2/3. */
  function drawRefits(state) {
    if (state.reading) return;
    const haven = state.sites.find((s) => s.id === 'haven');
    if (!haven) return;
    const s = state.ship;
    const d = Math.hypot(s.x - haven.x, s.y - haven.y);
    if (d >= haven.radius + 44 || Math.hypot(s.vx, s.vy) >= 70) return;
    const economy = state.economy;
    const x = VIEW.width - 316;
    const y = 360;
    const w = 300;
    const h = 40 + REFITS.length * 40 + 30;
    ctx.fillStyle = PALETTE.panel;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 8);
    ctx.fill();
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.textAlign = 'left';
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.fillStyle = PALETTE.cyan;
    ctx.fillText('▸ HAVEN REFITS', x + 14, y + 24);
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.fillStyle = PALETTE.amber;
    ctx.textAlign = 'right';
    ctx.fillText(`DATA ${economy.data}`, x + w - 14, y + 24);
    ctx.textAlign = 'left';
    REFITS.forEach((refit, i) => {
      const ry = y + 44 + i * 40;
      const owned = economy.refits[refit.id];
      const price = refitPrice(refit, economy.awarded);
      const affordable = !owned && economy.data >= price;
      ctx.font = 'bold 14px system-ui, sans-serif';
      if (owned) {
        ctx.fillStyle = PALETTE.green;
        ctx.fillText(`[${refit.key}] ${refit.name}`, x + 14, ry);
        ctx.textAlign = 'right';
        ctx.fillText('OWNED ✓', x + w - 14, ry);
        ctx.textAlign = 'left';
      } else if (affordable) {
        ctx.fillStyle = PALETTE.text;
        ctx.fillText(`[${refit.key}] ${refit.name}`, x + 14, ry);
        ctx.fillStyle = PALETTE.amber;
        ctx.textAlign = 'right';
        ctx.fillText(`${price} DATA`, x + w - 14, ry);
        ctx.textAlign = 'left';
      } else {
        ctx.fillStyle = '#5a6a8a';
        ctx.fillText(`[${refit.key}] ${refit.name}`, x + 14, ry);
        ctx.textAlign = 'right';
        ctx.fillText(`${price} DATA`, x + w - 14, ry);
        ctx.textAlign = 'left';
      }
      ctx.font = '12px system-ui, sans-serif';
      ctx.fillStyle = owned ? PALETTE.green : '#7d8db0';
      ctx.fillText(refit.effect, x + 14, ry + 15);
    });
    ctx.font = '12px system-ui, sans-serif';
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText('Press 1 / 2 / 3 to buy while docked', x + 14, y + h - 12);
  }

  /** The supernova: the sun swallows the screen, then the loop begins again. */
  function drawSupernova(state, cam, now) {
    if (state.supernova <= 0) return;
    const frac = Math.min(1, state.supernova / 4);
    const sx = SUN.x - cam.x;
    const sy = SUN.y - cam.y;
    const radius = 100 + frac * 2600;
    const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, radius);
    g.addColorStop(0, `rgba(255, 250, 235, ${0.35 + frac * 0.6})`);
    g.addColorStop(0.5, `rgba(255, 200, 120, ${0.25 + frac * 0.5})`);
    g.addColorStop(1, 'rgba(255, 140, 60, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    if (frac < 0.7) {
      ctx.textAlign = 'center';
      ctx.font = 'bold 64px system-ui, sans-serif';
      ctx.fillStyle = `rgba(255, 240, 210, ${1 - frac})`;
      ctx.shadowColor = '#ffb03a';
      ctx.shadowBlur = 30;
      ctx.fillText('THE SUN DIES', VIEW.width / 2, VIEW.height / 2 - 20);
      ctx.shadowBlur = 0;
      ctx.font = '22px system-ui, sans-serif';
      ctx.fillStyle = `rgba(255, 240, 210, ${0.9 - frac * 0.5})`;
      ctx.fillText('The loop begins again. The log remembers.', VIEW.width / 2, VIEW.height / 2 + 24);
      ctx.textAlign = 'left';
    }
  }

  function overlayPanel(title, lines, accent, foot) {
    ctx.fillStyle = 'rgba(4, 7, 18, 0.72)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    const w = 640;
    const h = 120 + lines.length * 34 + (foot ? 56 : 20);
    const x = (VIEW.width - w) / 2;
    const y = (VIEW.height - h) / 2;
    ctx.fillStyle = 'rgba(10, 16, 36, 0.96)';
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 14);
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.font = 'bold 44px system-ui, sans-serif';
    ctx.fillStyle = accent;
    ctx.fillText(title, VIEW.width / 2, y + 66);
    ctx.font = '19px system-ui, sans-serif';
    ctx.fillStyle = PALETTE.text;
    lines.forEach((line, i) => ctx.fillText(line, VIEW.width / 2, y + 116 + i * 34));
    if (foot) {
      ctx.font = 'bold 20px system-ui, sans-serif';
      ctx.fillStyle = PALETTE.amber;
      ctx.fillText(foot, VIEW.width / 2, y + h - 26);
    }
    ctx.textAlign = 'left';
  }

  function drawTitle(state, best, now) {
    const cam = { x: 1400, y: 1200 };
    drawBackground(cam, now);
    drawSun(state, cam, now);
    const fake = { ...state, ship: { ...state.ship, x: 1900, y: 1500, angle: -Math.PI / 2, thrusting: false, braking: false, invulnerable: 0 } };
    for (const site of state.sites) drawPlanet(site, cam, now, state);
    drawTwinSand(state, cam, now);
    drawShip(fake, cam, now);
    ctx.fillStyle = 'rgba(4, 7, 18, 0.55)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    ctx.textAlign = 'center';
    ctx.font = 'bold 72px system-ui, sans-serif';
    ctx.fillStyle = '#eaf6ff';
    ctx.shadowColor = PALETTE.cyan;
    ctx.shadowBlur = 26;
    ctx.fillText('KESTREL REACH II', VIEW.width / 2, 200);
    ctx.shadowBlur = 0;
    ctx.font = 'bold 30px system-ui, sans-serif';
    ctx.fillStyle = PALETTE.amber;
    ctx.fillText('T H E   E C H O   L O O P', VIEW.width / 2, 244);
    ctx.font = '22px system-ui, sans-serif';
    ctx.fillStyle = PALETTE.text;
    ctx.fillText('Ten minutes. One dying sun. Seven logs. The log remembers — you won\u2019t.', VIEW.width / 2, 292);
    ctx.font = '19px system-ui, sans-serif';
    ctx.fillStyle = PALETTE.text;
    const lines = [
      'W / ↑  thrust      A / D  turn      S / ↓  brake      E  survey for new worlds',
      'Land slow at a ruin to read its log. The twins trade their sand; Shatter falls apart;',
      'the cyclones throw you skyward; the Maze is dark. The sun does not wait.',
      'Logs pay DATA. Spend it on refits at Haven — a bigger tank, a longer scan, ion thrust.',
    ];
    lines.forEach((line, i) => ctx.fillText(line, VIEW.width / 2, 344 + i * 34));
    ctx.font = 'bold 26px system-ui, sans-serif';
    ctx.fillStyle = Math.floor(now / 600) % 2 === 0 ? PALETTE.green : '#bff5d2';
    ctx.fillText('PRESS SPACE OR CLICK TO LAUNCH', VIEW.width / 2, 486);
    ctx.font = '17px system-ui, sans-serif';
    ctx.fillStyle = PALETTE.muted;
    if (best > 0) ctx.fillText(`Fewest loops to solve the mystery: ${best}`, VIEW.width / 2, 532);
    else ctx.fillText('No network, no downloads — just you, the sun, and ten minutes.', VIEW.width / 2, 532);
    ctx.textAlign = 'left';
  }

  function draw(state, screen, best, now) {
    ctx.textBaseline = 'alphabetic';
    if (screen === SCREEN_TITLE) {
      drawTitle(state, best, now);
      return;
    }
    const cam = camera(state);
    drawBackground(cam, now);
    drawSun(state, cam, now);
    for (const site of state.sites) drawPlanet(site, cam, now, state);
    drawTwinSand(state, cam, now);
    drawPickups(state, cam, now);
    drawAsteroids(state, cam);
    drawBeacon(state, cam);
    drawScan(state, cam);
    drawShip(state, cam, now);
    drawSiteLabels(state, cam, now);
    drawMazeFog(state, cam, now);
    drawHud(state, now);
    drawRefits(state);
    if (state.reading) drawReading(state);
    drawSupernova(state, cam, now);
    if (screen === SCREEN_PAUSED) {
      overlayPanel('PAUSED', ['The Reach waits. The loop does not — but your fuel does not burn while paused.'], PALETTE.cyan, 'Press P or Space to keep flying');
    } else if (screen === SCREEN_OVER) {
      overlayPanel('SHIP LOST', [
        `The Kestrel went dark in loop ${state.loop} with ${state.logbook.length} of 7 logs.`,
        'The loop brings you back. The log remembers.',
      ], PALETTE.red, 'Press Space to wake in a new loop');
    } else if (screen === SCREEN_COMPLETE) {
      overlayPanel('THE MYSTERY IS SOLVED', [
        ...SOLVED_LINES,
        `Solved in ${state.completeLoops} loop${state.completeLoops === 1 ? '' : 's'} · Best: ${best} loop${best === 1 ? '' : 's'}`,
        `DATA ${state.economy.data} · BEST DATA ${state.economy.bestData}`,
      ], PALETTE.green, 'Press Space to begin a new expedition');
    }
  }

  return { draw };
}
