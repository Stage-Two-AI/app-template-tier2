// @vitest-environment node
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

type Haal = (
  url: string,
  init: { method: string; body: string; headers: Record<string, string> },
) => Promise<Response>;
type Omgeving = Record<string, string | undefined>;
type Test = { project_ref: string; url: string; anon_key: string | null } | null;
type Uitkomst = {
  ok: boolean;
  reden?: string;
  opslag?: string;
  sessie?: { access_token: string; expires_at: number };
};
type Opties = { leesOmgeving: () => Omgeving; haalOp: () => void; test: Test; haal: Haal };
type Verzoek = {
  socket: { remoteAddress: string };
  headers: Record<string, string>;
  url?: string;
  method?: string;
};
type Antwoord = {
  statusCode: number;
  setHeader: (naam: string, waarde: string) => void;
  end: (tekst: string) => void;
};
type Handler = (req: Verzoek, res: Antwoord, next: () => void) => unknown;
type Onderdeel = {
  apply: string;
  transformIndexHtml: () => unknown;
  configureServer: (server: { middlewares: { use: (h: Handler) => void } }) => void;
};

const WORTEL = resolve(__dirname, "../..");
const lib = (naam: string) => pathToFileURL(resolve(WORTEL, "scripts/lib", naam)).href;
const {
  clientScript,
  isEigenVerzoek,
  logIn,
  opslagSleutel,
  PAD_SCRIPT,
  PAD_SESSIE,
  testloginPreview,
  testSessie,
} = (await import(lib("testlogin-preview.mjs"))) as {
  clientScript: (sleutel: string) => string;
  isEigenVerzoek: (req: Verzoek) => boolean;
  logIn: (a: {
    url: string;
    anonKey: string;
    email: string;
    wachtwoord: string;
    haal: Haal;
  }) => Promise<unknown>;
  opslagSleutel: (url: string) => string | null;
  PAD_SCRIPT: string;
  PAD_SESSIE: string;
  testloginPreview: (opties: Opties) => Onderdeel;
  testSessie: (opties: Opties) => Promise<Uitkomst>;
};
const { metTestomgeving, zetTestomgeving, zonderTestomgeving } = (await import(
  lib("testomgeving.mjs")
)) as {
  metTestomgeving: (inhoud: string) => string;
  zetTestomgeving: (opties: { map: string }) => void;
  zonderTestomgeving: (inhoud: string) => string;
};

/**
 * De preview van de Claude-app logt zelf in als testgebruiker (scripts/lib/testlogin-preview.mjs,
 * versie 49). Hier met een nagebootste Supabase (`haal`) en een nagebootste `gh` (`haalOp`):
 * er gaat niets naar buiten.
 */
const REF = "abcdefghijklmnopqrst";
const URL_TEST = `https://${REF}.supabase.co`;
const TEST = { project_ref: REF, url: URL_TEST, anon_key: null };
const SESSIE = {
  access_token: "a.b.c",
  refresh_token: "ververs",
  token_type: "bearer",
  expires_in: 3600,
  user: { id: "u1", email: "testgebruiker@stagetwo.nl" },
};

/** Een Supabase die alleen het wachtwoord `goed` aanneemt, en bijhoudt wat hij kreeg. */
function nepSupabase(goed: string) {
  const verzoeken: { url: string; body: { email: string; password: string }; apikey: string }[] =
    [];
  const haal: Haal = async (url, init) => {
    const body = JSON.parse(init.body);
    verzoeken.push({ url, body, apikey: init.headers.apikey ?? "" });
    if (body.password !== goed) return new Response("{}", { status: 400 });
    return new Response(JSON.stringify(SESSIE), { status: 200 });
  };
  return { haal, verzoeken };
}

const omgeving = (wachtwoord?: string) => ({
  VITE_SUPABASE_URL: URL_TEST,
  VITE_SUPABASE_ANON_KEY: "sb_publishable_voorbeeld",
  ...(wachtwoord
    ? { VITE_TESTLOGIN_EMAIL: "testgebruiker@stagetwo.nl", VITE_TESTLOGIN_WACHTWOORD: wachtwoord }
    : {}),
});

