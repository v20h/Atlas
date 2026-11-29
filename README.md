# Atlas

Atlas zeigt das regionale Reiseberaterteam auf einer interaktiven Deutschlandkarte. Die Anwendung ist auf Deutsch und speichert Daten lokal.

## Entwicklung unter Windows

Mit Node.js 24 und npm: `npm install`, `npm run dev`. Mit pnpm: `pnpm install`, `pnpm dev`. `npm test` führt die Servicetests aus, `npm run typecheck` prüft die Oberfläche und `npm run build` baut den Renderer.

`npm run package:win` erzeugt das NSIS-Installationsprogramm im Ordner `release`. Atlas benötigt im installierten Betrieb weder Node.js noch Python. Einen SmartScreen-Hinweis kann Windows bei einer unsignierten Ausgabe anzeigen. Prüfen Sie die Herkunft des Installers vor dem Öffnen.

## Aufbau und Daten

Electron stellt das Fenster und die nativen Dateidialoge bereit. React und Leaflet rendern die Karte. SQLite speichert Personen, Notizen, Positionen, Fotos, Einstellungen und Importdaten unter `%APPDATA%\Atlas`. ExcelJS liest Arbeitsmappen. Cheerio verarbeitet die öffentliche Website. Das Installationsprogramm und Updates verwenden einen getrennten Ordner.

Siehe [Bedienungsanleitung](HANDBUCH.md), [Design](DESIGN.md) und [Projektplan](PROJECT_PLAN.md).
