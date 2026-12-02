# Designsystem
Nordisch-minimalistisch + atmosphärisch-literarisch. Keine künstlichen Pergamenttexturen, verschnörkelten Rahmen oder Pflichtbilder. Typografie statt Illustration; optionale Titelbilder, Buchcover prominent.

| Token | Light | Dark |
|---|---|---|
| Hintergrund | #F5F3ED | #181E26 |
| Fläche | #FFFFFF | #252F38 |
| Sekundärfläche | #E5E8E0 | #38483F |
| Akzent | #435B4C | #B99B69 |
| Text | #303B40 | #E5D8C1 |
| Bronze dekorativ | #A58960 | #D6B887 |

Farben sind Ausgangswerte; Kontraste nach WCAG AA prüfen und bei Bedarf anpassen. Lora für Titel/Lesen, Inter für UI, lokal hosten. Logo zunächst Wortmarke talera. Keine Statusinformation nur über Farbe.

## Layout
Die Desktop-Shell trennt Seitenleiste und Arbeitsbereich. Die Seitenleiste merkt ihren eingeklappten Zustand im Browser. Auf Smartphones öffnet sich die Navigation als modaler Drawer mit Tastaturfokus und Schließen per Escape. Karten- und Listenansicht sind je Katalog separat gespeichert.

Phase 3 ergänzt den Arbeitsbereich um die Filterspalte. Tablet und Smartphone erhalten dafür ein Panel beziehungsweise einen Drawer. Suche, Filter, Ergebnisanzahl, Sortierung und Sammlungsaktionen werden dann oberhalb der Treffer angeordnet.

## Navigation
Die Hauptnavigation führt zu Bibliothek, Posteingang, Sammlungen, Märchenbüchern und weiteren Quellen. Verwaltung klappt Schlagwörter, Herkunft, Kulturkreise und Archiv auf. Einstellungen und Abmelden stehen im festen Fußbereich.

## Detailseiten
Märchenkopf mit Metadaten, Fassungswahl, Quelle, Tags, Lesen/Bearbeiten. Editor mit Autosave und Originalscan-Panel. Buchdetail mit Cover und verknüpften Märchen. Posteingang mit Seitenreihenfolge und Prüfzustand. Leseansicht ohne Navigation, einstellbare Typografie und Sepia-Thema.

## Interaktion
Tastaturbedienung, sichtbarer Fokus, semantische Labels, reduzierte Bewegung, Touch-Ziele mindestens 44px als Ziel. Leere Zustände mit nächster Aktion; Lade-/Fehlerzustände; destruktive Aktionen bestätigen. Keine dekorativen Pflichtbilder.

## Umsetzung in Phase 2.1

- Die lokal gehosteten Schriften Inter und Lora sowie die Palette aus Waldgrün, warmen Neutraltönen und Bronze tragen beide Farbschemata. Waldgrün markiert aktive Navigation und Auswahl. Bronze akzentuiert Fokus, Favoriten und Hauptaktionen. Neutrale Rahmen gliedern Karten und Formulare. Lucide liefert die Funktionssymbole.
- Märchenkarten zeigen Status, Herkunft, Favorit, Fassungszahl und bekannte Dauer. Buchkarten stellen Hochformatcover und typografische Platzhalter gleichwertig ins Raster. In der Liste erscheinen Cover verkleinert neben den bibliografischen Angaben.
- Die Aufnahme gruppiert Grundinformationen, Einordnung, Fassung mit Vorlage und Märchentext. Eine Abschnittsnavigation springt zwischen den Bereichen. Einzelne Einträge für Alternativtitel und Kulturkreise bleiben bis zum Speichern im Formular. Speichern und Abbrechen sind am unteren Rand erreichbar.
- Die Märchendetailansicht führt mit Lesen, Bearbeiten und Favorit. Fassungswechsel, Quellenzuordnung und Originalseiten sind getrennte Bereiche. Archivieren, Wiederherstellen und bestätigtes Löschen liegen im Aktionsmenü.
- Der Tiptap-Editor verwendet Lora, zeigt Formatierungen unmittelbar und meldet Wortzahl, geschätzte Erzähldauer und den Autosave-Zustand bestehender Fassungen. Das Originalseiten-Panel bleibt bei breiten Layouts während der Bearbeitung erreichbar. Die Vorschau öffnet in einem Dialog. Die Reihenfolge lässt sich mit beschrifteten Pfeiltasten verändern.
- Der Lesemodus bietet eigene Schrift-, Abstands-, Breiten- und Farbregler samt Sepia. Bei schmalen Ansichten stehen Formularfelder, Editor und Originalseiten untereinander.

Die [technische Dokumentation und Abnahmebilder](docs/phase-2.1.md) ergänzen dieses Designsystem.


## Umsetzung in Phase 3

Der Märchenkatalog zeigt ab 75 rem eine einklappbare Filterspalte zwischen Hauptnavigation und Ergebnissen. Darunter öffnet „Filter“ einen modalen Dialog mit Escape-Bedienung und Fokusrückgabe. Ausklappbare Filtergruppen, Suchfelder in langen Optionenlisten und einzeln entfernbare Chips halten die Trefferansicht kompakt. Die Karten und Listen verwenden die Schriften, Farbwerte und Grundgestaltung aus Phase 2.1.

