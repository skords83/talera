# Talera mit ChatGPT verbinden

Du brauchst ein Talera-Konto, eine über HTTPS erreichbare Talera-Instanz mit aktiviertem MCP und die Berechtigung, in ChatGPT eigene MCP-Plugins hinzuzufügen. Workspace-Regeln und die Verfügbarkeit auf der ChatGPT-Weboberfläche können das Hinzufügen, die Nutzung oder Schreibwerkzeuge einschränken. [OpenAI-Anleitung für eigene MCP-Server](https://developers.openai.com/api/docs/guides/custom-mcp-server)

## Einrichtung

1. Öffne Talera und kopiere unter **Einstellungen → Integrationen** den MCP-Endpunkt, etwa `https://talera.skords.de/mcp`.
2. Öffne ChatGPT im Browser. Wähle in **Plugins** das Plus und **Add custom MCP server** bzw. die lokalisierte Entsprechung. Gib einen Namen und den kopierten Endpunkt ein.
3. Wähle **OAuth oder keine Authentifizierung** und dynamische Registrierung, soweit angeboten. Diese Einstellung erlaubt ChatGPT, die Werkzeugbeschreibungen zu lesen. Für jedes Werkzeug, das Talera-Daten liest oder schreibt, verlangt Talera OAuth.
4. Prüfe in ChatGPTs Verbindungsdetails die exakte Rückleitungsadresse. Talera erlaubt standardmäßig `https://chatgpt.com/connector_platform_oauth_redirect`. Falls ChatGPT für diese Verbindung eine andere Adresse anzeigt, muss der Betreiber genau diese in `MCP_REDIRECT_URIS` ergänzen und den App-Container neu starten. [OpenAI-Autorisierung](https://developers.openai.com/plugins/build/auth#redirect-url)
5. Installiere das Plugin und wähle es in einer Unterhaltung mit `@`. Bitte um eine Suche. Melde dich auf der Talera-Seite an, prüfe die Rückleitung und gib die benötigten Rechte frei. Schreibrechte können bei Bedarf in einer erneuten Freigabe ergänzt werden.
6. In **Einstellungen → Integrationen** siehst du die Apps, Freigaben und die letzte Werkzeugnutzung. Über **Zugriff widerrufen** beendest du die Verbindung.

## Abnahme auf der erreichbaren Instanz

Verwende ein Testkonto beziehungsweise eine ausdrücklich für die Abnahme vorgesehene Bibliothek, synthetische Märchen und fiktive Fotos. Dokumentiere Datum, ChatGPT-Oberfläche, OAuth-Modus und das Ergebnis jedes Schritts.

| Schritt | Anweisung und erwartetes Ergebnis |
| --- | --- |
| 1 | Talera als eigenen MCP-Server verbinden. ChatGPT zeigt die Tool-Liste. |
| 2 | Beim ersten Werkzeugaufruf in Talera anmelden. Nur Leserechte freigeben und die Verbindung in den Einstellungen prüfen. Ein Schreibversuch erfordert eine neue Freigabe und ändert vorher keine Daten. |
| 3 | „Suche in Talera nach dem fiktiven Schneepfad und zeige Titel und passende Fassung.“ Die Treffer enthalten Links und kompakte Metadaten. |
| 4 | „Lade die vollständige bevorzugte Fassung mit Formatierung, Quellen und Seitenzahlen.“ Vergleiche mit der Talera-Webansicht. |
| 5 | „Suche nach dem fiktiven Quellenband und vorhandenen Schlagwörtern zur Geschichte.“ Verwende die tatsächlich gefundenen IDs. |
| 6 | Lade ein Foto mit synthetischem Text hoch. „Transkribiere diese Vorlage wortgetreu. Markiere unleserliche Stellen und schreibe eine getrennte kurze Zusammenfassung.“ |
| 7 | „Lege den Text als Entwurf ab. Verwende die vorhandene Quelle nur, wenn sie passt.“ Prüfe nach Freigabe von `inbox:write` den Entwurfslink und den Eintrag. |
| 8 | Bei konfiguriertem Dateitransfer den Client ausdrücklich um Übernahme der tatsächlich bereitgestellten Originaldateien bitten. Prüfe Dateiname, Seitenreihenfolge und Originalbytes in Talera. Falls ChatGPT keine verwendbare Referenz liefert oder der Download abgelehnt wird, halte das als Ergebnis fest. Öffne den Entwurf und lade die Originaldateien in Talera hoch. |
| 9 | Öffne den Entwurf über den Link und kontrolliere Text, Zusammenfassung, Einordnung, Quellen und Originalseiten. |
| 10 | „Prüfe mögliche Duplikate. Übernimm diesen Entwurf ausdrücklich als neues Märchen mit Status Gesammelt.“ Gib `inbox:promote` frei und kontrolliere Märchen, Fassung und Originale. Teste bei Bedarf einen zweiten Entwurf als zusätzliche Fassung. |
| 11 | Widerrufe die Verbindung in Talera und wiederhole einen Leseaufruf. Der alte Zugriff muss verweigert werden. ChatGPT kann erneut um Autorisierung bitten. |

Der übertragene Text, die ermittelten Metadaten und tatsächlich importierte Dateien sind getrennte Abnahmepunkte. Ein lokal erfolgreicher SDK-Test belegt das MCP-Protokoll. Die tatsächliche ChatGPT-Abnahme einschließlich des optionalen Dateitransfers erfordert diese Prüfung auf der erreichbaren Instanz.

## Schlagwörter bei der Katalogisierung

Bitte ChatGPT vor der Anlage um einen Überblick über die vorhandenen relevanten Gruppen. Synonyme führen zur bevorzugten Bezeichnung. Frage bei sprachlich ähnlichen Treffern nach dem Recherchewert eines zusätzlichen Begriffs und lass ChatGPT die wiederverwendeten und neu angelegten Schlagwörter im Ergebnis nennen. Eine mögliche Zusammenführung kann ChatGPT zur Prüfung anzeigen. Die Ausführung erfolgt nach deiner Bestätigung in der Talera-Verwaltung. [Katalogisierungsrichtlinien](katalogisierung.md) · [MCP-Werkzeuge](../MCP.md#schlagwortsuche-und-katalogisierung)
