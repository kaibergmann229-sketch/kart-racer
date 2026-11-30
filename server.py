#!/usr/bin/env python3
"""Party-Server fuer lokale Browser-Multiplayer-Spiele.

Braucht nur Python 3.8 oder neuer, keine Zusatzpakete.

 - liefert den Ordner ./public aus (HTTP auf Port 8080, HTTPS auf 8443)
 - vermittelt per WebSocket zwischen einem "Host" (grosser Bildschirm)
   und vielen "Pads" (Handys als Controller)

Das Protokoll ist spiel-unabhaengig, damit spaetere Spiele es wiederverwenden:
  Host  -> verbindet /ws?role=host            bekommt {t:'room', room}
  Pad   -> verbindet /ws?role=pad&room=ABCD&id=<stabile-id>
  Server-> Host  {t:'join', id} {t:'leave', id} {t:'msg', id, d}
  Host  -> Server {t:'to', id, d}  {t:'all', d}
  Server-> Pad   {t:'msg', d}  {t:'host', up:true|false}
  Pad   -> Server {t:'msg', d}
"""

import asyncio
import base64
import datetime
import hashlib
import json
import mimetypes
import os
import random
import re
import secrets
import socket
import ssl
import struct
import sys
import time
import webbrowser
from urllib.parse import urlsplit, parse_qs, unquote

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, "docs")
CERT_DIR = os.path.join(HERE, ".cert")
HTTP_PORT = int(os.environ.get("PORT", "8080"))
HTTPS_PORT = int(os.environ.get("HTTPS_PORT", "8443"))
https_ready = False


def log(msg):
    print("[%s] %s" % (time.strftime("%H:%M:%S"), msg), flush=True)


# ------------------------------------------------------------------ Netzwerk-Adressen
def lan_addresses():
    ips = set()
    # Weg 1: Route ins Internet/LAN erfragen (es wird nichts gesendet)
    for target in ("10.255.255.255", "192.168.255.255", "172.20.10.15", "8.8.8.8"):
        try:
            s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
            s.connect((target, 1))
            ips.add(s.getsockname()[0])
            s.close()
        except OSError:
            pass
    # Weg 2: alle Adressen des Rechnernamens
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            ips.add(info[4][0])
    except OSError:
        pass
    ips = [ip for ip in ips if not ip.startswith("127.") and not ip.startswith("169.254.") and ip != "0.0.0.0"]

    def score(ip):
        if ip.startswith("192.168.") or ip.startswith("172.20.10."):
            return 0
        if ip.startswith("10."):
            return 1
        return 2

    return sorted(ips, key=score)


# ------------------------------------------------------------------ Raeume
class Room:
    def __init__(self, code):
        self.code = code
        self.host = None
        self.pads = {}
        self.since = 0
        self.timer = None


rooms = {}


def new_room_code():
    letters = "ABCDEFGHJKLMNPQRSTUVWXYZ"
    while True:
        code = "".join(random.choice(letters) for _ in range(4))
        if code not in rooms:
            return code


