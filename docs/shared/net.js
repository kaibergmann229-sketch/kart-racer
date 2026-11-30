// Wiederverwendbare Verbindungsschicht fuer Host (grosser Bildschirm) und Pads (Handys).
// Wird von allen Party-Spielen genutzt. Verbindet automatisch neu.
//
// Zwei Wege, automatisch gewaehlt:
//  - 'ws':  die Seite kommt vom lokalen server.py -> WebSocket ueber den Laptop (offline)
//  - 'p2p': die Seite liegt im Netz (z. B. GitHub Pages) -> WebRTC direkt Handy <-> Laptop.
//           Zum Kennenlernen wird der kostenlose PeerJS-Vermittlungsdienst genutzt,
//           die Spieldaten laufen danach direkt im WLAN.
(function (global) {
  'use strict';

  const PREFIX = 'kbparty-v1-';

  let modePromise = null;
  function detectMode() {
    if (modePromise) return modePromise;
    modePromise = (async () => {
      const forced = new URLSearchParams(location.search).get('net');
      if (forced === 'p2p' || forced === 'ws') return forced;
      if (location.protocol === 'file:') return 'p2p';
      try {
        const r = await fetch('api/info', { cache: 'no-store' });
        if (r.ok) {
          const j = await r.json();
          if (j && j.httpPort) return 'ws';
        }
      } catch (e) {}
      return 'p2p';
    })();
    return modePromise;
  }

  function wsUrl(params) {
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    return proto + '//' + location.host + '/ws?' + new URLSearchParams(params).toString();
  }

  function randomCode(n) {
    const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
    let s = '';
    for (let i = 0; i < n; i++) s += letters[Math.floor(Math.random() * letters.length)];
    return s;
  }

  // Optional eigener Vermittlungsserver (zum Testen): ?peerhost=..&peerport=..&peerpath=..
  function peerOptions() {
    const q = new URLSearchParams(location.search);
    const o = { debug: 0 };
    if (q.get('peerhost')) {
      o.host = q.get('peerhost');
      o.port = Number(q.get('peerport') || 9000);
      o.path = q.get('peerpath') || '/';
      o.secure = q.get('peersecure') === '1';
    }
    return o;
  }

  function cleanId(id) {
    return String(id || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40);
  }

  // ------------------------------------------------------------ Host
  // const host = new PartyHost({ onRoom, onJoin, onLeave, onMessage, onStatus });
  // host.send(id, data)   host.broadcast(data)
  class PartyHost {
    constructor(handlers) {
      this.h = handlers || {};
      this.room = sessionStorage.getItem('party.room') || '';
      this.pads = new Set();
      this.conns = new Map();
      this.connected = false;
      this.mode = null;
      detectMode().then((m) => {
        this.mode = m;
        if (m === 'ws') this._connectWs();
        else this._startP2P();
      });
    }
    _status(s, detail) {
      this.status = s;
      this.h.onStatus && this.h.onStatus(s, detail);
    }
    _setRoom(code) {
      this.room = code;
      sessionStorage.setItem('party.room', code);
      this.h.onRoom && this.h.onRoom(code);
    }
    _join(id) {
      this.pads.add(id);
      this.h.onJoin && this.h.onJoin(id);
    }
    _leave(id) {
      if (!this.pads.delete(id)) return;
      this.h.onLeave && this.h.onLeave(id);
    }

    // ---------- WebSocket ueber server.py
    _connectWs() {
      const ws = new WebSocket(wsUrl({ role: 'host', room: this.room }));
      this.ws = ws;
      ws.onopen = () => {
        this.connected = true;
        this._status('ready');
      };
      ws.onmessage = (e) => {
        let m;
        try {
          m = JSON.parse(e.data);
        } catch (err) {
          return;
        }
        if (m.t === 'room') this._setRoom(m.room);
        else if (m.t === 'join') this._join(m.id);
        else if (m.t === 'leave') this._leave(m.id);
        else if (m.t === 'msg') this.h.onMessage && this.h.onMessage(m.id, m.d);
      };
      ws.onclose = () => {
        this.connected = false;
        for (const id of [...this.pads]) this._leave(id);
        this._status('offline');
        setTimeout(() => this._connectWs(), 1500);
      };
    }

    // ---------- WebRTC (PeerJS)
    _startP2P() {
      if (!global.Peer) {
        this._status('error', 'PeerJS fehlt');
        return;
      }
      const code = /^[A-Z]{5}$/.test(this.room) ? this.room : randomCode(5);
      this._status('connecting');
      const peer = new global.Peer(PREFIX + code, peerOptions());
      this.peer = peer;
      peer.on('open', () => {
        this.connected = true;
        this._setRoom(code);
        this._status('ready');
      });
      peer.on('disconnected', () => {
        // Nur die Verbindung zum Vermittler ist weg; laufende Spieler bleiben verbunden
        this._status('connecting');
        setTimeout(() => {
          if (!peer.destroyed) peer.reconnect();
        }, 1500);
      });
      peer.on('error', (err) => {
        if (err.type === 'unavailable-id') {
          // Code noch belegt (z. B. gerade neu geladen): neuen nehmen
          peer.destroy();
          this.room = '';
          setTimeout(() => this._startP2P(), 300);
        } else if (['network', 'server-error', 'socket-error', 'socket-closed'].includes(err.type)) {
          this._status('offline', 'Keine Internetverbindung zum Vermittlungsdienst');
          if (!this.connected) {
            peer.destroy();
            setTimeout(() => this._startP2P(), 4000);
          }
        } else if (err.type === 'browser-incompatible') {
          this._status('error', 'Dieser Browser kann kein WebRTC');
        }
      });
      peer.on('connection', (conn) => {
        const id = cleanId(conn.metadata && conn.metadata.id) || randomCode(8);
        conn.on('open', () => {
          const old = this.conns.get(id);
          this.conns.set(id, conn);
          if (old && old !== conn) {
            old._replaced = true;
            try {
              old.close();
            } catch (e) {}
          } else this._join(id);
        });
        conn.on('data', (d) => {
          if (this.conns.get(id) === conn) this.h.onMessage && this.h.onMessage(id, d);
        });
        conn.on('close', () => {
          if (conn._replaced || this.conns.get(id) !== conn) return;
          this.conns.delete(id);
          this._leave(id);
        });
        conn.on('error', () => {});
      });
    }

    send(id, d) {
      if (this.mode === 'ws') {
        if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify({ t: 'to', id, d }));
      } else {
        const c = this.conns.get(id);
        if (c && c.open) c.send(d);
      }
    }
    broadcast(d) {
      if (this.mode === 'ws') {
        if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify({ t: 'all', d }));
      } else {
        for (const c of this.conns.values()) if (c.open) c.send(d);
      }
    }
    kick(id) {
      if (this.mode === 'ws') {
        if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify({ t: 'kick', id }));
      } else {
        const c = this.conns.get(id);
        if (c) c.close();
      }
    }
    // Link fuer die Handys (fuer den QR-Code)
    padUrl(info) {
      const room = this.room ? '?room=' + this.room : '';
      if (this.mode === 'p2p') return new URL('pad.html' + room, location.href).href;
      let hostName = location.hostname;
      if ((hostName === 'localhost' || hostName === '127.0.0.1') && info && info.addresses && info.addresses.length) hostName = info.addresses[0];
      const port = (info && info.httpPort) || location.port;
      return 'http://' + hostName + (port && port != 80 ? ':' + port : '') + '/pad' + room;
    }
  }

  // ------------------------------------------------------------ Pad
  // const pad = new PartyPad({ onStatus, onMessage });  pad.send(data)
  // onStatus(status) mit status: 'connecting' | 'nohost' | 'ready' | 'noroom' | 'offline'
  class PartyPad {
    constructor(handlers) {
      this.h = handlers || {};
      let id = localStorage.getItem('party.padId');
      if (!id) {
        id = Math.random().toString(36).slice(2, 12);
        localStorage.setItem('party.padId', id);
      }
      // Mehrere Tabs auf einem Geraet (zum Testen) bekommen eigene IDs
      const tab = sessionStorage.getItem('party.tabId') || Math.random().toString(36).slice(2, 6);
      sessionStorage.setItem('party.tabId', tab);
      this.id = id + '-' + tab;
      this.room = (new URLSearchParams(location.search).get('room') || '').toUpperCase();
      this.status = 'connecting';
      this.mode = null;
      detectMode().then((m) => {
        this.mode = m;
        if (m === 'ws') this._connectWs();
        else this._startP2P();
      });
    }
    _setStatus(s) {
      if (s === this.status) return;
      this.status = s;
      this.h.onStatus && this.h.onStatus(s);
    }

    // ---------- WebSocket
    _connectWs() {
      this._setStatus('connecting');
      const ws = new WebSocket(wsUrl({ role: 'pad', room: this.room, id: this.id }));
      this.ws = ws;
      ws.onmessage = (e) => {
        let m;
        try {
          m = JSON.parse(e.data);
        } catch (err) {
          return;
        }
        if (m.t === 'hello') this.room = m.room;
        else if (m.t === 'host') this._setStatus(m.up ? 'ready' : 'nohost');
        else if (m.t === 'error') this._setStatus('noroom');
        else if (m.t === 'msg') this.h.onMessage && this.h.onMessage(m.d);
      };
      ws.onclose = () => {
        if (this.status !== 'noroom') this._setStatus('connecting');
        setTimeout(() => this._connectWs(), this.status === 'noroom' ? 3000 : 1000);
      };
    }

    // ---------- WebRTC
    _startP2P() {
      if (!this.room) {
        this._setStatus('noroom');
        return;
      }
      if (!global.Peer) {
        this._setStatus('offline');
        return;
      }
      this._setStatus('connecting');
      const peer = new global.Peer(peerOptions());
      this.peer = peer;
      peer.on('open', () => this._dial());
      peer.on('disconnected', () => {
        setTimeout(() => {
          if (!peer.destroyed) peer.reconnect();
        }, 1500);
      });
      peer.on('error', (err) => {
        if (err.type === 'peer-unavailable') {
          this._setStatus('nohost');
          clearTimeout(this._dialTimer);
          this._dialTimer = setTimeout(() => this._dial(), 2500);
        } else if (['network', 'server-error', 'socket-error', 'socket-closed'].includes(err.type)) {
          if (!this.conn) {
            this._setStatus('offline');
            peer.destroy();
            setTimeout(() => this._startP2P(), 4000);
          }
        }
      });
    }
    _dial() {
      const peer = this.peer;
      clearTimeout(this._dialTimer);
      if (!peer || peer.destroyed) return;
      if (peer.disconnected) {
        this._dialTimer = setTimeout(() => this._dial(), 1500);
        return;
      }
      if (this.status !== 'nohost') this._setStatus('connecting');
      const conn = peer.connect(PREFIX + this.room, { metadata: { id: this.id }, serialization: 'json', reliable: true });
      let opened = false;
      const giveUp = setTimeout(() => {
        if (!opened) {
          try {
            conn.close();
          } catch (e) {}
          this._dial();
        }
      }, 12000);
      conn.on('open', () => {
        opened = true;
        clearTimeout(giveUp);
        this.conn = conn;
        this._setStatus('ready');
      });
      conn.on('data', (d) => this.h.onMessage && this.h.onMessage(d));
      conn.on('close', () => {
        clearTimeout(giveUp);
        if (this.conn !== conn) return;
        this.conn = null;
        this._setStatus('nohost');
        this._dialTimer = setTimeout(() => this._dial(), 1500);
      });
      conn.on('error', () => {});
    }

    send(d) {
      if (this.mode === 'ws') {
        if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify({ t: 'msg', d }));
      } else if (this.conn && this.conn.open) this.conn.send(d);
    }
  }

  global.PartyHost = PartyHost;
  global.PartyPad = PartyPad;
  global.PartyNet = { detectMode };
})(window);
