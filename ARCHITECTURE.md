# Architektur (Implementierungsvorschlag)

Das TypeScript-Monorepo enthält React und Vite in `apps/web`, Fastify und das offizielle MCP-SDK in `apps/api` sowie gemeinsame Typen und Validierung in `packages/domain`. Die Anwendung nutzt PostgreSQL, Tiptap, Docker Compose und Traefik. Abhängigkeiten sind im Lockfile festgelegt.

## Schnittstellen
REST `/api/v1` für stories, versions, sources, tags, tag-groups, origins, cultures, collections, inbox, attachments, offline-manifests. Listen mit Pagination, Filter-JSON und stabiler Sortierung; Schema-Validierung, konsistente Fehlercodes, Transaktionen. Optimistische Versionsprüfung bei Änderungen (409 bei Konflikt). MCP nutzt dieselben Domain-Services, niemals direkten DB-Zugriff unter Umgehung der Berechtigungen.

## Sicherheit
Einzelbenutzerkonto, keine öffentliche Registrierung. Passwort mit Argon2id, sichere HttpOnly/SameSite-Cookies, CSRF-Schutz bei Cookie-Schreibzugriffen, Rate Limits, TLS über Traefik. MCP separat authentifizieren. Alle Datenzugriffe nach library_id einschränken, auch Anhänge und Suche. Keine Secrets im Repository. Keine externen Tracker. HTML/Editor-Inhalte sanitizen; keine unkontrollierten URL-Imports. Uploads nach Größe und tatsächlichem Typ validieren, zufällige Dateinamen, keine Ausführung, private Auslieferung. PDF/Bild-Vorschau sicher implementieren.

## Speicherung und Suche
PostgreSQL-Migrationen, Fremdschlüssel, eindeutige Constraints. Volltextindex für deutsche Texte plus sprachneutrale Suche und Titel-/Tag-Teilstrings; Suchindex bei Änderungen aktualisieren. In Phase 2 speichert PostgreSQL Originalbilder, Vorschau und SHA-256 außerhalb des Webroots in derselben Transaktion wie die Anhangszuordnung. Die Löschung des Eigentümers entfernt die zugehörigen Bilder per Fremdschlüssel. Autorisierte Vorschauen sind neu codierte WebP-Bilder. Originale werden als Downloads ausgeliefert. Ein PostgreSQL-Dump sichert den vollständigen Bibliotheksstand.

## Offline
Service Worker für App-Shell, IndexedDB für explizit heruntergeladene Lesedaten je Bibliothek. Manifest mit IDs, Revisionen, Größe; Aktualisierung online, manuelles Entfernen. Keine Schreibwarteschlange. Beim Logout lokale private Daten löschen; bei fehlendem Netzwerk Offline-Lesemodus nur für zuvor autorisiertes Gerät. Lokale Daten sind nicht gegen Zugriff auf entsperrtes Gerät geschützt. Anhänge optional herunterladen.

## Betrieb
Compose-Dienste web/api/db, MCP als API-Route oder eigener Dienst mit gemeinsamen Services. DB nicht öffentlich exponieren. Healthchecks, restart policy, persistente Volumes. `.env.example` ohne Geheimnisse. Konsistente Sicherung von DB und Dateien, dokumentierter Restore und Test. Strukturierte Logs ohne Märchentexte oder Tokens. CI: lint, typecheck, unit, integration, browser tests, build.


## Bibliotheksdienste in Phase 2

Die REST-Routen lösen die Sitzung auf und übergeben den Actor an den Bibliotheksdienst. Der Dienst prüft die Mitgliedschaft innerhalb seiner Transaktion. Leseoperationen verwenden einen konsistenten Datenbanksnapshot. Änderungen werden pro Bibliothek serialisiert. Revisionen prüfen, ob die Nutzeroberfläche zwischenzeitlich veränderte Daten überschreiben würde. Zusammengesetzte Fremdschlüssel sichern die Zuordnung zu Bibliothek und Eigentümer.

