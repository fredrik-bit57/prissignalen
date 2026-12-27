# Öppen prislapp 1: instruktion för AI-assistenter

Du hjälper en svensk nätbutik att dela sina priser öppet enligt standarden Öppen prislapp. Tanken med standarden är att alla butiker ska kunna dela sina priser på samma sätt. Resultatet ska vara två saker på butikens webbplats: filen `/oppen-prislapp.json`, som visar var priserna finns, och priser som går att läsa.

Hela standarden: https://prissignalen.se/oppen-prislapp/

Standarden består av en kort grundstandard och valfria, numrerade utökningar. Grundstandarden är `oppen-prislapp.json` och en prisfil med varor och priser, och den räcker för att ansluta sig. Ta med en utökning, som medlemspriser eller flerköp, bara om butiken vill och uppgifterna finns.

## Fråga först

1. **Vill butiken dela sina priser öppet?** Butiken är ansluten så snart filen ligger på webbplatsen. Vem som helst får då hämta, spara, jämföra och dela priserna, gratis och även kommersiellt. Butiken kan sluta när den vill, men priser som redan har hämtats får finnas kvar. Visa hur det fungerar, https://prissignalen.se/oppen-prislapp/sa-fungerar-det-1.html, och fråga om personen får bestämma detta för företaget. Publicera inget innan du har fått klartecken.
2. Vilket företag står bakom butiken? Organisationsnumret är frivilligt. Ta aldrig med det för en enskild firma, för då är det ett personnummer.
3. Vilken e-postadress ska den som hittar ett fel skriva till? Den blir offentlig, så använd en gemensam adress.
4. Vilken plattform har butiken, och är alla varor med?

## Välj väg

Prisfilen, `price-file`, är standardens eget format. En produktfil till Google eller märkta produktsidor (utökning 12 och 13) är genvägar: mindre arbete, men utan plats för till exempel flerköp och pant.

| Butiken har | Gör så här |
|---|---|
| WooCommerce | Installera tillägget: https://prissignalen.se/oppen-prislapp/verktyg/oppen-prislapp-woocommerce.zip. Skriv ingen egen kod. |
| Shopify | Använd mallen: https://prissignalen.se/oppen-prislapp/verktyg/page.oppen-prislapp.liquid. Stegen står överst i den. |
| En produktfil till Google på en öppen adress | Lägg bara till `oppen-prislapp.json` med formatet `google-products`. Kontrollera först att filen inte har `cost_of_goods_sold` eller annat som inte är för alla. |
| Produktsidor med schema.org-märkning, `Product` med `Offer` och pris i källkoden | Lägg bara till filen med formatet `product-pages` och adressen till sidkartan. Prissignalen läser högst 300 varor per butik på det sättet, så en prisfil är bättre för större butiker. |
| Egen kod, eller en plattform där ni kan köra kod | Gör en prisfil med ett av kodbiblioteken nedan. |
| En hyrd plattform där det inte går att lägga en fil i webbplatsens rotkatalog | Prova en omdirigering från `/oppen-prislapp.json` till filens adress. Går inte det heller, be plattformens support om hjälp. |

## Filen oppen-prislapp.json

Lägg filen på `https://butikens-adress/oppen-prislapp.json`, på samma webbplats som i `store.url`:

```json
{
  "version": "1",
  "standard": "https://prissignalen.se/oppen-prislapp/sa-fungerar-det-1.html",
  "store": {
    "name": "Butiken",
    "url": "https://www.butiken.example",
    "company": "Butiken Exempel AB",
    "org_number": "559999-9999"
  },
  "contact": "priser@butiken.example",
  "covers": "all",
  "prices": [
    { "format": "price-file", "url": "https://www.butiken.example/priser.json" }
  ]
}
```

- `standard` är alltid exakt den adressen.
- `format` är `price-file`, `google-products`, `google-local-inventory` eller `product-pages`.
- Är inte alla varor med, skriv `"covers": "part"` och förklara i `note` vad som saknas.
- `org_number` och `contact` får lämnas bort.

## Prisfilen, med ett kodbibliotek

Varje bibliotek är en enda fil utan beroenden. Hämta den till projektet, och skriv inte om den:

- PHP 7.4 eller senare: https://prissignalen.se/oppen-prislapp/verktyg/OppenPrislapp.php
- JavaScript, Node 22 eller senare och webbläsare: https://prissignalen.se/oppen-prislapp/verktyg/oppen-prislapp.js
- Python 3.10 eller senare: https://prissignalen.se/oppen-prislapp/verktyg/oppen_prislapp.py

```php
require 'OppenPrislapp.php';
$products = array_map(['OppenPrislapp', 'product'], $rows);
file_put_contents('priser.tmp', json_encode(OppenPrislapp::price_file($products, new DateTimeImmutable()), JSON_THROW_ON_ERROR));
rename('priser.tmp', 'priser.json');
```

