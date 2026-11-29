# Datenschutz und Datenquellen

## Lokale Speicherung

Atlas speichert Profile, Notizen, Einstellungen, Positionen und die Originalbytes bestätigter Fotos in SQLite unter `%APPDATA%\Atlas`. Die Fotoobjekte tragen einen lesbaren Namen und eine interne Profil-ID. Sie werden vom Renderer ausschließlich über ein auf dieses Profil begrenztes Anwendungsprotokoll gelesen. Sicherungen vor Jahresimporten und Wiederherstellungen liegen im Unterordner `backups`. Benutzerdefinierte Sicherungen und PNG-Dateien landen am im Windows-Dialog gewählten Ort.

Die Datenbank und Sicherungen können personenbezogene Angaben enthalten. Verwenden Sie ein persönliches Windows-Konto mit geschützter Anmeldung, beschränken Sie Ordnerzugriffe auf berechtigte Konten und verwenden Sie nach Möglichkeit BitLocker oder Windows-Geräteverschlüsselung. Prüfen Sie, ob Sicherungsziele durch Windows oder andere Dienste automatisch synchronisiert werden. Eine entfernte Person kann in älteren Sicherungen enthalten sein. Beziehen Sie solche Dateien und bereits exportierte Karten in die Bereinigung ein. Aufbewahrung und Zugriff richten sich nach den Vorgaben der verantwortlichen Organisation.

## Externe Anfragen

| Auslöser | Ziel | Übermittelte Daten |
| --- | --- | --- |
| Sichtbare Straßenkarte im Stil „Minimal“ ab Kachelzoomstufe 8 oder sichtbare Grundkarte in einem alternativen Kartenstil | `tile.openstreetmap.org` oder `sgx.geodatenzentrum.de` | Bildkachel `z/x/y` bzw. `z/y/x`, IP-Adresse und technische HTTP-Daten. Kachelkoordinaten können Rückschlüsse auf den betrachteten Kartenausschnitt erlauben. |
| Manuell gestartete Profilbild-Aktualisierung | `reiseberatung.de/reiseberatung/`, bestätigte öffentliche Profil- und Bildpfade auf `reiseberatung.de` | Reguläre Abrufe öffentlicher URLs mit technischer HTTP-Identifikation. Der Abgleich lokaler Namen, PLZ und Orte erfolgt auf dem Gerät. Nur zum bestätigten Teamprofil passende Profilseiten und Bilddateien werden nachgeladen. |
| Klick auf Karten- oder Datenquellen | Standardbrowser | Öffnet die gewählte allgemeine Quellenadresse. |
| Klick auf eine E-Mail-Adresse | Standard-E-Mail-Anwendung | Übergibt die gewählte Empfängeradresse über einen `mailto:`-Link. |

Kartenanbieter erhalten keine Profilfelder oder Notizen. Atlas verwendet den normalen Browser-Cache für sichtbare Kartenkacheln und lädt keine Kartenbereiche auf Vorrat herunter. Die lokale Geokodierung enthält weder Telemetrie noch Anfragen an einen Adressdienst. Ob öffentliche Bilder und Positionen für die interne Nutzung verwendet werden dürfen, richtet sich nach dem von der Organisation dokumentierten Umfang der Zustimmung.

Die bundesweiten [Georeferenzierten Adressdaten des BKG](https://gdz.bkg.bund.de/index.php/default/georeferenzierte-adressdaten-ga.html) sind einem eingeschränkten Personenkreis vorbehalten. [GovData](https://data.gov.de/suche?hvd=has_hvd&sort=lastmodification_asc&tags=hauskoordinaten&type=all) führt offen lizenzierte Hauskoordinaten für einzelne Länder. Atlas liefert für die bundesweite Abdeckung die lokale PLZ-/Ortssuche aus.

## Quellen und Bearbeitungen

- Die lokale Übersichtskarte verwendet Ländergrenzen, Gewässer und Ortskoordinaten von Natural Earth (Version 5.1.2). Atlas rundet Koordinaten, filtert Einträge und gestaltet die Karte selbst. [Natural Earth und Nutzungsbedingungen](https://www.naturalearthdata.com/about/terms-of-use/)
- OpenStreetMap-Mitwirkende, ODbL. Die App wendet einen Darstellungsfilter auf die Standardkacheln an. [Lizenz und Namensnennung](https://www.openstreetmap.org/copyright) · [Kachelnutzungsrichtlinie](https://operations.osmfoundation.org/policies/tiles/)
- basemap.de Web Raster, © GeoBasis-DE / BKG (2026), CC BY 4.0. [Produkt und Datenquellen](https://basemap.de/produkte-und-dienste/web-raster/) · [Nutzungsbedingungen](https://sgx.geodatenzentrum.de/public/gdz/lizenz/deu/nutzungsbedingungen_basemapde.pdf)
- Bundesländergrenzen, © BKG (2026), dl-de/by-2-0. Ableitung aus VG2500 (Stand 31.12.2025). Landflächen ausgewählt und die Attribute auf Namen und Schlüssel reduziert. [WFS VG2500](https://gdz.bkg.bund.de/index.php/default/webdienste/verwaltungsgebiete/wfs-verwaltungsgebiete-1-2-500-000-stand-31-12-wfs-vg2500.html) · [Datenquellen](https://sgx.geodatenzentrum.de/web_public/gdz/datenquellen/datenquellen_vg_nuts.pdf) · [Lizenz](https://www.govdata.de/dl-de/by-2-0)
- Lokale PLZ-/Ortsdaten, GeoNames, CC BY 4.0. Deutschlandauszug bezogen am 29.11.2026. Reduziert auf PLZ, Ort und Koordinaten. Gleichlautende nahe Punkte können für die Anzeige gemittelt werden. [Datenbeschreibung](https://download.geonames.org/export/zip/readme.txt) · [Lizenz](https://creativecommons.org/licenses/by/4.0/)
- Öffentliche Profile und Koordinaten aus dem Verzeichnis von [Reiseberatung.de](https://reiseberatung.de/reiseberatung/). Atlas liest die als JSON eingebettete Kartenliste und überprüft das zum Profil gehörende Portrait auf der verlinkten Seite.
