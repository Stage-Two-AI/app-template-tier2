import { pathToFileURL } from "node:url";
import { cloudflareConfig } from "./lib/cloudflare-config.mjs";

/**
 * Staat de inrichting klaar op het adres waar deze uitrol de app zet?
 *
 * Een app die van het tijdelijke adres (workers.dev) naar een eigen domein gaat, krijgt dat
 * domein door een route in wrangler.jsonc. De merge daarvan start meteen Uitrollen, en dan
 * staat de app op het domein voordat App inrichten daar de inlog heeft gezet. Daarom legt App
 * inrichten (beheer-repo, sinds versie 49) in omgeving production vast voor welk adres het
 * klaar is (`INGERICHT_ADRES`), en stopt Uitrollen als wrangler.jsonc een ander domein noemt.
 *
 * Een app die is ingericht door een beheer-repo van vóór versie 49 heeft die variabele nog
 * niet: dan is het niet na te gaan en gaat de uitrol door, met een waarschuwing. De
 * eerstvolgende run van App inrichten zet hem.
 *
 * Dit bestand is van de template en komt met elke versie mee.
 */
export function oordeel({ stand, hostname }, ingericht) {
  const klaar = String(ingericht ?? "")
    .trim()
    .toLowerCase();
  if (stand !== "standaard" || !hostname) {
    return {
      ok: true,
      melding: "geen eigen domein: het adres op workers.dev staat achter de inlog op de Worker",
    };
  }
  const domein = hostname.toLowerCase();
  if (!klaar) {
    return {
      ok: true,
      waarschuwing: `niet na te gaan of ${domein} is ingericht: INGERICHT_ADRES ontbreekt in omgeving production. Dat is zo tot App inrichten in de beheer-repo een keer heeft gedraaid met versie 49 of hoger.`,
    };
  }
  if (klaar === domein) return { ok: true, melding: `${domein} is ingericht` };
  return {
    ok: false,
    melding: [
      `Het domein ${domein} is nog niet ingericht (ingericht is: ${klaar}).`,
      "Zou de app nu worden uitgerold, dan staat hij op dat domein voordat de inlog er is.",
      "Wat nu: start in de beheer-repo de workflow App inrichten voor deze app (droogloop uit),",
      "en start daarna deze run van Uitrollen opnieuw.",
    ].join("\n  "),
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const uit = oordeel(cloudflareConfig(), process.env.INGERICHT_ADRES);
  if (uit.waarschuwing)
    console.log(`::warning title=Inrichting van het domein::${uit.waarschuwing}`);
  if (!uit.ok) {
    console.error(`\u001b[31m✗ ${uit.melding}\u001b[0m`);
    process.exit(1);
  }
  if (uit.melding) console.log(`✓ ${uit.melding}`);
}