# ------------------------------------------------------------------ WebSocket
class WebSocket:
    def __init__(self, reader, writer):
        self.reader = reader
        self.writer = writer
        self.open = True

    def send(self, obj):
        if not self.open:
            return
        payload = json.dumps(obj, separators=(",", ":")).encode("utf-8")
        n = len(payload)
        if n < 126:
            header = struct.pack("!BB", 0x81, n)
        elif n < 65536:
            header = struct.pack("!BBH", 0x81, 126, n)
        else:
            header = struct.pack("!BBQ", 0x81, 127, n)
        try:
            self.writer.write(header + payload)
        except Exception:
            self.close()

    def close(self):
        if not self.open:
            return
        self.open = False
        try:
            self.writer.write(b"\x88\x00")
            self.writer.close()
        except Exception:
            pass

    async def messages(self):
        fragments = []
        while self.open:
            try:
                head = await self.reader.readexactly(2)
                b0, b1 = head
                opcode = b0 & 0x0F
                fin = b0 & 0x80
                n = b1 & 0x7F
                if n == 126:
                    n = struct.unpack("!H", await self.reader.readexactly(2))[0]
                elif n == 127:
                    n = struct.unpack("!Q", await self.reader.readexactly(8))[0]
                if n > (1 << 20):
                    break
                mask = await self.reader.readexactly(4) if b1 & 0x80 else None
                data = await self.reader.readexactly(n) if n else b""
            except (asyncio.IncompleteReadError, ConnectionError, OSError):
                break
            if mask:
                data = bytes(c ^ mask[i & 3] for i, c in enumerate(data))
            if opcode == 0x8:
                break
            if opcode == 0x9:
                try:
                    self.writer.write(struct.pack("!BB", 0x8A, len(data)) + data)
                except Exception:
                    break
                continue
            if opcode == 0xA:
                continue
            fragments.append(data)
            if fin:
                text = b"".join(fragments).decode("utf-8", "replace")
                fragments = []
                try:
                    yield json.loads(text)
                except ValueError:
                    pass
        self.close()


async def handle_ws(ws, query):
    role = query.get("role", [""])[0]

    if role == "host":
        code = query.get("room", [""])[0].upper()
        room = rooms.get(code)
        if room and room.host and room.host.open:
            room = None  # schon besetzt
        if not room:
            if not re.fullmatch(r"[A-Z]{4}", code) or code in rooms:
                code = new_room_code()
            room = Room(code)
            rooms[code] = room
        if room.timer:
            room.timer.cancel()
            room.timer = None
        room.host = ws
        room.since = time.time()
        ws.send({"t": "room", "room": code})
        for pid in room.pads:
            ws.send({"t": "join", "id": pid})
        for p in room.pads.values():
            p.send({"t": "host", "up": True})
        log("Host offen, Raum %s" % code)
        async for m in ws.messages():
            t = m.get("t") if isinstance(m, dict) else None
            if t == "to":
                p = room.pads.get(m.get("id"))
                if p:
                    p.send({"t": "msg", "d": m.get("d")})
            elif t == "all":
                for p in list(room.pads.values()):
                    p.send({"t": "msg", "d": m.get("d")})
            elif t == "kick":
                p = room.pads.get(m.get("id"))
                if p:
                    p.close()
        if room.host is ws:
            room.host = None
            for p in room.pads.values():
                p.send({"t": "host", "up": False})
            log("Host weg, Raum %s" % code)

            def expire():
                if not room.host:
                    for p in list(room.pads.values()):
                        p.close()
                    rooms.pop(code, None)

            room.timer = asyncio.get_event_loop().call_later(300, expire)
        return

    if role == "pad":
        code = query.get("room", [""])[0].upper()
        if code not in rooms:
            # Ohne (gueltigen) Code: den Raum nehmen, dessen Host zuletzt verbunden hat
            best = None
            for c, r in rooms.items():
                if r.host and r.host.open and (best is None or r.since > rooms[best].since):
                    best = c
            if best:
                code = best
        room = rooms.get(code)
        if not room:
            ws.send({"t": "error", "reason": "noroom"})
            await asyncio.sleep(0.2)
            ws.close()
            return
        pid = re.sub(r"[^a-zA-Z0-9_-]", "", query.get("id", [""])[0])[:32] or secrets.token_hex(6)
        old = room.pads.get(pid)
        room.pads[pid] = ws  # Nachfolger uebernimmt den Platz, kein "leave"
        if old:
            old.close()
        ws.send({"t": "hello", "id": pid, "room": code})
        ws.send({"t": "host", "up": bool(room.host and room.host.open)})
        if room.host:
            room.host.send({"t": "join", "id": pid})
        async for m in ws.messages():
            if isinstance(m, dict) and m.get("t") == "msg" and room.host:
                room.host.send({"t": "msg", "id": pid, "d": m.get("d")})
        if room.pads.get(pid) is ws:
            del room.pads[pid]
            if room.host:
                room.host.send({"t": "leave", "id": pid})
        return

    ws.close()


