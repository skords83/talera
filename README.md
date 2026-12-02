# Talera
Die persönliche Märchenbibliothek — Sammeln · Bewahren · Wiederentdecken.

Talera ist eine selbstgehostete, responsive PWA für schriftlich vorliegende Märchen, unabhängig davon, ob sie bereits erarbeitet wurden. Auch mündlich kennengelernte Märchen können anhand einer schriftlichen Vorlage aufgenommen werden; deren bibliografische Herkunft darf unbekannt sein.

Die geschützte Bibliothek verwaltet Märchen mit mehreren Fassungen, eigenständige Bücher und weitere Quellen. Jede Fassung kann formatierte Texte, Seitenangaben und Originalbilder enthalten. Die bevorzugte Fassung öffnet sich im Märchendetail. Der Lesemodus bietet einstellbare Typografie und ein Sepia-Farbschema.

Die Bibliothek bietet Schnellfilter für Status und Favoriten, eine serverseitige Suche über alle Fassungen, Filter, geografische Herkunftshierarchien, Kulturkreise und verwaltete Schlagwörter. Persönliche Sammlungen lassen sich manuell zusammenstellen oder über gespeicherte Filter automatisch befüllen.

Im Posteingang lassen sich Textfragmente, Fotos, Scans und PDFs als unvollständige Entwürfe sammeln. Nach der Prüfung können sie als neues Märchen oder zusätzliche Fassung übernommen werden.

Externe KI-Assistenten können bei aktivierter MCP-Schnittstelle mit freigegebenen Rechten suchen, Entwürfe aufnehmen und sie nach ausdrücklicher Anweisung übernehmen. [Talera mit ChatGPT verbinden](docs/chatgpt.md)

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

Öffne anschließend [Talera auf localhost](http://localhost:8080). Bei einem anderen Host-Port muss `APP_ORIGIN` exakt die im Browser verwendete Origin enthalten. Compose bindet standardmäßig an Loopback. Für externen Betrieb wird `APP_ORIGIN` auf die öffentliche HTTPS-Origin gesetzt und TLS vor der Anwendung terminiert. Für GHCR, Dockhand und Traefik siehe die [Deployment-Anleitung](docs/deployment.md).

Das benannte Compose-Volume enthält Konten, Sitzungen, Bibliotheksdaten, Originaldateien, Bildvorschauen und Posteingangsdaten. `docker compose down` behält das Volume. Änderungen der Datenbankpasswörter in `.env` wirken beim erstmaligen Initialisieren. Für ein bestehendes Volume ist eine koordinierte Passwortrotation in PostgreSQL erforderlich.

## Entwicklung und Tests

Nutze Node 24 und eine separate PostgreSQL-17-Testdatenbank mit dem Suffix `_test`. Die API-Tests erzeugen temporäre Schemas. Die Browser-Tests legen synthetische Daten in der Testdatenbank an.

```bash
npm ci
npm run lint
npm run build
npm test
# Nur die MCP-Tests bei Änderungen an der Integration
npm run test:mcp
npx playwright install chromium
npm run test:browser
```

Setze `TEST_DATABASE_URL` vor den Testbefehlen auf die Verbindungs-URL der Testdatenbank. `npm run build` führt die strikte TypeScript-Prüfung aus. Lokaler Betrieb ohne Compose ist nach dem Build mit `DATABASE_URL` und `npm start` möglich.

`npm run test:persistence` startet ein isoliertes Compose-Projekt mit eigenem Volume auf Loopback. Der Test prüft die Container-Neuerstellung und stellt einen Dump in einer zweiten Datenbank im Testcontainer wieder her. Für Podman mit eingerichtetem Compose-Provider verwende `TALERA_CONTAINER_ENGINE=podman npm run test:persistence`.

## Anhänge und Sicherung

Scans, Fotos und Buchcover sind als JPEG, PNG oder WebP bis 8 MiB und 24 Millionen Pixel pro Bild möglich. Im Posteingang sind zusätzlich PDF-Dateien bis 8 MiB möglich. PDFs bleiben nach der Übernahme als Originaldownload verfügbar. Die Anwendung speichert je Bibliothek bis zu 512 MiB Originale und Vorschauen und je Fassung oder Posteingangseintrag höchstens 50 Anhänge. Der Download liefert das unveränderte Original. Aufnahme und Löschung der Datei sind Teil der Datenbanktransaktion.

Ein PostgreSQL-Dump der Datenbank enthält auch die Originale. Für eine Sicherung mit den lokalen Compose-Diensten kann der Betreiber `docker compose exec -T db pg_dump -U postgres -Fc talera > talera.dump` nutzen. Der Dump enthält private Bibliotheksdaten und Konten. Unter kontrollierten Bedingungen lässt er sich mit `pg_restore --exit-on-error` in eine vorbereitete, leere Datenbank mit passender Rolle wiederherstellen. Vor produktiver Nutzung bleibt der vollständige Betriebs- und Restore-Nachweis gemäß der Release-Phase erforderlich.

## Dokumentation
- [Anforderungen](SPECIFICATION.md)
- [Architektur](ARCHITECTURE.md)
- [Datenmodell](DATA_MODEL.md)
- [Design](DESIGN.md)
- [MCP](MCP.md)
- [Roadmap](ROADMAP.md)
- [Entwicklungsregeln](AGENTS.md)
- [Deployment mit GHCR, Dockhand und Traefik](docs/deployment.md)
- [Phase-1-Plan und Spezifikationsprüfung](docs/phase-1.md)
- [Phase-2-Plan und technische Entscheidungen](docs/phase-2.md)
- [Phase 2.1 und Abnahmebilder](docs/phase-2.1.md)
- [Phase 3 und Abnahmebilder](docs/phase-3.md)
- [Phase 3.1 und responsive Abnahme](docs/phase-3.1.md)
- [Phase 3.2 und Abnahmebilder](docs/phase-3.2.md)
- [Phase 4 und Abnahmebilder](docs/phase-4.md)
- [Phase 5 und Abnahmebilder](docs/phase-5.md)
- [Phase 5.1 und Abnahmebilder](docs/phase-5.1.md)
- [Katalogisierungsrichtlinien](docs/katalogisierung.md)

## Entscheidungen
Fachlicher Umfang und Designrichtung wurden gemeinsam abgestimmt. Konkrete Implementierungsdetails in diesen Dateien sind Vorschläge, insbesondere Authentifizierung, Datenbankschema, API-Verträge und Offline-Strategie. Vor Implementierung auf Kompatibilität prüfen. Keine externe KI-API als Voraussetzung.
