# Datenmodell (Vorschlag)

UUIDs, UTC timestamps, library_id auf allen fachlichen Tabellen. Mandantenübergreifende Verknüpfungen durch zusammengesetzte Fremdschlüssel verhindern.

| Entität | Wesentliche Felder |
|---|---|
| users | id, login, password_hash |
| libraries / memberships | id, name / user_id, library_id, role |
| stories | id, library_id, title, summary, status, favorite, preferred_version_id, archived_at, revision |
| story_aliases | story_id, title |
| versions | id, story_id, title, editor_json, plain_text, language, translator, adapter, word_count, personal_duration_seconds, revision |
| sources | id, type, title, author, editor, collector, publisher, isbn, year, url, accessed_at, issue, cover_attachment_id |
| version_sources | version_id, source_id, pages, citation_detail |
| attachments | id, storage_key, mime, size, sha256, original_name |
| version_attachments | version_id, attachment_id, position |
| inbox_items | library_id, user_id, id, origin, draft, request_hash, receipt, revision, created_at, updated_at |
| tag_groups | id, name, hierarchical, position |
| tags | id, group_id nullable, parent_id nullable, name, normalized_name |
| story_tags / version_tags | story_id or version_id, tag_id |
| origins | id, parent_id, name, kind, optional country_code |
| cultures | id, name |
| story_origins / version_origins | story_id or version_id, origin_id |
| story_cultures / version_cultures | story_id or version_id, culture_id |
| collections | id, name, type manual/dynamic, filter_json, sort_json |
| collection_stories | collection_id, story_id, position |
| preferences | user_id, library_id, reading_speed, theme, view settings |
| audit_events | actor, action, entity_id, timestamp, minimal metadata |

## Invarianten
- Veröffentlichte Märchen haben Titel und mindestens eine Fassung; Text kann fehlen, wenn schriftliche Vorlage vorliegt. Quellenstatus unbekannt explizit darstellen, keine erfundenen Buchdaten.
- Bevorzugte Fassung gehört zum selben Märchen. Beim Entfernen Ersatz wählen oder Veröffentlichung verhindern.
- Tag-Namen normalisiert eindeutig je Gruppe/Bibliothek; Zusammenführung transaktional und ohne doppelte Zuordnungen.
- Hierarchien zyklenfrei; Eltern innerhalb derselben Bibliothek/Gruppe. Geografische Vorfahren über rekursive CTE auflösen. Unklare Kongo-Angabe nicht automatisch einem Staat zuordnen.
- Fassungs-Tags ergänzen Märchen-Tags; Suche zeigt passende Fassung. Herkunft der Fassung kann allgemeine Herkunft präzisieren oder abweichen; Filter berücksichtigt beide.
- Dynamische Sammlungen speichern versioniertes Filterformat, keine materialisierte Mitgliedschaft. Manuelle Sammlungen erlauben Reihenfolge.
- Veröffentlichung eines Entwurfs atomar, Anhänge bleiben erhalten; Wiederholung mit Idempotenzschlüssel erzeugt keine Duplikate.
- Dauer aus bevorzugter Fassung: persönliche Dauer sonst Wortanzahl / konfigurierbare Rate. Unbekannt bleibt null. Keine erfundene persönliche Dauer.


## Implementierung in Phase 2

`002-library.sql` ergänzt das Fundament additiv um `stories`, `versions`, `sources`, `version_sources`, `attachments` und `library_reading_preferences`. Alternativtitel und Kulturkreise liegen vorerst in Textarrays. Herkunft ist Freitext auf Märchen- und Fassungsebene. Die spätere hierarchische Organisation kann diese Angaben als Ausgangsdaten übernehmen.

Ein zunächst aufgeschobener Fremdschlüssel verbindet das Märchen mit seiner bevorzugten Fassung über Bibliothek, Märchen und Fassung. Dadurch kann die erste Fassung gemeinsam mit dem Märchen angelegt werden. Die letzte Fassung lässt sich nur gemeinsam mit ihrem Märchen löschen. Zitate können eine explizit unbekannte Quelle verwenden. Ohne Zitat gilt die Quelle als unbekannt. Zitate speichern Seitenangaben und optionale Details.

Ein Anhang gehört genau einer Fassung oder als Cover genau einem Buch. Original, sichere Vorschau und SHA-256 leben im selben Datensatz. Fremdschlüssel entfernen Anhänge gemeinsam mit ihrem Eigentümer. Verknüpfte Quellen bleiben bei Löschversuchen erhalten. Fassungen speichern die bearbeitbare Textsyntax, abgeleiteten Klartext und Wortzahl. Die Dauer bleibt bei fehlendem Text unbekannt.


## Implementierung in Phase 3

`004-organization.sql` ergänzt `taxonomy`, `story_terms`, `version_terms`, `collections` und `collection_stories`. `taxonomy` speichert Schlagwortgruppen, Schlagwörter, geografische Orte und Kulturkreise mit getrenntem Typ. Schlagwörter können optional einer Gruppe angehören. Geografische Orte können beliebig tiefe Hierarchien bilden. Zusammengesetzte Fremdschlüssel binden Eltern, Zuordnungen und Sammlungseinträge an dieselbe Bibliothek. Der Schreibdienst verhindert geografische Zyklen unter der bestehenden Bibliothekssperre.

