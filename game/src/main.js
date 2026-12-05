// KESTREL REACH II — THE ECHO LOOP. Boot and the one loop: input is read
// every frame, the world advances in fixed 1/60 s steps, and the renderer
// paints what is there. The game moves between five screens: title, play,
// paused, ship lost and mystery solved — with a log-reading panel inside play
// and a supernova that ends the loop without leaving play.
//
// ?seed=N fixes the map. ?shot=cover|start|discovery|end (with &seed=N) stages
// that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.
import { BEST_KEY, FIELD, STEP, VIEW } from './config.js';
import { BEST_DATA_KEY, REFITS } from './economy.js';
import { createRandom } from './random.js';
import {
  EVENT_COMPLETE, EVENT_DISCOVER, EVENT_DOCK, EVENT_HIT, EVENT_LOOP, EVENT_LOST,
  EVENT_PICKUP, EVENT_RESCUE, EVENT_SCAN, EVENT_SUPERNOVA, createWorld,
} from './world.js';
import {
  ACTION_CONFIRM, ACTION_MUTE, ACTION_PAUSE, ACTION_REFIT_1, ACTION_REFIT_2,
  ACTION_REFIT_3, ACTION_SCAN, createInput,
} from './input.js';
import { createAudio } from './audio.js';
import { SCREEN_COMPLETE, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE, createRenderer } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall is dropped. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const audio = createAudio();

/** The camera the renderer uses, so a click on the map lands in the world. */
function cameraOf(state) {
  return {
    x: Math.min(Math.max(state.ship.x - VIEW.width / 2, 0), FIELD.width - VIEW.width),
    y: Math.min(Math.max(state.ship.y - VIEW.height / 2, 0), FIELD.height - VIEW.height),
  };
}

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best then lasts this visit only.
  }
}

