import { haalTestloginOp } from "../testlogin.mjs";
import { testDatabase } from "./stack-config.mjs";

/**
 * Inloggen als testgebruiker in de preview van de Claude-app, zonder knop in de app en zonder
 * dat iemand het wachtwoord ziet (versie 49).
 *
 * scripts/preview.mjs zet dit onderdeel bij de dev-server van Vite. Het bestaat alleen daar:
 * nooit in een build, nooit op Cloudflare. Het doet drie dingen:
 *
 *   1. Het adres `/__testlogin/sessie` (alleen vanaf deze computer) logt de testgebruiker in bij
 *      de TESTDATABASE en geeft de sessie terug. Het wachtwoord blijft op de computer: het
 *      staat in .env.development.local en gaat nooit naar de browser. Is het wachtwoord
 *      verlopen (het wordt elke nacht vernieuwd), dan haalt dit het zelf opnieuw op
 *      (scripts/testlogin.mjs) en probeert het nog één keer.
 *   2. Een klein script op elke pagina kijkt of er een sessie is. Zo niet, dan vraagt het er
 *      een aan en zet die neer waar de app haar zoekt (waar supabase-js de sessie bewaart).
 *      Dat werkt dus ook in een app met een eigen inlogscherm, zonder knop.
 *   3. Lukt het niet, dan staat de reden onderaan in beeld, in gewone taal.
 *
 * Wie het inlogscherm zelf wil zien, opent de preview met `?handmatig` achter het adres; dan
 * logt dit tabblad niet meer vanzelf in.
 *
 * Dit bestand is van de template en komt met elke versie mee.
 */

export const PAD_SESSIE = "/__testlogin/sessie";
export const PAD_SCRIPT = "/__testlogin/client.js";

/** Waar supabase-js de sessie bewaart: `sb-<eerste deel van het adres>-auth-token`. */
export function opslagSleutel(supabaseUrl) {
  try {
    return `sb-${new URL(supabaseUrl).hostname.split(".")[0]}-auth-token`;
  } catch {
    return null;
  }
}

const LOKAAL = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

/**
 * Komt dit verzoek van deze computer, en van de pagina van de preview zelf? Het adres van de
 * afzender, de kop Host (tegen een site die een eigen naam naar 127.0.0.1 laat wijzen) en,
 * als de browser hem meestuurt, Sec-Fetch-Site.
 */
export function isEigenVerzoek(req) {
  const afzender = String(req.socket?.remoteAddress ?? "").replace(/^::ffff:/, "");
  if (afzender !== "127.0.0.1" && afzender !== "::1") return false;
  const host = String(req.headers?.host ?? "")
    .toLowerCase()
    .replace(/:\d+$/, "");
  if (!LOKAAL.has(host)) return false;
  const site = req.headers?.["sec-fetch-site"];
  return site === undefined || site === "same-origin";
}

/** Inloggen met adres en wachtwoord bij Supabase; de sessie, of null als het niet lukt. */
export async function logIn({ url, anonKey, email, wachtwoord, haal = globalThis.fetch }) {
  let antwoord;
  try {
    antwoord = await haal(`${url.replace(/\/+$/, "")}/auth/v1/token?grant_type=password`, {
      method: "POST",
      headers: { apikey: anonKey, "content-type": "application/json" },
      body: JSON.stringify({ email, password: wachtwoord }),
    });
  } catch {
    return null;
  }
  if (!antwoord.ok) return null;
  const sessie = await antwoord.json();
  if (typeof sessie?.access_token !== "string" || typeof sessie?.refresh_token !== "string") {
    return null;
  }
  // supabase-js verwacht ook het tijdstip waarop de sessie verloopt.
  if (typeof sessie.expires_at !== "number" && typeof sessie.expires_in === "number") {
    sessie.expires_at = Math.floor(Date.now() / 1000) + sessie.expires_in;
  }
  return sessie;
}

/**
 * De sessie van de testgebruiker: `{ ok: true, opslag, sessie }` of `{ ok: false, reden }`.
 *
 * `leesOmgeving()` geeft de VITE_-waarden zoals ze nu in de env-bestanden staan (elke keer
 * opnieuw gelezen), `haalOp()` haalt een nieuwe testlogin op en gooit met de reden als dat
 * niet lukt. Alleen de testdatabase uit stack.config.json: nooit productie.
 */
export async function testSessie({
  leesOmgeving,
  haalOp = haalTestloginOp,
  test = testDatabase(),
  haal = globalThis.fetch,
}) {
  const omgeving = leesOmgeving();
  const url = omgeving.VITE_SUPABASE_URL ?? "";
  const anonKey = omgeving.VITE_SUPABASE_ANON_KEY ?? "";
  if (!url || !anonKey) {
    return {
      ok: false,
      reden:
        "De preview heeft geen toegang tot de testdatabase: in .env.local staat geen adres of sleutel. Draai `pnpm env:test`.",
    };
  }
  if (!test || url.replace(/\/+$/, "") !== String(test.url).replace(/\/+$/, "")) {
    return {
      ok: false,
      reden:
        "De preview wijst niet naar de testdatabase van deze app. Automatisch inloggen als testgebruiker kan alleen daar.",
    };
  }
  const opslag = opslagSleutel(url);
  const probeer = async (waarden) => {
    const email = waarden.VITE_TESTLOGIN_EMAIL;
    const wachtwoord = waarden.VITE_TESTLOGIN_WACHTWOORD;
    if (!email || !wachtwoord) return null;
    return logIn({ url, anonKey, email, wachtwoord, haal });
  };

  let sessie = await probeer(omgeving);
  if (!sessie) {
    // Geen testlogin, of een verlopen wachtwoord: opnieuw ophalen en nog één keer proberen.
    try {
      haalOp();
    } catch (fout) {
      return {
        ok: false,
        reden: `De testlogin ophalen lukte niet. ${fout instanceof Error ? fout.message : String(fout)}`,
      };
    }
    sessie = await probeer(leesOmgeving());
  }
  if (!sessie) {
    return {
      ok: false,
      reden:
        "Inloggen als testgebruiker lukte niet, ook niet met een vers opgehaald wachtwoord. Start in de beheer-repo de workflow Testdatabase verversen; die maakt een nieuwe testlogin.",
    };
  }
  return { ok: true, opslag, sessie };
}

