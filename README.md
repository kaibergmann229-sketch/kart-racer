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

## Wolkenflieger (Flugspiel)

Zweites Spiel im selben Ordner: **https://kaibergmann229-sketch.github.io/kart-racer/flight/**

Mit Gleitfluegeln durch leuchtende Ringe am Himmel, fuer bis zu 4 Spieler im Splitscreen. Sturzflug macht schnell, steigen macht langsam, jeder Ring gibt Schwung. Der goldene Ring ist der naechste, der weisse der uebernaechste.

| Controller | Kurven | Steigen / Sinken | Flattern (Schwung, kostet Kraft) | Bremse | Power-Up | Zurueck zum Ring |
|---|---|---|---|---|---|---|
| Handy, Neigen | kippen wie ein Lenkrad | zu dir kippen / nach vorne kippen | rechts | links unten | links oben (lila) | Knopf "Zum Ring" |
| Handy, Tasten | Daumen-Stick links/rechts | Daumen hoch / runter | FLATTERN | BREMSE | lila Knopf | Knopf "Zum Ring" |
| Gamepad | Stick | Stick | `A` / `RT` | `B` / `LT` | `X` / `RB` | `Y` |
| Tastatur 1 | `A` / `D` | `W` / `S` | `E` | - | `R` | `Q` |
| Tastatur 2 | Pfeile | Pfeile | `.` | - | `Enter` | `Backspace` |

- Die Mitte fuers Neigen wird bei jedem Countdown neu gesetzt: einfach das Handy bequem halten.
- In der Lobby schaltet "Hoch = steigen / Hoch = sinken" die Hoch-Richtung fuer Gamepad und Tastatur um.
- Strecken (ungefaehre Rundenzeit):
  - Inselrunde: leicht, einmal um den grossen Berg (ca. 1 Minute)
  - Kuestenflug: tief uebers Wasser, durch eine Schlucht quer durch die Insel, Slalom um Felsnadeln und durch Felsboegen (ca. 1:20)
  - Gipfelsturz: ueber den Gipfel, runter aufs Meer (ca. 1:35)
  - Lavahoehle: Tunnel und Hallen ueber einem Lavafluss, Lava beruehren bremst stark (ca. 55 s)
  - Felsschlucht: enge, tiefe Schlucht mit Fluss, die Waende bremsen, ein Ring haengt in einem Felsbogen auf einem Vorsprung (ca. 65 s)
  - Weltall: schwarzer Himmel, um Planeten herum, durch einen Planetenring und ein Asteroidenfeld (ca. 85 s)
  - Gletscher: Polarnacht mit Polarlicht, durch zwei Eistunnel in Gletscherbergen und das Tor einer Eisburg (ca. 70 s)
  - Im Computer: winzig klein ueber das Motherboard, unter der Grafikkarte durch, zwischen dem Arbeitsspeicher (ca. 80 s)
  - Dschungel-Tempel: durch Tempeltore, zwischen Riesenbaeumen, an Wasserfaellen vorbei
  - Pyramiden: quer durch die grosse Stufenpyramide, Sandsturm, Oase mit Palmen
  - Nachtstadt: zwischen leuchtenden Hochhaeusern, ueber und unter Bruecken
  - Unterwasserwelt: durch ein Schiffswrack und Felsboegen, Korallen, Quallen, Wale
  - Gewittersturm: ueber stuermischem Meer um einen Tornado herum (sein Wind schiebt seitlich), Blitze schlagen ein (vorher leuchtet die Stelle gelb)
  - Riesen-Kueche: winzig klein durch eine Kueche, durch den Henkel einer Riesentasse, unter dem Tisch durch
  - Suessigkeitenland: leicht, durch drehende Donut-Tore, an Zuckerstangen, Lutschern und einem Schokoladensee vorbei
  - Uhrwerk-Turm: in einem Uhrturm hoch und runter, durch drehende Zahnraeder, an schwingenden Pendeln vorbei
- Strecke und Runden waehlt der Laptop oder das zuerst verbundene Handy (👑). Die anderen Handys sehen nur die Auswahl.
- Grand Prix: In der Lobby oben rechts von "Einzelrennen" auf "Grand Prix" umschalten. Dann fliegt man 4 Strecken hintereinander (Himmels-Cup, Abenteuer-Cup, Welten-Cup oder Fantasie-Cup) und bekommt pro Rennen Punkte (10, 7, 5, 3).
- Schubzonen (wirbelnde Windlinien) schieben nach vorne. Aufwinde gibt es nur im Computer, sie kommen aus Gehaeuselueftern.
- Look: Low-Poly mit dunklen Comic-Umrissen (zum Abschalten `?comic=0` an die Adresse haengen). Jede Welt hat ein eigenes Start- und Zieltor (z. B. Donut im Suessigkeitenland, Zwiebelring in der Kueche).
- Die Strecken haben Haarnadelkurven, Schlenker und teils Kreuzungen auf verschiedenen Hoehen statt einfacher Kreise.
- Musik: Jede Welt hat ihre eigene Musik (wird im Browser erzeugt). In der Lobby mit "Musik an/aus" schaltbar.
- Flieger bemalen: Am Handy in der Lobby auf "Flieger bemalen" tippen, mit dem Finger auf die Fluegel malen, "Fertig". Das Bild merkt sich das Handy.
- Ring-Hilfe (Lobby, am Anfang an): groessere Ringe, und kurz vor einem Ring lenkt das Spiel sanft in die Mitte. Fuer Profis ausschalten.
- Hindernisse: In der Lavahoehle springen Lavabaelle aus der Lava (vorher leuchtet die Stelle), in der Felsschlucht faellt Steinschlag an den Waenden, im Gewittersturm schlagen Blitze ein, im Uhrwerk-Turm schwingen Pendel. Die Schutzblase schuetzt.
- Bestzeiten: Pro Strecke merkt sich der Laptop die 5 besten Runden (im Browser gespeichert).
- Geisterflieger: Wer alleine fliegt, fliegt gegen einen durchsichtigen Geist seiner besten Runde. Oben links steht, wie viele Sekunden man vorne oder hinten liegt.
- Power-Ups: Lila Ringe liegen auf Umwegen (lila Leuchtpunkte) bzw. in Hoehle und Schlucht an riskanten Stellen nah an Lava, Fluss oder Wand. Jeder lila Ring gibt einmal pro Runde ein zufaelliges Power-Up (wer hinten liegt, bekommt eher die starken):
  - ☄️ Kometenschub: sehr starker Schub fuer gut 2 Sekunden
  - ⛈️ Gewitterwolke: bleibt hinter dir in der Luft, wer durchfliegt, wird stark gebremst
  - 🐦 Wirbelvogel: jagt den Flieger direkt vor dir, ein Treffer laesst ihn trudeln
  - 🛡️ Schutzblase: haelt 15 Sekunden lang einen Treffer ab
- Gebaut mit Three.js (MIT, `flight/three.module.min.js`). Eigene Figuren aus einfachen Formen.

```
docs/flight/index.html   grosser Bildschirm
docs/flight/pad.html     Handy-Controller (Neigen in zwei Richtungen)
docs/flight/world.js     Strecken, Inselwelt, Lavahoehle, Felsschlucht, Weltall, Gletscher, PC, Kollision
docs/flight/glider.js    Spielfigur mit Fluegeln
docs/flight/game.js      Flugphysik, Ringe, Power-Ups, Splitscreen, Lobby
```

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
