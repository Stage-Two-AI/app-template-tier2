#!/usr/bin/env node
/**
 * Zegt voor welk adres de inrichting van een app klaar is (sinds versie 49): het eigen domein
 * uit wrangler.jsonc, of "workers.dev" zolang de app in de tijdelijke stand staat. De workflow
 * App inrichten zet dat na een gelukte run als variabele INGERICHT_ADRES in de omgeving
 * production van de app-repo. De workflow Uitrollen van de app vergelijkt die met het domein
 * in wrangler.jsonc en stopt als het een ander adres is: zo komt een app die naar een eigen
 * domein verhuist daar pas online nadat de inlog erop staat.
 *
 * Gebruik: WRANGLER_PAD=<pad> [VARIANT=<variant>] node beheer/ingericht-adres.mjs
 * Leest alleen; wrangler.jsonc wordt gelezen als gegevens, met de controle van de variant.
 */
import { pathToFileURL } from "node:url";
import { wranglerConfig } from "./lib/variant.mjs";

export const TIJDELIJK = "workers.dev";

/** Het adres waarvoor de inrichting geldt, in kleine letters. */
export function ingerichtAdres(config) {
  if (config?.stand !== "standaard" || !config.hostname) return TIJDELIJK;
  return String(config.hostname).toLowerCase();
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  try {
    const pad = process.env.WRANGLER_PAD;
    if (!pad) throw new Error("WRANGLER_PAD ontbreekt");
    const adres = ingerichtAdres(wranglerConfig(process.env.VARIANT || undefined, pad));
    if (!/^[a-z0-9.-]+$/.test(adres)) throw new Error("het adres is ongeldig");
    process.stdout.write(adres);
  } catch (fout) {
    console.error(`ingericht-adres: ${fout.message}`);
    process.exitCode = 1;
  }
}
