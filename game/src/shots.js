// KESTREL REACH II — THE ECHO LOOP. Staged scenes for the screenshots. Each
// shot arranges the world into a moment that shows the game at its best, then
// hands the renderer a screen to paint. The shots are real renders of the
// game's own code: the same world, renderer and rules as play, only the ship,
// the loop clock and the log are placed.

import { SCREEN_COMPLETE, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { LOG_DATA } from './economy.js';
import { formatLoopClock } from './world.js';

function logLine(state, seconds, text) {
  state.log.push({ time: formatLoopClock(state.loop, seconds), text });
  if (state.log.length > 8) state.log.shift();
}

/** The cover: the sun, the Hourglass Twins and the ship, survey pulse out, log full. */
function stageCover(world) {
  const { state } = world;
  world.reset();
  // Loop time 240: the twins lie east-west, Ash in frame with the sun.
  world.seekLoopTime(240);
  state.ship.x = 2100; state.ship.y = 1500;
  state.ship.vx = 26; state.ship.vy = 18;
  state.ship.angle = Math.atan2(1800 - 1500, 2400 - 2100);
  state.ship.thrusting = true;
  state.ship.fuel = 62;
  state.ship.hull = 88;
  for (const site of state.sites) {
    if (site.id === 'ash' || site.id === 'tempest') {
      site.charted = true;
      site.read = true;
    }
    if (site.id === 'cinder' || site.id === 'maze' || site.id === 'shatter') site.charted = true;
  }
  state.logbook.push('ash', 'tempest');
  // Two logs read: launch (100) + Ash (120) + Tempest (300) = 520 DATA.
  state.economy.awarded.add('ash');
  state.economy.awarded.add('tempest');
  state.economy.data = 520;
  state.economy.bestData = 520;
  state.log.length = 0;
  logLine(state, 96, 'LOG READ — ASH +120 DATA: The Twins\u2019 Ledger.');
  logLine(state, 178, 'Survey: TEMPEST charted — a water giant.');
  logLine(state, 210, 'LOG READ — TEMPEST +300 DATA: The Storms.');
  logLine(state, 235, 'Survey: something sleeps under the ice.');
  state.scan.active = true;
  state.scan.radius = 520;
  state.scan.cooldown = 2;
  state.beacon = { x: 3300, y: 1100 };
  return { screen: SCREEN_PLAY, best: 0 };
}

/** The discovery: reading the Core log on Shatter's drifting fragment. */
function stageDiscovery(world) {
  const { state } = world;
  world.reset();
  world.seekLoopTime(480);
  const shatter = state.sites.find((s) => s.id === 'shatter');
  state.ship.x = shatter.x - 40; state.ship.y = shatter.y + 60;
  state.ship.vx = 0; state.ship.vy = 0;
  state.ship.angle = Math.atan2(shatter.y - state.ship.y, shatter.x - state.ship.x);
  state.ship.fuel = 54;
  state.ship.hull = 91;
  for (const site of state.sites) {
    if (['ash', 'cinder', 'tempest'].includes(site.id)) {
      site.charted = true;
      site.read = true;
    }
    if (site.id === 'maze' || site.id === 'frost') site.charted = true;
  }
  shatter.read = true;
  state.logbook.push('ash', 'cinder', 'tempest', 'shatter');
  // Four logs read: 100 + 120 + 180 + 300 + 240 = 940 DATA; the card shows the latest.
  for (const id of ['ash', 'cinder', 'tempest', 'shatter']) state.economy.awarded.add(id);
  state.economy.data = 940;
  state.economy.bestData = 940;
  state.economy.lastAward = { id: 'shatter', data: LOG_DATA.shatter.data, unlock: LOG_DATA.shatter.unlock };
  state.log.length = 0;
  logLine(state, 301, 'LOG READ — CINDER +180 DATA: The Gate.');
  logLine(state, 362, 'Survey: FROST charted — a frozen moon.');
  logLine(state, 441, 'Supply cache: +30 fuel.');
  logLine(state, 480, 'LOG READ — SHATTER +240 DATA: The Core.');
  state.reading = 'shatter';
  return { screen: SCREEN_PLAY, best: 0 };
}

/** The end: the mystery solved, the numbers in. */
function stageEnd(world) {
  const { state } = world;
  world.reset();
  world.seekLoopTime(552);
  state.complete = true;
  state.solved = true;
  state.completeLoops = 3;
  state.ship.x = 620; state.ship.y = 760;
  state.ship.fuel = 41;
  state.ship.hull = 76;
  for (const site of state.sites) {
    site.charted = true;
    if (site.id !== 'haven') site.read = true;
  }
  state.logbook.push('ash', 'cinder', 'shatter', 'tempest', 'maze', 'frost');
  // All seven logs: 100 + 120 + 180 + 240 + 300 + 360 + 420 = 1,720 DATA.
  for (const id of ['ash', 'cinder', 'shatter', 'tempest', 'maze', 'frost']) state.economy.awarded.add(id);
  state.economy.data = 1720;
  state.economy.bestData = 1720;
  state.log.length = 0;
  logLine(state, 500, 'LOG READ — FROST +420 DATA: The Sleeper.');
  logLine(state, 540, 'LOG READ — THE MAZE +360 DATA: The Dark.');
  logLine(state, 552, 'THE MYSTERY IS SOLVED.');
  return { screen: SCREEN_COMPLETE, best: 3 };
}

export function stageShot(name, world) {
  if (name === 'cover') return stageCover(world);
  if (name === 'discovery') return stageDiscovery(world);
  if (name === 'end') return stageEnd(world);
  world.reset();
  return { screen: SCREEN_TITLE, best: 0 };
}
