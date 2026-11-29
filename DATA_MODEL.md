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
| inbox_items | id, title nullable, draft_json, revision, created_at |
| inbox_attachments | inbox_id, attachment_id, position |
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
