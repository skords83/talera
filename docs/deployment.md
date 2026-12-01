# Talera auf dem VPS bereitstellen

Ziel ist `https://talera.skords.de` auf einem Linux-Host mit amd64, Docker Engine, Docker Compose ab 2.23.1 (Inline-Configs), Dockhand und Traefik. Der Produktionsstack enthält Talera und PostgreSQL 17. Traefik erreicht Talera über Port 8080 im gemeinsamen Docker-Netz. PostgreSQL ist nur im internen Netz des Stacks erreichbar. Beide Dienste haben Healthchecks und starten nach einem Neustart des Hosts wieder, sofern sie zuvor liefen. [Docker Compose zu Inline-Configs](https://docs.docker.com/reference/compose-file/configs/)

## Image aus GitHub Actions

Ein Push auf `main` löst CI mit Lint, TypeScript- und Web-Build, PostgreSQL-Integrationstests, Chromium und einem Compose-Persistenztest mit Restore aus. Pull Requests durchlaufen diese Prüfungen ebenfalls. Der Publish-Job läuft nur nach erfolgreicher CI bei einem Push auf `main`. Er baut das Image für `linux/amd64`, startet damit den Produktionsstack in CI und prüft beide Healthchecks. Für die Registry-Anmeldung verwenden der Publish- und der anschließende Latest-Job den kurzlebigen `GITHUB_TOKEN`. Nur diese Jobs erhalten Schreibrechte für Packages.

Das Image erhält `sha-<vollständiger Commit-SHA>`. `latest` wird nur aktualisiert, wenn der veröffentlichte Commit beim Prüfen noch die Spitze von `main` ist. Verwende für einen nachvollziehbaren Rollout in Dockhand den SHA-Tag oder, für eine unveränderliche Referenz, den im Push ausgegebenen Digest. Unter **Actions** den grünen Workflow und unter **Packages** das Image kontrollieren. Bei einem bestehenden GHCR-Paket muss das Repository über dessen Actions-Zugriff Schreibrechte haben. Für ein privates Paket wird in Dockhand eine Registry für `ghcr.io` mit GitHub-Benutzername und klassischem PAT mit `read:packages` eingerichtet. Der Benutzer benötigt Lesezugriff auf das Paket. Bei einem öffentlichen Paket ist der Pull anonym möglich. [GitHub-Dokumentation zur Container Registry](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-container-registry)

## Traefik und DNS

Diese Werte sind Annahmen und vor dem ersten Rollout gegen den VPS zu prüfen.

| Bereich | Erwartete Konfiguration |
| --- | --- |
| DNS | `talera.skords.de` zeigt per A-Record auf den VPS. Einen AAAA-Record nur setzen, wenn Traefik dort auch über IPv6 erreichbar ist. |
| Provider | Der Traefik-Docker-Provider liest Containerlabels auf demselben Docker-Daemon. Die Router- und Service-Namen `talera` sind frei. |
| Docker-Netz | Das externe Netzwerk heißt standardmäßig `traefik`. Traefik ist darin mit einer festen IPv4-Adresse angeschlossen. Die Adresse muss dem direkten TCP-Gegenüber entsprechen, das Talera sieht. Eine dynamische Container-IP oder das Docker-Gateway sind hierfür ungeeignet. |
| TLS | Der HTTPS-Entrypoint heißt standardmäßig `websecure` und der ACME-Resolver `letsencrypt`. Die Labels referenzieren bereits vorhandene Konfiguration. Bei zentral konfigurierten Zertifikaten kann das `tls.certresolver`-Label entfallen. Der bestehende HTTP-Entrypoint leitet auf HTTPS um oder bietet für diese Domain kein Routing an. |
| Proxy-Kette | Traefik ist der öffentliche HTTP-Einstieg. Auf diesem Entrypoint bleibt `forwardedHeaders.insecure` aus. Traefik hängt die eigene Client-Adresse rechts an `X-Forwarded-For` an. Bei einer Traefik-Version mit `forwardedHeaders.notAppendXForwardedFor` bleibt diese Option aus. Vorgeschaltete CDNs oder Load Balancer können die ermittelte Adresse ändern. Für eine solche Topologie muss die Client-IP-Kette vor Freigabe separat geprüft werden. |

Auf dem VPS lassen sich Netzwerk und Adressen kontrollieren. `traefik` im ersten Befehl durch den tatsächlichen Netzwerknamen ersetzen.

```bash
docker compose version
docker network inspect traefik --format '{{range .Containers}}{{println .Name .IPv4Address}}{{end}}'
```

Falls Traefik bisher eine dynamische Adresse nutzt, konfiguriere eine freie feste IPv4-Adresse aus dem Subnetz im bestehenden Traefik-Stack. Beim Ändern der Traefik-Adresse muss der Talera-Stack mit der passenden Einstellung neu erstellt werden. Nur dieser direkte Peer darf den letzten Eintrag in `X-Forwarded-For` für das Login-Limit liefern. Fehlt ein gültiger Eintrag, zählt die direkte Peer-Adresse. Das Limit beträgt acht Anfragen pro Minute und Client-IP und liegt im Speicher der einzelnen Talera-Instanz. [Traefik-Docker-Provider](https://doc.traefik.io/traefik/reference/install-configuration/providers/docker/) · [Traefik-Entrypoints](https://doc.traefik.io/traefik/reference/install-configuration/entrypoints/)

Genau die konfigurierte öffentliche HTTPS-Origin wird für schreibende API-Aufrufe geprüft. Host- und Protokollheader des Proxys beeinflussen weder diese Prüfung noch die Cookie-Attribute. Das Session-Cookie `__Host-talera` ist hostgebunden, `Secure`, `HttpOnly`, `SameSite=Strict` und auf zwölf Stunden begrenzt. PostgreSQL enthält den Token-Hash und den Ablaufzeitpunkt. Die Abmeldung löscht die Sitzung serverseitig. Die Verbindung zwischen Traefik und Talera läuft im Docker-Netz per HTTP.

## Stack in Dockhand einrichten

1. Im richtigen VPS-Environment einen Stack mit festem Projektnamen anlegen, beispielsweise `talera`. Als Quelle im Git-Modus `compose.production.yaml` auswählen oder den Inhalt in den Compose-Editor übernehmen. Der Stack benötigt keine weiteren Dateien aus dem Repository. Automatische Updates und Webhooks für den ersten Rollout ausgeschaltet lassen. [Dockhand-Handbuch](https://dockhand.pro/manual/)
2. Im Stack die folgenden Variablen setzen. Die Produktionsdatei leitet `APP_ORIGIN` aus `TALERA_DOMAIN` ab. Die lokalen Variablen `APP_ORIGIN`, `TALERA_PORT` und `TALERA_BIND` sind für diesen Stack nicht erforderlich.
3. Das gewünschte GHCR-Image abrufen und den Stack in Dockhand deployen. Prüfe anschließend, dass beide Dienste gesund sind.

| Variable | Wert |
| --- | --- |
| `POSTGRES_PASSWORD` | Erforderlich. Eigenes Passwort für die PostgreSQL-Adminrolle. |
| `TALERA_DB_PASSWORD` | Erforderlich. Anderes zufälliges, URL-sicheres Passwort für die App-Rolle. Für beide Passwörter getrennt `openssl rand -hex 32` ausführen. |
| `TRAEFIK_PROXY_IP` | Erforderlich. Feste Traefik-IPv4-Adresse im gemeinsamen Netz, ohne CIDR-Suffix. |
| `TALERA_IMAGE` | Standard `ghcr.io/skords83/talera:latest`. Für den Rollout auf einen SHA-Tag oder Digest setzen. |
| `POSTGRES_IMAGE` | Standard `postgres:17-alpine`. Optional einen freigegebenen Tag derselben Hauptversion oder Digest setzen. |
| `TALERA_DOMAIN` | Standard `talera.skords.de`. Nur der Domainname, ohne Schema, Port oder Pfad. |
| `TRAEFIK_NETWORK` | Standard `traefik`. Tatsächlicher externer Docker-Netzname. |
| `TRAEFIK_HTTPS_ENTRYPOINT` | Standard `websecure`. Tatsächlicher Name des HTTPS-Entrypoints. |
| `TRAEFIK_CERT_RESOLVER` | Standard `letsencrypt`. Name des vorhandenen Traefik-Zertifikatsresolvers. |

Variablen mit Zugangsdaten gehören in die geschützte Dockhand-Stack-Konfiguration. Docker- und Dockhand-Administratoren können auf Container-Umgebungsvariablen zugreifen. Bewahre die Stack-Konfiguration getrennt vom Dump geschützt auf. Die Datenbankpasswörter werden bei der ersten Initialisierung eines leeren Volumes gesetzt. Für eine spätere Rotation sind die PostgreSQL-Rollen und die Stack-Variablen gemeinsam anzupassen. Der App-Start wendet die vorhandenen SQL-Migrationen transaktional unter einem Advisory Lock an.

## Initiales Konto und HTTPS-Abnahme

Führe die Befehle auf dem VPS per SSH mit berechtigtem Docker-Zugriff aus. Verwende für `talera` den tatsächlichen Compose-Projektnamen aus Dockhand. `docker ps --filter label=com.docker.compose.project=talera` zeigt die Container. Für `docker exec` ist keine Kopie der Stack-Secrets nötig.

```bash
(
  set -e
  container=$(docker ps -q --filter label=com.docker.compose.project=talera \
    --filter label=com.docker.compose.service=app)
  test -n "$container"
  read -rsp 'Talera-Passwort: ' talera_password
  printf '\n' >&2
  printf '%s\n' "$talera_password" |
    docker exec -i "$container" node apps/api/dist/owner.js bibliothek
)
```

Der Benutzername `bibliothek` ist ein Beispiel. Verwende ein eigenes Passwort mit mindestens zwölf Zeichen aus dem Passwortmanager. Die verdeckte Eingabe über stdin hält das Passwort aus Prozessargumenten und Shell-History. Der Befehl legt genau ein Konto mit Bibliothek an und beendet sich bei einem bereits vorhandenen Konto mit einem Fehler.

```bash
curl --fail --silent --show-error https://talera.skords.de/api/v1/health
curl --silent --show-error --head http://talera.skords.de/
```

Prüfe danach im Browser Anmeldung, Zugriff auf die Bibliothek, die genannten Cookie-Attribute und Abmeldung. Ein Schreibzugriff ohne passende Origin muss HTTP 403 liefern. Für die Prüfung des Rate-Limits acht Anmeldeanfragen mit passender Origin und leerem JSON an `/api/v1/session` schicken. Nach einer Minute ohne Anmeldeanfragen liefert der folgende Test achtmal HTTP 400 und beim neunten Versuch HTTP 429. Die selbst gesetzten `X-Forwarded-For`-Werte wechseln bei jeder Anfrage. Von einem zweiten unabhängigen Internetanschluss muss das Budget separat sein. Bei einem gemeinsam genutzten öffentlichen NAT teilen Anschlüsse mit derselben öffentlichen Adresse das Budget.

```bash
for i in {1..9}; do
  curl --silent --show-error --output /dev/null --write-out '%{http_code}\n' \
    -H 'Origin: https://talera.skords.de' -H 'Content-Type: application/json' \
    -H "X-Forwarded-For: 203.0.113.$i" --data '{}' \
    https://talera.skords.de/api/v1/session
done
```


## Backup, Restore und Updates

Der PostgreSQL-Dump enthält Bibliothek, Posteingang, Übernahmebelege, Originaldateien, Bildvorschauen, Konten, Sitzungen und Migrationshistorie. Lege regelmäßig sowie vor jedem Update einen Dump an und kopiere ihn verschlüsselt vom VPS weg. Bewahre die geprüfte Image-Referenz und die Stack-Konfiguration für die Wiederherstellung auf. Führe die folgenden Befehle in einem privaten Backup-Verzeichnis außerhalb des Git-Checkouts aus.

```bash
(
  set -e
  umask 077
  db=$(docker ps -q --filter label=com.docker.compose.project=talera \
    --filter label=com.docker.compose.service=db)
  test -n "$db"
  backup=$(mktemp ./talera-XXXXXXXX.dump)
  if docker exec "$db" pg_dump -U postgres -Fc -d talera > "$backup" &&
     docker exec -i "$db" pg_restore --list < "$backup" > /dev/null; then
    sha256sum "$backup" > "$backup.sha256"
    printf '%s\n' "$backup"
  else
    rm -f -- "$backup"
    exit 1
  fi
)
```

Für den Wiederherstellungsnachweis eine neue, isolierte Compose-Instanz mit eigenem Projektnamen und neuem Volume anlegen. Verwende beim Wiederanlauf zuerst das Image des gesicherten Stands. Voraussetzungen für die folgenden Befehle sind eine lokale Kopie der Produktionsdatei und eine geschützte `.env.restore` mit den Stack-Variablen einschließlich neuer Datenbankpasswörter. Für einen anschließenden Browsertest braucht der Restore-Stack eine eigene geschützte Traefik-Route mit eigener Domain und eindeutigen Router- und Service-Namen, beispielsweise durch Anpassen der Labels in der lokalen Kopie.

```bash
(
  set -e
  backup=./talera-XXXXXXXX.dump  # Durch den tatsächlichen Dateinamen ersetzen
  sha256sum -c "$backup.sha256"
  restore=(docker compose --env-file .env.restore -p talera-restore -f compose.production.yaml)
  "${restore[@]}" up -d --wait db
  "${restore[@]}" exec -T db pg_restore -U postgres --exit-on-error --single-transaction \
    -d talera < "$backup"
  "${restore[@]}" exec -T db psql -U postgres -d talera -v ON_ERROR_STOP=1 \
    -c 'SELECT name FROM schema_migrations ORDER BY name' \
    -c 'SELECT count(*) AS stories FROM stories' \
    -c 'SELECT count(*) AS attachments FROM attachments'
)
```

Die Initialisierung erzeugt die Rolle `talera` und eine leere Datenbank in deren Besitz. Der Restore erhält die Objektbesitzer. Er schlägt bei Konflikten fehl und rollt die Transaktion zurück. Für eine weitere Probe ein frisches Zielvolume verwenden. In der geschützten Wiederherstellungsinstanz Anmeldung, Märchentext, Quellenzuordnungen, einen aktiven Posteingangsentwurf und Originaldownloads übernommener Anhänge prüfen. Bei einem Sicherheitsvorfall vor Freigabe alte Sitzungen per `DELETE FROM sessions;` in der wiederhergestellten Datenbank widerrufen und betroffene Zugangsdaten rotieren.

Für ein Update Backup prüfen, `TALERA_IMAGE` auf den freigegebenen Digest setzen, in Dockhand neu bereitstellen und HTTPS-Abnahme wiederholen. Das Datenbank-Volume beim Neuaufsetzen oder Update behalten. Ein App-Rollback mit alter Image-Referenz ist möglich, solange die Migrationshistorie kompatibel ist. Im anderen Fall den zum alten Image gehörenden Dump in einem neuen Volume wiederherstellen. Vor der Umschaltung Schreibzugriffe stoppen und den bisherigen Stand gesichert behalten. [PostgreSQL 17 zu Dump und Restore](https://www.postgresql.org/docs/17/backup-dump.html)

## Prüfnachweis

Lokal waren Lint, TypeScript- und Web-Build, zwölf PostgreSQL-Integrationstests, sechs Chromium-Tests, der Compose-Persistenztest und die Workflow- und Compose-Validierung erfolgreich. Der Produktionsstack lief unter Docker Compose mit Podman als Container-Engine und lokalem Traefik 3.6 mit selbstsigniertem Testzertifikat. Geprüft wurden internes PostgreSQL, HTTPS-Healthcheck, Login mit Secure-Cookie, Origin-Schutz, serverseitiger Logout und getrennte Rate-Limit-Budgets bei manipulierten Forwarding-Headern. Ein synthetischer Dump ließ sich in ein neues Produktionsvolume mit eigenen Datenbankpasswörtern einspielen und als App-Rolle lesen.

## Prüfung auf dem Zielsystem

Offen bis zur autorisierten Bereitstellung sind der GitHub-Workflow samt GHCR-Schreib- und Pull-Rechten, die tatsächlich installierte Dockhand-/Compose-Version, Traefik-Provider und Netzwerkadresse, DNS, das öffentliche TLS-Zertifikat, die HTTPS-Abnahme von zwei externen Clients und ein Restore mit einem auf dem VPS erzeugten Backup.

## MCP aktivieren

MCP wird mit `MCP_ENABLED=true` für den bestehenden App-Container eingeschaltet. Setze `TALERA_DOMAIN` auf die öffentliche HTTPS-Domain und behalte das Datenbank-Volume. Migration `006-mcp.sql` läuft beim App-Start. Die Konfiguration verwendet dieselbe Datenbank und denselben Node-Prozess. Extra Rückleitungsadressen setzt der Betreiber bei Bedarf kommagetrennt und exakt in `MCP_REDIRECT_URIS`. Lass `MCP_FILE_ORIGINS` leer, solange die erwartete Originaldatei-Origin beim Zielclient nicht bestimmt und geprüft ist.

Der vorhandene Traefik-HTTPS-Router muss `/mcp`, die privaten Anhangsrouten darunter, `/.well-known/oauth-authorization-server`, beide Protected-Resource-Varianten und `/oauth/*` auf dieselbe App weiterleiten. Er muss den Original-`Host`, HTTP-Methoden, OAuth-`Authorization`, `WWW-Authenticate` und MCP-Protokollheader erhalten. Die vorhandene App-Origin-Prüfung und das Vertrauen zum fest konfigurierten Proxy bleiben aktiv. Leg keine externe formularbasierte Anmeldeseite oder ForwardAuth-Middleware vor MCP, Discovery oder OAuth. Proxy-Timeouts müssen den Austausch inklusive Datei-Download erlauben. Vermeide Access-Logs mit Querystrings, OAuth-Codes, Token-Headern oder Bodydaten und konfiguriere Rotation für die App-Logs, etwa eine größenbasierte Begrenzung auf drei Dateien zu jeweils 10 MiB. Der vorhandene Healthcheck bleibt unter `/api/v1/health`.

Prüfe vor Freigabe die zu `APP_ORIGIN` passende Ressourcen-Metadaten, anschließend Einrichtung, Einwilligung, Token-Austausch und Widerruf mit der [ChatGPT-Abnahme](chatgpt.md). Beim Restore in eine andere Origin passen alte Token absichtlich nicht zum Ressourcenbezeichner. Ein Restore auf derselben Origin kann seit dem Sicherungszeitpunkt widerrufene Grants wiederherstellen. Falls diese nicht verlässlich rekonstruiert werden können, lösche in der isolierten wiederhergestellten Instanz `mcp_grants` vor der Freigabe. Nutzer verbinden die Clients anschließend erneut. Die Rotationshistorie hängt per Fremdschlüssel am Grant. [MCP-Architektur und Dateigrenzen](../MCP.md)
