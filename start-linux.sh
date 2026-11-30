#!/bin/bash
# Doppelklick startet den Party-Server und oeffnet das Spiel im Browser.
cd "$(dirname "$0")"
if command -v python3 >/dev/null 2>&1; then
  python3 server.py --open
else
  echo "Python 3 fehlt. Bitte von https://www.python.org installieren und dann nochmal starten."
  read -n 1 -s -r -p "Taste druecken zum Schliessen"
fi
