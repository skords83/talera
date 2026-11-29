# Talera
Die persönliche Märchenbibliothek — Sammeln · Bewahren · Wiederentdecken.

Talera ist eine selbstgehostete, responsive PWA für schriftlich vorliegende Märchen, unabhängig davon, ob sie bereits erarbeitet wurden. Auch mündlich kennengelernte Märchen können anhand einer schriftlichen Vorlage aufgenommen werden; deren bibliografische Herkunft darf unbekannt sein.

Phase 1 stellt die Anmeldung und eine geschützte Startseite für die eigene Bibliothek bereit.

## Lokaler Start

Voraussetzungen sind Docker mit Compose v2 und Bash. Kopiere `.env.example` nach `.env` und setze zwei verschiedene zufällige Datenbankpasswörter aus URL-sicheren Zeichen. Starte Talera mit `docker compose up -d --build`.

Lege das einzelne Konto über den lokalen Betreiberbefehl an. Der Benutzername hat 3 bis 64 Zeichen aus Buchstaben, Ziffern, Punkt, Unterstrich oder Bindestrich und beginnt mit einem Buchstaben oder einer Ziffer. Das Passwort muss mindestens 12 Zeichen lang sein.

```bash
(
  read -rsp 'Talera-Passwort: ' talera_password
  printf '\n' >&2
  printf '%s\n' "$talera_password" |
    docker compose exec -T app node apps/api/dist/owner.js bibliothek
)
```

Öffne anschließend [Talera auf localhost](http://localhost:8080). Bei einem anderen Host-Port muss `APP_ORIGIN` exakt die im Browser verwendete Origin enthalten. Compose bindet standardmäßig an Loopback. Für externen Betrieb wird `APP_ORIGIN` auf die öffentliche HTTPS-Origin gesetzt und TLS vor der Anwendung terminiert. Details zum Login-Limit hinter einem Reverse-Proxy stehen im [Phase-1-Plan](docs/phase-1.md).

Das benannte Compose-Volume enthält Datenbank, Konten und Sitzungen. `docker compose down` behält das Volume. Änderungen der Datenbankpasswörter in `.env` wirken beim erstmaligen Initialisieren. Für ein bestehendes Volume ist eine koordinierte Passwortrotation in PostgreSQL erforderlich.

## Entwicklung und Tests

Nutze Node 24 und eine separate PostgreSQL-17-Testdatenbank mit dem Suffix `_test`. Die API-Tests erzeugen ein temporäres Schema. Der Browser-Test legt in der Testdatenbank ein synthetisches Konto an.

```bash
npm ci
npm run lint
npm run build
npm test
npx playwright install chromium
npm run test:browser
```

Setze `TEST_DATABASE_URL` vor den Testbefehlen auf die Verbindungs-URL der Testdatenbank. `npm run build` führt die strikte TypeScript-Prüfung aus. Lokaler Betrieb ohne Compose ist nach dem Build mit `DATABASE_URL` und `npm start` möglich.

## Dokumentation
- [Anforderungen](SPECIFICATION.md)
- [Architektur](ARCHITECTURE.md)
- [Datenmodell](DATA_MODEL.md)
- [Design](DESIGN.md)
- [MCP](MCP.md)
- [Roadmap](ROADMAP.md)
- [Entwicklungsregeln](AGENTS.md)
- [Phase-1-Plan und Spezifikationsprüfung](docs/phase-1.md)

## Entscheidungen
Fachlicher Umfang und Designrichtung wurden gemeinsam abgestimmt. Konkrete Implementierungsdetails in diesen Dateien sind Vorschläge, insbesondere Authentifizierung, Datenbankschema, API-Verträge und Offline-Strategie. Vor Implementierung auf Kompatibilität prüfen. Keine externe KI-API als Voraussetzung.
