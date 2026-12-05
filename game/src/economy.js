// KESTREL REACH II — THE ECHO LOOP. The DATA economy: every log is worth
// DATA the first time it is read, DATA buys one-time refits at Haven, and the
// best DATA total persists between visits. Pure numbers and rules, no browser
// in it: the world owns one economy object, main.js owns the localStorage
// save, and the renderer reads the same values to paint the HUD and the
// refit menu. Nothing here allocates after createEconomy returns.

/** Where the best DATA total is kept between visits (this browser only). */
export const BEST_DATA_KEY = 'kestrel-reach-2.best-data';

/**
 * What each log is worth, and what reading it unlocks. The launch log is the
 * smallest (it is handed to you); the Sleeper under Frost's ice is the
 * biggest — it is the truth the whole mystery points at. Unlocks are real
 * where they can be: three of them cut a refit price, the rest mark the next
 * log to chase.
 */
export const LOG_DATA = {
  haven: {
    data: 100,
    unlock: 'Haven refits — dock at the station and press 1 / 2 / 3 to buy',
  },
  ash: {
    data: 120,
    unlock: "Cinder's gate — readable after 05:00, once the sand has left Ash",
  },
  cinder: {
    data: 180,
    unlock: 'REFIT DISCOUNT — AUX TANK now 100 DATA instead of 150',
  },
  shatter: {
    data: 240,
    unlock: "The Maze's heart — follow the glowing spores to the centre",
  },
  tempest: {
    data: 300,
    unlock: 'REFIT DISCOUNT — ION THRUSTERS now 200 DATA instead of 250',
  },
  maze: {
    data: 360,
    unlock: "Frost — something sleeps under the ice of Tempest's moon",
  },
  frost: {
    data: 420,
    unlock: 'REFIT DISCOUNT — LONG-RANGE SCANNER now 150 DATA instead of 200',
  },
};

/** The three one-time refits, bought with DATA while docked at Haven. */
export const REFITS = [
  {
    id: 'auxTank',
    key: '1',
    name: 'AUX TANK',
    short: 'TANK',
    cost: 150,
    discountFrom: 'cinder',
    discountCost: 100,
    effect: '+40 max fuel',
  },
  {
    id: 'scanner',
    key: '2',
    name: 'LONG-RANGE SCANNER',
    short: 'SCAN',
    cost: 200,
    discountFrom: 'frost',
    discountCost: 150,
    effect: '+60% scan radius',
  },
  {
    id: 'ion',
    key: '3',
    name: 'ION THRUSTERS',
    short: 'ION',
    cost: 250,
    discountFrom: 'tempest',
    discountCost: 200,
    effect: '+25% thrust, −20% fuel burn',
  },
];

export const BASE_MAX_FUEL = 100;
export const BASE_SCAN_RANGE = 950;

/** What a refit costs right now: the discount applies once its log is read. */
export function refitPrice(refit, awarded) {
  if (refit.discountFrom && awarded.has(refit.discountFrom)) return refit.discountCost;
  return refit.cost;
}

/** Max fuel with the refits owned. */
export function maxFuel(owned) {
  return BASE_MAX_FUEL + (owned.auxTank ? 40 : 0);
}

/** Survey-pulse reach with the refits owned. */
export function scanRange(owned) {
  return BASE_SCAN_RANGE * (owned.scanner ? 1.6 : 1);
}

/** Thrust multiplier with the refits owned. */
export function thrustMult(owned) {
  return owned.ion ? 1.25 : 1;
}

/** Fuel-burn multiplier with the refits owned. */
export function burnMult(owned) {
  return owned.ion ? 0.8 : 1;
}

/**
 * A live fuel-cost estimate for flying from one point to another, in fuel.
 * Tuned so the numbers read 3–12: near hops are cheap, crossing the system
 * costs most of a tank. Never NaN, never negative.
 */
export function fuelCost(ax, ay, bx, by) {
  const d = Math.hypot(bx - ax, by - ay);
  if (!Number.isFinite(d) || d <= 0) return 3;
  return Math.max(3, Math.min(12, Math.round(d / 220)));
}

/** Rough flight time for the same hop, in seconds, at a cruising ~170 px/s. */
export function flightSeconds(ax, ay, bx, by) {
  const d = Math.hypot(bx - ax, by - ay);
  if (!Number.isFinite(d) || d <= 0) return 0;
  return Math.max(0, Math.round(d / 170));
}

/** "0:40" — a flight time as minutes:seconds. */
export function formatFlightTime(seconds) {
  const mm = Math.floor(seconds / 60);
  const ss = String(seconds % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

export function createEconomy() {
  const economy = {
    data: 0,
    bestData: 0,
    /** Refits owned in this expedition: { auxTank, scanner, ion }. */
    refits: { auxTank: false, scanner: false, ion: false },
    /** Log ids that have paid out DATA (so a log pays once, ever, per expedition). */
    awarded: new Set(),
    /** The most recent payout, for the discovery card: { id, data, unlock }. */
    lastAward: null,
  };

  /**
   * Pay out a log's DATA the first time it is read. Returns the payout, or
   * null when this log already paid (reading a log twice never pays twice).
   */
  function award(logId) {
    const entry = LOG_DATA[logId];
    if (!entry || economy.awarded.has(logId)) return null;
    economy.awarded.add(logId);
    economy.data += entry.data;
    if (economy.data > economy.bestData) economy.bestData = economy.data;
    economy.lastAward = { id: logId, data: entry.data, unlock: entry.unlock };
    return economy.lastAward;
  }

  /**
   * Buy a refit while docked at Haven. Returns { ok, reason } — ok is false
   * with a plain reason when the refit is owned or unaffordable, never a
   * broken state.
   */
  function buyRefit(refitId) {
    const refit = REFITS.find((r) => r.id === refitId);
    if (!refit) return { ok: false, reason: 'no such refit' };
    if (economy.refits[refitId]) return { ok: false, reason: 'already installed' };
    const price = refitPrice(refit, economy.awarded);
    if (economy.data < price) {
      return { ok: false, reason: `need ${price} DATA — you have ${economy.data}` };
    }
    economy.data -= price;
    economy.refits[refitId] = true;
    return { ok: true, price, refit };
  }

  /** A fresh expedition: DATA, refits and payouts all start over. Best DATA survives. */
  function reset() {
    economy.data = 0;
    economy.refits.auxTank = false;
    economy.refits.scanner = false;
    economy.refits.ion = false;
    economy.awarded.clear();
    economy.lastAward = null;
  }

  economy.award = award;
  economy.buyRefit = buyRefit;
  economy.reset = reset;
  return economy;
}
