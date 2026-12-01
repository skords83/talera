# Phase 5 · MCP und externe KI

Talera bietet einen optionalen MCP-Endpunkt in Fastify. PostgreSQL-Migration `006-mcp.sql` speichert Clientregistrierung, Konto- und Ressourcenfreigaben sowie die Refresh-Rotationshistorie. Die REST- und MCP-Adapter nutzen gemeinsame Schemas und Bibliotheksdienste. Talera verwendet weiterhin Fastify 5 und PostgreSQL 17. Der OCI-Build nutzt Node 24, das MCP-Server- und Testclient-SDK sind auf 2.4.0 festgelegt. Die lokale Testumgebung verwendet isolierte synthetische Daten.

[Werkzeugreferenz und Architektur](../MCP.md) · [ChatGPT-Einrichtung](chatgpt.md) · [Traefik und Compose](deployment.md#mcp-aktivieren)

## Abnahmebilder

Chromium mit synthetischen Konten, Rückleitungen und Verbindungen. Desktop 1440 × 1000, Smartphone 390 × 844 mit Touch-Emulation.

| Ansicht | Desktop hell | Smartphone dunkel |
| --- | --- | --- |
| Anmeldung zur Freigabe | [Bild](screenshots/phase-5/01-anmeldung-desktop-light.png) | [Bild](screenshots/phase-5/01-anmeldung-smartphone-dark.png) |
| Berechtigungen freigeben | [Bild](screenshots/phase-5/02-freigabe-desktop-light.png) | [Bild](screenshots/phase-5/02-freigabe-smartphone-dark.png) |
| Einstellungen mit verbundener App | [Bild](screenshots/phase-5/03-verbunden-desktop-light.png) | [Bild](screenshots/phase-5/03-verbunden-smartphone-dark.png) |
| Widerruf bestätigen | [Bild](screenshots/phase-5/04-widerruf-desktop-light.png) | [Bild](screenshots/phase-5/04-widerruf-smartphone-dark.png) |
| Leere Liste mit Einrichtungsanleitung | [Bild](screenshots/phase-5/05-nicht-verbunden-desktop-light.png) | [Bild](screenshots/phase-5/05-nicht-verbunden-smartphone-dark.png) |
| Ungültige Autorisierungsanfrage | [Bild](screenshots/phase-5/06-autorisierungsfehler-desktop-light.png) | [Bild](screenshots/phase-5/06-autorisierungsfehler-smartphone-dark.png) |

Wiederholung mit separater Testdatenbank gemäß README.

```bash
TALERA_PHASE5_SCREENSHOTS_DIR=docs/screenshots/phase-5 \
  npm run test:browser -- tests/phase-5.spec.mjs
```

## Prüfumfang

- Die PostgreSQL-Integrationstests prüfen die additive Migration zusammen mit dem vorhandenen Datenmodell. `npm test` startet auch die MCP-Tests und bindet sie so in die bestehende CI ein.
- Der offizielle TypeScript-Client prüft 2026er-Discovery und 2025er-Initialisierung, Werkzeugmetadaten, strukturierte Ergebnisse, Scopes und fachliche Aufrufe. Die Tests tauschen echte lokale OAuth-Codes und Tokens aus. Sie prüfen Kontoabgrenzung, Tokenablauf, falsche Ressourcenbindung, Rotation, Wiederverwendung und Widerruf.
- Die Dateitests prüfen den bearer-geschützten HTTP-Pfad mit PNG und PDF sowie die optionale OpenAI-Referenzform mit simulierter HTTPS-Antwort. Die Tests prüfen Dateireihenfolge, Originalbytes, SHA-256-Deduplizierung, Ablehnung von Weiterleitungen, Größenlimits und den Rollback bei ungültigen Dateien.
- Chromium prüft den Einwilligungsdialog, die Anmeldung, die Freigabe, Einstellungen und Widerruf. Der Persistenztest prüft Container-Neuerstellung und PostgreSQL-Dump/Restore einschließlich OAuth-Verbindung, MCP-Importbelegen, Originalseiten und Prüfsummen.
- Die öffentliche ChatGPT-Verbindung, die vom Workspace angebotenen Schreibwerkzeuge und der Originaltransfer aus der konkreten ChatGPT-Oberfläche sind offen. Die lokale simulierte Dateireferenz liefert keinen Beleg dafür, welche temporären Download-Hosts ChatGPT in dieser Verbindung verwendet. [Manuelles Drehbuch](chatgpt.md#abnahme-auf-der-erreichbaren-instanz)

## Lokaler Prüfnachweis

| Befehl | Ergebnis |
| --- | --- |
| `npm run lint` | Erfolgreich |
| `npm run build` | Erfolgreich mit Vite-Hinweisen aus Drittanbieterpaketen |
| `npm test` | 29 erfolgreich |
| `npm run test:mcp` | 4 erfolgreich mit dem offiziellen SDK-Client |
| `npm run test:browser` | 33 erfolgreich in Chromium |
| `TALERA_CONTAINER_ENGINE=podman npm run test:persistence` | Container-Neuerstellung und PostgreSQL-Restore erfolgreich |
| `podman compose -f compose.production.yaml config` | Produktionskonfiguration mit aktiviertem MCP erfolgreich gerendert |
