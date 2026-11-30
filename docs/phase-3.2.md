# Phase 3.2 · Navigation und Bibliothek

Die Hauptnavigation bündelt die Arbeitsbereiche. Bibliothek und Sammlungen sind direkt erreichbar. Schlagwörter, Herkunft, Kulturkreise und Archiv liegen unter Verwaltung. Der Schalter speichert die manuelle Einstellung lokal. Beim Öffnen einer Verwaltungsseite klappt der Bereich automatisch auf. Kontoeinstellungen und Abmelden stehen im festen Fußbereich. Die mittlere Navigation scrollt bei Platzmangel.

Schnellfilter und Filterdialog greifen auf dieselben Bibliothekskriterien zu. Ein neuer Status in der Schnellfilterleiste ersetzt die bisherige Statusauswahl. Ein bereits aktiver Status lässt sich dort einzeln abwählen. Über den Filterdialog oder die Filterspalte ist die Mehrfachauswahl verfügbar und in der Schnellfilterleiste vollständig ablesbar. Favoriten lassen sich separat ein- oder ausschalten. „Alle Märchen“ löscht nur Status und Favorit im Filter. Suchtext, Einordnung, Dauer, Quellen, Sammlungen und Sortierung bleiben erhalten.

Die bisherigen Hash-Links für Favoriten und Status führen zur Bibliothek mit einer editierbaren Vorauswahl. Beispielsweise wird `#/planned` zu `#/?status=planned`. Diese URL beschreibt den Einstieg. Weitere Filteränderungen gelten für die aktuelle Katalogansicht. Dynamische Sammlungen werden weiterhin anhand ihrer gespeicherten Definition ausgewertet. Phase 3.2 benötigt keine Migration und keine neue Laufzeitkonfiguration.

## Responsive Abnahme

Die Aufnahmen verwenden 144 synthetische Märchen. „Bibliothek“ zeigt auf Desktop und Tablet gleichzeitig die Hauptnavigation mit geschlossener Verwaltung. „Filterkombination“ zeigt Favoriten im Repertoire aus einer ausgewählten Herkunft.

