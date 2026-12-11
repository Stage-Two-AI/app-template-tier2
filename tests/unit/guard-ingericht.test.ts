// @vitest-environment node
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Uitrollen zet een app niet op een domein waar de inrichting nog niet klaar is
 * (scripts/guard-ingericht.mjs, sinds versie 49): zo komt een app die naar een eigen domein
 * verhuist daar pas online als de inlog er staat.
 *
 * Deze test is van de template en komt met elke versie mee.
 */
const LIB = pathToFileURL(resolve(__dirname, "../../scripts/guard-ingericht.mjs")).href;
const { oordeel } = (await import(LIB)) as {
  oordeel: (
    config: { stand: string; hostname: string | null },
    ingericht: string | undefined,
  ) => { ok: boolean; melding?: string; waarschuwing?: string };
};

describe("guard-ingericht", () => {
  it("in de tijdelijke stand valt er niets na te gaan", () => {
    expect(oordeel({ stand: "tijdelijk", hostname: null }, undefined).ok).toBe(true);
    expect(oordeel({ stand: "tijdelijk", hostname: null }, "app.klant.workers.dev").ok).toBe(true);
  });

  it("het domein waarvoor App inrichten klaar is: goed, ook met andere hoofdletters", () => {
    const uit = oordeel({ stand: "standaard", hostname: "App.Klant.nl" }, " app.klant.nl\n");
    expect(uit).toEqual({ ok: true, melding: "app.klant.nl is ingericht" });
  });

  it("de verhuizing: ingericht is nog het tijdelijke adres, dus de uitrol stopt", () => {
    const uit = oordeel({ stand: "standaard", hostname: "app.klant.nl" }, "app.klant.workers.dev");
    expect(uit.ok).toBe(false);
    expect(uit.melding).toContain("app.klant.nl is nog niet ingericht");
    expect(uit.melding).toContain("App inrichten");
    expect(uit.melding).toContain("opnieuw");
  });

  it("een ander domein dan het ingerichte stopt ook", () => {
    expect(oordeel({ stand: "standaard", hostname: "nieuw.klant.nl" }, "app.klant.nl").ok).toBe(
      false,
    );
  });

  it("een app van vóór versie 49 heeft de variabele nog niet: door, met een waarschuwing", () => {
    for (const leeg of [undefined, "", "  "]) {
      const uit = oordeel({ stand: "standaard", hostname: "app.klant.nl" }, leeg);
      expect(uit.ok).toBe(true);
      expect(uit.waarschuwing).toContain("INGERICHT_ADRES ontbreekt");
    }
  });
});
