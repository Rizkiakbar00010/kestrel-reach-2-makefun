// KESTREL REACH II — THE ECHO LOOP. The game's rules and state, with no
// drawing and no browser in it: the ship and its drift, the sun and its pull,
// the six bodies and their gimmicks, the survey pulse, landing to read a log,
// the ten-minute loop, the supernova, and the logbook — the one thing that
// survives the loop. step() advances one fixed step and returns what happened
// as bit flags, so the caller can react (sounds, announcements) without the
// world knowing about screens or sound. Nothing here allocates after
// createWorld returns.

import {
  ASTEROIDS, BODIES, FIELD, FROST, LAUNCH_LOG, LOOP_SECONDS, LOOP_WARN_AT,
  PICKUPS, RESCUE, SHATTER, SHIP, START, SUN, SUPERNOVA_SECONDS, TEMPEST, TWINS,
} from './config.js';
import {
  burnMult, createEconomy, flightSeconds, fuelCost, maxFuel, scanRange,
  thrustMult,
} from './economy.js';
import { range } from './random.js';

export const EVENT_SCAN = 1;
export const EVENT_PICKUP = 2;
export const EVENT_DOCK = 4;
export const EVENT_DISCOVER = 8;
export const EVENT_HIT = 16;
export const EVENT_COMPLETE = 64;
export const EVENT_LOST = 128;
export const EVENT_RESCUE = 256;
export const EVENT_SUPERNOVA = 512;
export const EVENT_LOOP = 1024;

export const TOTAL_LOGS = 7;