describe("testlogin in de preview: de sessie", () => {
  it("logt in met het wachtwoord uit het env-bestand, zonder iets op te halen", async () => {
    const { haal, verzoeken } = nepSupabase("geheim-van-vandaag");
    let opgehaald = 0;
    const uit = await testSessie({
      leesOmgeving: () => omgeving("geheim-van-vandaag"),
      haalOp: () => {
        opgehaald++;
      },
      test: TEST,
      haal,
    });
    expect(uit.ok).toBe(true);
    expect(uit.opslag).toBe(`sb-${REF}-auth-token`);
    expect(uit.sessie?.access_token).toBe("a.b.c");
    expect(typeof uit.sessie?.expires_at).toBe("number");
    expect(opgehaald).toBe(0);
    expect(verzoeken[0]?.url).toBe(`${URL_TEST}/auth/v1/token?grant_type=password`);
    expect(verzoeken[0]?.apikey).toBe("sb_publishable_voorbeeld");
    // Het wachtwoord gaat alleen naar Supabase, nooit mee terug naar de browser.
    expect(JSON.stringify(uit)).not.toContain("geheim-van-vandaag");
  });

  it("haalt bij een verlopen wachtwoord zelf een nieuw op en probeert het nog één keer", async () => {
    const { haal, verzoeken } = nepSupabase("nieuw-wachtwoord");
    let wachtwoord = "oud-wachtwoord";
    let opgehaald = 0;
    const uit = await testSessie({
      leesOmgeving: () => omgeving(wachtwoord),
      haalOp: () => {
        opgehaald++;
        wachtwoord = "nieuw-wachtwoord";
      },
      test: TEST,
      haal,
    });
    expect(uit.ok).toBe(true);
    expect(opgehaald).toBe(1);
    expect(verzoeken.map((v) => v.body.password)).toEqual(["oud-wachtwoord", "nieuw-wachtwoord"]);
  });

  it("zonder testlogin haalt hij er eerst een op", async () => {
    const { haal } = nepSupabase("vers");
    let wachtwoord: string | undefined;
    const uit = await testSessie({
      leesOmgeving: () => omgeving(wachtwoord),
      haalOp: () => {
        wachtwoord = "vers";
      },
      test: TEST,
      haal,
    });
    expect(uit.ok).toBe(true);
  });

  it("zegt in gewone taal waarom het niet lukt", async () => {
    const { haal } = nepSupabase("onbereikbaar");
    const geenToegang = await testSessie({
      leesOmgeving: () => omgeving("oud"),
      haalOp: () => {
        throw new Error("Geen toegang tot de beheer-repo met gh.");
      },
      test: TEST,
      haal,
    });
    expect(geenToegang).toEqual({
      ok: false,
      reden: "De testlogin ophalen lukte niet. Geen toegang tot de beheer-repo met gh.",
    });

    const blijftFout = await testSessie({
      leesOmgeving: () => omgeving("oud"),
      haalOp: () => {},
      test: TEST,
      haal,
    });
    expect(blijftFout.ok).toBe(false);
    expect(blijftFout.reden).toMatch(/Testdatabase verversen/);
  });

  it("logt nooit in bij een database die niet de testdatabase is", async () => {
    const { haal, verzoeken } = nepSupabase("x");
    const productie = await testSessie({
      leesOmgeving: () => ({
        ...omgeving("x"),
        VITE_SUPABASE_URL: "https://zyxwvutsrqponmlkjihg.supabase.co",
      }),
      haalOp: () => {},
      test: TEST,
      haal,
    });
    expect(productie.ok).toBe(false);
    expect(productie.reden).toMatch(/niet naar de testdatabase/);
    const zonder = await testSessie({
      leesOmgeving: () => ({}),
      haalOp: () => {},
      test: TEST,
      haal,
    });
    expect(zonder.ok).toBe(false);
    const geenTest = await testSessie({
      leesOmgeving: () => omgeving("x"),
      haalOp: () => {},
      test: null,
      haal,
    });
    expect(geenTest.ok).toBe(false);
    expect(verzoeken).toEqual([]);
  });

  it("logIn geeft null bij een antwoord zonder sessie of een netwerkfout", async () => {
    const leeg: Haal = async () => new Response("{}", { status: 200 });
    const stuk: Haal = async () => {
      throw new Error("geen netwerk");
    };
    const basis = { url: URL_TEST, anonKey: "k", email: "a@b.nl", wachtwoord: "w" };
    expect(await logIn({ ...basis, haal: leeg })).toBeNull();
    expect(await logIn({ ...basis, haal: stuk })).toBeNull();
  });
});

