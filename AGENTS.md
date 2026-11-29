# Atlas

Atlas ist eine deutschsprachige Windows-Anwendung für regionale Reiseberatung. Die Karte füllt das Fenster. Suche, Übersicht und Kartenwerkzeuge liegen über ihr. Verwaltung und Einstellungen öffnen sich vorübergehend.

React und Leaflet liegen in `src/renderer`. Electron, SQLite, Excel, Geodaten, Sicherungen und Website-Synchronisierung liegen in `src/main`. Der Preload gibt ausschließlich einzelne, benannte Funktionen frei. Der Hauptprozess validiert alle Eingaben.

Personendaten, Notizen, Fotos, Excel-Dateien und Sicherungen bleiben aus Git, Protokollen und Testdaten heraus. Geokodierung verwendet lokale Daten. Externe Anfragen sind auf Kartenausschnitte und bestätigte öffentliche Profilressourcen beschränkt. Tests verwenden ausschließlich fiktive Namen und kontrollierte Website-Antworten.

Prüfe Typen, automatisierte Tests, den Produktionsbuild und die echte Electron-Oberfläche bei Änderungen. Bewahre die vier Statusfarben, barrierearme Bedienung und das Kartenlayout aus DESIGN.md.
