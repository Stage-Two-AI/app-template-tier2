/**
 * De globale sessie van het team (teamsessie.mjs, sinds versie 49): dertig dagen, zodat de
 * preview van een nieuwe pull request niet opnieuw om inloggen vraagt. Tegen de nagebootste
 * Cloudflare van nep-wolk.mjs.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { nepWolk } from "./nep-wolk.mjs";
import { draai } from "./teamsessie.mjs";

const ENV = { CLOUDFLARE_BEHEER_TOKEN: "sleutel", CLOUDFLARE_ACCOUNT_ID: "acc" };

function opzet() {
  const w = nepWolk();
  const regels = [];
  const run = (argv = []) =>
    draai({ argv, env: ENV, fetchFn: w.fetchFn, schrijf: (r) => regels.push(r) });
  const puts = () =>
    w.aanroepen.filter((a) => a.methode === "PUT" && /access\/organizations$/.test(a.url));
  return { w, regels, run, puts };
}

test("teamsessie: van de standaard naar 720 uur, en de rest van de instellingen blijft staan", async () => {
  const { w, regels, run, puts } = opzet();
  const uit = await run();
  assert.equal(uit.actie, "van de standaard van 24 uur naar 720 uur");
  assert.equal(w.staat.organisatie.session_duration, "720h");
  assert.equal(puts().length, 1);
  const body = puts()[0].body;
  // Wat er al stond gaat mee terug; wat Cloudflare zelf bijhoudt en wat leeg is niet.
  assert.deepEqual(body, {
    name: "stagetwo",
    auth_domain: "stagetwo.cloudflareaccess.com",
    session_duration: "720h",
  });
  assert.deepEqual(regels, [
    "Globale sessie van het team: van de standaard van 24 uur naar 720 uur",
  ]);
});

test("teamsessie: staat hij goed, dan verandert er niets", async () => {
  const { w, run, puts } = opzet();
  w.staat.organisatie.session_duration = "720h";
  assert.equal((await run()).actie, "ongewijzigd (720 uur)");
  assert.equal(puts().length, 0);
});

test("teamsessie: een droogloop schrijft niet", async () => {
  const { w, run, puts } = opzet();
  w.staat.organisatie.session_duration = "24h";
  assert.equal((await run(["--droogloop"])).actie, "gepland: van 24h naar 720 uur");
  assert.equal(puts().length, 0);
  assert.equal(w.staat.organisatie.session_duration, "24h");
});

test("teamsessie: mag de sleutel het niet, dan een waarschuwing en geen fout", async () => {
  const { w, regels, run } = opzet();
  w.staat.organisatieOpSlot = true;
  const uit = await run();
  assert.match(uit.actie, /^overgeslagen/);
  assert.match(uit.waarschuwing, /Global session timeout/);
  assert.equal(w.staat.organisatie.session_duration, null);
  assert.ok(regels.some((r) => r.startsWith("::warning title=Globale sessie van het team::")));
});

test("teamsessie: zonder sleutel een waarschuwing, geen fout", async () => {
  const regels = [];
  const uit = await draai({ env: {}, schrijf: (r) => regels.push(r) });
  assert.equal(uit.actie, "overgeslagen");
  assert.equal(regels.length, 2);
});