In Phase 3 lagen Favoriten, die drei Statusansichten und „Meine Sammlungen“ direkt in der Navigation. Sammlungen bleiben über eine durchsuchbare Übersichtsseite erreichbar. Schlagwörter, Herkunft und Kulturkreise haben eigene Verwaltungsansichten. Die Aufnahme und Fassungsbearbeitung bieten vorhandene Einträge als durchsuchbare Vorschläge an. Geografische Hierarchiepfade und Hinweise auf ungeprüfte Altangaben sind sichtbar. [Abnahmebilder](docs/phase-3.md)

## Umsetzung in Phase 3.1

Der Katalog bündelt Suche, Sortierung und Ansicht über den Ergebnissen. Auf Smartphones stehen Seitenüberschrift und Aufnahme nebeneinander. Karten stellen den Titel in Lora in den Mittelpunkt. Herkunft und Kulturkreise stehen bei der Einordnung, thematische Schlagwörter bei den weiteren Angaben. Der Kartenlink deckt die ganze Karte ab. Favoritenschalter, Verweise auf weitere Fassungen und die Aktionen der Sammlungskarten bleiben eigenständig fokussierbar.

Herkunftsverwaltung und Filter nutzen denselben ausklappbaren Baum. Die Suche zeigt die passenden Zweige mit ihrem Kontext. Schlagwörter stehen unter aufklappbaren Gruppennamen mit Anzahl. Anlage und Bearbeitung öffnen sich als native Dialoge. Im mobilen Filterdialog bleiben Kopf und Fuß sichtbar, während der Inhalt scrollt. Die Schaltfläche im Fuß zeigt die aktuelle Trefferzahl und schließt den Dialog. Filter wirken sofort und bleiben beim erneuten Öffnen ausgewählt.

Platzhalter nutzen den vorhandenen Text-Token für sekundäre Informationen mit voller Deckkraft. Die Abnahme umfasst Tastaturfokus, Touch und beide Farbschemata. [Abnahmebilder und Prüfumfang](docs/phase-3.1.md)


## Umsetzung in Phase 3.2

Wortmarke und Schalter bilden den festen Kopf der Seitenleiste. Der mittlere Bereich scrollt bei Bedarf mit einer schmalen, an das Farbschema angepassten Browser-Scrollbar. Desktop-Einträge sind 38 px hoch. Der mobile Drawer und Geräte mit grobem Zeiger erhalten mindestens 44 px hohe Menüziele. Die eingeklappte Desktop-Navigation bietet dieselben Ziele als beschriftete Symbole.

Verwaltung startet geschlossen, merkt sich die manuelle Auswahl im Browser und öffnet sich beim Wechsel auf eine Verwaltungsseite. Die aktive Unterseite bleibt im Menü sichtbar hervorgehoben, solange es geöffnet ist.

Schnellfilter stehen direkt unter dem Bibliothekstitel. Sie zeigen jeden ausgewählten Status und Favoriten als gedrückte Schaltfläche. Die Leiste lässt sich auf schmalen Ansichten horizontal wischen und bringt bei Bedarf die neu aktivierte oder fokussierte Schaltfläche ins Sichtfeld. Die bestehende Filterleiste und der mobile Dialog steuern dieselben Kriterien. [Abnahmebilder und Prüfumfang](docs/phase-3.2.md)

## Umsetzung in Phase 4

Ein Lucide-Posteingangssymbol ergänzt die kompakte Navigation. Eine kleine Zählmarke erscheint nur bei aktiven Entwürfen und ist auch in der Symbolansicht verfügbar. Die Liste fasst Titel, Textstatus, Anhänge und Quelle zusammen. Einträge verwenden dieselben Formularelemente, Schriften und Farben wie die Bibliothek. Auf breiten Bildschirmen bleiben die Originalseiten neben dem Editor erreichbar. Bei schmaleren Größen führt eine Schaltfläche direkt zum Anhangsbereich.

Seiten lassen sich per beschrifteten Pfeiltasten ordnen und in einem Vorschau-Dialog öffnen. PDFs erscheinen als Download in derselben Reihenfolge. Die Dateiauswahl erlaubt mehrere Dateien. Bei Touch-Eingabe erscheint zusätzlich ein Kamerafeld. Der native Übernahmedialog enthält mögliche Treffer mit Links auf die Fassungen sowie die beiden Übernahmewege. [Abnahmebilder und Prüfumfang](docs/phase-4.md)

## Umsetzung in Phase 5

Der Bereich **Integrationen** steht innerhalb der vorhandenen Einstellungen. Er zeigt Status, den kopierbaren Endpunkt, Client-Freigaben und ihre letzte Werkzeugnutzung. Ein nativer Dialog bestätigt den Widerruf. Die Autorisierungsansicht nutzt Talera-Schriften, Oberflächenfarben und Tastaturfokus. Eigene Checkboxen geben angeforderte Rechte einzeln frei. Leserechte sind vorausgewählt, Schreibrechte erfordern eine Auswahl. [Abnahmebilder](docs/phase-5.md#abnahmebilder)

## Umsetzung in Phase 5.1

Die Schlagwortverwaltung behält die einklappbaren Gruppen. Suche, Gruppen- und Nutzungsfilter sowie Sortierung stehen oberhalb der Liste. Verknüpfungen und mögliche Überschneidungen lassen sich bei Bedarf aufklappen. Trefferarten sind beschriftet. Der bestehende Dialog für Anlage und Bearbeitung zeigt mögliche Alternativen und verwaltet Synonyme. Die Zusammenführung zeigt Ziel, Quellen und Auswirkungen vor der separaten Bestätigung. [Abnahmebilder](docs/phase-5.1.md)
