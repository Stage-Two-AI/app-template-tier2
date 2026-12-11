/**
 * Zet de globale sessie van het team (Zero Trust) op dertig dagen. Een eigen stap van App
 * inrichten, los van de inrichting van de app zelf: het is een instelling van het hele team.
 *
 * Waarom: de sessie van een Access-app geldt per adres. Voor een adres waar iemand nog niet
 * was (de preview van een nieuwe pull request) kijkt Access naar de sessie van het team, en
 * die staat standaard op 24 uur. Dan vraagt elke nieuwe preview opnieuw om inloggen.
 *
 *   node beheer/teamsessie.mjs [--droogloop]
 *
 * Leest CLOUDFLARE_BEHEER_TOKEN (of CLOUDFLARE_PROEF_TOKEN) en CLOUDFLARE_ACCOUNT_ID. Wordt
 * nooit rood: mag de sleutel de instelling niet lezen of wijzigen, dan staat er een
 * waarschuwing met wat de owner met de hand doet, en gaat de run door.
 */
import { pathToFileURL } from "node:url";
import { cloudflareClient, zorgVoorGlobaleSessie } from "./lib/cloudflare.mjs";

export async function draai({
  argv = [],
  env = process.env,
  fetchFn = fetch,
  schrijf = console.log,
} = {}) {
  const droog = argv.includes("--droogloop");
  let uit;
  try {
    const cf = cloudflareClient({
      fetchFn,
      token: env.CLOUDFLARE_BEHEER_TOKEN || env.CLOUDFLARE_PROEF_TOKEN,
      accountId: env.CLOUDFLARE_ACCOUNT_ID,
    });
    uit = await zorgVoorGlobaleSessie(cf, { droog });
  } catch (fout) {
    uit = {
      actie: "overgeslagen",
      waarschuwing: `de globale sessie van het team is niet nagekeken (${fout.message})`,
    };
  }
  schrijf(`Globale sessie van het team: ${uit.actie}`);
  if (uit.waarschuwing) schrijf(`::warning title=Globale sessie van het team::${uit.waarschuwing}`);
  return uit;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  await draai({ argv: process.argv.slice(2) });
}
