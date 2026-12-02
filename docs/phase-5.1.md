# Phase 5.1 · Konsistente Katalogisierung

Die vorhandene Verwaltung zeigt Schlagwörter nach Gruppen, mit Nutzungszahlen, Synonymen und Links auf zugeordnete Märchen und Fassungen. Die Liste lässt sich nach Gruppe, Nutzungsstufe und möglichen sprachlichen Überschneidungen filtern. Innerhalb der Gruppe kann sie alphabetisch, nach Häufigkeit, Erstellung oder letzter Änderung sortiert werden. Die Neuanlage zeigt eindeutige Treffer und mögliche Alternativen. Passende vorhandene Bezeichnungen lassen sich bei der Einordnung auch über ihre Synonyme auswählen.

`007-tag-management.sql` ergänzt Synonyme und Zeitstempel sowie die Standardgruppe „Märchenart“. Bestehende Bezeichnungen und Zuordnungen bleiben erhalten. Historische Zeitpunkte bleiben unbekannt. Die Migration erzeugt keine Beispielschlagwörter. [Datenmodell](../DATA_MODEL.md#schlagwörter-und-synonyme-in-phase-51)

Die Suche verwendet die vorhandenen PostgreSQL-Funktionen für deutsche Wortstämme und Trigramme. Ähnlichkeitstreffer liefern sprachliche Anhaltspunkte. Die Entscheidung, ob Begriffe tatsächlich dasselbe bedeuten oder einen eigenständigen Recherchewert bieten, bleibt beim Nutzer oder autorisierten Assistenten. [Suchverfahren](../ARCHITECTURE.md#schlagwortverwaltung-in-phase-51) · [Katalogisierungsrichtlinien](katalogisierung.md)

MCP bietet eine kompakte paginierte Taxonomie, eine Schlagwortanalyse und eine lesende Merge-Vorschau. `create_catalog_record` meldet die vorhandene ID bei einem eindeutigen Treffer und liefert Alternativen bei sprachlicher Ähnlichkeit. Merge und Synonymverwaltung verwenden die Talera-Browsersitzung. Eine gruppenübergreifende Zusammenführung erfordert eine zusätzliche Bestätigung. Bei Konflikten mit einem dritten Begriff kann der Nutzer die Synonyme vor dem Zusammenführen bearbeiten. OAuth-Freigaben aus Phase 5 behalten ihren Scope. [MCP-Referenz](../MCP.md#schlagwortsuche-und-katalogisierung)

## Abnahmebilder

Chromium mit fiktiven Märchen auf Desktop (1440 × 1000), Tablet (834 × 1112) und Smartphone (390 × 844). Tablet und Smartphone verwenden Touch-Emulation.

| Ansicht | Desktop hell | Desktop dunkel | Tablet hell | Tablet dunkel | Smartphone hell | Smartphone dunkel |
| --- | --- | --- | --- | --- | --- | --- |
| Verwaltung, Märchenart und Verwendung | [PNG](screenshots/phase-5.1/01-verwaltung-desktop-light.png) | [PNG](screenshots/phase-5.1/01-verwaltung-desktop-dark.png) | [PNG](screenshots/phase-5.1/01-verwaltung-tablet-light.png) | [PNG](screenshots/phase-5.1/01-verwaltung-tablet-dark.png) | [PNG](screenshots/phase-5.1/01-verwaltung-smartphone-light.png) | [PNG](screenshots/phase-5.1/01-verwaltung-smartphone-dark.png) |
| Einmal verwendet | [PNG](screenshots/phase-5.1/02-einmal-verwendet-desktop-light.png) | [PNG](screenshots/phase-5.1/02-einmal-verwendet-desktop-dark.png) | [PNG](screenshots/phase-5.1/02-einmal-verwendet-tablet-light.png) | [PNG](screenshots/phase-5.1/02-einmal-verwendet-tablet-dark.png) | [PNG](screenshots/phase-5.1/02-einmal-verwendet-smartphone-light.png) | [PNG](screenshots/phase-5.1/02-einmal-verwendet-smartphone-dark.png) |
| Suche über Synonym | [PNG](screenshots/phase-5.1/03-synonymsuche-desktop-light.png) | [PNG](screenshots/phase-5.1/03-synonymsuche-desktop-dark.png) | [PNG](screenshots/phase-5.1/03-synonymsuche-tablet-light.png) | [PNG](screenshots/phase-5.1/03-synonymsuche-tablet-dark.png) | [PNG](screenshots/phase-5.1/03-synonymsuche-smartphone-light.png) | [PNG](screenshots/phase-5.1/03-synonymsuche-smartphone-dark.png) |
| Alternativen bei Neuanlage | [PNG](screenshots/phase-5.1/04-neuanlage-desktop-light.png) | [PNG](screenshots/phase-5.1/04-neuanlage-desktop-dark.png) | [PNG](screenshots/phase-5.1/04-neuanlage-tablet-light.png) | [PNG](screenshots/phase-5.1/04-neuanlage-tablet-dark.png) | [PNG](screenshots/phase-5.1/04-neuanlage-smartphone-light.png) | [PNG](screenshots/phase-5.1/04-neuanlage-smartphone-dark.png) |
| Synonyme bearbeiten | [PNG](screenshots/phase-5.1/05-synonyme-desktop-light.png) | [PNG](screenshots/phase-5.1/05-synonyme-desktop-dark.png) | [PNG](screenshots/phase-5.1/05-synonyme-tablet-light.png) | [PNG](screenshots/phase-5.1/05-synonyme-tablet-dark.png) | [PNG](screenshots/phase-5.1/05-synonyme-smartphone-light.png) | [PNG](screenshots/phase-5.1/05-synonyme-smartphone-dark.png) |
| Merge-Vorschau | [PNG](screenshots/phase-5.1/06-merge-vorschau-desktop-light.png) | [PNG](screenshots/phase-5.1/06-merge-vorschau-desktop-dark.png) | [PNG](screenshots/phase-5.1/06-merge-vorschau-tablet-light.png) | [PNG](screenshots/phase-5.1/06-merge-vorschau-tablet-dark.png) | [PNG](screenshots/phase-5.1/06-merge-vorschau-smartphone-light.png) | [PNG](screenshots/phase-5.1/06-merge-vorschau-smartphone-dark.png) |
| Merge bestätigen | [PNG](screenshots/phase-5.1/07-merge-bestaetigung-desktop-light.png) | [PNG](screenshots/phase-5.1/07-merge-bestaetigung-desktop-dark.png) | [PNG](screenshots/phase-5.1/07-merge-bestaetigung-tablet-light.png) | [PNG](screenshots/phase-5.1/07-merge-bestaetigung-tablet-dark.png) | [PNG](screenshots/phase-5.1/07-merge-bestaetigung-smartphone-light.png) | [PNG](screenshots/phase-5.1/07-merge-bestaetigung-smartphone-dark.png) |

Wiederholung mit separater PostgreSQL-Testdatenbank und Chromium gemäß README.

```bash
TALERA_PHASE51_SCREENSHOTS_DIR=docs/screenshots/phase-5.1 \
  npm run test:browser -- tests/phase-51.spec.mjs
```

Der Katalogisierungstest im offiziellen MCP-SDK legt drei fiktive Märchen an und findet für alle ein vorhandenes Thema und Motiv anhand von Bezeichnungen und Synonymen. Er prüft dieselbe ID bei konkurrierender Anlage, die bewusste Neuanlage einer Wortvariante, die Auswertung der drei Zuordnungen sowie den Zugriffsschutz auf die Merge-Vorschau. Die fachliche Wahl der Begriffe ist im Test festgelegt. Eine qualitative Beurteilung durch ChatGPT ist ein eigener Abnahmeschritt.

Die Webabnahme prüft die bevorzugte Bezeichnung in der Autovervollständigung, den Filter „Einmal verwendet“, die Ähnlichkeitshinweise und die Zusammenführung mehrerer Schlagwörter. Die PostgreSQL-Tests decken Unicode, Gruppenkonflikte, Bibliotheksgrenzen, ungültige Bestätigungen, veraltete Vorschauen und Rollback nach einem Fehler beim Schreiben der Synonyme ab. Der Persistenztest prüft Synonyme und ihre Zuordnungen nach Container-Neuerstellung und Dump-Restore.

## Lokaler Prüfnachweis

| Befehl | Ergebnis |
| --- | --- |
| `npm run lint` | Erfolgreich |
| `npm run build` | Erfolgreich mit den vorhandenen Vite-Hinweisen aus Drittanbieterpaketen |
| `npm test` | 31 erfolgreich |
| `npm run test:mcp` | 5 erfolgreich |
| `npm run test:browser` | 39 erfolgreich in Chromium 158 |
| `TALERA_CONTAINER_ENGINE=podman npm run test:persistence` | Container-Neuerstellung und PostgreSQL-Restore erfolgreich |

Phase 5.1 wurde lokal mit synthetischen Testdaten und PostgreSQL 17 abgenommen. Die MCP-Abnahme verwendet den offiziellen SDK-Client. Die Bewertung der fachlichen Schlagwortwahl in ChatGPT bleibt eine separate Abnahme auf einer erreichbaren Testinstanz.
