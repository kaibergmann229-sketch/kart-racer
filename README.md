# Grand Prix Racer

Formel-Rennspiel in 3D fuer bis zu 4 Spieler im Browser. Jeder faehrt aus der Sicht hinter seinem eigenen Rennwagen, im Splitscreen, mit einer Uebersichtskarte in der Mitte. Der Laptop oder ein TV ist der grosse Bildschirm, Handys und Gamepads sind die Controller.

## Spielen (Webseite)

1. Am Laptop die Spielseite oeffnen: **https://kaibergmann229-sketch.github.io/kart-racer/**
2. Mit `F` oder "Vollbild" fuer den TV vergroessern.
3. Handys: QR-Code scannen. Fertig.

Die Handys brauchen zum Verbinden kurz Internet (WLAN oder mobile Daten). Danach laufen die Daten direkt zwischen Handy und Laptop. Am besten sind alle im selben WLAN oder am Hotspot eines Handys.

## Steuerung

| Controller | Mitmachen | Lenken | Gas | Bremse | Drift | Item |
|---|---|---|---|---|---|---|
| Handy, Tasten | QR-Code scannen | linker Daumen | GAS | BREMSE | DRIFT halten | ITEM |
| Handy, Neigen | oben "Neigen: an" | Handy kippen wie ein Lenkrad | automatisch | BREMSE | eine der zwei grossen DRIFT-Flaechen | ITEM |
| Gamepad | `A` | Stick / Steuerkreuz | `A` oder `RT` | `B` oder `LT` | `X` oder `RB` | `Y` oder `LB` |
| Tastatur 1 | `W` | `A` / `D` | `W` | `S` | `Shift` links oder `E` | `Q` oder Leertaste |
| Tastatur 2 | Pfeil hoch | Pfeile | Pfeil hoch | Pfeil runter | `Shift` rechts oder `.` | `Enter` |

- Am Handy unter dem Zahnrad: Auto-Gas, "Mitte neu setzen" fuers Neigen, Empfindlichkeit, "Neigen umkehren".
- Lobby: Strecke und Runden waehlen, starten per Knopf, am Handy oder mit `Start` am Gamepad.
- Im Rennen: `Esc` zweimal = abbrechen.

## Regeln

- 3 Strecken, den Verlaeufen von Monza, Spa und Silverstone nachempfunden: lange Geraden, weite Kurven, Huegel und Taeler (Spa geht richtig bergauf und bergab).
- Die Strecke ist von Reifenstapeln und Mauern begrenzt. Rasen bremst stark, bergauf wird man langsamer, bergab schneller.
- Die Rennwagen sind eigene, generische Fahrzeuge ohne echte Teams, Marken oder Fahrer.
- Drift: bei Tempo lenken und Drift halten. Die Leiste unten wird blau, dann orange. Loslassen gibt einen Mini-Turbo.
- Item-Kisten (?) geben einen Turbo oder einen Oelfleck. Wer durch Oel faehrt, dreht sich.
- Ist der Erste im Ziel, haben die anderen noch 30 Sekunden.

## Ohne Internet spielen (optional)

Mit Python 3 geht es auch komplett offline: `server.py` starten (Windows: `start-windows.bat`, Mac: `start-mac.command`). Dann laeuft die Seite unter `http://localhost:8080`. Neigen braucht in diesem Fall die https-Adresse aus der Lobby und eine einmal bestaetigte Zertifikatswarnung.

## Aufbau

```
docs/                Webseite (GitHub Pages veroeffentlicht diesen Ordner)
  index.html         grosser Bildschirm
  pad.html           Handy-Controller
  kart/tracks.js     Strecken (Verlauf, Hoehen, Landschaft)
  kart/engine3d.js   3D-Grafik (WebGL): Gelaende, Strecke, Autos, Baeume
  kart/game.js       Spiellogik, Splitscreen, HUD
  shared/net.js      Verbindung Host <-> Handys: WebRTC (Webseite) oder WebSocket (server.py)
  shared/input.js    Handy, Gamepad, Tastatur als ein virtueller Controller
  shared/sfx.js      Soundeffekte
  shared/qrcode.js   QR-Code (MIT, Kazuhiko Arase)
  shared/peerjs.min.js  WebRTC-Hilfsbibliothek (MIT, PeerJS)
server.py            optionaler Offline-Server, nur Python-Standardbibliothek
```

`shared/` weiss nichts vom Rennspiel und ist fuer die naechsten Spiele gedacht.
