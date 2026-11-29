# Phase 2.1 · Design und Benutzerführung

## Technische Entscheidungen

Talera verwendet Tiptap 3.35.1 für den Rich-Text-Editor und Lucide React 1.84.0 für Symbole. Die Versionen sind im Lockfile fixiert. Der Editor lädt separat beim Öffnen einer Bearbeitungsansicht. Die Implementierung nutzt die vorhandenen REST-Ressourcen, Sitzungen, Origin-Prüfung und Bibliotheksberechtigungen. [Tiptap React](https://tiptap.dev/docs/editor/getting-started/install/react) · [Lucide React](https://lucide.dev/guide/react/getting-started)

Bibliotheks- und Quellenkataloge speichern ihre Ansichten lokal. Die Anzahl der einem Buch zugeordneten Märchen zählt verschiedene Märchen über alle Fassungen hinweg. Die zuletzt gewählte Fassungsansicht bleibt über ihre URL direkt erreichbar.

## Additive Migration und Kompatibilität

`003-editor-and-page-order.sql` ergänzt `versions.rich_content` und `attachments.page_position`. Die vorhandenen Spalten, Zeilen und Originaldateien bleiben erhalten. Bestehende Texte werden weiterhin als Zeichenkette gelesen. Öffnen, Lesen und reine Metadatenänderungen bewahren die gespeicherte Zeichenkette bytegetreu. Beim ersten Speichern einer Textänderung übernimmt der Editor Absätze, Überschriften, Fett- und Kursivmarkierungen aus demselben Parser wie die bisherige Leseansicht. Die sichtbaren Zeilenumbrüche bleiben erhalten. Die strukturierte Fassung unterscheidet zwischen Absatz und weichem Umbruch.

Der REST-Vertrag akzeptiert Zeichenketten und validierte Dokumentobjekte in `content`. Die Dokumentstruktur erlaubt nur die unterstützten Formatierungen. React rendert Textknoten direkt. Ein als Text eingegebener HTML-Tag bleibt Text. Die API berechnet Klartext und Wortzahl serverseitig und prüft die Fassungsrevision beim Autosave.

Bestandsbilder behalten die Sortierung nach Anlagezeit und ID. Eine neue Reihenfolge wird als vollständige Liste für genau eine Fassung mit deren erwarteter Revision gespeichert. Neue Bilder erscheinen danach am Ende. Beim Mehrfach-Upload wird jedes Bild einzeln geprüft und gespeichert. Wenn eine Datei abgelehnt wird, erscheint die Fehlermeldung und die Liste aktualisiert sich auf den bis dahin gespeicherten Stand. Die vergrößerte Vorschau zeigt das von Talera erzeugte WebP, der Download liefert die unveränderten Originalbytes.

Vor einem späteren Deployment sichert der Betreiber den produktiven Stand nach der vorhandenen Backup-Anleitung. Ein Wechsel zurück auf das Phase-2-Programm nach dem Speichern strukturierter Texte erfordert die Wiederherstellung des Vorab-Backups oder einen separat geprüften Export. Die additive Änderung der Datenbank allein macht ältere Programme nicht mit dem neuen Dokumentformat kompatibel. [Betrieb und Wiederherstellung](deployment.md)

## Testumfang

- `npm run lint` und `npm run build`
- `npm test` mit isolierter PostgreSQL-17-Datenbank. Die Tests spielen das Upgrade mit einem vorhandenen Phase-2-Märchen samt Originalseiten durch und prüfen Rich-Text-Validierung, Revisionen und Bibliotheksgrenzen.
- `npm run test:browser` mit Chromium. Die Testabläufe prüfen unter anderem Navigation, Formularbereiche, Rich Text mit Altbestand, Autosave-Konflikte, Drag-and-drop, Bildreihenfolge, Bilddialog sowie Desktop-, Tablet- und Smartphone-Breiten.
- `TALERA_CONTAINER_ENGINE=podman npm run test:persistence` mit Compose-Provider. Der Test prüft Container-Neuerstellung und Restore in einer separaten Testdatenbank.

Die Abnahmebilder entstehen aus synthetischen Browser-Fixtures. Mit `TALERA_SCREENSHOTS_DIR` lässt sich der Ausgabeordner beim Browserlauf wählen. Die Bilder sind für die lokale gestalterische Abnahme bestimmt.

## CI-Regression bei der Anmeldung

Im GitHub-Actions-Lauf schlugen vier der neun Browser-Tests an der erwarteten Überschrift „Meine Bibliothek“ fehl. Diese Überschrift existiert in der App-Shell weiterhin. Die Phase-2.1-Suite legte parallel ein eigenes Konto in derselben frischen Testdatenbank an. Sobald dieses Konto existierte, gab der für den produktiven Einbenutzerbetrieb vorgesehene Aufruf `createOwner` in den beiden älteren Browser-Suites `false` zurück. Deren Setup ignorierte den Rückgabewert. Der anschließende Login mit dem fehlenden Testkonto endete mit HTTP 401. [GitHub-Actions-Lauf 46318277990](https://github.com/skords83/talera/actions/runs/46318277990)

Ein sauberer Build des betroffenen Commits reproduzierte die vier Fehler mit fünf erfolgreichen Tests, wenn die Design-Fixtures zuerst angelegt wurden. Die lokalen Playwright-Fehlerkontexte zeigten die Anmeldemaske mit der Meldung „Benutzername oder Passwort ist falsch“. Mit einem Worker und zuerst ausgeführter Bibliotheks-Suite bestand derselbe Build auf einer frischen Datenbank alle neun Tests. Ein bereits vorhandenes Eigentümerkonto kann den Fehler bei lokalen Wiederholungen ebenfalls verdecken. CI installiert die Abhängigkeiten aus dem Lockfile, baut die statischen Assets neu und verwendet zwei Browser-Worker mit einer frischen PostgreSQL-17-Datenbank. Die beiden lokalen Reproduktionen mit identischen Build-Artefakten und kontrollierter Fixture-Reihenfolge erklären, warum die Tests je nach Lauf unterschiedlich ausfallen.

Alle Browser-Suites legen jetzt eigene synthetische Konten mit separaten Bibliotheken atomar an. Die Anmeldung prüft den HTTP-Status und die sichtbare Katalogüberschrift „Alle Märchen“ im Hauptbereich. Beim Neuladen prüft der Test den erfolgreichen Bibliotheksabruf und den sichtbaren Katalog. Nach dem Abmelden prüft er zusätzlich, dass die geschützte Bibliothek HTTP 401 liefert. Navigationsaktionen adressieren die Seitenleiste oder den mobilen Dialog über ihre semantischen Rollen.

## Abnahmebilder

| Ansicht | Hell | Dunkel |
|---|---|---|
| Märchenkatalog · Desktop | [PNG](screenshots/phase-2.1/bibliothek-desktop-light.png) | [PNG](screenshots/phase-2.1/bibliothek-desktop-dark.png) |
| Buchkatalog · Desktop | [PNG](screenshots/phase-2.1/buecher-desktop-light.png) | [PNG](screenshots/phase-2.1/buecher-desktop-dark.png) |
| Märchendetail · Desktop | [PNG](screenshots/phase-2.1/detail-desktop-light.png) | [PNG](screenshots/phase-2.1/detail-desktop-dark.png) |
| Rich-Text-Editor · Desktop | [PNG](screenshots/phase-2.1/editor-desktop-light.png) | [PNG](screenshots/phase-2.1/editor-desktop-dark.png) |
| Lesemodus · Desktop | [PNG](screenshots/phase-2.1/lesen-desktop-light.png) | [PNG](screenshots/phase-2.1/lesen-desktop-dark.png) |
| Buchdetail · Tablet | [PNG](screenshots/phase-2.1/buch-tablet-light.png) | [PNG](screenshots/phase-2.1/buch-tablet-dark.png) |
| Aufnahme · Smartphone | [PNG](screenshots/phase-2.1/aufnahme-smartphone-light.png) | [PNG](screenshots/phase-2.1/aufnahme-smartphone-dark.png) |
| Navigation · Smartphone | [PNG](screenshots/phase-2.1/navigation-smartphone-light.png) | [PNG](screenshots/phase-2.1/navigation-smartphone-dark.png) |

Die Organisation mit Filterspalte, Herkunftshierarchien, Tags und Sammlungen folgt in Phase 3. PDF bleibt eine spätere Erweiterung. Der vorhandene Vollbildmodus ist Teil des Lesemodus.