Märchen- und Quellenlisten liefern bis zu 50 Einträge je Seite mit stabiler Sortierung nach Titel und ID. Fassungen haben eigene Ressourcen unterhalb des Märchens. Quellen können unabhängig davon existieren und werden über fassungsbezogene Zitate verknüpft. Ein Wechsel der Quelle schreibt die Zitate und berührt Originaldateien nicht.


## Katalog und Organisation in Phase 3

`POST /api/v1/catalog/search` nimmt die gemeinsame, validierte Filterstruktur entgegen und liefert Ergebniszahl sowie eine Seite mit bis zu 50 Märchen. Mehrere Suchwörter können auf unterschiedlichen Feldern oder Fassungen desselben Märchens gefunden werden. Die PostgreSQL-Indizes kombinieren deutsche Volltextsuche und normalisierte Trigramm-Suche. Suchtexte für Märchen, Fassungen, Quellen und Einordnung entstehen aus den aktuellen Zeilen. Fassungs-, Quellen- und Einordnungszuordnungen werden zur Abfragezeit verknüpft. Rekursive CTEs lösen Herkunftsnachfahren auf. Die Seitensortierung stellt unbekannte Werte ans Ende und verwendet die ID als letzten Schlüssel. [PostgreSQL-Volltextindizes](https://www.postgresql.org/docs/17/textsearch-tables.html) · [PostgreSQL-Trigramme](https://www.postgresql.org/docs/17/pgtrgm.html)

`/api/v1/catalog/options` liefert die beschrifteten Optionen derselben Bibliothek. `/api/v1/taxonomy` und `/api/v1/collections` verwalten Stammdaten und Sammlungen mit Revisionen. Die Dienste laufen innerhalb des bestehenden Sitzungs-, Mitgliedschafts- und Transaktionskontexts. Ein späterer MCP-Adapter kann die gemeinsamen Schemas und Bibliotheksoperationen verwenden. Der bisherige Märchenendpunkt `GET /api/v1/stories` bleibt verfügbar.

## Trefferzahlen in Phase 3.1

`POST /api/v1/catalog/count` verwendet denselben validierten Filter und dieselben Auswahlbedingungen wie die Katalogsuche. Die Zählabfrage materialisiert keine Kartendetails und sortiert keine Ergebnisse. `GET /api/v1/collections/counts` gruppiert manuelle Mitgliedschaften in einer Abfrage und zählt dynamische Sammlungen anhand ihrer gespeicherten Filter in demselben Bibliotheks-Snapshot. Gezählt werden die aktuell im Sammlungskatalog sichtbaren, aktiven Märchen. Der Katalog liefert zusätzlich ein Merkmal, ob die Dauer der bevorzugten Fassung persönlich gemessen wurde.

## Posteingang und Import in Phase 4

`/api/v1/inbox` stellt Anlage und paginierte Liste bereit. Unter der Eintrags-ID liegen Detail, revisionierte Bearbeitung und Löschung, Duplikatprüfung, Anhänge und Übernahme. `/api/v1/inbox/count` liefert die Zahl aktiver Entwürfe für die Navigation. Alle Aufrufe verwenden die bestehende Sitzung, Mitgliedschaftsprüfung und Transaktionsgrenze. Entwurfszugriffe prüfen zusätzlich die Konto-ID. Binärdateien nutzen dieselbe Größenbegrenzung und Vorschauverarbeitung wie der Katalog. PDF-Uploads werden anhand von Header und Querverweisabschluss geprüft und als private Downloads ausgeliefert.

Die Fachlogik liegt im `InboxService` unter `withLibrary`. Die Bibliothekssperre serialisiert Uploads, Revisionen und Übernahme. `publish` nutzt die bestehenden Fassungserzeugungs- und Märchendienste. Anhangswechsel und Übernahmebeleg werden in derselben Transaktion geschrieben. Ein identischer Übernahmeaufruf liefert den gespeicherten Beleg. Ein anderer Zielauftrag für dieselbe Importkennung erhält einen Konflikt.

Die Duplikatprüfung betrachtet Haupttitel, Alternativtitel und Fassungsnamen. Sie vergleicht normalisierte Titel einschließlich Trigramm-Ähnlichkeit, normalisierten Klartext sowie Quellen-IDs und Quellenangaben. Die besten 25 Fassungen erscheinen als Hinweise. Die Abfrage prüft aktive und archivierte Märchen innerhalb der Bibliothek. Eine vorhandene Fassung bleibt bei der Übernahme unverändert. Die neue Fassung kann eigene Einordnung, Quellen und Kurzbeschreibung tragen.

Die Oberfläche nutzt denselben Autosave-Hook und dieselben Editor-, Einordnungs-, Quellen- und Anhangskomponenten wie die direkte Bibliotheksbearbeitung. Der Übernahmedialog führt durch Duplikatprüfung, Zielwahl und Status. Eine Beschreibung des Ablaufs und die lokale Abnahme stehen in der [Phase-4-Dokumentation](docs/phase-4.md).

## Remote-MCP in Phase 5

Fastify mountet den offiziellen TypeScript-MCP-Server optional unter `/mcp`. Beide unterstützten Protokollversionen verwenden dieselbe Werkzeugregistrierung. Der HTTP-Adapter überprüft Host, Origin und die gebundenen OAuth-Bearer-Tokens. Die Werkzeuggrenze prüft Scopes und delegiert an `withLibrary` mit denselben Bibliotheks-, Organisations- und Posteingangsdiensten wie REST. Gezielte Patch-Schemas verwenden gemeinsame Feldvalidierung und erhalten ausgelassene Werte. Die OAuth-Freigabe verwendet die Talera-Browsersitzung für die Benutzeridentifikation. Private Binärdateien verwenden die gemeinsame Anhangsvalidierung. [Protokoll, Scopes und Betrieb](MCP.md)

## Schlagwortverwaltung in Phase 5.1

`OrganizationService` und `TagService` sind gemeinsame Bibliotheksdienste. Der PostgreSQL-Snapshot hält die lesende Vorschau konsistent. Die bestehende Sperre pro Bibliothek serialisiert Anlage, Umbenennung, Gruppenwechsel, Synonymänderung und Zusammenführung. Sie schützt die gruppenbezogene Prüfung über bevorzugte Namen und Synonyme hinweg. Der vorhandene eindeutige Index bleibt die Datenbanksicherung für bevorzugte Namen. Direkte SQL-Schreibzugriffe gehören zum Betreiberbereich und sind von der fachlichen API-Prüfung ausgenommen.

Die Taxonomiesuche verwendet NFC, Kleinschreibung und zusammengefasste Leerzeichen für eindeutige Treffer. PostgreSQL vergleicht außerdem getrennt deutsche Umschriften, lexikalische Varianten mit dem deutschen Volltextwörterbuch, Teilzeichenfolgen und Trigramme ab 0,33 bei mindestens vier Zeichen. Nur die eindeutige Normalform und ausdrücklich angelegte Synonyme sperren eine redundante Anlage in derselben Gruppe. Analyse und Überschneidungsfilter sind für persönliche Bestände ausgelegt. Der Überschneidungsfilter vergleicht bevorzugte Bezeichnungen paarweise. [PostgreSQL-Trigramme](https://www.postgresql.org/docs/17/pgtrgm.html) · [PostgreSQL-Volltextwörterbücher](https://www.postgresql.org/docs/17/textsearch-controls.html)

Die registrierten OAuth-Scopes aus Phase 5 bleiben erhalten. `library:read` erlaubt Analyse und lesende Vorschau. Die Ausführung verwendet die Browsersitzung, die Origin-Prüfung und die bestehende Bibliotheksmitgliedschaft. Eine deterministische Prüfsumme bindet die Bestätigung an Auswahl, Revisionen und sichtbare Auswirkungen. Der Dienst erstellt die Vorschau unter Schreibsperre erneut, bevor er Zuordnungen, Synonyme und gespeicherte ID-Filter in einer Transaktion umstellt. Eine zusätzliche OAuth-Verwaltungsfreigabe wäre erforderlich, falls später eine direkte MCP-Ausführung beschlossen wird.
