# Phase 2 · Märchenbibliothek und Quellen

1. Das vorhandene Node-, TypeScript-, Fastify-, React- und PostgreSQL-Fundament erweitern. Migration 002 ergänzt fachliche Tabellen und zusammengesetzte Fremdschlüssel. Login, Sitzung, Origin-Prüfung und Bibliotheksmitgliedschaft bleiben die Autorisierungsgrundlage.
2. Märchen mit erster Fassung atomar anlegen. Revisionen schützen vor konkurrierendem Überschreiben. Quellen und Seitenangaben werden unabhängig vom Text bearbeitet. Die bevorzugte Fassung wird beim Entfernen ersetzt, die letzte Fassung kann nur mit dem Märchen entfernt werden.
3. Karten- und Listenansicht, Fassungseditor, Leseansicht und Quellenansichten auf den vorhandenen Design-Tokens aufbauen. Integrationstests und Chromium prüfen Aufnahme, spätere Zuordnung, Dateien, Konflikte und Mandantengrenzen. Compose-Neuerstellung prüft Persistenz.

## Entscheidungen

- Bei fehlendem Text bleibt die angezeigte Dauer unbekannt. Eine bereits eingetragene persönliche Dauer bleibt gespeichert und wird wieder angewandt, sobald Text vorhanden ist.
- Eine Fassung mit unbekannter Quelle ist zulässig. Ohne Text oder konkrete Quellenangabe bestätigt die Person, dass eine schriftliche Vorlage vorliegt. Eine leere Quellenliste bedeutet „Unbekannte Quelle“. Explizite unbekannte Quellen können zusätzlich bibliografische Notizen tragen.
- Originale und sichere Bildvorschauen liegen gemeinsam mit ihren Metadaten in PostgreSQL. Die Dateilöschung folgt dem Fremdschlüssel zum Eigentümer. Das PostgreSQL-Volume enthält den vollständigen Datenstand. Uploadgrenzen gelten pro Datei und Bibliothek. PostgreSQL-Backups müssen diese Daten einschließen. [Binärdaten in PostgreSQL 17](https://www.postgresql.org/docs/17/datatype-binary.html)
- Sharp 0.35.6 prüft und dekodiert JPEG, PNG und WebP unter Pixelgrenze. Die Anzeige verwendet eine neu codierte Vorschau ohne Metadaten. Originale werden als Download ausgeliefert. PDF-Vorschau und PDF-Upload sind zurückgestellt. [Sharp-Sicherheitsgrenzen](https://sharp.pixelplumbing.com/security/)
- Formatierter Text bleibt als begrenzte Textsyntax mit Absätzen, Überschriften, Fett und Kursiv erhalten. React rendert daraus Elemente mit Textknoten. Herkunft und Kulturkreis sind in dieser Phase Freitext. Hierarchien und Schlagwörter folgen laut Roadmap.
- Der Login-Ratenbegrenzer und die Vertrauensgrenze für Reverse-Proxy-Header bleiben wie in Phase 1 dokumentiert. Öffentliche Bereitstellung setzt ihre Klärung voraus.

## Abnahme und Prüfung

| Kriterium | Nachweis |
| --- | --- |
| Mehrere Fassungen | API und Chromium legen Fassungen an, wählen die bevorzugte Fassung und öffnen sie beim nächsten Aufruf. Die API schützt die letzte Fassung. |
| Unbekannte Quelle | Fassungen sind mit leerer Quellenliste oder expliziter unbekannter Quelle speicherbar. Bei ausschließlicher Bildvorlage wird zuerst die schriftliche Vorlage bestätigt. Danach können Originalseiten hochgeladen werden. |
| Spätere Quellenzuordnung | API und Chromium verknüpfen nachträglich ein Buch mit Seitenangaben. Text und Anhang bleiben erhalten. |
| Buch ohne Märchen | API und Chromium zeigen ein selbstständig angelegtes Buch mit leerer Märchenliste. Nach Zuordnung zweier Märchen zeigt das Buch beide und lässt sich erst nach dem Lösen der Verknüpfungen löschen. |
| Persistenz | Das isolierte Compose-Projekt wurde heruntergefahren und neu erstellt. Die bestehende Sitzung, Text, Zitate und Originaldatei blieben verfügbar. Der Dump wurde in eine separate Testdatenbank eingespielt und Originalbytes, SHA-256, Text und Seitenangabe verglichen. |

`npm run lint`, `npm run build`, zehn PostgreSQL-Integrationstests, sechs Chromium-Tests und `npm run test:persistence` waren erfolgreich. Der Containertest lief mit Podman Compose, Node 24 und PostgreSQL 17. Der Build meldete die bereits aus Phase 1 bekannten Rollup-Hinweise zu Zod.

Die Sicherheitsprüfung umfasste Origin-Prüfung, Sitzungen, Mandantengrenzen, parametrisierte Abfragen, Fremdschlüssel und Revisionen, MIME- und Größenprüfung, beschädigte Rasterbilder, CSP- und Download-Header, HTML als Text sowie URLs mit unerlaubtem Protokoll. `npm audit --audit-level=low` meldete keine bekannten Schwachstellen für den npm-Abhängigkeitsbaum. Die anschließende [Deployment-Vorbereitung](deployment.md) definiert die Proxy-Topologie für den ersten Rollout.