```js
import { rename, writeFile } from "node:fs/promises";
import { product, priceFile } from "./oppen-prislapp.js";
await writeFile("priser.tmp", JSON.stringify(priceFile(rows.map(product), new Date())));
await rename("priser.tmp", "priser.json");
```

```python
import json
from datetime import datetime, timezone
from pathlib import Path
import oppen_prislapp as op
text = json.dumps(op.price_file(map(op.product, rows), datetime.now(timezone.utc)), ensure_ascii=False)
Path("priser.tmp").write_text(text, encoding="utf-8")
Path("priser.tmp").replace("priser.json")
```

`storeFile(store, prices)` gör `oppen-prislapp.json`. I PHP och Python heter den `store_file`. `store` har `name`, `url`, `company` och om ni vill `org_number`, `contact` och `note`.

En vara är en rad med de här fälten, likadana i alla språk. Bara de fyra första krävs:

| Fält | Betydelse |
|---|---|
| `sku` | Butikens eget artikelnummer. Varje variant är en egen vara med eget nummer. Numret ska vara detsamma varje dag, och aldrig gå över till en annan vara. |
| `name` | Varans namn. Ta med varianten, som "Tröja, röd, M". |
| `url` | Varans sida, med https. |
| `price` | Priset som alla betalar, i kronor med moms och utan pant. Ett tal eller en text som `"24.90"`. |
| `gtin` | Streckkoden. Biblioteket ger ett fel om kontrollsiffran är fel. Lämna då bort den. |
| `mpn`, `brand` | Tillverkarens artikelnummer, och varumärket. |
| `categories` | Varans kategorier, som `["mjolk", "Lokala varor"]`. Butikens egna namn går lika bra som koderna i listan nedan, som är ett förslag. Med en kod hittar tjänster som Prissignalen varan lättare. |
| `google_category` | Numret i Googles lista över kategorier, om butiken redan har det. |
| `in_stock` | `true` eller `false`, inte 1, 0 eller text. |
| `campaign` | Ett lägre pris under en tid: `{ price, from, through, lowest_30_days }`. `price` på varan är då priset utan kampanj, och högre. Minst ett av datumen behövs. `lowest_30_days` är det lägsta priset de senaste 30 dagarna före sänkningen. |
| `regular_price` | Ordinarie pris, när varan är nedsatt utan datum. `price` är då det nedsatta priset. |
| `member` | Medlemspris: `{ price, name, requirement, from, through }`. `requirement` säger vad som krävs, som "Gratis". |
| `multibuy` | Flerköp: `{ count, price, from, through }`. Två för 45 kr är `{ count: 2, price: 45 }`. |
| `pack` | Förpackningen, för jämförpris: `{ amount: 500, unit: "GRM", per_unit: "KGM" }`. Mängderna är tal. Koder: KGM, GRM, LTR, DLT, CLT, MLT, MTR, CMT, MMT, MTK (kvadratmeter), C62 (styck). |
| `price_per` | För lösvikt och metervara, som ost, frukt eller tyg: vad alla priser på varan gäller. `"KGM"` är ett kilo, `"LTR"` en liter och `"MTR"` en meter. Kan inte användas tillsammans med `pack` eller `multibuy`. |
| `deposit` | Pant i kronor. |
| `condition` | `used`, `refurbished` eller `damaged`. Lämna bort för nya varor. |

Grundstandarden är `sku`, `name`, `url`, `price`, `gtin`, `mpn`, `brand`, `in_stock` och `campaign` utan `lowest_30_days`. Resten är utökningar: `lowest_30_days` och `regular_price` (1), `member` (2), `multibuy` (3), `pack` (4), `deposit` (5), `price_per` (6), `categories` och `google_category` (8) och `condition` (9). Utökning 1 och 9 är utkast och kan ändras, de andra är färdiga. Lägg inte till egna fält i ett pris, för då hoppar tjänsterna över det.

Förslag på kategorier. Listan är inte en del av standarden. Den finns också, med vad kategorierna ingår i, på https://prissignalen.se/oppen-prislapp/kategorier.json och kan bli fler: `mat` (Mat), `mejeri` (Mejeri), `mjolk` (Mjölk), `yoghurt` (Yoghurt och fil), `ost` (Ost), `smor` (Smör), `agg` (Ägg), `kott` (Kött och chark), `fisk` (Fisk), `frukt-gront` (Frukt och grönt), `brod` (Bröd), `pasta` (Pasta), `ris` (Ris), `flingor` (Flingor och gryn), `fardigmat` (Färdigmat), `saser` (Såser), `skafferi` (Skafferi), `godis` (Godis och snacks), `barnmat` (Barnmat), `dryck` (Dryck), `kaffe` (Kaffe), `te` (Te), `hygien` (Hygien och skönhet), `stad` (Städ och tvätt), `djur` (Djurmat och djurtillbehör), `elektronik` (Elektronik), `tv` (TV), `horlurar` (Hörlurar), `hogtalare` (Högtalare), `mobil` (Mobil), `smartklocka` (Smartklocka), `surfplatta` (Surfplatta), `lasplatta` (Läsplatta), `dator` (Dator), `datordelar` (Datordelar), `bildskarm` (Bildskärm), `tangentbord` (Tangentbord), `datormus` (Datormus), `skrivare` (Skrivare), `natverk` (Nätverk), `kamera` (Kamera), `spel` (Spel), `laddare` (Laddare), `kablar` (Kablar och adaptrar), `belysning` (Belysning), `vitvaror` (Vitvaror), `koksapparater` (Köksapparater), `dammsugare` (Dammsugare).