/** Best DATA total, kept across expeditions and visits. */
function readBestData() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_DATA_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBestData(value) {
  try {
    window.localStorage.setItem(BEST_DATA_KEY, String(value));
  } catch {
    // Same as best loops: lasts this visit only without storage.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best, performance.now());
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  // A scan press survives until a simulation step consumes it: a frame whose
  // accumulator has not reached a step yet must not swallow the action.
  let scanQueued = false;
  // The seventh log is read while its panel is open; the solved screen waits
  // until the player closes the panel (or the sun closes it for them).
  let pendingComplete = false;

  // For play-testing: the live world, readable from the console.
  window.__kestrel = {
    world,
    get screen() { return screen; },
    get economy() { return world.state.economy; },
    dockedAtHaven: () => world.dockedAtHaven(),
    buyRefit: (id) => world.buyRefit(id),
    routeInfo: () => world.routeInfo(),
  };

  // The best DATA total lives in localStorage; the economy carries it so the
  // renderer can paint it, and this keeps it saved whenever it grows.
  world.state.economy.bestData = Math.max(world.state.economy.bestData, readBestData());
  function syncBestData() {
    const economy = world.state.economy;
    if (economy.data > economy.bestData) economy.bestData = economy.data;
    if (economy.bestData > readBestData()) saveBestData(economy.bestData);
  }

  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    audio.unlock();
    world.reset();
    pendingComplete = false;
    accumulator = 0;
    screen = SCREEN_PLAY;
    announce('Playing. Seven logs hide across the system. The sun will die in ten minutes.');
  }

  function wakeInNewLoop() {
    audio.unlock();
    world.resetLoop();
    pendingComplete = false;
    accumulator = 0;
    screen = SCREEN_PLAY;
    announce(`Loop ${world.state.loop}. The log remembers.`);
  }

  function endGame(lost) {
    screen = lost ? SCREEN_OVER : SCREEN_COMPLETE;
    if (!lost) {
      world.state.complete = true;
      const loops = world.state.completeLoops;
      if (best === 0 || loops < best) {
        best = loops;
        saveBest(best);
      }
    }
    announce(lost
      ? `Ship lost in loop ${world.state.loop}. ${world.state.logbook.length} of 7 logs.`
      : `Mystery solved in ${world.state.completeLoops} loops.`);
  }

  function closeReading() {
    world.state.reading = null;
    if (pendingComplete) endGame(false);
  }

  /** Keys 1/2/3 buy refits, but only while docked at Haven. */
  function tryBuyRefit(refitId) {
    if (world.state.reading || !world.dockedAtHaven()) return;
    const result = world.buyRefit(refitId);
    announce(result.ok
      ? `Refit installed: ${result.refit.name}.`
      : `Refit: ${result.reason}.`);
  }

  function handleSounds(events) {
    if (events & EVENT_SCAN) audio.scan();
    if (events & EVENT_PICKUP) audio.pickup();
    if (events & EVENT_DOCK) audio.dock();
    if (events & EVENT_DISCOVER) audio.discover();
    if (events & EVENT_HIT) audio.hit();
    if (events & EVENT_RESCUE) audio.warn();
    if (events & EVENT_SUPERNOVA) audio.supernova();
    if (events & EVENT_LOOP) audio.loop();
    if (events & EVENT_COMPLETE) audio.complete();
    if (events & EVENT_LOST) audio.lost();
  }

  function handleClick(click) {
    if (!click) return;
    audio.unlock();
    if (screen === SCREEN_TITLE || screen === SCREEN_COMPLETE) {
      startGame();
      return;
    }
    if (screen === SCREEN_OVER) {
      wakeInNewLoop();
      return;
    }
    if (screen !== SCREEN_PLAY) return;
    if (world.state.reading) {
      closeReading();
      return;
    }
    // A click on the map sets a navigation beacon in the world.
    const cam = cameraOf(world.state);
    const scaleX = canvas.clientWidth / VIEW.width;
    const scaleY = canvas.clientHeight / VIEW.height;
    world.state.beacon = {
      x: Math.min(Math.max(cam.x + click.x / scaleX, 0), FIELD.width),
      y: Math.min(Math.max(cam.y + click.y / scaleY, 0), FIELD.height),
    };
  }

  function step(scanQueued) {
    const reading = world.state.reading !== null;
    const controls = reading
      ? { turn: 0, thrust: false, brake: false, scan: false }
      : {
        turn: input.turn(),
        thrust: input.thrusting(),
        brake: input.braking(),
        scan: scanQueued,
      };
    const events = world.step(STEP, controls);
    handleSounds(events);
    if (events & EVENT_COMPLETE) {
      pendingComplete = true;
      if (!world.state.reading) endGame(false);
    } else if (events & EVENT_LOST) {
      endGame(true);
    }
    handleClick(input.takeClick());
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    const actions = input.takeActions();
    if (actions & ACTION_MUTE) {
      const muted = audio.toggleMute();
      announce(muted ? 'Sound off.' : 'Sound on.');
    }
    if (screen === SCREEN_TITLE || screen === SCREEN_OVER || screen === SCREEN_COMPLETE) {
      if (actions & ACTION_CONFIRM) {
        if (screen === SCREEN_OVER) wakeInNewLoop();
        else startGame();
      }
      handleClick(input.takeClick());
    } else if (screen === SCREEN_PLAY) {
      if (world.state.reading) {
        // A log is open: Space, click or Esc closes it; the loop keeps ticking.
        if (actions & (ACTION_CONFIRM | ACTION_PAUSE)) closeReading();
        handleClick(input.takeClick());
        // The world still steps (time runs while you read), with no controls.
        while (accumulator >= STEP && screen === SCREEN_PLAY) {
          step(false);
          accumulator -= STEP;
        }
      } else if (actions & ACTION_PAUSE) {
        screen = SCREEN_PAUSED;
        announce('Paused.');
        accumulator = 0;
      } else {
        if (actions & ACTION_SCAN) scanQueued = true;
        if (actions & ACTION_REFIT_1) tryBuyRefit(REFITS[0].id);
        if (actions & ACTION_REFIT_2) tryBuyRefit(REFITS[1].id);
        if (actions & ACTION_REFIT_3) tryBuyRefit(REFITS[2].id);
        while (accumulator >= STEP && screen === SCREEN_PLAY) {
          step(scanQueued);
          scanQueued = false;
          accumulator -= STEP;
        }
      }
      // The sun can close a reading panel for you; the solved screen follows.
      if (pendingComplete && !world.state.reading && screen === SCREEN_PLAY) endGame(false);
    } else if (screen === SCREEN_PAUSED) {
      if (actions & (ACTION_PAUSE | ACTION_CONFIRM)) {
        screen = SCREEN_PLAY;
        announce('Playing.');
      }
      accumulator = 0;
    }
    syncBestData();
    renderer.draw(world.state, screen, best, now);
  }

  // Leaving the tab pauses a running game rather than letting the loop run unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Kestrel Reach II. Press Space or click to launch.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
