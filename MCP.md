# MCP-Schnittstelle (Vorschlag)
Remote MCP über Streamable HTTP, TLS und standardkonforme Authentifizierung. Konkrete Client-Kompatibilität, OAuth-Anforderungen und verfügbare ChatGPT-Funktionen vor Implementierung prüfen. Keine Annahme, dass ChatGPT Bilddateien direkt als MCP-Argument übertragen kann.

## Werkzeuge
| Tool | Zweck | Scope |
|---|---|---|
| search_stories | Suche, Filter, Pagination | read |
| get_story | Metadaten und Fassungsübersicht | read |
| get_version | Text und Quellen | read |
| list_sources | Quellenabgleich | read |
| list_tags | Gruppen und vorhandene Tags | read |
| find_duplicates | Titel-/Textähnlichkeit, nur Vorschläge | read |
| create_inbox_item | Entwurf aus Text/Metadaten | write |
| update_inbox_item | Entwurf ergänzen | write |
| create_source | Quelle anlegen | write |
| create_tag | Tag anlegen | write |
| publish_inbox_item | Neu veröffentlichen oder Fassung zuordnen | publish |
| create_story | Direkte Aufnahme nach Nutzerfreigabe | publish |
| add_version | Fassung ergänzen | publish |
| update_story / update_version | Gezielte Änderung mit Revision | write |
| list_collections | Sammlungen abrufen | read |

JSON-Schemas mit klaren Pflichtfeldern, Grenzen und strukturierten Ergebnissen; IDs statt unklarer Namen. Schreiboperationen mit Idempotenzschlüssel und erwarteter Revision. Kein Löschen oder massenhaftes Überschreiben über MCP in V1. Scope-Prüfung serverseitig, Bibliothek aus Auth-Kontext, keine frei wählbare fremde library_id. Audit ohne Volltexte. Direktveröffentlichung nur bei ausdrücklicher Nutzerentscheidung im Client; Server kann die tatsächliche Nutzerabsicht nicht selbst verifizieren.

## Foto-Workflow
1. Nutzer fotografiert Seiten, lädt sie in Talera oder den KI-Client.
2. KI transkribiert ohne freie Ergänzungen; unleserliche Stellen kennzeichnen. Titel, Zusammenfassung, Herkunft und Tags vorschlagen, Quellen nicht erfinden.
3. Bestehende Tags, Quellen und Märchen abgleichen.
4. Entwurf erstellen oder nach Freigabe veröffentlichen.
5. Originalbilder bei Bedarf separat über authentifizierten Talera-Upload hinzufügen. Direkte Dateiübertragung erst nach bestätigter Client-Unterstützung; keine öffentlichen Upload-URLs.

Import nur für Material, das der Nutzer berechtigt verarbeiten darf. Keine externe KI-Anbindung zwingend erforderlich. MCP-Integrationstests für fehlende Scopes, Mandantentrennung, Konflikte, Idempotenz und ungültige Eingaben.


Phase 3 stellt validierte Katalog- und Sammlungsfilter, stabile Einordnungs-IDs und gemeinsam nutzbare Bibliotheksoperationen bereit. Ein späterer Adapter kann diese Basis für `search_stories`, `list_tags` und `list_collections` verwenden. Details zum Suchvertrag und zu den Migrationen stehen in der [Phase-3-Dokumentation](docs/phase-3.md).

## Importvertrag ab Phase 4

`@talera/domain` exportiert Schemas für unvollständige Entwürfe, Anlage, revisionierte Bearbeitung und Übernahme. Der `InboxService` läuft im autorisierten `withLibrary`-Kontext. Ein zukünftiger Adapter kann `create`, `get`, `list`, `update`, `duplicates` und `publish` nach der jeweiligen Scope-Prüfung verwenden. Die Importherkunft setzt der Adapter aus seinem Aufrufkontext. Die REST-Anlage kennzeichnet Entwürfe als `manual`. Für MCP steht `mcp` bereit.

Der Client erzeugt für eine Anlage eine UUID und verwendet sie bei Wiederholungen desselben validierten Auftrags erneut. Abweichende Inhalte mit derselben Kennung ergeben einen Konflikt. Bearbeitung, Dateiupload, Dateilöschung und Sortierung verwenden die erwartete Revision. Bei erfolgreicher Übernahme kann ein identischer Auftrag anhand des gespeicherten Belegs wiederholt werden. Der Beleg enthält Kennungen und Zeitpunkt, während der ursprüngliche Entwurf aus dem aktiven Bereich verschwindet.

Einordnungen und Quellen können vorhandene IDs verwenden. Vorläufiger Titel, Quellenfreitext und Seitenangaben lassen sich bis zur Übernahme bearbeiten. Ein späterer Uploadadapter kann die gemeinsame Dateivalidierung und Anhangsverwaltung nutzen. Auth-Protokoll, Scopes, Dateiübertragung mit konkreten MCP-Clients und der Freigabedialog im Client sind Aufgaben der späteren Schnittstellenimplementierung.
