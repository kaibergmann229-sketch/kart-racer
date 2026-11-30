// Winzige Soundeffekte per WebAudio, ganz ohne Audiodateien.
(function (global) {
  'use strict';
  let ctx = null;
  let master = null;
  let muted = localStorage.getItem('party.muted') === '1';

  function ensure() {
    if (!ctx) {
      const AC = global.AudioContext || global.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.35;
      master.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }
  // Browser erlauben Ton erst nach einer Nutzeraktion
  ['pointerdown', 'keydown', 'touchstart'].forEach((e) => addEventListener(e, ensure, { passive: true }));

  function tone(freq, dur, type, vol, slideTo) {
    const c = ensure();
    if (!c) return;
    const t = c.currentTime;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type || 'square';
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(vol == null ? 0.3 : vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }
  function noise(dur, vol, filterFreq) {
    const c = ensure();
    if (!c) return;
    const len = Math.floor(c.sampleRate * dur);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = c.createBufferSource();
    src.buffer = buf;
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = filterFreq || 1200;
    const g = c.createGain();
    const t = c.currentTime;
    g.gain.setValueAtTime(vol || 0.3, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f).connect(g).connect(master);
    src.start(t);
  }

  // Dauerton fuer einen Motor: Drehzahl 0..1, Last 0..1, Rutschen 0..1, Lautstaerke, Stereo -1..1
  let noiseBuf = null;
  function engine() {
    const c = ensure();
    if (!c) return null;
    const out = c.createGain();
    out.gain.value = 0;
    const pan = c.createStereoPanner ? c.createStereoPanner() : null;
    if (pan) out.connect(pan).connect(master);
    else out.connect(master);
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 3;
    lp.connect(out);
    const oscs = [
      ['sawtooth', 1, 0.5],
      ['square', 0.5, 0.22],
      ['sawtooth', 2.01, 0.16],
      ['triangle', 3.0, 0.08],
    ].map(([type, mul, vol]) => {
      const o = c.createOscillator();
      o.type = type;
      const g = c.createGain();
      g.gain.value = vol;
      o.connect(g).connect(lp);
      o.start();
      return { o, mul };
    });
    // Reifenquietschen: gefiltertes Rauschen
    if (!noiseBuf) {
      noiseBuf = c.createBuffer(1, c.sampleRate, c.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const ns = c.createBufferSource();
    ns.buffer = noiseBuf;
    ns.loop = true;
    const bp = c.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1400;
    bp.Q.value = 6;
    const sg = c.createGain();
    sg.gain.value = 0;
    ns.connect(bp).connect(sg);
    if (pan) sg.connect(pan);
    else sg.connect(master);
    ns.start();
    return {
      set(rpm, load, skid, vol, p) {
        const t = c.currentTime;
        const f = 170 + 470 * rpm; // Zuendfrequenz eines Hochdrehzahl-Motors
        for (const x of oscs) x.o.frequency.setTargetAtTime(f * x.mul, t, 0.03);
        lp.frequency.setTargetAtTime(500 + 2600 * rpm * (0.35 + 0.65 * load), t, 0.05);
        out.gain.setTargetAtTime(vol * (0.35 + 0.65 * load) * (0.6 + 0.4 * rpm), t, 0.05);
        sg.gain.setTargetAtTime(vol * Math.min(1, skid) * 0.5, t, 0.05);
        if (pan) pan.pan.setTargetAtTime(p || 0, t, 0.1);
      },
      stop() {
        const t = c.currentTime;
        out.gain.setTargetAtTime(0, t, 0.08);
        sg.gain.setTargetAtTime(0, t, 0.08);
        setTimeout(() => {
          for (const x of oscs) x.o.stop();
          ns.stop();
          out.disconnect();
          sg.disconnect();
        }, 600);
      },
    };
  }

  const SFX = {
    engine,
    beep: () => tone(440, 0.18, 'square', 0.25),
    go: () => tone(880, 0.5, 'square', 0.3),
    join: () => { tone(523, 0.08, 'triangle', 0.3); setTimeout(() => tone(784, 0.12, 'triangle', 0.3), 80); },
    item: () => { tone(660, 0.06, 'triangle'); setTimeout(() => tone(990, 0.08, 'triangle'), 60); },
    boost: () => tone(200, 0.5, 'sawtooth', 0.25, 900),
    oil: () => noise(0.25, 0.25, 600),
    spin: () => tone(600, 0.6, 'sawtooth', 0.2, 120),
    bump: () => noise(0.12, 0.35, 400),
    lap: () => { tone(660, 0.1, 'square', 0.25); setTimeout(() => tone(880, 0.15, 'square', 0.25), 110); },
    finish: () => [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, 0.2, 'square', 0.25), i * 130)),
    tick: () => tone(1200, 0.03, 'square', 0.1),
    toggleMute() {
      muted = !muted;
      localStorage.setItem('party.muted', muted ? '1' : '0');
      if (master) master.gain.value = muted ? 0 : 0.35;
      return muted;
    },
    get muted() { return muted; },
  };
  global.SFX = SFX;
})(window);