describe("testlogin in de preview: alleen vanaf deze computer", () => {
  const verzoek = (afzender: string, host: string, extra: Record<string, string> = {}) => ({
    socket: { remoteAddress: afzender },
    headers: { host, ...extra },
  });

  it("neemt de eigen computer aan en weigert de rest", () => {
    expect(isEigenVerzoek(verzoek("127.0.0.1", "localhost:5173"))).toBe(true);
    expect(isEigenVerzoek(verzoek("::1", "[::1]:5173"))).toBe(true);
    expect(isEigenVerzoek(verzoek("::ffff:127.0.0.1", "127.0.0.1:5173"))).toBe(true);
    expect(
      isEigenVerzoek(verzoek("127.0.0.1", "localhost:5173", { "sec-fetch-site": "same-origin" })),
    ).toBe(true);
    // Een ander apparaat op het netwerk.
    expect(isEigenVerzoek(verzoek("192.168.1.20", "localhost:5173"))).toBe(false);
    // Een site die een eigen naam naar 127.0.0.1 laat wijzen.
    expect(isEigenVerzoek(verzoek("127.0.0.1", "kwaad.voorbeeld.nl:5173"))).toBe(false);
    // Een pagina van een andere site die het adres aanroept.
    expect(
      isEigenVerzoek(verzoek("127.0.0.1", "localhost:5173", { "sec-fetch-site": "cross-site" })),
    ).toBe(false);
  });

  it("de sleutel van de sessie is die van supabase-js", () => {
    expect(opslagSleutel(URL_TEST)).toBe(`sb-${REF}-auth-token`);
    expect(opslagSleutel("http://127.0.0.1:54321")).toBe("sb-127-auth-token");
    expect(opslagSleutel("geen adres")).toBeNull();
  });

  it("het script voor de browser bevat de sleutel en de uitweg, en nooit een wachtwoord", () => {
    const script = clientScript(`sb-${REF}-auth-token`);
    expect(script).toContain(`"sb-${REF}-auth-token"`);
    expect(script).toContain("handmatig");
    expect(script).toContain(PAD_SESSIE);
    expect(script).not.toMatch(/WACHTWOORD|password/i);
  });
});

/** Een verzoek aan het onderdeel van de dev-server, zonder echte server. */
async function vraag(
  onderdeel: Onderdeel,
  {
    url,
    method = "GET",
    headers = {},
    afzender = "127.0.0.1",
  }: {
    url: string;
    method?: string;
    headers?: Record<string, string>;
    afzender?: string;
  },
) {
  let handler: Handler | undefined;
  onderdeel.configureServer({
    middlewares: {
      use: (h) => {
        handler = h;
      },
    },
  });
  const uit = { status: 0, soort: "", tekst: "", door: false };
  const res: Antwoord = {
    get statusCode() {
      return uit.status;
    },
    set statusCode(code: number) {
      uit.status = code;
    },
    setHeader(naam: string, waarde: string) {
      if (naam === "content-type") uit.soort = waarde;
    },
    end(tekst: string) {
      uit.tekst = tekst;
    },
  };
  const req = {
    url,
    method,
    socket: { remoteAddress: afzender },
    headers: { host: "localhost:5173", ...headers },
  };
  await handler?.(req, res, () => {
    uit.door = true;
  });
  return uit;
}