Namen sind pro Bibliothek, Typ und Elternknoten nach kanonischer Unicode-Normalisierung, Groß-/Kleinschreibung und Leerraum eindeutig. Sieben Standardgruppen erhalten feste semantische Schlüssel. Der Schlüssel `theme` ermöglicht die UND-Verknüpfung unabhängig vom sichtbaren Namen. Eine Zusammenführung ersetzt Referenzen auf Märchen-, Fassungs- und Sammlungsebene atomar.

Die Migration behält die bisherigen Spalten mit Originalangaben. Sie verknüpft Kulturkreise und übernimmt geografische Angaben von Märchen und Fassungen jeweils als ungeprüfte Wurzeleinträge. Vorhandene Texte, Revisionen, Daten, Quellen und Originaldateien bleiben erhalten. Neue Zuordnungen verwenden IDs und können auf Märchen- und Fassungsebene gesetzt werden.

Bei manuellen Sammlungen bestimmt die Zuordnungstabelle die Mitgliedschaft. Bei dynamischen Sammlungen enthält `collections.filter` die versionierten Kriterien und die Sortierung. Das Löschen einer Sammlung entfernt ihre Zuordnungen. Die Definition der Dauer verwendet den Messwert oder die Schätzung aus der bevorzugten Fassung. Sind beide unbekannt, ist die Dauer `NULL`.

## Implementierung in Phase 4

`005-inbox.sql` ergänzt `inbox_items`, `attachments.inbox_id` und `versions.summary`. Die Migration erweitert die Typ- und Eigentümerconstraints für Anhänge. Jede Datei gehört genau einem Posteingangseintrag, einer Fassung oder einem Buchcover. PDFs gehören zu einem Posteingangseintrag oder einer Fassung und tragen einen leeren Vorschauwert. Die Originalgröße bleibt per Constraint an die gespeicherten Bytes gebunden.

Entwürfe speichern validierte strukturierte Felder in `draft`. Vorhandene Einordnungen und Quellen werden als IDs referenziert. Eine vorläufige Quellenangabe kann daneben als Freitext stehen. Gelöschte Stammdaten bleiben bis zur bewussten Korrektur als fehlende Auswahl erkennbar. Bei Übernahme müssen referenzierte Quellen und Einordnungen in derselben Bibliothek existieren.

Die Übernahme ändert pro Anhang nur den Eigentümerverweis. Dateikennung, Prüfsumme, Inhalt und `page_position` bleiben erhalten. Der Entwurf wird nach erfolgreicher Übernahme geleert und durch einen Beleg mit Ziel-IDs, Zeitpunkt und Hash der Übernahmeanfrage ersetzt. Beim Löschen eines aktiven Entwurfs entfallen Entwurfsdaten und Anhänge. Die Importkennung und der ursprüngliche Anfragehash bleiben für Wiederholungen erhalten.

## Implementierung in Phase 5

`006-mcp.sql` ergänzt `mcp_clients`, `mcp_grants` und `mcp_spent_refresh` additiv. Registrierte Clients speichern die exakte Rückleitungsadresse und optional einen Geheimnishash. Grants binden Talera-Konto, Client, Ressource und Scopes. Authorization Code, Access- und Refresh-Token werden ausschließlich gehasht gespeichert. Hashes bereits verwendeter Refresh-Tokens erkennen Wiederverwendung und werden kaskadierend mit der Verbindung entfernt. Das bestehende Posteingangsschema kennzeichnet MCP-Entwürfe mit `origin=mcp`. Übernahmen nutzen die unveränderten Phase-4-Belege.

## Schlagwörter und Synonyme in Phase 5.1

`007-tag-management.sql` ergänzt Taxonomie-Zeitstempel sowie `tag_synonyms(library_id, term_id, kind, name, key)`. Ein zusammengesetzter Fremdschlüssel bindet jede Zeile an ein Schlagwort derselben Bibliothek. Der normalisierte Schlüssel ist je Schlagwort eindeutig. Der Bibliotheksdienst überprüft die Eindeutigkeit bevorzugter Namen und Synonyme zusätzlich pro Gruppe, einschließlich „Ohne Gruppe“. Zuordnungen in `story_terms` und `version_terms` behalten die ID des bevorzugten Schlagworts.

Historische Erstellungs- und Änderungsdaten bleiben zunächst unbekannt. Die Sortierung stellt unbekannte Zeitpunkte ans Ende. Neu angelegte und geänderte Einträge erhalten den wirklichen Zeitpunkt. „Märchenart“ wird als Standardgruppe für bestehende und neue Bibliotheken ergänzt. Besteht bereits eine gleichnamige Gruppe, bleibt sie verwendbar und behält ihre ID, Zuordnungen und Eigenschaften. Die Migration legt keine Schlagwörter an.

`storyCount` zählt direkte Märchenzuordnungen, `versionCount` direkte Fassungszuordnungen. `usageCount` zählt eindeutige Märchen mit direkter oder indirekter Zuordnung über mindestens eine Fassung, einschließlich archivierter Märchen. Die Schwellen für unbenutzt, einmal und mehrfach beziehen sich auf `usageCount`.

Die Merge-Vorschau enthält Sammlungen mit Quell- oder Ziel-IDs sowie Sammlungen mit möglicherweise betroffenen freien Suchtexten. Bei der Ausführung werden Quell-IDs in `collections.filter.criteria.tags` ersetzt und dedupliziert. Freie Suchtexte bleiben wörtlich erhalten. Ein Gruppenwechsel kann die kombinierte Filterlogik ändern. Der Datenbankdump enthält Synonyme und Zuordnungen.