# ------------------------------------------------------------------ HTTP
MIME = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".mjs": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".png": "image/png",
    ".svg": "image/svg+xml",
    ".ico": "image/x-icon",
    ".webmanifest": "application/manifest+json",
    ".mp3": "audio/mpeg",
    ".wav": "audio/wav",
}


def respond(writer, status, ctype, body, extra=""):
    reason = {200: "OK", 400: "Bad Request", 403: "Forbidden", 404: "Not Found", 405: "Method Not Allowed"}.get(status, "OK")
    head = (
        "HTTP/1.1 %d %s\r\nContent-Type: %s\r\nContent-Length: %d\r\n"
        "Cache-Control: no-cache\r\nConnection: close\r\n%s\r\n" % (status, reason, ctype, len(body), extra)
    )
    writer.write(head.encode("latin-1") + body)


async def handle_client(reader, writer):
    try:
        try:
            raw = await asyncio.wait_for(reader.readuntil(b"\r\n\r\n"), timeout=15)
        except (asyncio.IncompleteReadError, asyncio.LimitOverrunError, asyncio.TimeoutError, ConnectionError, OSError, ssl.SSLError):
            return
        lines = raw.decode("latin-1").split("\r\n")
        parts = lines[0].split(" ")
        if len(parts) < 2:
            return
        method, target = parts[0], parts[1]
        headers = {}
        for line in lines[1:]:
            if ":" in line:
                k, v = line.split(":", 1)
                headers[k.strip().lower()] = v.strip()
        url = urlsplit(target)
        path = unquote(url.path)

        if path == "/ws" and headers.get("upgrade", "").lower() == "websocket":
            key = headers.get("sec-websocket-key", "")
            accept = base64.b64encode(hashlib.sha1((key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").encode()).digest()).decode()
            writer.write(
                (
                    "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\n"
                    "Connection: Upgrade\r\nSec-WebSocket-Accept: %s\r\n\r\n" % accept
                ).encode()
            )
            sock = writer.get_extra_info("socket")
            if sock is not None:
                try:
                    sock.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
                except OSError:
                    pass
            await handle_ws(WebSocket(reader, writer), parse_qs(url.query))
            return

        if method not in ("GET", "HEAD"):
            respond(writer, 405, "text/plain", b"nein")
            return
        if path == "/api/info":
            body = json.dumps(
                {
                    "addresses": lan_addresses(),
                    "httpPort": HTTP_PORT,
                    "httpsPort": HTTPS_PORT if https_ready else None,
                    "rooms": list(rooms.keys()),
                }
            ).encode()
            respond(writer, 200, MIME[".json"], body, "Cache-Control: no-store\r\n")
            return
        if path == "/":
            path = "/index.html"
        if path in ("/pad", "/p"):
            path = "/pad.html"
        file = os.path.normpath(os.path.join(ROOT, path.lstrip("/")))
        if not (file == ROOT or file.startswith(ROOT + os.sep)):
            respond(writer, 403, "text/plain", b"nein")
            return
        if not os.path.isfile(file):
            respond(writer, 404, "text/plain; charset=utf-8", "Nicht gefunden".encode())
            return
        with open(file, "rb") as f:
            body = f.read()
        ext = os.path.splitext(file)[1].lower()
        ctype = MIME.get(ext) or mimetypes.guess_type(file)[0] or "application/octet-stream"
        respond(writer, 200, ctype, b"" if method == "HEAD" else body)
    except Exception as e:  # nie den Server abstuerzen lassen
        log("Fehler: %r" % e)
    finally:
        try:
            await writer.drain()
        except Exception:
            pass
        try:
            writer.close()
        except Exception:
            pass


# ------------------------------------------------------------------ Selbstsigniertes Zertifikat
# Handys erlauben Neigungssteuerung nur ueber HTTPS. Wir erzeugen dafuer
# ohne Zusatzpakete einen RSA-Schluessel und ein selbstsigniertes Zertifikat.
def _is_probable_prime(n, rounds=40):
    if n < 2:
        return False
    for p in (2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37):
        if n % p == 0:
            return n == p
    d, r = n - 1, 0
    while d % 2 == 0:
        d //= 2
        r += 1
    for _ in range(rounds):
        a = secrets.randbelow(n - 3) + 2
        x = pow(a, d, n)
        if x in (1, n - 1):
            continue
        for _ in range(r - 1):
            x = pow(x, 2, n)
            if x == n - 1:
                break
        else:
            return False
    return True


def _gen_prime(bits):
    while True:
        c = secrets.randbits(bits) | (1 << (bits - 1)) | (1 << (bits - 2)) | 1
        if _is_probable_prime(c):
            return c


def _der_len(n):
    if n < 128:
        return bytes([n])
    b = n.to_bytes((n.bit_length() + 7) // 8, "big")
    return bytes([0x80 | len(b)]) + b


def _der(tag, *content):
    body = b"".join(content)
    return bytes([tag]) + _der_len(len(body)) + body


def _seq(*c):
    return _der(0x30, *c)


def _set(*c):
    return _der(0x31, *c)


def _int(v):
    b = v.to_bytes(max(1, (v.bit_length() + 8) // 8), "big")  # fuehrende 0 bei gesetztem Bit
    return _der(0x02, b)


def _oid(s):
    p = [int(x) for x in s.split(".")]
    out = [40 * p[0] + p[1]]
    for v in p[2:]:
        stack = [v & 0x7F]
        v >>= 7
        while v:
            stack.insert(0, (v & 0x7F) | 0x80)
            v >>= 7
        out += stack
    return _der(0x06, bytes(out))


def _utc(d):
    return _der(0x17, d.strftime("%y%m%d%H%M%SZ").encode())


def _pem(label, der):
    b = base64.b64encode(der).decode()
    return "-----BEGIN %s-----\n%s\n-----END %s-----\n" % (label, "\n".join(b[i : i + 64] for i in range(0, len(b), 64)), label)


def make_cert(ips):
    e = 65537
    while True:
        p, q = _gen_prime(1024), _gen_prime(1024)
        phi = (p - 1) * (q - 1)
        if p != q and phi % e != 0:
            break
    n = p * q
    d = pow(e, -1, phi)
    key_der = _seq(_int(0), _int(n), _int(e), _int(d), _int(p), _int(q), _int(d % (p - 1)), _int(d % (q - 1)), _int(pow(q, -1, p)))

    null = b"\x05\x00"
    spki = _seq(_seq(_oid("1.2.840.113549.1.1.1"), null), _der(0x03, b"\x00" + _seq(_int(n), _int(e))))
    algo = _seq(_oid("1.2.840.113549.1.1.11"), null)
    name = _seq(_set(_seq(_oid("2.5.4.3"), _der(0x0C, "Party Games (lokal)".encode()))))
    now = datetime.datetime.now(datetime.timezone.utc)
    alt = [_der(0x82, b"localhost")] + [_der(0x87, socket.inet_aton(ip)) for ip in ["127.0.0.1"] + ips]
    ext = _der(
        0xA3,
        _seq(
            _seq(_oid("2.5.29.17"), _der(0x04, _seq(*alt))),
            _seq(_oid("2.5.29.19"), _der(0x04, _seq())),
            _seq(_oid("2.5.29.37"), _der(0x04, _seq(_oid("1.3.6.1.5.5.7.3.1")))),
        ),
    )
    serial = int.from_bytes(secrets.token_bytes(12), "big") >> 1
    tbs = _seq(
        _der(0xA0, _int(2)),
        _int(serial),
        algo,
        name,
        _seq(_utc(now - datetime.timedelta(days=1)), _utc(now + datetime.timedelta(days=300))),
        name,
        spki,
        ext,
    )
    # RSA-Signatur nach PKCS#1 v1.5 mit SHA-256
    k = (n.bit_length() + 7) // 8
    digest_info = bytes.fromhex("3031300d060960864801650304020105000420") + hashlib.sha256(tbs).digest()
    em = b"\x00\x01" + b"\xff" * (k - len(digest_info) - 3) + b"\x00" + digest_info
    sig = pow(int.from_bytes(em, "big"), d, n).to_bytes(k, "big")
    cert_der = _seq(tbs, algo, _der(0x03, b"\x00" + sig))
    return _pem("RSA PRIVATE KEY", key_der), _pem("CERTIFICATE", cert_der)


def load_or_create_cert():
    ips = lan_addresses()
    meta_file = os.path.join(CERT_DIR, "meta.json")
    key_file = os.path.join(CERT_DIR, "key.pem")
    cert_file = os.path.join(CERT_DIR, "cert.pem")
    try:
        with open(meta_file) as f:
            meta = json.load(f)
        fresh = time.time() - meta["created"] < 250 * 24 * 3600
        if fresh and all(ip in meta["ips"] for ip in ips) and os.path.isfile(key_file) and os.path.isfile(cert_file):
            return cert_file, key_file
    except (OSError, ValueError, KeyError):
        pass
    print("   Erstelle Zertifikat fuer HTTPS (einmalig, dauert ein paar Sekunden)...", flush=True)
    key_pem, cert_pem = make_cert(ips)
    os.makedirs(CERT_DIR, exist_ok=True)
    with open(key_file, "w") as f:
        f.write(key_pem)
    with open(cert_file, "w") as f:
        f.write(cert_pem)
    with open(meta_file, "w") as f:
        json.dump({"created": time.time(), "ips": ips}, f)
    return cert_file, key_file


# ------------------------------------------------------------------ Start
def banner():
    ips = lan_addresses()
    print("\n  ===========================================")
    print("   Party-Server laeuft")
    print("  ===========================================\n")
    print("   Grosser Bildschirm (hier am Laptop):  http://localhost:%d\n" % HTTP_PORT)
    if ips:
        print("   Handys im selben WLAN/Hotspot oeffnen:")
        for ip in ips:
            print("     http://%s:%d/pad" % (ip, HTTP_PORT))
        print("\n   (Oder einfach den QR-Code auf dem grossen Bildschirm scannen.)")
    else:
        print("   Kein WLAN gefunden. Laptop mit WLAN oder Handy-Hotspot verbinden und neu starten.")
    print("\n   Beenden: dieses Fenster schliessen oder Strg+C\n", flush=True)


async def main():
    global https_ready
    try:
        http_server = await asyncio.start_server(handle_client, "0.0.0.0", HTTP_PORT, limit=65536)
    except OSError:
        print("\nPort %d ist schon belegt. Laeuft der Server schon in einem anderen Fenster?\n" % HTTP_PORT)
        return 1
    servers = [http_server]
    try:
        cert_file, key_file = load_or_create_cert()
        ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        ctx.load_cert_chain(cert_file, key_file)
        servers.append(await asyncio.start_server(handle_client, "0.0.0.0", HTTPS_PORT, ssl=ctx, limit=65536))
        https_ready = True
    except Exception as e:
        print("   HTTPS nicht verfuegbar (%s). Neigen geht dann nicht, Touch schon." % e)
    banner()
    if "--open" in sys.argv:
        webbrowser.open("http://localhost:%d" % HTTP_PORT)
    await asyncio.gather(*(s.serve_forever() for s in servers))


if __name__ == "__main__":
    if sys.version_info < (3, 8):
        print("Bitte Python 3.8 oder neuer installieren (https://www.python.org).")
        sys.exit(1)
    try:
        sys.exit(asyncio.run(main()) or 0)
    except KeyboardInterrupt:
        print("\nServer beendet.")
