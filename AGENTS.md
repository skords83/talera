# Anweisungen für Codex und andere Entwicklungsagenten

Lies README, SPECIFICATION, ARCHITECTURE, DATA_MODEL, DESIGN, MCP und ROADMAP vor Änderungen. Fachliche Anforderungen haben Vorrang vor Implementierungsvorschlägen. Widersprüche oder sicherheitsrelevante offene Fragen dokumentieren und klären.

- Arbeite in kleinen vertikalen, testbaren Schritten; keine unnötigen Frameworks oder V2-Funktionen.
- Prüfe vorhandenes Repository, Versionen und offizielle Dokumentation vor Festlegung von Abhängigkeiten. Lockfile einchecken.
- TypeScript strict, gemeinsame validierte Schemas, parametrisierte DB-Abfragen, Migrationen statt manueller Schemaänderungen.
- Alle fachlichen Zugriffe bibliotheksbezogen autorisieren. MCP und REST teilen Domain-Services.
- Keine Geheimnisse, echten Märchentexte oder personenbezogenen Daten in Tests, Logs oder Git. Synthetische Fixtures.
- Keine destruktiven Migrationen ohne ausdrückliche Freigabe und Backup-Plan. Keine stillen Datenverluste.
- Tests für Erfolg, Fehler, Konflikte, Rechte, Hierarchien, Suche, Offline und Restore. Tests tatsächlich ausführen und Ergebnisse berichten; keine erfundenen Testergebnisse.
- UI in Deutsch, Texte zentral organisieren für spätere Übersetzung. Design-Tokens statt verstreuter Farben. Responsive und zugänglich.
- Dokumentation und `.env.example` bei Änderungen aktualisieren. Keine Behauptung, dass Deployment oder MCP-Verbindung funktioniert, bevor getestet.

## Erster Auftrag
Initialisiere Phase 1 nach ROADMAP. Erstelle zunächst einen kurzen Implementierungsplan mit gewählten Versionen, Auth- und Migrationsstrategie. Implementiere dann Fundament und Tests. Berichte geänderte Dateien, ausgeführte Befehle, Testergebnisse und offene Entscheidungen. Keine Veröffentlichung auf einem externen Server ohne Auftrag.
