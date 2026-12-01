// Wolkenflieger: selbst erzeugte Musik pro Strecke (WebAudio, keine Dateien).
// Jede Welt hat Tempo, Tonleiter, Akkordfolge, Instrumente und Schlagzeug-Muster. Die Melodie wird
// aus einem festen Zufallswert pro Takt erzeugt und wiederholt sich alle 8 Takte.

const STYLES = {
  islands: {
    bpm: 112, root: 60, scale: [0, 2, 4, 5, 7, 9, 11], chords: [0, 5, 3, 4, 0, 5, 1, 4],
    lead: 'triangle', leadOct: 1, bass: 'triangle', pad: 'sine', arp: 'pluck', density: 0.55,
    kick: 'x...x...x...x...', snare: '....x.......x...', hat: '..x...x...x...x.', bassPat: 'x..x..x.x..x..x.',
  },
  cave: {
    bpm: 96, root: 50, scale: [0, 1, 3, 5, 7, 8, 10], chords: [0, 0, 5, 6, 0, 0, 3, 6],
    lead: 'square', leadOct: 1, bass: 'square', pad: 'sawtooth', arp: null, density: 0.35,
    kick: 'x.....x...x.....', snare: '........x.......', hat: 'x.x.x.x.x.x.x.x.', bassPat: 'x.xx..x.x.xx..x.', tom: '..............xx',
  },
  canyon: {
    bpm: 104, root: 52, scale: [0, 2, 3, 5, 7, 9, 10], chords: [0, 6, 5, 6, 0, 3, 4, 0],
    lead: 'sawtooth', leadOct: 1, bass: 'triangle', pad: null, arp: 'pluck', density: 0.5,
    kick: 'x..x..x.x..x..x.', snare: '....x.......x...', hat: 'x.xxx.xxx.xxx.xx', bassPat: 'x..x..x.x..x..x.',
  },
  space: {
    bpm: 80, root: 57, scale: [0, 2, 3, 5, 7, 8, 10], chords: [0, 5, 2, 6, 0, 3, 5, 4],
    lead: 'sine', leadOct: 1, bass: 'sine', pad: 'sawtooth', arp: 'bell', density: 0.3, delay: true,
    kick: 'x.........x.....', snare: '........x.......', hat: '................', bassPat: 'x.......x.......',
  },
  ice: {
    bpm: 100, root: 62, scale: [0, 2, 4, 6, 7, 9, 11], chords: [0, 1, 4, 5, 0, 1, 3, 4],
    lead: 'bell', leadOct: 1, bass: 'sine', pad: 'sine', arp: 'bell', density: 0.45, delay: true,
    kick: 'x.......x.......', snare: '....x.......x...', hat: '..x...x...x...x.', bassPat: 'x.....x.x.......',
  },
  jungle: {
    bpm: 108, root: 55, scale: [0, 2, 4, 7, 9, 12, 14], chords: [0, 3, 4, 0, 0, 3, 1, 4],
    lead: 'pluck', leadOct: 1, bass: 'triangle', pad: null, arp: 'bell', density: 0.5,
    kick: 'x..x..x...x..x..', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', bassPat: 'x..x..x.x..x....', tom: '..x....x..x..x.x',
  },
  desert: {
    bpm: 98, root: 52, scale: [0, 1, 4, 5, 7, 8, 10], chords: [0, 0, 1, 0, 0, 5, 1, 0],
    lead: 'sawtooth', leadOct: 1, bass: 'triangle', pad: 'sine', arp: 'pluck', density: 0.45,
    kick: 'x.....x.x.......', snare: '....x.......x...', hat: '..x...x...x...x.', bassPat: 'x.....x.x.....x.', tom: '.........x.x....',
  },
  city: {
    bpm: 112, root: 50, scale: [0, 2, 3, 5, 7, 8, 10], chords: [0, 5, 2, 6, 0, 5, 3, 4],
    lead: 'square', leadOct: 1, bass: 'sawtooth', pad: 'sawtooth', arp: 'square', density: 0.5, delay: true,
    kick: 'x...x...x...x...', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', bassPat: 'x.x.x.x.x.x.x.x.',
  },
  ocean: {
    bpm: 76, root: 58, scale: [0, 2, 4, 7, 9, 11, 14], chords: [0, 5, 3, 4, 0, 5, 1, 4],
    lead: 'bell', leadOct: 1, bass: 'sine', pad: 'sine', arp: 'bell', density: 0.3, delay: true,
    kick: 'x.........x.....', snare: '................', hat: '....x.......x...', bassPat: 'x.......x.....x.',
  },
  storm: {
    bpm: 140, root: 50, scale: [0, 2, 3, 5, 7, 8, 11], chords: [0, 0, 5, 4, 0, 0, 3, 4],
    lead: 'sawtooth', leadOct: 1, bass: 'sawtooth', pad: 'sawtooth', arp: 'square', density: 0.6, delay: true,
    kick: 'x..x..x.x..x..x.', snare: '....x.......x..x', hat: 'x.xxx.xxx.xxx.xx', bassPat: 'xxx.xxx.xxx.xx.x', tom: '............xxxx',
  },
  kitchen: {
    bpm: 124, root: 62, scale: [0, 2, 4, 5, 7, 9, 11], chords: [0, 3, 4, 0, 5, 3, 1, 4],
    lead: 'pluck', leadOct: 1, bass: 'triangle', pad: null, arp: 'bell', density: 0.55,
    kick: 'x...x...x...x...', snare: '..x...x...x...x.', hat: '.x.x.x.x.x.x.x.x', bassPat: 'x..xx..xx..xx..x', tom: '.......x.......x',
  },
  candy: {
    bpm: 118, root: 64, scale: [0, 2, 4, 7, 9, 12, 14], chords: [0, 5, 3, 4, 0, 5, 3, 4],
    lead: 'bell', leadOct: 1, bass: 'triangle', pad: 'sine', arp: 'bell', density: 0.6, delay: true,
    kick: 'x.......x.......', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', bassPat: 'x...x.x.x...x.x.',
  },
  clock: {
    bpm: 100, root: 57, scale: [0, 2, 3, 5, 7, 8, 10], chords: [0, 5, 3, 4, 0, 5, 6, 4],
    lead: 'pluck', leadOct: 1, bass: 'triangle', pad: 'sine', arp: 'bell', density: 0.5,
    kick: 'x.......x.......', snare: '................', hat: 'x...x...x...x...', bassPat: 'x...x...x...x...', tom: '..x...x...x...x.',
  },
  pc: {
    bpm: 128, root: 57, scale: [0, 2, 3, 5, 7, 8, 10], chords: [0, 0, 5, 5, 3, 3, 4, 4],
    lead: 'square', leadOct: 1, bass: 'sawtooth', pad: null, arp: 'square', density: 0.6,
    kick: 'x...x...x...x...', snare: '....x.......x...', hat: 'xxxxxxxxxxxxxxxx', bassPat: 'x.xxx.xxx.xxx.xx',
  },
};