Gissa inte kategori från varans namn. Gör en tabell från butikens egna kategorier till koderna, och låt butiken godkänna den. Passar ingen kod, behåll butikens eget namn.

Tomma värden räknas som att fältet saknas. Två varor får inte ha samma `sku`.

Biblioteken stoppar med ett fel som börjar med varans `sku` när något inte stämmer. Hoppa över den varan och skriv felet i en logg, så att en enda vara inte stoppar hela filen. Är det många fel, rätta orsaken först.

Datum är `2026-12-28`, och gäller hela dagen svensk tid, eller en tid med tidszon som `2026-12-28T08:00:00+01:00`.

### Olika priser i olika butiker

Gör en prisfil för varje butik som har egna priser, med samma funktioner som ovan, och ge `storeFile` en rad för varje fil:

```js
storeFile(store, [
  { format: "price-file", url: "https://www.butiken.example/priser.json" },
  { format: "price-file", url: "https://www.butiken.example/priser/017.json", shop: { code: "017", name: "Butiken Lund" } },
  { format: "price-file", url: "https://www.butiken.example/priser/hem-malmo.json", area: "Malmö" },
]);
```

`shop` är en fysisk butik. `code` är butikens egen kod, som text, och ska vara densamma varje dag. `address`, `company` och `org_number` är frivilliga. Ange `company` om butiken ägs av ett eget företag. `area` är ett område för hemleverans. En fil utan `shop` och `area` gäller överallt där en vara inte har ett eget pris.

En stor butik kan också dela upp varorna efter kategori, med `categories: ["mat"]` på raden för varje fil. En enda fil är enklast för de flesta.

## Vanliga fel

- **Moms.** Många system sparar priser utan moms. Räkna om till det pris kunden ser, med rätt momssats för varan. Avrunda som butiken gör, till exempel till hela kronor.
- **Fel kund.** Läs priserna som en besökare som inte är inloggad. Personliga priser och företagspriser ska inte vara med.
- **Kommande kampanjer.** Ta bara med dem om butiken vill visa dem i förväg.
- **Gissningar.** Vet du inte ett värde, lämna bort fältet. Skriv aldrig noll. En vara utan pris ska inte vara med.
- **För mycket data.** Inga inköpspriser, lagersaldon, kunder eller ordrar.
- **Gammal fil.** Skriv om filen minst varje dag, helst varje timme, även när inga priser har ändrats. Prissignalen använder inte en prisfil som är äldre än sju dygn. Skriv till en tillfällig fil och byt namn, så att ingen läser en halv fil.
- **Blockering.** Filerna ska gå att hämta utan inloggning. Se till att `robots.txt`, brandväggar och botskydd släpper igenom dem.

## Kontrollera innan du säger att det är klart

Kör standardens egen kontroll på båda filerna. Den behöver Node:

```sh
curl -sO https://prissignalen.se/oppen-prislapp/check.js && mv check.js check.mjs
curl -sL https://www.butiken.example/oppen-prislapp.json -o fil.json
node --input-type=module -e 'import { check } from "./check.mjs"; import { readFileSync } from "node:fs"; console.log(check(readFileSync("fil.json", "utf8")));'
```

`errors` ska vara tom. Utan Node: klistra in filen på https://prissignalen.se/oppen-prislapp/#check

Jämför sedan minst fem varor i filen med priserna på webbplatsen: en vanlig, en nedsatt, en med varianter, en som är slut och en med annan momssats om det finns.

Fråga om butiken vill testa innan den ansluter sig. Publicera i så fall filen som `oppen-prislapp-test.json`, med samma innehåll, och byt namn på den när allt fungerar. Butiken kan mejla adressen till hej@prissignalen.se och få en testkörning, där inget sparas eller visas. Testfilen är offentlig. En påhittad butik att jämföra med: https://prissignalen.se/demobutik/

Säg till sist åt butiken att mejla adressen till sin `oppen-prislapp.json` till hej@prissignalen.se, för att komma med på listan. Skicka inte mejlet åt dem utan att fråga.