/**
 * Het script dat de preview op elke pagina zet. `sleutel` is de plek van de sessie; de tekst
 * is gewone JavaScript voor de browser, zonder afhankelijkheden.
 */
export function clientScript(sleutel) {
  return `// Stage Two-preview: inloggen als testgebruiker (scripts/lib/testlogin-preview.mjs).
const SLEUTEL = ${JSON.stringify(sleutel)};
const UIT = "stagetwo-testlogin-uit";
if (new URLSearchParams(location.search).has("handmatig")) sessionStorage.setItem(UIT, "1");
let bezig = false;
let mislukt = false;

function toon(reden) {
  let balk = document.getElementById("stagetwo-testlogin");
  if (!balk) {
    balk = document.createElement("div");
    balk.id = "stagetwo-testlogin";
    balk.setAttribute("role", "status");
    balk.style.cssText =
      "position:fixed;left:0;right:0;bottom:0;z-index:2147483647;padding:12px 16px;" +
      "background:#fff4e5;color:#5c3b00;border-top:2px solid #e0a040;font:14px/1.4 system-ui,sans-serif;white-space:pre-wrap";
    document.body.appendChild(balk);
  }
  balk.textContent = "Preview: automatisch inloggen als testgebruiker lukte niet. " + reden + " (Herlaad de pagina om het opnieuw te proberen.)";
}

async function kijk() {
  if (bezig || mislukt || sessionStorage.getItem(UIT) || localStorage.getItem(SLEUTEL)) return;
  bezig = true;
  try {
    const antwoord = await fetch(${JSON.stringify(PAD_SESSIE)}, { method: "POST", headers: { "x-testlogin": "1" } });
    const uit = await antwoord.json();
    if (uit.ok) {
      localStorage.setItem(SLEUTEL, JSON.stringify(uit.sessie));
      location.reload();
      return;
    }
    mislukt = true;
    toon(String(uit.reden || "De reden is onbekend."));
  } catch {
    // De dev-server is even weg (herstart): de volgende ronde probeert het opnieuw.
  } finally {
    bezig = false;
  }
}

kijk();
// Ook later: de nachtelijke verversing beëindigt de sessie, en dan logt dit opnieuw in.
setInterval(kijk, 3000);
`;
}

function antwoord(res, status, soort, tekst) {
  res.statusCode = status;
  res.setHeader("content-type", soort);
  res.setHeader("cache-control", "no-store");
  res.end(tekst);
}

/**
 * Het onderdeel voor Vite. Alleen in de dev-server (`apply: "serve"`).
 * `leesOmgeving` en `haalOp` zijn er voor de tests; preview.mjs geeft `leesOmgeving` mee.
 */
export function testloginPreview({ leesOmgeving, haalOp, test, haal } = {}) {
  let lopend = null;
  return {
    name: "stagetwo-testlogin-preview",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const pad = String(req.url ?? "").split("?")[0];
        if (pad !== PAD_SESSIE && pad !== PAD_SCRIPT) return next();
        if (!isEigenVerzoek(req))
          return antwoord(res, 403, "text/plain; charset=utf-8", "Alleen vanaf deze computer.");
        if (pad === PAD_SCRIPT) {
          const sleutel = opslagSleutel(leesOmgeving().VITE_SUPABASE_URL ?? "");
          const tekst = sleutel
            ? clientScript(sleutel)
            : "// Geen database in de preview: niets om in te loggen.\n";
          return antwoord(res, 200, "text/javascript; charset=utf-8", tekst);
        }
        // Een eigen kop: een pagina van een andere site kan die niet meesturen zonder toestemming.
        if (req.method !== "POST" || req.headers["x-testlogin"] !== "1") {
          return antwoord(res, 405, "text/plain; charset=utf-8", "Alleen POST vanaf de preview.");
        }
        try {
          // Eén poging tegelijk: twee tabbladen halen niet allebei een nieuwe testlogin op.
          lopend ??= testSessie({ leesOmgeving, haalOp, test, haal }).finally(() => {
            lopend = null;
          });
          const uit = await lopend;
          return antwoord(res, 200, "application/json; charset=utf-8", JSON.stringify(uit));
        } catch (fout) {
          const reden = fout instanceof Error ? fout.message : String(fout);
          return antwoord(
            res,
            200,
            "application/json; charset=utf-8",
            JSON.stringify({ ok: false, reden }),
          );
        }
      });
    },
    transformIndexHtml() {
      return [{ tag: "script", attrs: { type: "module", src: PAD_SCRIPT }, injectTo: "body" }];
    },
  };
}
