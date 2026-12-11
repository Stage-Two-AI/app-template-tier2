import assert from "node:assert/strict";
import { test } from "node:test";
import { ingerichtAdres, TIJDELIJK } from "./ingericht-adres.mjs";

test("ingericht adres: het eigen domein in de standaardstand, in kleine letters", () => {
  assert.equal(
    ingerichtAdres({ stand: "standaard", hostname: "App.Voorbeeld.nl" }),
    "app.voorbeeld.nl",
  );
});

test("ingericht adres: workers.dev in de tijdelijke stand of zonder domein", () => {
  assert.equal(ingerichtAdres({ stand: "tijdelijk", hostname: null }), TIJDELIJK);
  assert.equal(ingerichtAdres({ stand: "standaard", hostname: null }), TIJDELIJK);
  assert.equal(ingerichtAdres(null), TIJDELIJK);
});
