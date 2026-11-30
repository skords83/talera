# Phase 4 · Posteingang und Import

Im Posteingang lassen sich unbenannte Entwürfe, einzelne Textfragmente und reine Bild- oder PDF-Sammlungen aufnehmen. Die Navigation zählt aktive Einträge. Der Entwurf speichert Änderungen nach 800 ms ohne weitere Eingabe. Bei einem Revisionskonflikt bleiben die lokalen Angaben bis zum bestätigten Neuladen sichtbar. Für die Übernahme als neues Märchen muss ein Titel vorliegen. „Gesammelt“ ist vorausgewählt. Eine weitere Fassung übernimmt ihre Angaben, ohne die bevorzugte oder andere Fassungen zu verändern.

## Technische Entscheidungen

- Phase 4 übernimmt Node 24 im Container, PostgreSQL 17, Fastify 5.12.8, React 19.3.1, Tiptap 3.35.1, Zod 4.6.7 und sharp 0.35.6 aus dem Projektstand. Die Abhängigkeiten und das Lockfile bleiben unverändert.
- Dieselbe Sitzung und Bibliotheksmitgliedschaft schützen Katalog und Posteingang. Der Posteingang bindet Entwürfe und ihre Originale zusätzlich an das Konto. Ein zusammengesetzter Fremdschlüssel stellt sicher, dass Anhänge im selben Bibliothekskontext bleiben.
- Die additive Migration `005-inbox.sql` ergänzt Entwürfe, ihre Anhangsverweise und die Kurzbeschreibung für Fassungen. Die Transaktion erstellt Märchen oder Fassung, verschiebt die bestehenden Anhangszeilen und speichert den Übernahmebeleg. Fehler rollen alle Schritte zurück.
- Vorhandene Quellen lassen sich mit Seiten und Anmerkungen zitieren. Zusätzlicher Quellenfreitext wird bei Übernahme als Zitat einer explizit unbekannten Quelle mit den angegebenen Seiten erhalten. Herkunft, Kulturkreise und Schlagwörter können vorhandene Stammdaten verwenden.
- Der Mehrfachupload speichert Dateien einzeln in Auswahlreihenfolge. Bei einem Fehler bleiben bereits gespeicherte Anhänge erhalten und die betroffene Datei wird benannt. Fotos werden serverseitig dekodiert und als WebP-Vorschau neu kodiert. Der Originaldownload liefert unveränderte Bytes. PDFs werden anhand ihrer Dateistruktur geprüft und als private Downloads angeboten. Pro Datei gelten 8 MiB, pro Entwurf oder Fassung 50 Anhänge und pro Bibliothek insgesamt 512 MiB einschließlich Vorschauen.
- Die Duplikatprüfung zeigt bis zu 25 passende Fassungen anhand normalisierter Titel, Textgleichheit und Quellenabgleich. Treffer können geöffnet werden. Die Zielauswahl für eine weitere Fassung verwendet die Katalogsuche für aktive Märchen.

## Abnahmebilder

Alle Bilder stammen aus Chromium mit fiktiven Testdaten. Tablet und Smartphone verwenden Touch-Emulation.

