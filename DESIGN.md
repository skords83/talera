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
Desktop: Navigation, einklappbare Filterleiste, Ergebnisbereich. Zustand merken. Tablet: Filter als Panel; Smartphone: Navigation und Filter als Drawer, keine horizontale Überbreite. Karten/Listen umschaltbar. Suchfeld, aktive Filter, Ergebnisanzahl, Sortierung und Sammlung speichern oberhalb der Treffer. Karten zeigen Titel, Herkunft/Kulturkreis, Status, Dauer, ausgewählte Tags, Favorit, Fassungszahl.

## Navigation
Posteingang, Alle Märchen, Favoriten, Gesammelt, Vorgemerkt, Im Repertoire, persönliche Sammlungen, Märchenbücher, weitere Quellen, Herkunft/Kulturkreise, Schlagwörter, Einstellungen.

## Detailseiten
Märchenkopf mit Metadaten, Fassungswahl, Quelle, Tags, Lesen/Bearbeiten. Editor mit Autosave und Originalscan-Panel. Buchdetail mit Cover und verknüpften Märchen. Posteingang mit Seitenreihenfolge und Prüfzustand. Leseansicht ohne Navigation, einstellbare Typografie und Sepia-Thema.

## Interaktion
Tastaturbedienung, sichtbarer Fokus, semantische Labels, reduzierte Bewegung, Touch-Ziele mindestens 44px als Ziel. Leere Zustände mit nächster Aktion; Lade-/Fehlerzustände; destruktive Aktionen bestätigen. Keine dekorativen Pflichtbilder.

## Umsetzung in Phase 2

Eine kompakte Kopfnavigation gibt den Märchen, Büchern und weiteren Quellen eigene Ansichten. Karten nutzen Typografie und optionale Buchcover. Die Listenansicht und das Farbschema werden im Browser gespeichert. Bei schmalem Bildschirm stehen Editor und Originalbilder untereinander. Die Leseansicht erhält ihre eigenen Typografie- und Farbregler und blendet die Bibliotheksnavigation aus. Filter und deren Panel folgen beim Ausbau der Organisation.
