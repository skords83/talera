# Phase 1 · Fundament

Die acht Projektdokumente entsprechen dem Stand von `origin/main`. Die Roadmap steuert die Reihenfolge der Umsetzung.

## Implementierungsplan

1. npm-Workspaces mit Node 24 LTS, TypeScript 5.9.3 (strict), Fastify 5.12.8, React 19.3.1, Vite 7.3.8 und PostgreSQL 17 einrichten. Exakte npm-Versionen werden im Lockfile festgehalten.
2. Eine transaktionale Initialmigration für Konten, Bibliotheken, Mitgliedschaften und Sitzungen einführen. Ein transaktionaler PostgreSQL-Advisory-Lock serialisiert Migratoren. Prüfsummen erkennen Änderungen an angewandten Migrationen.
3. Das Einzelkonto per lokalem Betreiberbefehl initialisieren. Argon2id und serverseitige Sitzungen mit zufälligem Token, gehashtem DB-Wert und Ablauf verwenden. Cookie-Schreibzugriffe prüfen die konfigurierte Origin. Die API ermittelt die Bibliothek aus dem authentifizierten Benutzer und prüft Mitgliedschaften im Domain-Service. Später kann MCP einen eigenen Auth-Kontext erzeugen und denselben Service aufrufen.
4. Einen deutschen Anmeldedialog und eine minimale Bibliotheksansicht mit Light/Dark-Tokens und lokal gehosteten Schriften bauen. API und statisches Web-Bundle laufen als ein Compose-Dienst mit gemeinsamer Origin. PostgreSQL ist im Compose-Netz privat, das Datenvolume persistent.
5. CI für Lint, Typprüfung, Build sowie PostgreSQL- und Browser-Integrationstests einrichten. Neustart, An- und Abmeldung und Bibliotheksgrenzen prüfen.

Referenzen · [Fastify Server](https://fastify.dev/docs/latest/Reference/Server/) · [Vite](https://vite.dev/guide/) · [PostgreSQL-Constraints](https://www.postgresql.org/docs/17/ddl-constraints.html) · [Argon2](https://github.com/ranisalt/node-argon2) · [Compose-Startreihenfolge](https://docs.docker.com/compose/how-tos/startup-order/)

## Befunde aus der Spezifikation

| Phase | Befund und Klärungsbedarf |
| --- | --- |
| 1 | Einzelbetrieb und Mandantentrennung sind vereinbar. Das Betreiberwerkzeug legt genau ein Anfangskonto an. Das Schema erlaubt getrennte Mitgliedschaften und Tests verwenden zwei synthetische Bibliotheken. Die Web-API ordnet den Benutzer seiner eigenen Bibliothek zu. |
| 1 | Separate Web- und API-Container sind ein Architekturvorschlag. Ein gemeinsamer Dienst vermeidet CORS und vereinfacht Cookie-Schutz. Entwicklungsbetrieb bindet an Loopback. Externer Betrieb setzt eine HTTPS-Origin und einen TLS-Reverse-Proxy voraus. HTTP für sichere Cookies ist nur an Loopback zulässig. |
| 2 | Die bevorzugte Fassung erzeugt eine zyklische Tabellenreferenz. Bibliothek und Märchen müssen gemeinsam im Fremdschlüssel geprüft werden. Veröffentlichung und Wahl der Fassung gehören in dieselbe Transaktion. Die Spezifikation verlangt unbekannte Dauer bei fehlendem Text. Vor der Umsetzung ist zu klären, ob eine vorhandene persönliche Dauer in diesem Fall Vorrang hat. |
| 2 | Unbekannte Herkunft oder Quelle ist von einer fehlenden schriftlichen Vorlage zu unterscheiden. Klären, ob eine Fassung ohne Text und ohne Anhang eine explizite Bestätigung der schriftlichen Vorlage braucht. Quellentypen, private Dateiauslieferung, Typprüfung und sichere PDF-Vorschau benötigen konkrete Regeln. |
| 3 | Für ungruppierte Tags benötigt die Eindeutigkeit eine Regel für NULL. Zyklenprüfung muss konkurrierende Änderungen abdecken. Kombinationsregeln für fassungsbezogene Filter und Normalisierung für Suche und Tags brauchen gemeinsame Testfälle. |
| 4 | Die API muss getrennte MCP-Scopes und eine eigene OAuth-Vertrauensgrenze durchsetzen. Client-Freigabe ist serverseitig nicht beweisbar. Dateiübertragung und die Bedeutung von `write` gegenüber `publish` bei Änderungen veröffentlichter Inhalte vor der Implementierung klären. |
| 5 | Remote-Sitzungsablauf oder Widerruf lässt sich offline nicht synchron prüfen. Offline-Freigabe, Widerruf bei Wiederverbindung, gemeinsam genutzte Geräte und Löschung bei Abmeldung brauchen explizite Regeln. |
| 6 | Konsistente Sicherung von DB und Dateivolume samt Restore-Test sind Release-Kriterien. Vor Freigabe müssen TLS-Konfiguration und Betriebsgrenzen für Rate Limits geklärt sein. |

Der Anmelderatenbegrenzer läuft im Speicher einer API-Instanz und nutzt die direkte IP. Hinter einem Reverse-Proxy teilen Clients dieses Budget. Eine Weiterleitungsheader-Vertrauensregel braucht die konkrete Proxy-Topologie. Sitzungen laufen nach zwölf Stunden ab. Der Bootstrapping-Befehl liest das Passwort über stdin. Betreiberzugriff auf die Datenbank und das lokale Passwort-Handling sind Voraussetzungen.

## Lokaler Nachweis

- `npm run lint` und `npm run build` einschließlich strikter Typprüfung waren erfolgreich. Vite meldet zwei Annotationen in Zod, die Rollup beim Bündeln entfernt. `npm audit --audit-level=low` meldete keine bekannten Schwachstellen.
- `npm test` bestand sechs Integrationstests mit PostgreSQL 17. `npm run test:browser` bestand drei Chromium-Tests für Anmeldung, Mobilbreite, Tastaturfokus und Kontrast.
- `podman-compose up -d --build` startete den Stack mit Node 24 im App-Container. Konto, Bibliotheks-ID und authentifizierte Sitzung blieben nach `down` und erneuter Container-Erstellung erhalten. Die Datenbankrolle der Anwendung hat keine Superuser-Rechte. Verwendet wurden Podman Compose und lokales Chromium. GitHub Actions und Docker Engine wurden in dieser Umgebung nicht ausgeführt.

Die Vertrauensregel für den produktiven Ein-Proxy-Betrieb ist in der [Deployment-Anleitung](deployment.md) beschrieben.