| Viewport | Bibliothek | Verwaltung offen | Filterkombination | Weitere Navigation |
|---|---|---|---|---|
| 360 × 800 | [Hell](screenshots/phase-3.2/bibliothek-smartphone-kompakt-light.png) · [Dunkel](screenshots/phase-3.2/bibliothek-smartphone-kompakt-dark.png) | [Hell](screenshots/phase-3.2/navigation-ausgeklappt-smartphone-kompakt-light.png) · [Dunkel](screenshots/phase-3.2/navigation-ausgeklappt-smartphone-kompakt-dark.png) | [Hell](screenshots/phase-3.2/filterkombination-smartphone-kompakt-light.png) · [Dunkel](screenshots/phase-3.2/filterkombination-smartphone-kompakt-dark.png) | [Hell](screenshots/phase-3.2/navigation-eingeklappt-smartphone-kompakt-light.png) · [Dunkel](screenshots/phase-3.2/navigation-eingeklappt-smartphone-kompakt-dark.png) |
| 390 × 844 | [Hell](screenshots/phase-3.2/bibliothek-smartphone-light.png) · [Dunkel](screenshots/phase-3.2/bibliothek-smartphone-dark.png) | [Hell](screenshots/phase-3.2/navigation-ausgeklappt-smartphone-light.png) · [Dunkel](screenshots/phase-3.2/navigation-ausgeklappt-smartphone-dark.png) | [Hell](screenshots/phase-3.2/filterkombination-smartphone-light.png) · [Dunkel](screenshots/phase-3.2/filterkombination-smartphone-dark.png) | [Hell](screenshots/phase-3.2/navigation-eingeklappt-smartphone-light.png) · [Dunkel](screenshots/phase-3.2/navigation-eingeklappt-smartphone-dark.png) |
| 834 × 1112 | [Hell](screenshots/phase-3.2/bibliothek-tablet-light.png) · [Dunkel](screenshots/phase-3.2/bibliothek-tablet-dark.png) | [Hell](screenshots/phase-3.2/navigation-ausgeklappt-tablet-light.png) · [Dunkel](screenshots/phase-3.2/navigation-ausgeklappt-tablet-dark.png) | [Hell](screenshots/phase-3.2/filterkombination-tablet-light.png) · [Dunkel](screenshots/phase-3.2/filterkombination-tablet-dark.png) | – |
| 1366 × 768 | [Hell](screenshots/phase-3.2/bibliothek-desktop-niedrig-light.png) · [Dunkel](screenshots/phase-3.2/bibliothek-desktop-niedrig-dark.png) | [Hell](screenshots/phase-3.2/navigation-ausgeklappt-desktop-niedrig-light.png) · [Dunkel](screenshots/phase-3.2/navigation-ausgeklappt-desktop-niedrig-dark.png) | [Hell](screenshots/phase-3.2/filterkombination-desktop-niedrig-light.png) · [Dunkel](screenshots/phase-3.2/filterkombination-desktop-niedrig-dark.png) | [Hell](screenshots/phase-3.2/navigation-symbolansicht-desktop-niedrig-light.png) · [Dunkel](screenshots/phase-3.2/navigation-symbolansicht-desktop-niedrig-dark.png) |
| 1440 × 1000 | [Hell](screenshots/phase-3.2/bibliothek-desktop-light.png) · [Dunkel](screenshots/phase-3.2/bibliothek-desktop-dark.png) | [Hell](screenshots/phase-3.2/navigation-ausgeklappt-desktop-light.png) · [Dunkel](screenshots/phase-3.2/navigation-ausgeklappt-desktop-dark.png) | [Hell](screenshots/phase-3.2/filterkombination-desktop-light.png) · [Dunkel](screenshots/phase-3.2/filterkombination-desktop-dark.png) | – |
| 1920 × 1080 | [Hell](screenshots/phase-3.2/bibliothek-desktop-gross-light.png) · [Dunkel](screenshots/phase-3.2/bibliothek-desktop-gross-dark.png) | [Hell](screenshots/phase-3.2/navigation-ausgeklappt-desktop-gross-light.png) · [Dunkel](screenshots/phase-3.2/navigation-ausgeklappt-desktop-gross-dark.png) | [Hell](screenshots/phase-3.2/filterkombination-desktop-gross-light.png) · [Dunkel](screenshots/phase-3.2/filterkombination-desktop-gross-dark.png) | – |

Die Bilder lassen sich mit der im [README](../README.md#entwicklung-und-tests) beschriebenen separaten Testdatenbank neu erzeugen.

```bash
TALERA_PHASE32_SCREENSHOTS_DIR=docs/screenshots/phase-3.2 \
  npm run test:browser -- tests/phase-32.spec.mjs
```

## Technische Abnahme

- `npm run lint` und `npm run build` erfolgreich. Der Build meldet die bestehenden Vite-Hinweise zur Bündelung.
- `npm test` mit 19 erfolgreichen Tests.
- `npm run test:browser` mit 24 erfolgreichen Chromium-Tests.
- `npm run test:browser -- --browser firefox tests/phase-32.spec.mjs` mit sechs erfolgreichen Firefox-Tests.
- `TALERA_CONTAINER_ENGINE=podman npm run test:persistence` bestätigte Container-Neuerstellung und Restore mit Originaldaten und dynamischer Sammlung.

Der Browsernachweis umfasst die sechs Zielgrößen in beiden Farbschemata, Touch-Emulation, Tastatur und einen zusätzlichen Test bei 300 px Fensterhöhe. Firefox verwendet die plattformabhängige Breite von `scrollbar-width: thin`. Eine Prüfung mit physischen Mobilgeräten und Screenreadern steht aus.