function distance(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

/** "L2 04:12" — the loop the entry was found in, and the time within it. */
export function formatLoopClock(loop, seconds) {
  const mm = String(Math.floor(seconds / 60)).padStart(2, '0');
  const ss = String(Math.floor(seconds % 60)).padStart(2, '0');
  return `L${loop} ${mm}:${ss}`;
}

/** Time left in the loop, as "07:13". */
export function formatLoopLeft(seconds) {
  const left = Math.max(0, Math.ceil(LOOP_SECONDS - seconds));
  const mm = String(Math.floor(left / 60)).padStart(2, '0');
  const ss = String(left % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

/** Which stage of coming apart Shatter is in: 0 whole, 1 cracked, 2 breaking, 3 core. */
export function shatterStage(loopTime) {
  if (loopTime >= SHATTER.coreAt) return 3;
  if (loopTime >= SHATTER.breakAt) return 2;
  if (loopTime >= SHATTER.crackAt) return 1;
  return 0;
}

export function createWorld(random) {
  const ship = {
    x: 0, y: 0, vx: 0, vy: 0, angle: -Math.PI / 2,
    fuel: START.fuel, hull: START.hull, invulnerable: 0,
    thrusting: false, braking: false,
  };
  const sites = BODIES.map((s) => ({
    ...s,
    charted: s.id === 'haven',
    read: false, revealed: s.gated !== 'buried',
    dockProgress: 0, craterSeed: Math.floor(random() * 1e9),
  }));
  const asteroids = [];
  for (let i = 0; i < ASTEROIDS.count; i += 1) {
    asteroids.push({
      x: 0, y: 0, vx: 0, vy: 0,
      radius: range(random, ASTEROIDS.minRadius, ASTEROIDS.maxRadius),
      spin: range(random, -0.6, 0.6), angle: range(random, 0, Math.PI * 2),
      seed: Math.floor(random() * 1e9),
    });
  }
  const pickups = PICKUPS.map((p) => ({ ...p, active: true, bob: random() * Math.PI * 2 }));
  const log = [];
  const logbook = [];
  const scan = { active: false, radius: 0, cooldown: 0 };
  const economy = createEconomy();
  const state = {
    ship, sites, asteroids, pickups, log, logbook, scan, economy,
    loop: 1, loopTime: 0, supernova: 0, warned: false,
    reading: null, solved: false, complete: false, lost: false, completeLoops: 0,
    beacon: null, toast: null, toastTime: 0, shake: 0,
    stranded: 0, cycloneCooldown: 0, sunWarned: false,
  };

  function addLog(text) {
    log.push({ time: formatLoopClock(state.loop, state.loopTime), text });
    if (log.length > 8) log.shift();
  }

  function setToast(text, seconds = 3.2) {
    state.toast = text;
    state.toastTime = seconds;
  }

  function scatterAsteroids() {
    for (const rock of asteroids) {
      // Keep the launch lane around Haven clear so the first minute is gentle.
      do {
        rock.x = range(random, 120, FIELD.width - 120);
        rock.y = range(random, 120, FIELD.height - 120);
      } while (distance(rock.x, rock.y, 620, 620) < 500);
      const angle = range(random, 0, Math.PI * 2);
      const speed = range(random, ASTEROIDS.minSpeed, ASTEROIDS.maxSpeed);
      rock.vx = Math.cos(angle) * speed;
      rock.vy = Math.sin(angle) * speed;
    }
  }

  /** Where the moving bodies are at a given loop time. */
  function moveBodies(t) {
    const twinAngle = (t / TWINS.period) * Math.PI * 2;
    const ash = sites.find((s) => s.id === 'ash');
    const cinder = sites.find((s) => s.id === 'cinder');
    ash.x = TWINS.midX + Math.cos(twinAngle) * TWINS.orbitRadius;
    ash.y = TWINS.midY + Math.sin(twinAngle) * TWINS.orbitRadius;
    cinder.x = TWINS.midX - Math.cos(twinAngle) * TWINS.orbitRadius;
    cinder.y = TWINS.midY - Math.sin(twinAngle) * TWINS.orbitRadius;

    const frost = sites.find((s) => s.id === 'frost');
    const tempest = sites.find((s) => s.id === 'tempest');
    const frostAngle = FROST.phase + (t / FROST.period) * Math.PI * 2;
    frost.x = tempest.x + Math.cos(frostAngle) * FROST.orbitRadius;
    frost.y = tempest.y + Math.sin(frostAngle) * FROST.orbitRadius;

    const shatter = sites.find((s) => s.id === 'shatter');
    if (shatterStage(t) >= 3) {
      const fragAngle = ((t - SHATTER.coreAt) / SHATTER.fragmentPeriod) * Math.PI * 2;
      shatter.x = 3300 + Math.cos(fragAngle) * SHATTER.fragmentOrbit;
      shatter.y = 1100 + Math.sin(fragAngle) * SHATTER.fragmentOrbit;
    } else {
      shatter.x = 3300;
      shatter.y = 1100;
    }
  }

  function resetShip() {
    ship.x = 620; ship.y = 760; ship.vx = 0; ship.vy = 0; ship.angle = -Math.PI / 2;
    ship.fuel = maxFuel(economy.refits); ship.hull = START.hull; ship.invulnerable = 0;
    ship.thrusting = false; ship.braking = false;
  }

  /** A fresh expedition: the logbook is wiped, loop 1, everything unread. */
  function reset() {
    state.loop = 1;
    state.loopTime = 0;
    state.supernova = 0;
    state.warned = false;
    state.reading = null;
    state.solved = false;
    state.complete = false;
    state.lost = false;
    state.completeLoops = 0;
    state.beacon = null;
    state.toast = null;
    state.toastTime = 0;
    state.shake = 0;
    state.stranded = 0;
    state.cycloneCooldown = 0;
    state.sunWarned = false;
    logbook.length = 0;
    log.length = 0;
    economy.reset();
    resetShip();
    for (const site of sites) {
      site.charted = site.id === 'haven';
      site.read = false;
      site.revealed = site.gated !== 'buried';
      site.dockProgress = 0;
    }
    for (const pickup of pickups) pickup.active = true;
    scan.active = false; scan.radius = 0; scan.cooldown = 0;
    scatterAsteroids();
    moveBodies(0);
    logbook.push(LAUNCH_LOG.id);
    economy.award(LAUNCH_LOG.id);
    addLog('Launched from Haven. The sun will die in ten minutes.');
    addLog('Seven logs hide across the system. The log remembers.');
  }

  /** The sun dies and the loop begins again. The logbook, the DATA and the
   *  refits survive; nothing else does. */
  function resetLoop() {
    state.loop += 1;
    state.loopTime = 0;
    state.supernova = 0;
    state.warned = false;
    state.reading = null;
    state.beacon = null;
    state.toast = null;
    state.toastTime = 0;
    state.shake = 0;
    state.stranded = 0;
    state.cycloneCooldown = 0;
    state.sunWarned = false;
    resetShip();
    for (const site of sites) {
      site.charted = site.id === 'haven';
      site.dockProgress = 0;
      // read and revealed are knowledge: they stay.
    }
    for (const pickup of pickups) pickup.active = true;
    scan.active = false; scan.radius = 0; scan.cooldown = 0;
    scatterAsteroids();
    moveBodies(0);
    addLog(`\u2014 LOOP ${state.loop} \u2014 the sun rises again. The log remembers.`);
    setToast(`LOOP ${state.loop} \u2014 THE LOG REMEMBERS`, 4);
  }

  function nearestSite() {
    let best = null;
    let bestDistance = Infinity;
    for (const site of sites) {
      const d = distance(ship.x, ship.y, site.x, site.y);
      if (d < bestDistance) { bestDistance = d; best = site; }
    }
    return { site: best, distance: bestDistance };
  }

  /** Can this site's log be read right now? Returns a reason when it cannot. */
  function gateReason(site) {
    if (site.gated === 'sand-early' && state.loopTime >= TWINS.sandTurnsAt) {
      return 'The sand has buried the ruin. Come back in an earlier loop.';
    }
    if (site.gated === 'sand-late' && state.loopTime < TWINS.sandTurnsAt) {
      return 'The gate is still shut under the sand. Come back later in the loop.';
    }
    if (site.gated === 'buried' && !site.revealed) {
      return 'Solid ice. The survey pulse sees something below \u2014 scan it.';
    }
    return null;
  }

  function readLog(site) {
    site.read = true;
    site.dockProgress = 0;
    logbook.push(site.id);
    state.reading = site.id;
    const payout = economy.award(site.id);
    const dataNote = payout ? ` +${payout.data} DATA` : '';
    addLog(`LOG READ \u2014 ${site.name}${dataNote}: ${site.log.title}`);
    setToast(`LOG ${logbook.length}/${TOTAL_LOGS} \u2014 ${site.name}: ${site.log.title}${dataNote}`, 4);
    if (logbook.length >= TOTAL_LOGS) {
      // Solved — but the player is still reading the last log. The caller
      // ends the game when the reading panel closes (see main.js).
      state.solved = true;
      state.completeLoops = state.loop;
      return EVENT_DISCOVER | EVENT_COMPLETE;
    }
    return EVENT_DISCOVER;
  }

  function dockHaven(site, dt) {
    const cap = maxFuel(economy.refits);
    const before = { fuel: ship.fuel, hull: ship.hull };
    ship.fuel = Math.min(cap, ship.fuel + 30 * dt);
    ship.hull = Math.min(100, ship.hull + 20 * dt);
    if (before.fuel < cap && ship.fuel >= cap && before.hull >= 100) {
      addLog('Haven Station: tanks full. Fly safe, surveyor.');
    } else if (before.hull < 100 && ship.hull >= 100) {
      addLog('Haven Station: hull patched, tanks full.');
    }
    return 0;
  }

  /** Slow and close to Haven, not reading: close enough to buy refits. */
  function dockedAtHaven() {
    const haven = sites.find((s) => s.id === 'haven');
    if (!haven || state.reading) return false;
    const d = distance(ship.x, ship.y, haven.x, haven.y);
    return d < haven.radius + 44 && Math.hypot(ship.vx, ship.vy) < SHIP.dockSpeed;
  }

  /**
   * Buy a refit with DATA while docked at Haven. The menu greys out what
   * you cannot afford; this is the purchase itself, and it never breaks.
   */
  function buyRefit(refitId) {
    if (!dockedAtHaven()) return { ok: false, reason: 'dock at Haven to buy refits' };
    const result = economy.buyRefit(refitId);
    if (result.ok) {
      addLog(`Refit installed: ${result.refit.name} (${result.refit.effect}) \u2014 ${result.price} DATA.`);
      setToast(`REFIT INSTALLED \u2014 ${result.refit.name} · ${result.refit.effect}`, 4);
    } else {
      setToast(`REFIT \u2014 ${result.reason.toUpperCase()}`, 3);
    }
    return result;
  }

  /**
   * The beacon as a priced route: the nearest body to the beacon point (or
   * the beacon itself), with a live fuel cost and flight-time estimate.
   */
  function routeInfo() {
    if (!state.beacon) return null;
    let target = null;
    let bestD = Infinity;
    for (const site of sites) {
      const d = distance(state.beacon.x, state.beacon.y, site.x, site.y);
      if (d < site.radius + 200 && d < bestD) { bestD = d; target = site; }
    }
    const tx = target ? target.x : state.beacon.x;
    const ty = target ? target.y : state.beacon.y;
    return {
      name: target ? target.name : 'BEACON',
      fuel: fuelCost(ship.x, ship.y, tx, ty),
      seconds: flightSeconds(ship.x, ship.y, tx, ty),
    };
  }

  /**
   * One fixed step. `controls` is { turn, thrust, brake, scan } for this step.
   * Returns event flags for the caller to react to.
   */
  function step(dt, controls) {
    if (state.complete || state.lost) return 0;
    let events = 0;

    // --- the supernova: the loop is ending, nothing else matters. ---
    if (state.supernova > 0) {
      state.supernova += dt;
      ship.vx = 0; ship.vy = 0; ship.thrusting = false; ship.braking = false;
      if (state.supernova >= SUPERNOVA_SECONDS) {
        resetLoop();
        return events | EVENT_LOOP;
      }
      return events;
    }

    state.loopTime += dt;
    if (state.toastTime > 0) {
      state.toastTime -= dt;
      if (state.toastTime <= 0) state.toast = null;
    }
    if (state.shake > 0) state.shake = Math.max(0, state.shake - dt * 2);
    if (state.cycloneCooldown > 0) state.cycloneCooldown -= dt;

    // The dying sun warns once, a minute before the end.
    if (!state.warned && state.loopTime >= LOOP_WARN_AT) {
      state.warned = true;
      addLog('WARNING: the sun is dying. One minute left in the loop.');
      setToast('THE SUN IS DYING \u2014 ONE MINUTE LEFT', 5);
    }
    // The end of the loop.
    if (state.loopTime >= LOOP_SECONDS) {
      state.loopTime = LOOP_SECONDS;
      state.supernova = 0.0001;
      state.reading = null;
      return events | EVENT_SUPERNOVA;
    }

    // The moving bodies keep their appointments.
    moveBodies(state.loopTime);

    // While a log is open the ship sits landed: safe, and no controls.
    const reading = state.reading !== null;
    if (reading) {
      ship.invulnerable = 1;
      ship.thrusting = false;
      ship.braking = false;
    } else {
      // --- steering and thrust: fuel is the decision. ---
      ship.angle += controls.turn * SHIP.turnSpeed * dt;
      ship.thrusting = controls.thrust && ship.fuel > 0;
      ship.braking = controls.brake && ship.fuel > 0;
      if (ship.thrusting) {
        ship.vx += Math.cos(ship.angle) * SHIP.thrust * thrustMult(economy.refits) * dt;
        ship.vy += Math.sin(ship.angle) * SHIP.thrust * thrustMult(economy.refits) * dt;
        ship.fuel = Math.max(0, ship.fuel - SHIP.thrustFuel * burnMult(economy.refits) * dt);
      }
      if (ship.braking) {
        const speed = Math.hypot(ship.vx, ship.vy);
        if (speed > 0) {
          const cut = Math.min(speed, SHIP.brake * dt);
          ship.vx -= (ship.vx / speed) * cut;
          ship.vy -= (ship.vy / speed) * cut;
        }
        ship.fuel = Math.max(0, ship.fuel - SHIP.brakeFuel * burnMult(economy.refits) * dt);
      }
    }

    // --- the sun's pull, gentle until you are close. ---
    const sunDx = SUN.x - ship.x;
    const sunDy = SUN.y - ship.y;
    const sunD = Math.hypot(sunDx, sunDy);
    if (sunD < SUN.pullRange && sunD > 1) {
      const pull = Math.min(SUN.maxPull, SUN.gravity / (sunD * sunD));
      ship.vx += (sunDx / sunD) * pull * dt;
      ship.vy += (sunDy / sunD) * pull * dt;
    }
    // --- the sun's burn. ---
    if (sunD < SUN.radius + SUN.burnRange) {
      ship.hull -= SUN.hullPerSecond * dt;
      if (!state.sunWarned) {
        state.sunWarned = true;
        addLog('The sun is burning the hull! Pull away!');
        setToast('THE SUN IS BURNING THE HULL', 3);
      }
      if (ship.hull <= 0) {
        ship.hull = 0;
        state.lost = true;
        addLog('Caught by the sun. The loop brings you back.');
        return events | EVENT_LOST;
      }
    } else {
      state.sunWarned = false;
    }

    const drag = Math.max(0, 1 - SHIP.drag * dt);
    ship.vx *= drag;
    ship.vy *= drag;
    const speed = Math.hypot(ship.vx, ship.vy);
    if (speed > SHIP.maxSpeed) {
      ship.vx = (ship.vx / speed) * SHIP.maxSpeed;
      ship.vy = (ship.vy / speed) * SHIP.maxSpeed;
    }
    ship.x = Math.min(FIELD.width - SHIP.radius, Math.max(SHIP.radius, ship.x + ship.vx * dt));
    ship.y = Math.min(FIELD.height - SHIP.radius, Math.max(SHIP.radius, ship.y + ship.vy * dt));
    if (ship.invulnerable > 0) ship.invulnerable = Math.max(0, ship.invulnerable - dt);

    // --- survey pulse: it charts every site inside its reach, and it sees under ice. ---
    if (scan.cooldown > 0) scan.cooldown -= dt;
    if (!reading && controls.scan && !scan.active && scan.cooldown <= 0 && ship.fuel >= SHIP.scanFuel) {
      scan.active = true;
      scan.radius = 0;
      scan.cooldown = SHIP.scanCooldown;
      ship.fuel -= SHIP.scanFuel;
      // The pulse answers: the nearest body, named, with a hint about it.
      const near = nearestSite();
      if (near.site) {
        const hint = near.site.blurb.split('.')[0];
        setToast(`SCAN LOCK: ${near.site.name} \u2014 ${hint}`, 4);
      }
      events |= EVENT_SCAN;
    }
    if (scan.active) {
      scan.radius += (scanRange(economy.refits) / 1.1) * dt;
      for (const site of sites) {
        const d = distance(ship.x, ship.y, site.x, site.y);
        if (d <= scan.radius) {
          if (!site.charted) {
            site.charted = true;
            addLog(`Survey: ${site.name} charted \u2014 ${site.blurb}`);
          }
          if (site.id === 'frost' && !site.revealed) {
            site.revealed = true;
            addLog('Survey: something sleeps under the ice of FROST.');
            setToast('SURVEY \u2014 FROST: A STRUCTURE UNDER THE ICE', 4);
          }
        }
      }
      if (scan.radius >= scanRange(economy.refits)) scan.active = false;
    }

    // --- landing: slow and close, hold still, and the ruin opens its log. ---
    const { site, distance: siteDistance } = nearestSite();
    for (const other of sites) {
      if (other !== site) other.dockProgress = 0;
    }
    const inRange = site && siteDistance < site.radius + 44;
    const slow = Math.hypot(ship.vx, ship.vy) < SHIP.dockSpeed;
    if (inRange && slow && !reading) {
      if (site.id === 'haven') {
        events |= dockHaven(site, dt);
        site.dockProgress = 1;
      } else if (site.read) {
        site.dockProgress = 0;
      } else {
        const reason = gateReason(site);
        if (reason) {
          site.dockProgress = 0;
          if (state.toast !== reason) setToast(reason, 2);
        } else {
          site.dockProgress += dt / SHIP.dockTime;
          if (site.dockProgress >= 1) {
            site.dockProgress = 0;
            events |= readLog(site);
            events |= EVENT_DOCK;
          }
        }
      }
    } else if (site) {
      site.dockProgress = Math.max(0, site.dockProgress - dt * 2);
    }

    // --- supply caches: fuel and repair left by the expedition before. ---
    for (const pickup of pickups) {
      if (!pickup.active) continue;
      pickup.bob += dt;
      if (distance(ship.x, ship.y, pickup.x, pickup.y) < SHIP.radius + 26) {
        pickup.active = false;
        if (pickup.kind === 'fuel') {
          ship.fuel = Math.min(maxFuel(economy.refits), ship.fuel + pickup.amount);
          addLog(`Supply cache: +${pickup.amount} fuel.`);
        } else {
          ship.hull = Math.min(100, ship.hull + pickup.amount);
          addLog(`Supply cache: +${pickup.amount} hull.`);
        }
        events |= EVENT_PICKUP;
      }
    }

    // --- Tempest's cyclones: they throw anything light back into the sky. ---
    if (state.cycloneCooldown <= 0) {
      const tempest = sites.find((s) => s.id === 'tempest');
      for (let i = 0; i < TEMPEST.cycloneCount; i += 1) {
        const angle = (i * Math.PI * 2) / TEMPEST.cycloneCount + state.loopTime * TEMPEST.cycloneSpeed;
        const cx = tempest.x + Math.cos(angle) * tempest.radius * TEMPEST.cycloneOrbit;
        const cy = tempest.y + Math.sin(angle) * tempest.radius * TEMPEST.cycloneOrbit;
        const d = distance(ship.x, ship.y, cx, cy);
        if (d < TEMPEST.cycloneRadius) {
          const away = Math.max(1, distance(ship.x, ship.y, tempest.x, tempest.y));
          ship.vx += ((ship.x - tempest.x) / away) * TEMPEST.cycloneKick;
          ship.vy += ((ship.y - tempest.y) / away) * TEMPEST.cycloneKick;
          state.cycloneCooldown = 2;
          addLog('Caught in a cyclone \u2014 thrown clear of Tempest!');
          setToast('CYCLONE \u2014 THROWN CLEAR', 3);
          break;
        }
      }
    }

    // --- asteroids: drifting rocks; a hit costs hull and knocks the ship. ---
    for (const rock of asteroids) {
      rock.x += rock.vx * dt;
      rock.y += rock.vy * dt;
      rock.angle += rock.spin * dt;
      if (rock.x < rock.radius) { rock.x = rock.radius; rock.vx = Math.abs(rock.vx); }
      if (rock.x > FIELD.width - rock.radius) { rock.x = FIELD.width - rock.radius; rock.vx = -Math.abs(rock.vx); }
      if (rock.y < rock.radius) { rock.y = rock.radius; rock.vy = Math.abs(rock.vy); }
      if (rock.y > FIELD.height - rock.radius) { rock.y = FIELD.height - rock.radius; rock.vy = -Math.abs(rock.vy); }
      const d = distance(ship.x, ship.y, rock.x, rock.y);
      if (d < SHIP.radius + rock.radius && ship.invulnerable === 0) {
        ship.hull -= ASTEROIDS.damage;
        ship.invulnerable = SHIP.invulnerable;
        state.shake = 0.5;
        const push = 160 / Math.max(1, d);
        ship.vx += ((ship.x - rock.x) / Math.max(1, d)) * push;
        ship.vy += ((ship.y - rock.y) / Math.max(1, d)) * push;
        addLog(`Asteroid strike! Hull -${ASTEROIDS.damage}.`);
        events |= EVENT_HIT;
        if (ship.hull <= 0) {
          ship.hull = 0;
          state.lost = true;
          addLog('Hull breached. The loop brings you back.');
          return events | EVENT_LOST;
        }
      }
    }

    // --- rescue: out of fuel and adrift, a Haven drone tows you home. ---
    // (Not while a log is open: a landed ship is not adrift.)
    if (!reading && ship.fuel <= 0 && speed < 20) {
      state.stranded += dt;
      if (state.stranded >= RESCUE.strandedSeconds) {
        state.stranded = 0;
        ship.fuel = RESCUE.fuelGiven;
        ship.x = 920; ship.y = 760; ship.vx = 0; ship.vy = 0;
        addLog('Rescue drone towed you to Haven. The loop is short \u2014 fly.');
        events |= EVENT_RESCUE;
      }
    } else {
      state.stranded = 0;
    }

    return events;
  }

  reset();
  return {
    state, reset, resetLoop, step, formatLoopClock, formatLoopLeft, shatterStage,
    TOTAL_LOGS, dockedAtHaven, buyRefit, routeInfo,
    /** Move the clock (and the moving bodies) without playing: for screenshots. */
    seekLoopTime(t) {
      state.loopTime = t;
      moveBodies(t);
    },
  };
}