| Ansicht | Desktop 1440 × 1000 | Tablet 834 × 1112 | Smartphone 390 × 844 |
|---|---|---|---|
| Leerer Posteingang | [Hell](screenshots/phase-4/01-leer-desktop-light.png) · [Dunkel](screenshots/phase-4/01-leer-desktop-dark.png) | [Hell](screenshots/phase-4/01-leer-tablet-light.png) · [Dunkel](screenshots/phase-4/01-leer-tablet-dark.png) | [Hell](screenshots/phase-4/01-leer-smartphone-light.png) · [Dunkel](screenshots/phase-4/01-leer-smartphone-dark.png) |
| Neuer Eintrag | [Hell](screenshots/phase-4/02-neuer-eintrag-desktop-light.png) · [Dunkel](screenshots/phase-4/02-neuer-eintrag-desktop-dark.png) | [Hell](screenshots/phase-4/02-neuer-eintrag-tablet-light.png) · [Dunkel](screenshots/phase-4/02-neuer-eintrag-tablet-dark.png) | [Hell](screenshots/phase-4/02-neuer-eintrag-smartphone-light.png) · [Dunkel](screenshots/phase-4/02-neuer-eintrag-smartphone-dark.png) |
| Fotografierte Originalseiten | [Hell](screenshots/phase-4/03-originalseiten-desktop-light.png) · [Dunkel](screenshots/phase-4/03-originalseiten-desktop-dark.png) | [Hell](screenshots/phase-4/03-originalseiten-tablet-light.png) · [Dunkel](screenshots/phase-4/03-originalseiten-tablet-dark.png) | [Hell](screenshots/phase-4/03-originalseiten-smartphone-light.png) · [Dunkel](screenshots/phase-4/03-originalseiten-smartphone-dark.png) |
| Bearbeitung | [Hell](screenshots/phase-4/04-bearbeitung-desktop-light.png) · [Dunkel](screenshots/phase-4/04-bearbeitung-desktop-dark.png) | [Hell](screenshots/phase-4/04-bearbeitung-tablet-light.png) · [Dunkel](screenshots/phase-4/04-bearbeitung-tablet-dark.png) | [Hell](screenshots/phase-4/04-bearbeitung-smartphone-light.png) · [Dunkel](screenshots/phase-4/04-bearbeitung-smartphone-dark.png) |
| Gefüllter Posteingang | [Hell](screenshots/phase-4/05-gefuellt-desktop-light.png) · [Dunkel](screenshots/phase-4/05-gefuellt-desktop-dark.png) | [Hell](screenshots/phase-4/05-gefuellt-tablet-light.png) · [Dunkel](screenshots/phase-4/05-gefuellt-tablet-dark.png) | [Hell](screenshots/phase-4/05-gefuellt-smartphone-light.png) · [Dunkel](screenshots/phase-4/05-gefuellt-smartphone-dark.png) |
| Hauptnavigation mit Anzahl | [Hell](screenshots/phase-4/06-hauptnavigation-desktop-light.png) · [Dunkel](screenshots/phase-4/06-hauptnavigation-desktop-dark.png) | [Hell](screenshots/phase-4/06-hauptnavigation-tablet-light.png) · [Dunkel](screenshots/phase-4/06-hauptnavigation-tablet-dark.png) | [Hell](screenshots/phase-4/06-hauptnavigation-smartphone-light.png) · [Dunkel](screenshots/phase-4/06-hauptnavigation-smartphone-dark.png) |
| Duplikathinweis | [Hell](screenshots/phase-4/07-duplikathinweis-desktop-light.png) · [Dunkel](screenshots/phase-4/07-duplikathinweis-desktop-dark.png) | [Hell](screenshots/phase-4/07-duplikathinweis-tablet-light.png) · [Dunkel](screenshots/phase-4/07-duplikathinweis-tablet-dark.png) | [Hell](screenshots/phase-4/07-duplikathinweis-smartphone-light.png) · [Dunkel](screenshots/phase-4/07-duplikathinweis-smartphone-dark.png) |
| Übernahme als neues Märchen | [Hell](screenshots/phase-4/08-neues-maerchen-desktop-light.png) · [Dunkel](screenshots/phase-4/08-neues-maerchen-desktop-dark.png) | [Hell](screenshots/phase-4/08-neues-maerchen-tablet-light.png) · [Dunkel](screenshots/phase-4/08-neues-maerchen-tablet-dark.png) | [Hell](screenshots/phase-4/08-neues-maerchen-smartphone-light.png) · [Dunkel](screenshots/phase-4/08-neues-maerchen-smartphone-dark.png) |
| Übernahme als weitere Fassung | [Hell](screenshots/phase-4/09-weitere-fassung-desktop-light.png) · [Dunkel](screenshots/phase-4/09-weitere-fassung-desktop-dark.png) | [Hell](screenshots/phase-4/09-weitere-fassung-tablet-light.png) · [Dunkel](screenshots/phase-4/09-weitere-fassung-tablet-dark.png) | [Hell](screenshots/phase-4/09-weitere-fassung-smartphone-light.png) · [Dunkel](screenshots/phase-4/09-weitere-fassung-smartphone-dark.png) |

Die Browseraufnahmen lassen sich mit der separaten Testdatenbank aus dem [README](../README.md#entwicklung-und-tests) wiederholen.

```bash
TALERA_PHASE4_SCREENSHOTS_DIR=docs/screenshots/phase-4 \
  npm run test:browser -- tests/phase-4.spec.mjs
```

## Grenzen und offene Entscheidungen

- Die native Kameraauswahl hängt vom Betriebssystem und Browser ab. Die Abnahme prüft das Kamerafeld unter Touch-Emulation. Ein Test mit physischen Kameras und Screenreadern steht aus. Geräte, die nur HEIC liefern, benötigen für einen Upload eine JPEG-, PNG- oder WebP-Ausgabe.
- PDFs werden anhand von Kennung und Querverweisabschluss erkannt. Die Anwendung bietet keine PDF-Vorschau, OCR, KI-Transkription oder Schadsoftwareprüfung.
- Bei einer zwischenzeitlich gelöschten Quelle oder Einordnung muss der Benutzer die betroffene Auswahl vor Übernahme korrigieren. Historische Importkennungen und Übernahmebelege bleiben gespeichert. Für spätere MCP-Clients sind Protokoll, Scopes und Dateiübertragung noch festzulegen. Eine spätere Aufbewahrungsregel muss das zugesicherte Wiederholungsfenster berücksichtigen.

## Lokaler Prüfnachweis

| Befehl | Ergebnis |
|---|---|
| `npm run lint` | Erfolgreich |
| `npm run build` | Erfolgreich mit den bereits vorhandenen Vite-Hinweisen zu Abhängigkeiten |
| `npm test` | 25 erfolgreich |
| `npm run test:browser` | 31 erfolgreich in Chromium |
| `TALERA_CONTAINER_ENGINE=podman npm run test:persistence` | Container-Neuerstellung und Restore in separater Datenbank erfolgreich |

Die Integrationstests prüfen unter anderem Altbestände, Bildentwürfe, Datenbank-Rollback nach dem Anhangswechsel, idempotente Übernahme und den Zugriff zweier Konten selbst innerhalb derselben Testbibliothek. Der Persistenztest vergleicht Originalbytes, Prüfsummen und Reihenfolge vor und nach der Wiederherstellung.