function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

export function createMusic() {
  let ctx = null, out = null, fx = null, noiseBuf = null, analyser = null;
  let style = null, styleName = '', step = 0, nextT = 0, timer = null;
  let vol = 0, muted = false;

  function ensure() {
    if (ctx) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    out = ctx.createGain();
    out.gain.value = 0;
    out.connect(ctx.destination);
    analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    out.connect(analyser);
    // Echo fuer Weltall und Eis
    fx = ctx.createDelay(1);
    fx.delayTime.value = 0.36;
    const fb = ctx.createGain();
    fb.gain.value = 0.32;
    const fxOut = ctx.createGain();
    fxOut.gain.value = 0.5;
    fx.connect(fb);
    fb.connect(fx);
    fx.connect(fxOut);
    fxOut.connect(out);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return true;
  }

  function env(g, t, a, peak, dur, rel) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + a);
    g.gain.setValueAtTime(peak, t + Math.max(a, dur));
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(a, dur) + rel);
  }
  function voice(type, freq, t, dur, peak, opts = {}) {
    const g = ctx.createGain();
    let last = g;
    if (opts.cut) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = opts.cut;
      g.connect(f);
      last = f;
    }
    last.connect(out);
    if (opts.echo && style.delay) last.connect(fx);
    const oscs = [];
    if (type === 'bell') {
      for (const [r, v] of [[1, 1], [2.76, 0.35], [5.4, 0.12]]) {
        const o = ctx.createOscillator();
        o.type = 'sine';
        o.frequency.value = freq * r;
        const gg = ctx.createGain();
        gg.gain.value = v;
        o.connect(gg);
        gg.connect(g);
        oscs.push(o);
      }
      env(g, t, 0.005, peak, 0.01, dur * 2 + 0.3);
    } else if (type === 'pluck') {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = freq;
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.setValueAtTime(freq * 8, t);
      f.frequency.exponentialRampToValueAtTime(freq * 1.2, t + 0.25);
      o.connect(f);
      f.connect(g);
      oscs.push(o);
      env(g, t, 0.004, peak, 0.01, 0.3);
    } else {
      const det = opts.detune ? [-7, 7] : [0];
      for (const dt of det) {
        const o = ctx.createOscillator();
        o.type = type;
        o.frequency.value = freq;
        o.detune.value = dt;
        o.connect(g);
        oscs.push(o);
      }
      env(g, t, opts.attack || 0.01, peak / Math.sqrt(det.length), dur, opts.rel || 0.12);
    }
    const end = t + dur * 2 + 1;
    for (const o of oscs) {
      o.start(t);
      o.stop(end);
    }
  }
  function drum(kind, t) {
    if (kind === 'kick') {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.setValueAtTime(150, t);
      o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
      g.gain.setValueAtTime(0.9, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
      o.connect(g);
      g.connect(out);
      o.start(t);
      o.stop(t + 0.3);
      return;
    }
    if (kind === 'tom') {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.setValueAtTime(180, t);
      o.frequency.exponentialRampToValueAtTime(90, t + 0.2);
      g.gain.setValueAtTime(0.4, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
      o.connect(g);
      g.connect(out);
      o.start(t);
      o.stop(t + 0.35);
      return;
    }
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const f = ctx.createBiquadFilter();
    const g = ctx.createGain();
    if (kind === 'snare') {
      f.type = 'bandpass';
      f.frequency.value = 1800;
      g.gain.setValueAtTime(0.35, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    } else {
      f.type = 'highpass';
      f.frequency.value = 7000;
      g.gain.setValueAtTime(0.09, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
    }
    src.connect(f);
    f.connect(g);
    g.connect(out);
    src.start(t, Math.random() * 0.5);
    src.stop(t + 0.2);
  }

  function degree(chordDeg, n) {
    const sc = style.scale;
    const i = chordDeg + n;
    return sc[((i % 7) + 7) % 7] + 12 * Math.floor(i / 7);
  }
  function scheduleStep(t) {
    const s16 = 60 / style.bpm / 4;
    const bar = Math.floor(step / 16) % 8;
    const pos = step % 16;
    const cd = style.chords[bar];
    const root = style.root;
    const hit = (pat) => pat && pat[pos] === 'x';
    if (hit(style.kick)) drum('kick', t);
    if (hit(style.snare)) drum('snare', t);
    if (hit(style.hat)) drum('hat', t);
    if (hit(style.tom)) drum('tom', t);
    if (hit(style.bassPat)) voice(style.bass, mtof(root - 12 + degree(cd, pos % 8 === 6 ? 4 : 0)), t, s16 * 1.6, 0.32, { cut: 900 });
    if (pos === 0 && style.pad) for (const n of [0, 2, 4]) voice(style.pad, mtof(root + degree(cd, n)), t, s16 * 15, 0.07, { attack: 0.4, rel: 0.6, cut: 1400, detune: true, echo: true });
    if (style.arp && pos % 2 === 0) {
      const n = [0, 2, 4, 7, 4, 2, 0, 2][(pos / 2) % 8];
      voice(style.arp, mtof(root + 12 + degree(cd, n)), t, s16, 0.08, { echo: true });
    }
    // Melodie: pro Takt feste Zufallsfolge aus Akkord- und Leitertoenen
    const rnd = mulberry(bar * 977 + pos * 31 + style.bpm);
    if (pos % 2 === 0 && rnd() < style.density) {
      const pick = rnd();
      const n = pick < 0.6 ? [0, 2, 4][Math.floor(rnd() * 3)] : Math.floor(rnd() * 7);
      const len = rnd() < 0.3 ? 4 : 2;
      voice(style.lead, mtof(root + 12 * style.leadOct + degree(cd, n)), t, s16 * len * 0.9, style.lead === 'square' || style.lead === 'sawtooth' ? 0.07 : 0.13, { cut: 3000, echo: true });
    }
  }
  function tick() {
    if (!ctx || !style) return;
    const s16 = 60 / style.bpm / 4;
    if (nextT < ctx.currentTime) nextT = ctx.currentTime + 0.05;
    while (nextT < ctx.currentTime + 0.25) {
      scheduleStep(nextT);
      nextT += s16;
      step++;
    }
  }

  return {
    // Muss direkt in einem Klick/Tasten-Ereignis aufgerufen werden, sonst bleibt der Ton gesperrt
    unlock() {
      if (!ensure()) return;
      if (ctx.state !== 'running') ctx.resume();
      // kurzer stummer Ton schaltet Safari/iOS frei
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      g.gain.value = 0;
      o.connect(g);
      g.connect(ctx.destination);
      o.start();
      o.stop(ctx.currentTime + 0.05);
    },
    // Musik fuer eine Welt starten (gleiche Welt laeuft weiter)
    play(name) {
      if (!STYLES[name] || !ensure()) return;
      if (ctx.state === 'suspended') ctx.resume();
      if (name === styleName && timer) return;
      styleName = name;
      style = STYLES[name];
      step = 0;
      nextT = ctx.currentTime + 0.1;
      if (!timer) timer = setInterval(tick, 50);
    },
    stop() {
      clearInterval(timer);
      timer = null;
      styleName = '';
    },
    // Lautstaerke 0..1 (sanft angleichen)
    setVolume(v, isMuted) {
      vol = v;
      muted = isMuted;
      if (!out) return;
      out.gain.setTargetAtTime(muted ? 0 : vol * 0.55, ctx.currentTime, 0.3);
    },
    // Lautstaerke-Messung (fuer Tests)
    level() {
      if (!analyser) return -1;
      const d = new Float32Array(analyser.fftSize);
      analyser.getFloatTimeDomainData(d);
      let s = 0;
      for (const v of d) s += v * v;
      return Math.sqrt(s / d.length);
    },
    get state() {
      return ctx ? ctx.state : 'none';
    },
    get playing() {
      return styleName;
    },
  };
}