describe("testlogin in de preview: het onderdeel van de dev-server", () => {
  const maak = () => {
    const { haal } = nepSupabase("goed");
    return testloginPreview({
      leesOmgeving: () => omgeving("goed"),
      haalOp: () => {},
      test: TEST,
      haal,
    });
  };

  it("bestaat alleen in de dev-server en zet één script op de pagina", () => {
    const onderdeel = maak();
    expect(onderdeel.apply).toBe("serve");
    expect(onderdeel.transformIndexHtml()).toEqual([
      { tag: "script", attrs: { type: "module", src: PAD_SCRIPT }, injectTo: "body" },
    ]);
  });

  it("geeft de sessie alleen op een POST met de eigen kop, vanaf deze computer", async () => {
    const goed = await vraag(maak(), {
      url: PAD_SESSIE,
      method: "POST",
      headers: { "x-testlogin": "1" },
    });
    expect(goed.status).toBe(200);
    expect(JSON.parse(goed.tekst).ok).toBe(true);
    expect((await vraag(maak(), { url: PAD_SESSIE })).status).toBe(405);
    expect((await vraag(maak(), { url: PAD_SESSIE, method: "POST" })).status).toBe(405);
    const vreemd = await vraag(maak(), {
      url: PAD_SESSIE,
      method: "POST",
      headers: { "x-testlogin": "1" },
      afzender: "10.0.0.5",
    });
    expect(vreemd.status).toBe(403);
    expect(vreemd.tekst).not.toContain("a.b.c");
  });

  it("levert het script en laat elk ander adres met rust", async () => {
    const script = await vraag(maak(), { url: `${PAD_SCRIPT}?v=1` });
    expect(script.status).toBe(200);
    expect(script.soort).toMatch(/javascript/);
    expect(script.tekst).toContain(`sb-${REF}-auth-token`);
    const ander = await vraag(maak(), { url: "/src/main.tsx" });
    expect(ander.door).toBe(true);
    expect(ander.status).toBe(0);
  });
});

describe("de balk van de testomgeving staat in .env.development.local", () => {
  let map: string;
  beforeEach(() => {
    map = mkdtempSync(join(tmpdir(), "testomgeving-"));
  });
  afterEach(() => rmSync(map, { recursive: true, force: true }));

  it("haalt de regel uit .env.local en zet hem in het bestand van de dev-server", () => {
    writeFileSync(
      join(map, ".env.local"),
      `VITE_SUPABASE_URL=${URL_TEST}\nVITE_OMGEVING=test\nVITE_SUPABASE_SCHEMA=public\n`,
    );
    writeFileSync(join(map, ".env.development.local"), "VITE_TESTLOGIN_EMAIL=a@b.nl\n");
    zetTestomgeving({ map });
    expect(readFileSync(join(map, ".env.local"), "utf8")).toBe(
      `VITE_SUPABASE_URL=${URL_TEST}\nVITE_SUPABASE_SCHEMA=public\n`,
    );
    expect(readFileSync(join(map, ".env.development.local"), "utf8")).toBe(
      "VITE_TESTLOGIN_EMAIL=a@b.nl\nVITE_OMGEVING=test\n",
    );
    // Een tweede keer verandert niets.
    zetTestomgeving({ map });
    expect(readFileSync(join(map, ".env.development.local"), "utf8")).toBe(
      "VITE_TESTLOGIN_EMAIL=a@b.nl\nVITE_OMGEVING=test\n",
    );
  });

  it("maakt het bestand als het er niet is, en laat een .env.local zonder de regel staan", () => {
    writeFileSync(join(map, ".env.local"), "VITE_OMGEVING=productie\n");
    zetTestomgeving({ map });
    expect(readFileSync(join(map, ".env.development.local"), "utf8")).toBe("VITE_OMGEVING=test\n");
    expect(readFileSync(join(map, ".env.local"), "utf8")).toBe("VITE_OMGEVING=productie\n");
    expect(zonderTestomgeving("A=1\nVITE_OMGEVING='test'\n")).toBe("A=1\n");
    expect(metTestomgeving("VITE_OMGEVING=iets\nB=2\n")).toBe("B=2\nVITE_OMGEVING=test\n");
  });
});
