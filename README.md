# Atlas

Atlas zeigt das regionale Reiseberaterteam auf einer interaktiven Deutschlandkarte. Die Anwendung ist auf Deutsch und speichert Daten lokal.

## Download

Laden Sie `Atlas-Setup-1.1.0-x64.exe` für Windows von [GitHub Releases](https://github.com/v20h/Atlas/releases/tag/v1.1.0) herunter. Die [Bedienungsanleitung](HANDBUCH.md) erklärt die ersten Schritte.

## Entwicklung unter Windows

Installieren Sie Node.js 24 und pnpm 11. Führen Sie `pnpm install --frozen-lockfile` und `pnpm exec install-electron` aus. `pnpm dev` baut den Renderer und startet Atlas. `pnpm test` führt die Servicetests aus, `pnpm typecheck` prüft die Oberfläche und `pnpm build` baut den Renderer. `pnpm test:desktop` prüft den gebauten Renderer im echten Electron-Fenster mit isolierten fiktiven Daten und speichert Screenshots unter `.tooling/screenshots`.

`pnpm package:win` erzeugt das NSIS-Installationsprogramm für Windows x64 im Ordner `release`. Atlas benötigt im installierten Betrieb weder Node.js noch Python. Bei einer unsignierten Ausgabe kann Windows einen SmartScreen-Hinweis anzeigen. Prüfen Sie die Herkunft des Installers vor dem Öffnen.

## Aufbau und Daten

Electron stellt das Fenster und die nativen Dateidialoge bereit. React und Leaflet rendern die Karte. SQLite speichert Personen, Notizen, Positionen, Fotos, Einstellungen und Importdaten unter `%APPDATA%\Atlas`. ExcelJS liest Arbeitsmappen. Cheerio verarbeitet die öffentliche Website. Das Installationsprogramm und Updates verwenden einen getrennten Ordner.

## Bekannte Grenzen

Die Übersichtskarte „Minimal“ ist lokal verfügbar. Straßenkarten und alternative Kartenstile benötigen Internet. Die Bundesländergrenzen, Profile, Positionen und Notizen sind lokal verfügbar. Adressen lassen sich automatisch nur auf PLZ- oder Ortsebene darstellen. Eine genaue Position kann auf der Karte gesetzt werden. Das Reiseberaterverzeichnis kann sich ändern oder den Zugriff vorübergehend begrenzen. Fotos werden nur bei einem eindeutigen und bestätigten Treffer übernommen.

Siehe [Bedienungsanleitung](HANDBUCH.md), [Datenschutz und Datenquellen](DATENSCHUTZ.md), [Design](DESIGN.md), [Projektplan](PROJECT_PLAN.md) und [fiktive Beispielarbeitsmappe](examples/Atlas-Beispiel.xlsx).
