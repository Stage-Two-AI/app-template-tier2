import { existsSync, readFileSync, writeFileSync } from "node:fs";

/**
 * `VITE_OMGEVING=test` (de balk "dit is de testomgeving") hoort bij lokaal kijken, en staat
 * daarom in .env.development.local: dat bestand leest alleen de dev-server. Tot versie 49 stond
 * de regel in .env.local, dat ook de tests en een build lezen; daardoor werd `pnpm check` rood
 * zodra de preview had gedraaid.
 *
 * Dit bestand is van de template en komt met elke versie mee.
 */
export const DEV_BESTAND = ".env.development.local";
const REGEL = /^\s*VITE_OMGEVING\s*=\s*['"]?test['"]?\s*$/;

/** De inhoud zonder de regel `VITE_OMGEVING=test`. */
export function zonderTestomgeving(inhoud) {
  const regels = inhoud.split("\n");
  const over = regels.filter((r) => !REGEL.test(r));
  return over.length === regels.length ? inhoud : over.join("\n");
}

/** De inhoud met `VITE_OMGEVING=test` erin (een andere waarde wordt vervangen). */
export function metTestomgeving(inhoud) {
  const regels = inhoud.length ? inhoud.replace(/\n$/, "").split("\n") : [];
  const over = regels.filter((r) => !/^\s*VITE_OMGEVING\s*=/.test(r));
  return `${[...over, "VITE_OMGEVING=test"].join("\n")}\n`;
}

/**
 * Zet `VITE_OMGEVING=test` in .env.development.local en haalt de regel uit .env.local.
 * De rest van beide bestanden blijft staan.
 */
export function zetTestomgeving({ map = "." } = {}) {
  const dev = `${map}/${DEV_BESTAND}`;
  const bestaand = existsSync(dev) ? readFileSync(dev, "utf8") : "";
  const nieuw = metTestomgeving(bestaand);
  if (nieuw !== bestaand) writeFileSync(dev, nieuw, { mode: 0o600 });
  const lokaal = `${map}/.env.local`;
  if (existsSync(lokaal)) {
    const inhoud = readFileSync(lokaal, "utf8");
    const schoon = zonderTestomgeving(inhoud);
    if (schoon !== inhoud) writeFileSync(lokaal, schoon, { mode: 0o600 });
  }
}
