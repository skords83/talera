# Entwicklungsplan

1. **Fundament:** Monorepo, Compose, Migrationen, Auth, Mandantentrennung, CI, Design-Tokens. Abnahme: sauberer Start, Login, Tests, persistente DB.
2. **Bibliothek:** Märchen, Fassungen, Quellen/Bücher, Anhänge, Editor und Lesen. Abnahme: mehrere Fassungen, unbekannte Quelle, spätere Zuordnung, Buch ohne Märchen. [Umsetzung und Nachweis](docs/phase-2.md).
   - **2.1 Design und Benutzerführung:** Anwendungsshell, Kataloge, Aufnahme, Märchen- und Buchdetails, WYSIWYG-Editor und sortierbare Originalseiten. Umsetzung und lokale Prüfung dokumentiert. Die gestalterische Abnahme steht vor dem nächsten Deployment aus. [Abnahmeunterlagen](docs/phase-2.1.md).
3. **Organisation:** Tag-Gruppen, Hierarchien, Volltext, Filter, Favoriten, Status, manuelle/dynamische Sammlungen. Abnahme: kombinierte Filter, Nachfahren, Merge, gespeicherte Filter. [Umsetzung und lokale Abnahme](docs/phase-3.md).
   - **3.1 Bibliotheksoberfläche:** Herkunftsbaum, kompakter Katalog, Filterdialog mit Live-Trefferzahl, Sammlungskarten und gruppierte Schlagwortverwaltung. [Umsetzung und lokale Abnahme](docs/phase-3.1.md)
   - **3.2 Navigation und Schnellfilter:** Kompakte Hauptnavigation mit Verwaltung und Schnellfilter im Bibliothekskatalog. [Umsetzung und lokale Abnahme](docs/phase-3.2.md)
4. **Posteingang und Import:** Foto- und PDF-Aufnahme, Entwürfe, Duplikatvorschläge und transaktionale Übernahme. Gemeinsame Schemas und Dienste bereiten MCP vor. Der spätere MCP-Adapter umfasst Protokoll, Authentifizierung und Scopes. [Umsetzung und lokale Abnahme](docs/phase-4.md).
5. **MCP und externe KI:** Streamable HTTP, OAuth, Katalog- und Importwerkzeuge, Integrationsverwaltung und private Originaldateien. [Umsetzung und Abnahme](docs/phase-5.md).
   - **5.1 Konsistente Katalogisierung:** Synonyme, sprachliche Treffer, Nutzungsanalyse, bestätigte Zusammenführung und „Märchenart“. [Umsetzung und lokale Abnahme](docs/phase-5.1.md)
6. **PWA und Offline:** responsive UI, Installierbarkeit, Lesedownloads, Aktualisierung und Löschung. Abnahme: Offline-Test im Browser, Logout löscht lokale Daten.
7. **Release:** Sicherheitsprüfung, Accessibility, Backup/Restore, Traefik-Beispiel, Betriebsdoku, End-to-End-Tests. Keine Freigabe ohne nachgewiesenen Restore und Kernworkflow.

Später: Erzählwerkstatt, persönliche Fassungen und Notizen, Historie, Feedback, Mehrbenutzer-UI. Keine dieser Funktionen vorziehen ohne Nutzerentscheidung.
