# Projektplan

- [x] Git initialisieren und Entwurf aus der Referenz ableiten.
- [x] Daten- und Anwendungsarchitektur festlegen.
- [x] Karte, Kartenwerkzeuge und Profilfenster umsetzen.
- [x] SQLite, Verwaltung und Einstellungen umsetzen.
- [x] Excel-Vorschau, Jahresabgleich und lokale Geokodierung umsetzen.
- [x] Öffentliche Verzeichnisstruktur prüfen und manuellen Profilabgleich umsetzen.
- [x] Export, Notizen, Sicherungen und Wiederherstellung umsetzen.
- [x] Fiktive Arbeitsmappe mit 80 gültigen und fünf absichtlich fehlerhaften oder doppelten Zeilen erstellen.
- [x] Automatisierte Servicetests, TypeScript-Prüfung und Produktionsbuild ausführen.
- [x] Desktop-Anwendung mit fiktiven Daten bei 1366 × 768, 1920 × 1080 und 2560 × 1440 prüfen.
- [x] Windows-x64-Installer bauen und eine isolierte Installation und Deinstallation unter Windows 10 prüfen.
- [x] Architektur, Design, Bedienung, Quellen und Datenschutz dokumentieren.

## Prüfstand

- Alle 13 Servicetests bestanden. Dazu gehören Excel-Kopfzeilen und Spaltenzuordnung, ausgeschriebene Partnerstatus, Jahresabgleich, SQLite-Migration, Notizen, Bilder, Geodaten, Sicherung und Wiederherstellung.
- Der Desktop-Test des paketierten Electron-Builds prüfte Kartensteuerung, Suche, Cluster, Statusfilter, Notizen, Heatmap, Grenzen, Vollbild, PNG-Export, Verwaltung, Jahresimport, Bild-Synchronisierung mit kontrollierten Antworten, Backup, Neustart und die Verwaltung ohne Internet.
- Die Screenshots der minimalistischen Karte mit Bundesländergrenzen unter `.tooling/minimal/state-borders` zeigen fiktive Profile. Der Installer für Version 1.1.1 liegt unter `release/Atlas-Setup-1.1.1-x64.exe` und ist unsigniert.

## Bekannte Grenzen und ausstehende Prüfungen

- Automatische Kartenpositionen aus dem lokalen PLZ-/Ortsbestand und dem öffentlichen Verzeichnis sind ungenau. Manuelle Korrekturen können als genaue Position gespeichert werden.
- Die produktive Arbeitsmappe und der Abgleich der echten Mannschaft mit der Website müssen mit der tatsächlichen Liste geprüft werden. Die öffentlich sichtbare Struktur der Website wurde geprüft.
- Windows 11 und andere Windows-Prozessorarchitekturen wurden in dieser Umgebung nicht separat getestet.
