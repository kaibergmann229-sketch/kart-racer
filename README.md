# Grand Prix Racer

Formel-Rennspiel in 3D fuer bis zu 4 Spieler im Browser. Jeder faehrt aus der Sicht hinter seinem eigenen Rennwagen, im Splitscreen, mit einer Uebersichtskarte in der Mitte. Der Laptop oder ein TV ist der grosse Bildschirm, Handys und Gamepads sind die Controller.

## Spielen (Webseite)

1. Am Laptop die Spielseite oeffnen: **https://kaibergmann229-sketch.github.io/kart-racer/**
2. Mit `F` oder "Vollbild" fuer den TV vergroessern.
3. Handys: QR-Code scannen. Fertig.

Die Handys brauchen zum Verbinden kurz Internet (WLAN oder mobile Daten). Danach laufen die Daten direkt zwischen Handy und Laptop. Am besten sind alle im selben WLAN oder am Hotspot eines Handys.

## Steuerung

| Controller | Mitmachen | Lenken | Gas | Bremse |
|---|---|---|---|---|
| Handy, Neigen | oben "Neigen: an" | Handy kippen wie ein Lenkrad | rechte Bildschirmhaelfte | linke Bildschirmhaelfte |
| Handy, Tasten | QR-Code scannen | linker Daumen | GAS | BREMSE |
| Gamepad | `A` | Stick / Steuerkreuz | `RT` oder `A` | `LT` oder `B` |
| Tastatur 1 | `W` | `A` / `D` | `W` | `S` |
| Tastatur 2 | Pfeil hoch | Pfeile | Pfeil hoch | Pfeil runter |

- Am Handy unter dem Zahnrad: Auto-Gas (fuer Einsteiger), "Mitte neu setzen" fuers Neigen, Empfindlichkeit, "Neigen umkehren".
- Lobby: Modus, Strecke und Runden waehlen, starten per Knopf, am Handy oder mit `Start` am Gamepad.
- Im Rennen: `Esc` zweimal = abbrechen.

## Modi

- **Rennen**: Start aus der Startaufstellung, wer zuerst alle Runden schafft, gewinnt. Ist der Erste im Ziel, haben die anderen noch 30 Sekunden.
- **Qualifying**: Start vor der letzten Kurve. Ab der Ziellinie laeuft die Zeit, die schnellste Runde von Ziellinie zu Ziellinie gewinnt. Die Autos fahren durcheinander durch, keiner kann den anderen blockieren.

## Strecken und Fahrgefuehl

- Monza, Spa und Silverstone: Verlauf nach echten Streckendaten ([bacinger/f1-circuits](https://github.com/bacinger/f1-circuits), MIT), Hoehen und Gelaende nach echten Hoehendaten (Terrain Tiles, AWS Open Data). Spa hat rund 100 m Hoehenunterschied, mit Eau Rouge und Raidillon bergauf. Die Strecken sind etwa halb so lang wie im Original, damit eine Runde ungefaehr eine Minute dauert.
- Bis ca. 345 km/h. Vor engen Kurven muss man bremsen: wer zu schnell ist, schiebt nach aussen und radiert. Mit mehr Tempo gibt es mehr Abtrieb.
- Rasen bremst stark, bergauf wird man langsamer, bergab schneller. Reifenstapel und Mauern begrenzen die Strecke.
- Motorgeraeusch je Auto (bei 2 Spielern links und rechts im Stereo), Reifenquietschen am Haftlimit.
- Eigene, generische Rennwagen ohne echte Teams, Marken oder Fahrer.

## Ohne Internet spielen (optional)

Mit Python 3 geht es auch komplett offline: `server.py` starten (Windows: `start-windows.bat`, Mac: `start-mac.command`). Dann laeuft die Seite unter `http://localhost:8080`. Neigen braucht in diesem Fall die https-Adresse aus der Lobby und eine einmal bestaetigte Zertifikatswarnung.

## Aufbau

```
docs/                Webseite (GitHub Pages veroeffentlicht diesen Ordner)
  index.html         grosser Bildschirm
  pad.html           Handy-Controller
  kart/trackdata.js  echte Streckenverlaeufe und Hoehen (per Skript erzeugt)
  kart/tracks.js     Strecken aufbauen (Fahrbahn, Gelaende, Baeume, Tribuenen)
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
