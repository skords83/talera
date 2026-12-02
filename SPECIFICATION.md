# Funktionale Spezifikation

## Bibliothek
- Märchen anlegen, bearbeiten, archivieren, wiederherstellen und nach Bestätigung löschen. Titel erforderlich bei Veröffentlichung; im Posteingang optional.
- Haupttitel, Alternativtitel, Kurzbeschreibung, Herkunft, Kulturkreis, Favorit und Status: Gesammelt (Standard), Vorgemerkt, Im Repertoire. Status unabhängig von Tags und Posteingang.
- Ein Märchen hat mehrere Fassungen. Jede besitzt eigenen Titel (optional), formatierten Text, Quellenverweise, Seitenangaben, Übersetzer/Bearbeiter, Anhänge und optionale abweichende Herkunft/Tags. Eine bevorzugte Fassung wird standardmäßig geöffnet. Nutzer entscheidet über Zusammengehörigkeit; stark abweichende Fassungen können eigenständige Märchen sein.
- Wortanzahl je Fassung automatisch berechnen. Geschätzte Dauer aus konfigurierbarer Wörter-pro-Minute-Rate; Persönliche Messwerte haben Vorrang, auch bei Fassungen mit einer Bildvorlage. Ohne Messwert und Text ist die Dauer unbekannt. Filter verwendet bevorzugte Fassung.

## Quellen
Eigenständige Buchbibliothek auch ohne übernommene Märchen. Buchdetail mit Cover, Titel, Autor, Herausgeber, Sammler, Verlag, ISBN, Jahr und verknüpften Märchen. Weitere Typen: Internet (URL, Abrufdatum), Zeitschrift (Ausgabe/Jahrgang), sonstige schriftliche Vorlage, unbekannte Quelle. Mehrere Quellen je Fassung möglich. Unbekannte Quelle später ersetzen, ohne Text oder Anhänge zu verlieren. Keine erfundenen Quellen.

## Posteingang
Schnellaufnahme von Fotos, Scans, PDFs oder Text. Mehrere Originalseiten bleiben in veränderbarer Reihenfolge. Entwürfe dürfen unvollständig und unbenannt sein und sind nur für das jeweilige Konto sichtbar. Entwürfe können manuell und über einen autorisierten MCP-Client erfasst werden. Die Prüfung zeigt mögliche Übereinstimmungen anhand von Titeln, normalisiertem Text und Quellen. Der Benutzer entscheidet über eine zusätzliche Fassung oder ein neues Märchen. Für ein neues Märchen ist ein Titel erforderlich. „Gesammelt“ ist vorausgewählt. Unbekannte Quellen sind zulässig. Die Übernahme ist atomar und wiederholbar. Direkte Aufnahme bleibt verfügbar. Der Posteingang ist vom Repertoirestatus getrennt.

## Organisation
Tag-Gruppen: Themen, Motive, Figuren, Atmosphäre, Zielgruppe, Anlass, Jahreszeit, Märchenart; eigene Gruppen und ungruppierte Tags möglich. Tags zentral erstellen, umbenennen, zusammenführen und löschen. Herkunft hierarchisch (Kontinent, Region, Land, ggf. weitere Ebene); Auswahl eines Elternknotens umfasst Nachfahren. Kulturkreis separat, Mehrfachzuordnung möglich. Weitere hierarchische Gruppen technisch ermöglichen. Keine Pflicht zur vollständigen geografischen Einordnung.

Schlagwörter helfen, Märchen später gezielt wiederzufinden. Passende vorhandene Begriffe und ihre Synonyme haben Vorrang. Neue Begriffe sollen zusätzlichen Recherchewert bieten. Die Schlagwortvergabe hat keine fachliche Mindest- oder Höchstzahl. [Katalogisierungsrichtlinien](docs/katalogisierung.md)

Synonyme führen zur bevorzugten Bezeichnung und besitzen keine eigenen Zuordnungen. Konflikte zwischen Bezeichnungen und Synonymen werden innerhalb einer Gruppe abgefangen. Sprachlich ähnliche Namen sind Hinweise. Die Verwaltung zeigt Nutzungszahlen, zugeordnete Märchen und Fassungen, Filter und Sortierung. Die Zusammenführung prüft vor der Bestätigung Auswirkungen auf Zuordnungen, Synonyme und gespeicherte Filter. Gruppenwechsel und gruppenübergreifende Zusammenführungen sind bewusste Entscheidungen.

## Suche und Sammlungen
Suche über Titel, Alternativtitel, Kurzbeschreibung, alle Fassungen, Schlagwörter, Herkunft, Kulturkreise und Quellen einschließlich Buchtitel; Treffer aus nicht bevorzugter Fassung kenntlich machen. Filter nach Status, Herkunft, Kulturkreis, Tags, Quelle, Dauer, Favorit, Sammlungen und unbekannter Quelle. Innerhalb einer Gruppe ODER, zwischen Gruppen UND; thematische Tags optional UND. Aktive Filter sichtbar und einzeln entfernbar. Sortierung Titel, Herkunft, Anlage-/Änderungsdatum, Dauer; unbekannte Werte zuletzt. Manuelle Sammlungen mit mehreren Märchen ohne Duplikate, dynamische Sammlungen als gespeicherte Filter, automatisch aktualisiert. Karten- und Listenansicht.

## Lesen und Bearbeiten
Formatierter Editor (Absätze, Überschriften, fett, kursiv), Autosave mit sichtbarem Zustand, Originalseiten parallel zugänglich. Lesemodus mit Schriftgröße, Zeilenabstand, Breite, hell/dunkel/sepia und Vollbild soweit unterstützt. Offline ausgewählte Märchen, Sammlungen oder Repertoire herunterladen und lesen; keine Offline-Bearbeitung. Status und Downloadgröße anzeigen.

## KI/MCP
Transkription durch verbundenen KI-Client, Titel, Zusammenfassung, Tag- und Herkunftsvorschläge, Dauer, Duplikatabgleich. Bestehende Tags/Quellen bevorzugen. Unsicherheiten sichtbar lassen. Entwurf oder direkte Aufnahme nach Nutzerentscheidung. Kein eingebauter OCR-Dienst erforderlich.

## Nicht in V1
Persönliche Erzählfassungen, Erarbeitungsnotizen, Szenen, innere Bilder, Feedback, Erzählhistorie, Veranstaltungsplanung, vollständige Offline-Synchronisation, gemeinschaftliche Bibliotheken. Architektur auf getrennte Benutzerbibliotheken vorbereiten; zunächst Einzelbenutzerbetrieb.

## Abnahme
Ein unbekannter Scan lässt sich als Entwurf speichern, transkribieren, veröffentlichen und später einer Buchquelle zuordnen. Zwei Fassungen bleiben unter einem Märchen auffindbar. Afrika-Filter findet Kongo-Zuordnungen. Tag-Zusammenführung erhält Zuordnungen. Dynamische Sammlung aktualisiert sich bei Statuswechsel. Heruntergeladenes Märchen ist ohne Netzwerk lesbar. MCP darf ohne Schreibberechtigung nichts ändern.
