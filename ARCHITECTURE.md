# Architektur (Implementierungsvorschlag)

Monorepo mit TypeScript: `apps/web` React/Vite, `apps/api` Fastify, `packages/domain` gemeinsame Typen/Validierung, `packages/mcp` offizielles MCP SDK, `packages/ui` optional. PostgreSQL, Tiptap, Docker Compose, Traefik. Versionen bei Projektstart prüfen und locken.

## Schnittstellen
REST `/api/v1` für stories, versions, sources, tags, tag-groups, origins, cultures, collections, inbox, attachments, offline-manifests. Listen mit Pagination, Filter-JSON und stabiler Sortierung; Schema-Validierung, konsistente Fehlercodes, Transaktionen. Optimistische Versionsprüfung bei Änderungen (409 bei Konflikt). MCP nutzt dieselben Domain-Services, niemals direkten DB-Zugriff unter Umgehung der Berechtigungen.

## Sicherheit
Einzelbenutzerkonto, keine öffentliche Registrierung. Passwort mit Argon2id, sichere HttpOnly/SameSite-Cookies, CSRF-Schutz bei Cookie-Schreibzugriffen, Rate Limits, TLS über Traefik. MCP separat authentifizieren. Alle Datenzugriffe nach library_id einschränken, auch Anhänge und Suche. Keine Secrets im Repository. Keine externen Tracker. HTML/Editor-Inhalte sanitizen; keine unkontrollierten URL-Imports. Uploads nach Größe und tatsächlichem Typ validieren, zufällige Dateinamen, keine Ausführung, private Auslieferung. PDF/Bild-Vorschau sicher implementieren.

## Speicherung und Suche
PostgreSQL-Migrationen, Fremdschlüssel, eindeutige Constraints. Volltextindex für deutsche Texte plus sprachneutrale Suche und Titel-/Tag-Teilstrings; Suchindex bei Änderungen aktualisieren. Dateien in persistentem Volume außerhalb öffentlicher Webroot, Metadaten und SHA-256 in DB. Dateilöschung erst nach erfolgreicher DB-Transaktion bzw. Garbage Collection.

## Offline
Service Worker für App-Shell, IndexedDB für explizit heruntergeladene Lesedaten je Bibliothek. Manifest mit IDs, Revisionen, Größe; Aktualisierung online, manuelles Entfernen. Keine Schreibwarteschlange. Beim Logout lokale private Daten löschen; bei fehlendem Netzwerk Offline-Lesemodus nur für zuvor autorisiertes Gerät. Lokale Daten sind nicht gegen Zugriff auf entsperrtes Gerät geschützt. Anhänge optional herunterladen.

## Betrieb
Compose-Dienste web/api/db, MCP als API-Route oder eigener Dienst mit gemeinsamen Services. DB nicht öffentlich exponieren. Healthchecks, restart policy, persistente Volumes. `.env.example` ohne Geheimnisse. Konsistente Sicherung von DB und Dateien, dokumentierter Restore und Test. Strukturierte Logs ohne Märchentexte oder Tokens. CI: lint, typecheck, unit, integration, browser tests, build.
