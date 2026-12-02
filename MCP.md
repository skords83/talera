# Talera per MCP

Talera stellt bei aktivierter Integration einen Remote-Server unter `APP_ORIGIN/mcp` bereit. Der offizielle TypeScript-Server `@modelcontextprotocol/server` 2.4.0 implementiert Streamable HTTP mit `server/discover` für MCP **2026-07-28** und dem stateless `initialize`-Fallback für **2025-11-25**. Der Server sitzt im vorhandenen Fastify-Prozess. Katalog, Einordnungen, Quellen, Revisionen, Anhänge und Import laufen durch dieselben Bibliotheksdienste wie die Weboberfläche. Talera hat keine Abhängigkeit von einem KI-Dienst. [Transporte](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports) · [Werkzeuge und Ergebnisse](https://modelcontextprotocol.io/specification/2026-07-28/server/tools) · [TypeScript-SDK](https://github.com/modelcontextprotocol/typescript-sdk)

Der Endpunkt unterstützt POST-Austausch über Streamable HTTP. Dauerhafte SSE-Kanäle, alter separater HTTP+SSE-Transport, stdio, Ressourcenabonnements, Tasks, Sampling und Elicitation gehören nicht zum Talera-Profil. Der offizielle SDK-Testclient prüft die moderne und die 2025er-Variante. Angaben über die tatsächlich von ChatGPT ausgehandelte Version erfordert der manuelle Test nach Bereitstellung.

## Autorisierung

- Öffentlich sind OAuth-Discovery, DCR für zugelassene Rückleitungsadressen und die Protokoll- und Tool-Erkennung ohne Bibliotheksdaten. Fachliche Aufrufe brauchen Bearer-Token und die zum Werkzeug gehörende Freigabe. Die moderne Variante fordert fehlende Rechte über HTTP 401/403 an. Die 2025er-Variante gibt für ChatGPTs gemischte Erkennung die OAuth-Challenge zusätzlich im Tool-Fehlerformat `mcp/www_authenticate` aus. Ein ungültiges oder abgelaufenes Bearer-Token ergibt versionsunabhängig HTTP 401.
- `/.well-known/oauth-protected-resource/mcp` und die Wurzelvariante veröffentlichen die Ressource und ihren Authorization Server. `/.well-known/oauth-authorization-server` beschreibt `/oauth/register`, `/oauth/authorize` und `/oauth/token`. Authorization Code benötigt PKCE S256 und exakt `resource=APP_ORIGIN/mcp`. Der Callback gibt `iss` und einen mitgesendeten `state` zurück. Talera prüft die exakte registrierte Rückleitungsadresse. Der OAuth-Client registriert sich per DCR und verwendet `none`, `client_secret_basic` oder `client_secret_post`. CIMD und OpenID Connect werden nicht angeboten.
- Die Talera-Sitzung identifiziert das Konto für den Browserdialog. Der Benutzer kann angefragte Scopes abwählen. Schreibrechte sind initial abgewählt. Der Browserdialog zeigt Clientname, Rückleitungs-Host und Scopes. Der Clientname ist eine Selbstangabe. Für die spätere Tool-Nutzung verlangt Talera ein OAuth-Token und prüft die Bibliotheksmitgliedschaft erneut.
- Einmalcodes gelten zwei Minuten, Access-Tokens zehn Minuten. Refresh-Tokens rotieren unter einer festen Verbindungsdauer von 30 Tagen. Ein wiederbenutztes, bereits rotiertes Refresh-Token widerruft die Verbindung. Bei neuer Autorisierung desselben Clients ersetzt der erfolgreiche Code-Austausch die vorherige Freigabe. Zeitgleiche Refresh-Anfragen müssen deshalb clientseitig serialisiert werden. Der Benutzer widerruft unter **Einstellungen → Integrationen**. Der Widerruf erfasst Tokens und ausstehende Codes der Verbindung. Ein bereits laufender, autorisierter Datenbankvorgang kann abschließen.
- Codes, Tokens und Clientgeheimnisse werden als SHA-256-Hashes zufällig erzeugter Geheimnisse gespeichert. Die Datenbank speichert Konto, Client, Ressourcenbindung, Scopes und Zeiten. Es gibt keinen API-Schlüssel. [MCP-Autorisierung](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization) · [OpenAI OAuth und Tool-Metadaten](https://developers.openai.com/plugins/build/auth)

## Werkzeugreferenz

Die Liste unter `tools/list` enthält die vollständigen JSON-Schemas. `offset` beginnt bei 0. Listen liefern bis zu 20 Einträge und `nextOffset`; `null` bedeutet Listenende. IDs sind UUIDs. Alle Aufrufe binden den Bibliothekskontext an das autorisierte Konto.

| Werkzeug | Scope | Eingabe und Ergebnis |
| --- | --- | --- |
| `search_tales` | `library:read` | Optional `offset`, `archived`, `collectionId`, `filter`. Filter unterstützen `q`, `titleQuery`, `textQuery`, `statuses`, `favorite`, `origins` mit Nachfahren, `cultures`, `tags`, `themesAll`, `sources`, `unknownSource`, `collections`, `minDuration`, `maxDuration`, `unknownDuration`, `sort`, `descending`. Liefert kompakte Treffer, Gesamtzahl und Links. |
| `get_tale` | `library:read` | `storyId`. Metadaten, Revision, Fassungsübersicht und bevorzugte Fassung. |
| `get_version` | `library:read` | `storyId`, `versionId`. Voller Klartext, unveränderte Editorstruktur oder Altformat, Quellen-IDs, Seiten, Zusammenfassung, Wortzahl, errechnete und persönliche Dauer, Anhangsanzahl. `attachments:read` schaltet Anhangsmetadaten und bearer-geschützte URLs frei. |
| `search_sources` | `library:read` | Optional `q`, `type`, `offset`. Bibliografische Treffer mit stabilen IDs. |
| `get_source` | `library:read` | `sourceId`, optional `offset`. Bibliografischer Eintrag mit paginierten Fassungsverweisen und Zitierseiten. |
| `list_taxonomy` | `library:read` | Optional `q`, `kind`, `parentId` oder `groupIds`, `compact` und `offset`. Schlagwörter liefern bevorzugten Namen, Gruppe, Verwendung und bei Suche `match` und `matchedName`. |
| `analyze_tags` | `library:read` | Optional `groupIds`, `offset`. Liefert Gesamtzahl, Gruppensummen, Nutzungszahlen, Synonyme und sprachliche Überschneidungen je Seite. |
| `preview_tag_merge` | `library:read` | `sources` mit bis zu zehn Schlagwort-IDs, `into` und optional `keepNames`. Liefert bevorzugtes Ziel, Auswirkungen, Konflikte und Link zur Verwaltung. Die Bestätigung erfolgt in Talera. |
| `list_collections` | `library:read` | Optional `offset`. Manuelle und dynamische Sammlungen, bei dynamischen Sammlungen mit Filter. |
| `list_inbox` | `inbox:read` | Optional `offset`. Aktive Entwürfe des Kontos mit Links. |
| `get_inbox_entry` | `inbox:read` | `inboxId`. Voller Entwurf mit Revision und Anhangsanzahl; Details zu Originalen mit `attachments:read`. |
| `check_duplicates` | `library:read` | `draft` nach dem Posteingangsschema. Findet Hinweise anhand von Titel, Titeln der Fassungen, normalisiertem Text und Quellenabgleich. |
| `create_inbox_entry` | `inbox:write` | `id` als Idempotenzkennung, optional `draft`. Liefert Revision oder Übernahmebeleg, Link, fehlende Kernangaben und eine leere `transferredAttachments`-Liste. |
| `update_inbox_entry` | `inbox:write` | `inboxId`, `revision`, `patch` mit gezielten Feldern. |
| `promote_inbox_entry` | `inbox:promote` | `inboxId`, `confirmed: true`, `target` mit `revision` und `mode: story` mit optionalem `status` oder `mode: version` mit `storyId`. Die vorhandene Phase-4-Transaktion liefert einen bei identischer Wiederholung stabilen Beleg. |
| `update_tale_metadata` | `library:write` | `storyId`, `revision`, `patch` mit Titel, Zusammenfassung, Status, Favorit oder Einordnung. |
| `update_version` | `library:write` | `storyId`, `versionId`, `revision`, `patch` mit Fassungsfeldern. Persönliche Zeitmessungen sind vom Patch ausgeschlossen. |
| `create_catalog_record` | `library:write` | `record` mit `type: source` und Quellenfeldern oder `type: term` und `kind: tag/origin/culture`, Name und `parentId` bzw. `null`. Zuerst nach wiederverwendbaren Einträgen suchen. Schlagwortstatus und Optionen siehe unten. |
| `attach_originals` | `attachments:write` | Optional bei konfigurierten Datei-Origins. `inboxId`, `revision`, `files` mit bis zu vier dokumentierten ChatGPT-Dateireferenzen. Liefert tatsächlich gespeicherte Originale und die neue Revision. |

Ein Entwurf akzeptiert `title`, `summary`, `content`, `origin`, `originIds`, `cultureIds`, `tagIds`, `sources`, `sourceNote` und `pages`. `content` akzeptiert Klartext oder das validierte Talera-Editorformat. `sources` sind Zitate aus `sourceId`, `pages` und optionalem `detail`. Bei der Übernahme als neues Märchen ist ein Titel erforderlich. Die Übernahme bestätigt der Nutzer ausdrücklich im Client; `confirmed` prüft das Protokollargument. Der Server kann die Absicht aus einem Chatverlauf nicht unabhängig verifizieren. Es gibt keine Lösch-, Zusammenführungs-, Benutzerverwaltungs- oder Bulk-Tools.

Erfolgreiche Tool-Antworten liefern `structuredContent` mit `ok` und `data`, dazu dieselben Daten als JSON-Textblock für Clients mit einfachem Textkanal. Fachfehler verwenden `isError` und einen maschinenlesbaren `code` samt Meldung. Beispiele sind `INVALID_INPUT`, `NOT_FOUND`, `REVISION_CONFLICT`, `IMPORT_KEY_CONFLICT`, `ALREADY_PUBLISHED`, `UNSUPPORTED_FILE_REFERENCE`, `FILE_DOWNLOAD_FAILED` und `TEMPORARY_ERROR`. Duplikatvorschläge sind Ergebnisse der separaten Prüfung. Tool-Annotations markieren Lese-, Schreib- und potenziell überschreibende Aufrufe. Text und Dateien aus der Bibliothek sind Quellenmaterial mit fremden Inhalten.

## Originaldateien

1. **Talera-Weboberfläche.** Ein KI-Client kann zur Transkription unterstützte Bilder oder PDFs auswerten. `create_inbox_entry` überträgt den strukturierten Entwurf und liefert einen direkten Link. Öffne diesen Link in Talera und ergänze die Originalseiten über den bestehenden Mehrfachupload. Bei einer reinen Transkription gibt das Werkzeug null übertragene Dateien zurück.
2. **Authentifizierter HTTP-Upload für eigene Clients.** `POST /mcp/inbox/{id}/attachments` akzeptiert pro Aufruf ein `application/octet-stream` mit Bearer-Token für `attachments:write`, Header `X-File-Name` mit URL-kodiertem Originalnamen und `X-Inbox-Revision`. Sende Dateien in Seitenreihenfolge und nutze jeweils die zurückgegebene Revision. Derselbe SHA-256-Inhalt im Entwurf wird wiederverwendet. `GET /mcp/attachments/{id}` liefert Originalbytes mit `attachments:read`; der Download prüft Bibliothek und bei Entwürfen zusätzlich das Konto.
3. **Optionale ChatGPT-Erweiterung.** OpenAI dokumentiert `_meta["openai/fileParams"]` für vom Host tatsächlich bereitgestellte Referenzen aus `download_url`, `file_id`, optional `mime_type` und `file_name`. Ein Foto im Gespräch oder eine Modellbeschreibung allein genügt für den Originaltransfer nicht. Das Werkzeug erscheint nur mit `MCP_FILE_ORIGINS`. Der Betreiber muss den konkret verwendeten Download-Origin als exakte HTTPS-Origin freigeben. Die öffentliche Doku garantiert keine allgemein gültige Download-Origin für jede ChatGPT-Oberfläche. Verfügbarkeit und positiver Transfer über ChatGPT bleiben Gegenstand der manuellen Abnahme. [OpenAI-Dateiparameter](https://developers.openai.com/plugins/reference#define-file-inputs)

Der referenzbasierte Download verlangt HTTPS mit geprüftem Zertifikat, verwendet nur eine geprüfte öffentliche IPv4-Adresse, bindet diese an die Verbindung und folgt keinen Weiterleitungen. Er sendet keine Benutzer-Tokens an Downloadserver. Downloads laufen mit einer gemeinsamen 12-Sekunden-Frist und begrenzter Parallelität. Alle Dateien eines Tool-Aufrufs werden validiert und gemeinsam committed. Talera akzeptiert JPEG, PNG, WebP und PDF am Posteingang, maximal 8 MiB je Datei und 50 Anhänge je Entwurf oder Fassung. Bilder sind auf 24 Millionen Pixel begrenzt. MIME und Dateiformat werden serverseitig geprüft. SHA-256, Reihenfolge und Originalbytes bleiben über die Übernahme erhalten. Temporäre Downloads leben ausschließlich im Speicher und werden bei Fehler oder Fristablauf verworfen. Ein kompatibler Client braucht für private Downloads Bearer-Unterstützung; der normale Talera-Entwurfslink funktioniert mit Browser-Anmeldung.

## Betrieb und Aufbewahrung

Der MCP-Adapter begrenzt Tool-Requests auf 3 MB, Tool-Ergebnisdaten auf 2,5 MB, und belastende SQL-Anweisungen auf zehn Sekunden. Fastify limitiert Requests je Client-IP über dieselbe überprüfte Traefik-Weiterleitung wie der Login. MCP ruft keine Datenbank aus Tool-Definitionen auf; die fachliche SQL-Logik liegt in den gemeinsamen Diensten. Tokenverwaltung und Aktivitätsmetadaten liegen im OAuth-Adapter.

Technische Ereignisse enthalten bekannte Toolnamen, Konto-/Client-ID, Ergebniscode und bei Änderungen die Zielkennung, falls ermittelt. Letzte Nutzung erfasst fachliche Werkzeugversuche mit passendem Scope; reine Protokollerkennung und Binär-Downloads zählen dabei nicht. Technische Logs sollen über den Container- oder Log-Dienst rotiert werden. Ablaufbereinigung entfernt alte Codes und Freigaben stündlich, einschließlich der abhängigen Rotationshistorie. DCR-Registrierungen akzeptieren genau eine freigegebene Rückleitungsadresse und bleiben für erneute Autorisierung erhalten. Phase-4-Übernahmebelege und Importkennungen bleiben dauerhaft in PostgreSQL. Datenbank-Backups enthalten Autorisierungsmetadaten und Hashes, Entwürfe und Originale. [Betriebsanleitung](docs/deployment.md#mcp-aktivieren)

[ChatGPT einrichten und abnehmen](docs/chatgpt.md) · [Lokale Phase-5-Abnahme](docs/phase-5.md)

## Schlagwortsuche und Katalogisierung

1. Märcheninhalt analysieren.
2. Zentrale Themen, Motive, Figuren und Atmosphäre bestimmen.
3. Relevante Gruppen mit `list_taxonomy` abrufen. Für den Bestand `kind: "tag"`, `groupIds` und optional `compact: true` verwenden. `nextOffset` bis zum Ende verfolgen.
4. Passende vorhandene Namen und Synonyme bevorzugt wiederverwenden. Bei Synonymtreffern die ID der bevorzugten Bezeichnung verwenden.
5. Ähnliche Schreibweisen, Teiltreffer und Wortvarianten fachlich prüfen. Verwandte Begriffe können unterschiedliche Suchabsichten ausdrücken.
6. Neue Schlagwörter bei zusätzlichem Recherchewert anlegen.
7. Zielgruppe, Anlass und Jahreszeit differenziert bewerten. Märchenart bei einer belastbaren Einordnung erfassen.
8. Die IDs den passenden Märchen- oder Fassungsfeldern zuweisen.
9. Wiederverwendete und neu angelegte Begriffe im Ergebnis ausweisen.

Die Trefferarten sind `exact`, `normalized`, `synonym`, `variant`, `partial` und `similar`. Akzeptierte deutsche Umschriften sind Suchvarianten. Trigramme und Wortstämme vergleichen Schreibweisen und Wortformen. Die fachliche Beurteilung anhand des Märchens und des angezeigten Bestands bleibt Aufgabe des Assistenten. [Katalogisierungsrichtlinien](docs/katalogisierung.md)

`create_catalog_record` gibt für Schlagwörter `status: "reused"` mit vorhandener ID bei einem eindeutigen Treffer innerhalb der Gruppe zurück. `status: "review"` enthält mögliche Alternativen mit IDs. Nach bewusster Prüfung lässt `record.allowSimilar: true` eine eigenständige Anlage zu und meldet `status: "created"`. Die Eindeutigkeitsprüfung gilt auch bei gleichzeitigen Anfragen. Synonymänderungen und Zusammenführungen werden in der browserbasierten Verwaltung bestätigt. Bestehende OAuth-Freigaben werden durch diese Werkzeuge nicht um neue Scopes erweitert.
