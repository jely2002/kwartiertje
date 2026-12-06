# Werkwijze en bewijsgraden

Elk feit, elke ouder-kindrelatie en elk paar heeft een **grade** en een lijst **bronnen**.

| Grade | Betekenis |
|---|---|
| A | Originele scan gelezen |
| I | Archiefindex (origineel niet gecontroleerd) |
| S | Secundaire genealogie of transcriptie |
| F | Familiekennis |
| H | Hypothese |

Bronnen hebben daarnaast een veld `read` dat zegt in welke vorm de bron zelf is bekeken (A, I, S of F).

- Tegenstrijdige gegevens blijven allebei staan, elk met eigen grade en bron.
- Exacte levensdata uit secundaire genealogieën worden niet opgewaardeerd tot primaire feiten.
- Lezingen van handschrift door het model zijn visuele lezingen, geen betrouwbare OCR of diplomatische transcriptie. Twijfel over een lezing die ertoe doet wordt een controlevraag (Controle in de viewer).
- Levende personen (`living: true`) en mogelijk levende personen (geboren minder dan 100 jaar geleden, zonder overlijden) blijven buiten de GEDCOM-export, tenzij je `--include-living` meegeeft.
