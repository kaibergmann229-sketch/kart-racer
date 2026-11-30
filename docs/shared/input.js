// Wiederverwendbare Eingabe-Schicht: Handys, USB-Gamepads und Tastatur werden
// zu einem einheitlichen "virtuellen Controller" zusammengefasst.
//
// Jedes Geraet hat den Zustand:
//   x, y        Achsen -1..1 (x: links/rechts, y: oben/unten)
//   a, b, c, d  Tasten 0..1  (a = Haupttaste, b = zurueck/bremsen, c, d = extra)
//   start       Start/Menue
// input.pressed(devKey, 'a') ist genau in dem Frame true, in dem die Taste gedrueckt wurde.
(function (global) {
  'use strict';

  const BUTTONS = ['a', 'b', 'c', 'd', 'start', 'left', 'right'];

  function blank() {
    return { x: 0, y: 0, a: 0, b: 0, c: 0, d: 0, start: 0, left: 0, right: 0 };
  }

  // Tastatur-Belegungen (zwei Spieler an einer Tastatur)
  const KEYMAPS = {
    kb1: {
      label: 'Tastatur WASD',
      up: ['KeyW'], down: ['KeyS'], left: ['KeyA'], right: ['KeyD'],
      a: ['KeyW'], b: ['KeyS'], c: ['ShiftLeft', 'KeyE'], d: ['KeyQ', 'Space'], start: [],
    },
    kb2: {
      label: 'Tastatur Pfeile',
      up: ['ArrowUp'], down: ['ArrowDown'], left: ['ArrowLeft'], right: ['ArrowRight'],
      a: ['ArrowUp'], b: ['ArrowDown'], c: ['ShiftRight', 'Period'], d: ['Enter', 'NumpadEnter', 'Minus', 'Slash'], start: [],
    },
  };

  class InputManager {
    constructor() {
      this.devices = new Map(); // key -> { kind, label, state, prev, counters, prevCounters, lastActive }
      this.keys = new Set();
      this.listeners = { connect: [], disconnect: [] };
      addEventListener('keydown', (e) => {
        if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
        this.keys.add(e.code);
        if (/^(Arrow|Space)/.test(e.code)) e.preventDefault();
      });
      addEventListener('keyup', (e) => this.keys.delete(e.code));
      addEventListener('blur', () => this.keys.clear());
      for (const k of Object.keys(KEYMAPS)) this._add(k, 'keyboard', KEYMAPS[k].label);
    }

    on(evt, fn) {
      this.listeners[evt].push(fn);
    }
    _emit(evt, key) {
      for (const fn of this.listeners[evt]) fn(key, this.devices.get(key));
    }

    _add(key, kind, label) {
      if (this.devices.has(key)) return this.devices.get(key);
      const dev = { key, kind, label, state: blank(), prev: blank(), counters: {}, seen: {}, presses: {}, lastActive: 0, extra: {} };
      this.devices.set(key, dev);
      this._emit('connect', key);
      return dev;
    }
    _remove(key) {
      if (!this.devices.has(key)) return;
      this._emit('disconnect', key);
      this.devices.delete(key);
    }

    // Vom Host aufgerufen, wenn ein Handy Eingaben schickt.
    // s = {x,y,a,b,c,d,start, n:{a:zaehler,...}}
    remote(id, s, label) {
      const key = 'pad:' + id;
      const dev = this._add(key, 'phone', label || 'Handy');
      if (label) dev.label = label;
      const st = dev.state;
      st.x = clamp(+s.x || 0, -1, 1);
      st.y = clamp(+s.y || 0, -1, 1);
      for (const b of BUTTONS) if (b in s) st[b] = clamp(+s[b] || 0, 0, 1);
      if (s.n) for (const b of BUTTONS) if (s.n[b] != null) dev.counters[b] = s.n[b];
      dev.lastActive = performance.now();
    }
    removeRemote(id) {
      this._remove('pad:' + id);
    }

    // Einmal pro Frame aufrufen
    update() {
      const now = performance.now();
      // Gamepads
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      const present = new Set();
      for (const gp of pads) {
        if (!gp || !gp.connected) continue;
        const key = 'gp' + gp.index;
        present.add(key);
        const dev = this._add(key, 'gamepad', 'Gamepad ' + (gp.index + 1));
        const st = dev.state;
        const btn = (i) => (gp.buttons[i] ? gp.buttons[i].value || (gp.buttons[i].pressed ? 1 : 0) : 0);
        let x = gp.axes[0] || 0;
        let y = gp.axes[1] || 0;
        if (Math.abs(x) < 0.15) x = 0;
        if (Math.abs(y) < 0.15) y = 0;
        // Steuerkreuz
        if (btn(14)) x = -1;
        if (btn(15)) x = 1;
        if (btn(12)) y = -1;
        if (btn(13)) y = 1;
        st.x = x;
        st.y = y;
        st.a = Math.max(btn(0), btn(7)); // A oder rechter Trigger
        st.b = Math.max(btn(1), btn(6)); // B oder linker Trigger
        st.c = Math.max(btn(2), btn(5)); // X oder RB
        st.d = Math.max(btn(3), btn(4)); // Y oder LB
        st.start = btn(9);
        st.left = btn(14) || (gp.axes[0] < -0.6 ? 1 : 0);
        st.right = btn(15) || (gp.axes[0] > 0.6 ? 1 : 0);
        if (BUTTONS.some((b) => st[b] > 0.5) || Math.abs(x) > 0.5) dev.lastActive = now;
      }
      for (const key of [...this.devices.keys()]) {
        if (key.startsWith('gp') && !present.has(key)) this._remove(key);
      }
      // Tastatur
      for (const [key, map] of Object.entries(KEYMAPS)) {
        const dev = this.devices.get(key);
        const down = (list) => (list.some((c) => this.keys.has(c)) ? 1 : 0);
        const st = dev.state;
        st.x = down(map.right) - down(map.left);
        st.y = down(map.down) - down(map.up);
        st.a = down(map.a);
        st.b = down(map.b);
        st.c = down(map.c);
        st.d = down(map.d);
        st.start = down(map.start);
        st.left = down(map.left);
        st.right = down(map.right);
        if (BUTTONS.some((b) => st[b])) dev.lastActive = now;
      }
      // Flanken erkennen
      for (const dev of this.devices.values()) {
        for (const b of BUTTONS) {
          let p = dev.state[b] > 0.5 && !(dev.prev[b] > 0.5);
          const c = dev.counters[b];
          if (c != null && dev.seen[b] != null && c !== dev.seen[b]) p = true;
          if (c != null) dev.seen[b] = c;
          dev.presses[b] = p;
        }
        Object.assign(dev.prev, dev.state);
      }
    }

    state(key) {
      const d = this.devices.get(key);
      return d ? d.state : blank();
    }
    pressed(key, button) {
      const d = this.devices.get(key);
      return !!(d && d.presses[button]);
    }
    // Liefert das erste Geraet, das gerade die Taste gedrueckt hat
    anyPressed(button, filter) {
      for (const d of this.devices.values()) {
        if (filter && !filter(d)) continue;
        if (d.presses[button]) return d.key;
      }
      return null;
    }
    list() {
      return [...this.devices.values()];
    }
  }

  function clamp(v, a, b) {
    return v < a ? a : v > b ? b : v;
  }

  // Kleine Hilfen fuer Spiele
  global.InputManager = InputManager;
  global.INPUT_KEYMAPS = KEYMAPS;
})(window);
