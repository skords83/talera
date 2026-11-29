# Phase 3 · Organisation und Auffindbarkeit

## Umsetzung

Talera verwendet weiterhin Node 24 für den Containerbetrieb und PostgreSQL 17. TypeScript, Fastify, React und die übrigen npm-Abhängigkeiten bleiben auf den Versionen aus dem vorhandenen Lockfile. Die Migration läuft transaktional über den bisherigen Migrator. Die API verwendet den bestehenden Sitzungscookie, die Origin-Prüfung und die Bibliotheksmitgliedschaft. Einordnung, Sammlungen und Katalog sind als aufrufbare Bibliotheksoperationen mit gemeinsamen Eingabeschemas implementiert.

Die Suchabfrage verknüpft Wörter über alle durchsuchbaren Felder und Fassungen desselben Märchens. So findet „Faehrschiff“ auch „Fährschiff“ und „schiff“ auch „Fährschiff“. Treffer in weiteren Fassungen werden im Katalog mit einem Link zur jeweiligen Fassung angezeigt. PostgreSQL kombiniert GIN-Indizes für deutsche Wortformen und Trigramm-Indizes für Teilwörter. Quellen, Einordnung und ihre Zuordnungen gehen bei jeder Abfrage mit dem aktuellen Stand ein. [PostgreSQL-Volltextsuche](https://www.postgresql.org/docs/17/textsearch-tables.html) · [PostgreSQL-Trigramme](https://www.postgresql.org/docs/17/pgtrgm.html)

- Herkunft, Kulturkreise und Schlagwörter können dem Märchen sowie einzelnen Fassungen zugeordnet werden. Herkunftsfilter beziehen untergeordnete Orte ein. In der Suche ist auch der Name einer übergeordneten Region auffindbar.
- Mehrere Optionen derselben Filtergruppe gelten als ODER. Filtergruppen werden mit UND kombiniert. Für die Standardgruppe „Themen“ kann auf UND umgestellt werden. Unter „Quellen“ gilt die Auswahl „Unbekannte Quelle“ für Märchen mit mindestens einer Fassung ohne Quellenangabe oder mit explizit unbekannter Quelle.
- Die Dauerfilter verwenden die bevorzugte Fassung. Ein persönlicher Messwert gilt auch für eine Bildvorlage ohne Text. Sonst dient die Wortzahl mit dem Bibliothekstempo als Schätzung. Zeitbereich und „Dauer unbekannt“ können gemeinsam als Alternativen ausgewählt werden.
- Die manuelle Zuordnung erfolgt am Märchen. Dynamische Sammlungen beziehen bei jedem Aufruf die aktuellen Treffer ihrer gespeicherten Filter ein. Der normale Katalog kann nach manuellen und dynamischen Sammlungen filtern. In gespeicherten dynamischen Kriterien sind manuelle Sammlungen als Referenz zulässig. Damit bleiben die Regeln zyklenfrei und bei jeder Sammlung einzeln nachvollziehbar.
- Wird ein von einer Sammlung referenzierter Eintrag gelöscht, erscheint die gespeicherte Referenz im Sammlungseditor als entfernbarer Chip „Entfernter Eintrag“. Eine Zusammenführung aktualisiert gespeicherte Schlagwortreferenzen atomar mit ihren Zuordnungen.

## Migration und Betrieb

`004-organization.sql` ergänzt das Altmodell um typisierte Einordnung, Zuordnungen, Sammlungen und Suchindizes. Die Migration erhält die bisherigen Spalten mit den Originalwerten. Sie übernimmt historische Herkunftsangaben als ungeprüfte Wurzeleinträge und verknüpft historische Kulturkreise einzeln. Vorhandene Schreibweisen bleiben in den ursprünglichen Spalten lesbar. Die Verwaltungsansicht erlaubt die ausdrückliche Einordnung historischer Angaben. Beispielhaft bleibt „Kongo?“ bis zur Prüfung eine eigenständige Ortsangabe.

`pg_trgm` wird im Schema `public` angelegt. Die Compose-App-Rolle ist Datenbankeigentümerin und kann die vertrauenswürdige PostgreSQL-Erweiterung installieren. Individuelle Installationen müssen die Erweiterung in `public` verfügbar machen. Das Befüllen der Suchspalten und der Indexaufbau sollten bei größeren Beständen in der Wartungsplanung berücksichtigt werden. Ein späteres Downgrade auf Phase 2.1 setzt wegen der geprüften Migrationshistorie die Wiederherstellung des Vorab-Dumps voraus. [Betrieb und Wiederherstellung](deployment.md)

## Offene Entscheidungen

- Historische Herkunftsangaben fachlich prüfen und gegebenenfalls unter bestätigte Regionen verschieben.
- Mehrstufige dynamische Sammlungen nur bei konkretem Bedarf spezifizieren. Dazu gehören Regeln für Referenzzyklen und für die Auswirkung geänderter abhängiger Sammlungen.
- Bei deutlich größeren privaten Bibliotheken auf repräsentativen Datenmengen prüfen, ob Suchindexgröße und Suchzeiten weitere Optimierungen benötigen. Die lokale Abnahme verwendet synthetische Daten.

## Lokale Abnahme

Mit Node 24.22.3, PostgreSQL 17.12 und Chromium 158 waren alle fünf Prüfungen erfolgreich. Der Web-Build meldete die vorhandenen Bündelungshinweise zu Zod, Lucide und Tiptap.

- `npm run lint` und `npm run build` einschließlich strikter TypeScript-Prüfung.
- `npm test` mit 18 erfolgreichen PostgreSQL-Tests für additive Bestandsmigration, kombinierte Filter, Herkunftsnachfahren, Volltexttreffer in mehreren Fassungen, Schlagwortzusammenführung, bevorzugte Dauer, Sammlungen, Seitengrenzen und Mandantentrennung.
- `npm run test:browser` mit 14 erfolgreichen Chromium-Tests für Bibliothek, Taxonomie, Autovervollständigung, Sammlungen sowie Filterbedienung und Tastaturfokus auf drei Bildschirmgrößen.
- `TALERA_CONTAINER_ENGINE=podman npm run test:persistence` für Container-Neuerstellung und Restore in separater Testdatenbank. Geprüft werden auch Herkunftszuordnung, dynamische Sammlung und Suchdaten.

`TALERA_PHASE3_SCREENSHOTS_DIR` bestimmt den Ausgabeordner für die neuen Abnahmebilder. Die 26 Aufnahmen zeigen synthetische Testdaten.

| Ansicht | Hell | Dunkel |
|---|---|---|
| Katalog mit Filterspalte · Desktop | [PNG](screenshots/phase-3/katalog-desktop-light.png) | [PNG](screenshots/phase-3/katalog-desktop-dark.png) |
| Katalog · Tablet | [PNG](screenshots/phase-3/katalog-tablet-light.png) | [PNG](screenshots/phase-3/katalog-tablet-dark.png) |
| Katalog · Smartphone | [PNG](screenshots/phase-3/katalog-smartphone-light.png) | [PNG](screenshots/phase-3/katalog-smartphone-dark.png) |
| Filterdialog · Tablet | [PNG](screenshots/phase-3/filter-tablet-light.png) | [PNG](screenshots/phase-3/filter-tablet-dark.png) |
| Filterdialog · Smartphone | [PNG](screenshots/phase-3/filter-smartphone-light.png) | [PNG](screenshots/phase-3/filter-smartphone-dark.png) |
| Herkunft · Desktop | [PNG](screenshots/phase-3/herkunft-desktop-light.png) | [PNG](screenshots/phase-3/herkunft-desktop-dark.png) |
| Herkunft · Tablet | [PNG](screenshots/phase-3/herkunft-tablet-light.png) | [PNG](screenshots/phase-3/herkunft-tablet-dark.png) |
| Herkunft · Smartphone | [PNG](screenshots/phase-3/herkunft-smartphone-light.png) | [PNG](screenshots/phase-3/herkunft-smartphone-dark.png) |
| Schlagwörter · Desktop | [PNG](screenshots/phase-3/schlagwoerter-desktop-light.png) | [PNG](screenshots/phase-3/schlagwoerter-desktop-dark.png) |
| Sammlungen · Desktop | [PNG](screenshots/phase-3/sammlungen-desktop-light.png) | [PNG](screenshots/phase-3/sammlungen-desktop-dark.png) |
| Sammlungen · Tablet | [PNG](screenshots/phase-3/sammlungen-tablet-light.png) | [PNG](screenshots/phase-3/sammlungen-tablet-dark.png) |
| Sammlungen · Smartphone | [PNG](screenshots/phase-3/sammlungen-smartphone-light.png) | [PNG](screenshots/phase-3/sammlungen-smartphone-dark.png) |
| Dynamische Sammlung bearbeiten · Tablet | [PNG](screenshots/phase-3/dynamische-sammlung-tablet-light.png) | [PNG](screenshots/phase-3/dynamische-sammlung-tablet-dark.png) |
