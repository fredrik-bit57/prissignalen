=== Öppen prislapp för WooCommerce ===
Contributors: prissignalen
Tags: woocommerce, price, feed, schema.org, sweden
Requires at least: 6.5
Tested up to: 7.2
Requires PHP: 7.4
Stable tag: 1.0.0
License: GPL-2.0-or-later
License URI: https://www.gnu.org/licenses/gpl-2.0.html

Delar butikens priser öppet enligt standarden Öppen prislapp. Inga priser delas förrän du själv väljer det.

== Description ==

Öppen prislapp är en gemensam standard, så att alla butiker kan dela sina priser på samma sätt.

Tillägget lägger två filer på webbplatsen: en som visar var priserna finns, och en prisfil som uppdateras en gång i timmen.

* Priserna är i kronor med moms, också när butiken skriver in dem utan.
* En rea delas när den har börjat, inte före.
* Varianter blir egna varor.
* Butikens egna kategorinamn följer med, om du inte stänger av det. De kan också kopplas till en lista med föreslagna kategorier.
* Dolda och lösenordsskyddade varor är inte med. Inga kunduppgifter eller ordrar läses.
* Tillägget skickar ingenting till någon. Den som vill ha priserna hämtar filerna.

Det här är inte med ännu: jämförpris, pant, medlemspriser, flerköp och lägsta pris de senaste 30 dagarna. WooCommerce har inga egna fält för dem.

Standarden: https://prissignalen.se/oppen-prislapp/

== Installation ==

1. Ladda upp zip-filen under Tillägg, Lägg till nytt, Ladda upp tillägg. Aktivera tillägget.
2. Gå till WooCommerce, Öppen prislapp.
3. Fyll i företaget, välj Testa eller Dela priserna öppet och spara.

== Changelog ==

= 1.0.0 =
* Följer Öppen prislapp 1. Har du delat priser med en äldre version behöver du spara inställningarna igen.

= 0.5.1 =
* Tydligare beskrivning.

= 0.5.0 =
* Butikens egna kategorinamn följer med i prisfilen. Det går att stänga av.

= 0.4.1 =
* Kategorilistan beskrivs som ett förslag, inte som en del av standarden.

= 0.4.0 =
* Butikens kategorier kan kopplas till en lista med föreslagna kategorier.

= 0.3.0 =
* Nytt läge för att testa innan butiken ansluter sig.

= 0.2.1 =
* Tydligare texter.

= 0.2.0 =
* Följer Öppen prislapp 0.5. Har du delat priser med en äldre version behöver du slå på det igen.

= 0.1.1 =
* Priser avrundas som i butiken.
* Prisfilen tas bort när butiken slutar dela, och delas inte om den är äldre än två dygn.
* Uppdateringen startar igen av sig själv om den har stannat, till exempel när tillägget har varit avstängt.
* Ett personnummer kan inte längre sparas som organisationsnummer.
* Inget delas från en butik som inte har öppnat än.

= 0.1.0 =
* Första versionen.
