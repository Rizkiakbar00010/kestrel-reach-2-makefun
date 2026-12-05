// Tiny synthesized sounds: no audio files, everything is an oscillator through
// the Web Audio API. The context starts on the first user gesture; M mutes.

export function createAudio() {
  let context = null;
  let master = null;
  let muted = false;

  function ensure() {
    if (context) {
      if (context.state === 'suspended') context.resume();
      return true;
    }
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return false;
      context = new AudioContext();
      master = context.createGain();
      master.gain.value = 0.14;
      master.connect(context.destination);
      return true;
    } catch {
      return false;
    }
  }

  function tone(freq, duration, type, slideTo, when = 0) {
    if (muted || !ensure()) return;
    try {
      const t0 = context.currentTime + when;
      const osc = context.createOscillator();
      const gain = context.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t0);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + duration);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(0.9, t0 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
      osc.connect(gain);
      gain.connect(master);
      osc.start(t0);
      osc.stop(t0 + duration + 0.05);
    } catch {
      // Sound is garnish: a failed note never stops the game.
    }
  }

  return {
    unlock() { ensure(); },
    toggleMute() { muted = !muted; return muted; },
    get muted() { return muted; },
    thrust() { tone(70, 0.12, 'sawtooth', 55); },
    scan() { tone(880, 0.5, 'sine', 220); },
    pickup() { tone(660, 0.12, 'sine'); tone(990, 0.18, 'sine', undefined, 0.09); },
    dock() { tone(523, 0.14, 'triangle'); tone(659, 0.14, 'triangle', undefined, 0.11); tone(784, 0.22, 'triangle', undefined, 0.22); },
    discover() { tone(392, 0.16, 'triangle'); tone(523, 0.16, 'triangle', undefined, 0.12); tone(659, 0.16, 'triangle', undefined, 0.24); tone(880, 0.3, 'triangle', undefined, 0.36); },
    hit() { tone(140, 0.2, 'square', 60); },
    warn() { tone(220, 0.25, 'square', 180); tone(220, 0.25, 'square', 180, 0.3); },
    complete() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.25, 'triangle', undefined, i * 0.14)); },
    lost() { tone(330, 0.7, 'sawtooth', 55); },
    // The sun dies: a long low rumble falling away.
    supernova() { tone(90, 2.4, 'sawtooth', 28); tone(140, 2.0, 'sine', 40, 0.2); },
    // A new loop begins: two soft notes, the same every time.
    loop() { tone(392, 0.4, 'sine'); tone(587, 0.6, 'sine', undefined, 0.3); },
  };
}
