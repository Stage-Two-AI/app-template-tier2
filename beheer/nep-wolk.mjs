/**
 * Een nagebootste Cloudflare-, Supabase- en GitHub-kant voor de tests van beheer/.
 *
 * Alles wat het inrichtingsscript naar buiten doet komt hier langs: `fetchFn` voor de
 * API's van Cloudflare en Supabase, `maakAdmin` voor supabase-js (custom providers en
 * gebruikers) en `gh` voor de GitHub-CLI. Elke aanroep komt in `aanroepen`, zodat een
 * test de volgorde en het aantal schrijfacties kan nalopen. De wolk onthoudt wat er is
 * aangemaakt, zodat een tweede run echt tegen "alles bestaat al" aan loopt.
 *
 * Dit is geen testbestand zelf (geen `.test.` in de naam); `node --test beheer/` slaat
 * het over.
 */

const CF = "api.cloudflare.com/client/v4/accounts/acc";
const SB = "api.supabase.com/v1";
const SENTRY = "sentry.io/api/0";
const INGEST = "o1.ingest.de.sentry.io";

function leesBody(body) {
  try {
    return JSON.parse(body);
  } catch {
    return body;
  }
}

function antwoord(status, data) {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 404 ? "Not Found" : status >= 400 ? "Fout" : "OK",
    text: async () => (data === undefined ? "" : JSON.stringify(data)),
  };
}

const cfOk = (result) => antwoord(200, { success: true, errors: [], result });
const cfFout = (status, message) =>
  antwoord(status, { success: false, errors: [{ code: 10000, message }], result: null });

export function nepWolk({
  workerBestaat = false,
  idps = [{ id: "idp-otp", type: "onetimepin", name: "One-time PIN" }],
  subdomein = "stagetwo-acc",
  policies = [],
  apps = [],
  projecten = [],
  gebruikers = [],
  providers = [],
  ghVariabelen = {},
  ghSecrets = {},
  // Bestanden op de standaardtak van de app-repo, voor `gh api repos/<repo>/contents/<pad>`.
  // Standaard een app op versie 43 die zelf een klantportaal is: env.ts leest de lijst van
  // inlogdiensten en stack.config.json heeft de schakelaar (alleen de inrichting van een
  // klantportaal kijkt daarnaar).
  ghBestanden = {
    "src/lib/env.ts": "leesInlogdiensten(waarden.VITE_INLOGDIENST)",
    "stack.config.json": '{ "database": true, "klantportaal": true, "open_tabellen": {} }',
  },
  faal = () => null,
  poolerFout = null,
  // Turnstile: de geheimen die siteverify kent; null = elk geheim klopt.
  turnstileGeheimen = null,
  // Sentry: teams en projecten ({ slug, id, keys? }) van organisatie "klant"; met
  // aankomst false komt een proefmelding nooit aan.
  sentry = {},
} = {}) {
  const staat = {
    // Wordt true na een PUT van het script (de placeholder) en false na een DELETE.
    workerBestaat,
    // De instellingen van het team; `session_duration: null` is de standaard van 24 uur.
    organisatie: {
      name: "stagetwo",
      auth_domain: "stagetwo.cloudflareaccess.com",
      session_duration: null,
      created_at: "2026-01-01T00:00:00Z",
    },
    organisatieOpSlot: false,
    policies: policies.map((p) => ({ ...p })),
    apps: apps.map((a) => ({ ...a })),
    projecten: projecten.map((p) => ({ ...p })),
    auth: {},
    sql: [],
    // Dezelfde SQL, maar met het project erbij: { ref, query }.
    sqlOp: [],
    providers: providers.map((p) => ({ ...p })),
    gebruikers: gebruikers.map((g) => ({ ...g })),
    // Eigen gebruikers per project, op de url van supabase-js (`https://<ref>.supabase.co`).
    // Zonder eigen lijst delen de projecten `gebruikers`.
    gebruikersOp: {},
    ghVariabelen: structuredClone(ghVariabelen),
    // Secret-namen per omgeving; "repo" voor secrets op de repo zelf.
    ghSecrets: structuredClone(ghSecrets),
    teller: 0,
    // Een HTTP-status: dan faalt de pooler-endpoint met die status (bijvoorbeeld 500).
    poolerFout,
    // Zet een test dit, dan is dit het antwoord op de vraag naar de Cloudflare-inlogs
    // (bijvoorbeeld iets wat geen lijst is), in plaats van de rijen uit `gebruikers`.
    identiteitenAntwoord: undefined,
    sentry: {
      teams: structuredClone(sentry.teams ?? [{ slug: "klant" }]),
      projecten: structuredClone(sentry.projecten ?? []),
      aankomst: sentry.aankomst ?? true,
      // Een sleutel die Sentry weigert (401 of 403 op alles), of een organisatie waar leden
      // geen project mogen maken (403 op een nieuw project).
      weigert: sentry.weigert ?? null,
      geenNieuwProject: sentry.geenNieuwProject ?? false,
      // De event-id's van de proefmeldingen die binnenkwamen (ook als ze niet "aankomen").
      ontvangen: [],
      aangekomen: new Set(),
    },
  };
  const aanroepen = [];
  const nieuwId = (soort) => `${soort}-${++staat.teller}`;

  async function fetchFn(url, opties = {}) {
    const u = new URL(url);
    const methode = opties.method ?? "GET";
    // Een FormData (multipart, het Worker-script) blijft zoals hij is.
    const body =
      opties.body instanceof FormData
        ? opties.body
        : opties.body
          ? leesBody(opties.body)
          : undefined;
    const pad = `${u.host}${u.pathname}`;
    aanroepen.push({ soort: "fetch", methode, pad, url, body, headers: opties.headers });

    const fout = faal(methode, pad, body);
    if (fout)
      return pad.startsWith(CF)
        ? cfFout(fout.status, fout.message)
        : antwoord(fout.status, { message: fout.message });

    if (pad.startsWith(CF)) {
      const rest = pad.slice(CF.length);
      let m = null;
      const pas = (re) => {
        m = rest.match(re);
        return m;
      };
      if (rest === "/access/policies" && methode === "GET") return cfOk(staat.policies);
      if (rest === "/access/policies" && methode === "POST") {
        const p = { id: nieuwId("pol"), ...body };
        staat.policies.push(p);
        return cfOk(p);
      }
      if (pas(/^\/access\/policies\/([^/]+)$/)) {
        const i = staat.policies.findIndex((p) => p.id === m[1]);
        if (i === -1) return cfFout(404, "policy bestaat niet");
        if (methode === "PUT") {
          staat.policies[i] = { id: m[1], ...body };
          return cfOk(staat.policies[i]);
        }
        if (methode === "DELETE") {
          const inGebruik = staat.apps.some((a) => (a.policies ?? []).some((q) => q.id === m[1]));
          if (inGebruik) return cfFout(400, "policy is nog aan een app gekoppeld");
          staat.policies.splice(i, 1);
          return cfOk({ id: m[1] });
        }
      }
      if (rest === "/access/apps" && methode === "GET") return cfOk(staat.apps);
      if (rest === "/access/apps" && methode === "POST") {
        const a = { id: nieuwId("app"), aud: "aud", ...body };
        if (body.type === "saas") {
          const n = staat.teller;
          a.saas_app = { ...body.saas_app, client_id: `cid-${n}`, client_secret: `geheim-cs-${n}` };
        }
        staat.apps.push(a);
        // De echte API geeft het client_secret alleen bij het aanmaken terug.
        const bewaard = structuredClone(a);
        if (bewaard.saas_app) delete bewaard.saas_app.client_secret;
        staat.apps[staat.apps.length - 1] = bewaard;
        return cfOk(a);
      }
      if (pas(/^\/access\/apps\/([^/]+)$/)) {
        const i = staat.apps.findIndex((a) => a.id === m[1]);
        if (i === -1) return cfFout(404, "app bestaat niet");
        if (methode === "PUT") {
          staat.apps[i] = { ...staat.apps[i], ...body, id: m[1] };
          return cfOk(staat.apps[i]);
        }
        if (methode === "DELETE") {
          staat.apps.splice(i, 1);
          return cfOk({ id: m[1] });
        }
      }
      if (rest === "/access/identity_providers" && methode === "GET") return cfOk(idps);
      if (rest === "/access/organizations" && methode === "GET") return cfOk(staat.organisatie);
      if (rest === "/access/organizations" && methode === "PUT") {
        if (staat.organisatieOpSlot) return cfFout(403, "geen recht op de organisatie");
        staat.organisatie = { ...staat.organisatie, ...body };
        return cfOk(staat.organisatie);
      }
      if (rest === "/workers/subdomain" && methode === "GET") return cfOk({ subdomain: subdomein });
      if (pas(/^\/workers\/scripts\/([^/]+)$/)) {
        if (methode === "GET")
          return staat.workerBestaat
            ? antwoord(200, undefined)
            : cfFout(404, "script bestaat niet");
        if (methode === "PUT") {
          if (!(body instanceof FormData)) return cfFout(400, "script verwacht multipart");
          staat.workerBestaat = true;
          return cfOk({ id: m[1] });
        }
        if (methode === "DELETE") {
          if (!staat.workerBestaat) return cfFout(404, "script bestaat niet");
          staat.workerBestaat = false;
          return cfOk(null);
        }
      }
      if (pas(/^\/workers\/scripts\/([^/]+)\/subdomain$/) && methode === "POST") {
        if (!staat.workerBestaat) return cfFout(404, "script bestaat niet");
        return cfOk(body);
      }
      return cfFout(404, `geen nep-route ${methode} ${rest}`);
    }

    if (pad.startsWith(SB)) {
      const rest = pad.slice(SB.length);
      let m = null;
      const pas = (re) => {
        m = rest.match(re);
        return m;
      };
      if (rest === "/projects" && methode === "GET") return antwoord(200, staat.projecten);
      if (rest === "/projects" && methode === "POST") {
        const p = {
          ref: `ref${String(++staat.teller).padStart(17, "0")}`,
          name: body.name,
          organization_slug: body.organization_slug,
          region: body.region,
          status: "COMING_UP",
        };
        staat.projecten.push(p);
        return antwoord(201, p);
      }
      if (pas(/^\/projects\/([^/]+)$/)) {
        const i = staat.projecten.findIndex((p) => p.ref === m[1]);
        if (i === -1) return antwoord(404, { message: "project bestaat niet" });
        if (methode === "GET") {
          staat.projecten[i].status = "ACTIVE_HEALTHY";
          return antwoord(200, staat.projecten[i]);
        }
        if (methode === "DELETE") {
          const [weg] = staat.projecten.splice(i, 1);
          return antwoord(200, { ref: weg.ref });
        }
      }
      if (pas(/^\/projects\/([^/]+)\/api-keys$/) && methode === "GET") {
        return antwoord(200, [
          { name: "anon", type: "legacy", api_key: `anon-${m[1]}` },
          { name: "service_role", type: "legacy", api_key: `geheim-sr-${m[1]}` },
          { name: "default", type: "publishable", api_key: `sb_publishable_${m[1]}` },
        ]);
      }
      if (pas(/^\/projects\/([^/]+)\/config\/database\/pooler$/) && methode === "GET") {
        if (staat.poolerFout) return antwoord(staat.poolerFout, { message: "pooler kapot" });
        if (staat.geenPooler) return antwoord(200, []);
        return antwoord(200, [
          {
            database_type: "PRIMARY",
            db_host: staat.projecten.find((x) => x.ref === m[1])?.name?.endsWith("-test")
              ? "aws-1-eu-central-1.pooler.supabase.com"
              : "aws-0-eu-central-1.pooler.supabase.com",
          },
        ]);
      }
      if (pas(/^\/projects\/([^/]+)\/config\/auth$/)) {
        if (methode === "GET") return antwoord(200, { disable_signup: false, ...staat.auth[m[1]] });
        if (methode === "PATCH") {
          staat.auth[m[1]] = { ...staat.auth[m[1]], ...body };
          return antwoord(200, staat.auth[m[1]]);
        }
      }
      if (pas(/^\/projects\/([^/]+)\/database\/password$/) && methode === "PATCH") {
        if (!staat.projecten.some((p) => p.ref === m[1]))
          return antwoord(404, { message: "project bestaat niet" });
        return antwoord(200, { message: "ok" });
      }
      if (pas(/^\/projects\/([^/]+)\/database\/query$/) && methode === "POST") {
        staat.sql.push(body.query);
        staat.sqlOp.push({ ref: m[1], query: body.query });
        // De vraag naar de Cloudflare-inlogs (klantportaal): de rijen uit auth.identities
        // van dit project. De identiteiten staan in de nep-wolk op de gebruiker zelf.
        if (
          /^select .*from auth\.identities where provider = 'custom:cloudflare'/.test(body.query)
        ) {
          if (staat.identiteitenAntwoord !== undefined) {
            return antwoord(201, staat.identiteitenAntwoord);
          }
          const lijst = staat.gebruikersOp[`https://${m[1]}.supabase.co`] ?? staat.gebruikers;
          return antwoord(
            201,
            lijst.flatMap((g) =>
              (g.identities ?? [])
                .filter((i) => i.provider === "custom:cloudflare")
                .map((i) => ({
                  user_id: g.id,
                  email: String(i.identity_data?.email ?? "").toLowerCase(),
                })),
            ),
          );
        }
        // Het sluiten van een klantportaal: elk account zonder Cloudflare-inlog krijgt het
        // klantkenmerk in app_metadata; het antwoord is één rij per account.
        if (/^update auth\.users set raw_app_meta_data/.test(body.query)) {
          const lijst = staat.gebruikersOp[`https://${m[1]}.supabase.co`] ?? staat.gebruikers;
          const klanten = lijst.filter(
            (g) => !(g.identities ?? []).some((i) => i.provider === "custom:cloudflare"),
          );
          for (const g of klanten) {
            g.app_metadata = { ...g.app_metadata, klantportaal_klant: true };
          }
          return antwoord(
            201,
            klanten.map((g) => ({ id: g.id })),
          );
        }
        return antwoord(201, []);
      }
      return antwoord(404, { message: `geen nep-route ${methode} ${rest}` });
    }
    if (pad.startsWith(SENTRY)) {
      const rest = pad.slice(SENTRY.length);
      const sn = staat.sentry;
      if (sn.weigert) return antwoord(sn.weigert, { detail: "Forbidden" });
      let m = rest.match(/^\/organizations\/klant\/(projects|teams)\/$/);
      if (m && methode === "GET") return antwoord(200, m[1] === "teams" ? sn.teams : sn.projecten);
      m = rest.match(/^\/teams\/klant\/([^/]+)\/projects\/$/);
      if (m && methode === "POST") {
        if (sn.geenNieuwProject)
          return antwoord(403, {
            detail: "Your organization has disabled this feature for members.",
          });
        if (!sn.teams.some((t) => t.slug === m[1]))
          return antwoord(404, { detail: "team bestaat niet" });
        const id = String(100 + sn.projecten.length);
        const p = { slug: body.slug, name: body.name, id, team: m[1], platform: body.platform };
        sn.projecten.push(p);
        return antwoord(201, p);
      }
      m = rest.match(/^\/projects\/klant\/([^/]+)\/keys\/$/);
      if (m && methode === "GET") {
        const p = sn.projecten.find((x) => x.slug === m[1]);
        if (!p) return antwoord(404, { detail: "project bestaat niet" });
        return antwoord(
          200,
          p.keys ?? [{ isActive: true, dsn: { public: `https://abc${p.id}@${INGEST}/${p.id}` } }],
        );
      }
      m = rest.match(/^\/projects\/klant\/([^/]+)\/events\/([0-9a-f]+)\/$/);
      if (m && methode === "GET") {
        return sn.aangekomen.has(m[2])
          ? antwoord(200, { eventID: m[2] })
          : antwoord(404, { detail: "Event not found" });
      }
      return antwoord(404, { detail: `geen nep-route ${methode} ${rest}` });
    }
    if (u.host === INGEST && /^\/api\/\d+\/envelope\/$/.test(u.pathname) && methode === "POST") {
      const [kop] = String(body).split("\n");
      const id = JSON.parse(kop).event_id;
      staat.sentry.ontvangen.push(id);
      if (staat.sentry.aankomst) staat.sentry.aangekomen.add(id);
      return antwoord(200, { id });
    }
    if (pad === "challenges.cloudflare.com/turnstile/v0/siteverify" && methode === "POST") {
      const kent = turnstileGeheimen === null || turnstileGeheimen.includes(body?.secret);
      return antwoord(200, {
        success: false,
        "error-codes": [kent ? "invalid-input-response" : "invalid-input-secret"],
      });
    }
    return antwoord(404, { message: `onbekende host ${u.host}` });
  }

  /** Een nagebootste `createClient(url, sleutel).auth.admin`. */
  function maakAdmin(url, sleutel) {
    const log = (actie, extra = {}) =>
      aanroepen.push({ soort: "admin", methode: actie, url, sleutel, ...extra });
    const lijst = () => staat.gebruikersOp[url] ?? staat.gebruikers;
    return {
      customProviders: {
        async listProviders() {
          log("listProviders");
          return {
            data: { providers: staat.providers.map(({ client_secret, ...p }) => p) },
            error: null,
          };
        },
        async createProvider(params) {
          log("createProvider", { body: params });
          staat.providers.push({ ...params, id: nieuwId("prov") });
          return { data: params, error: null };
        },
        async updateProvider(identifier, params) {
          log("updateProvider", { body: { identifier, ...params } });
          const p = staat.providers.find((q) => q.identifier === identifier);
          Object.assign(p, params);
          return { data: p, error: null };
        },
        async deleteProvider(identifier) {
          log("deleteProvider", { body: { identifier } });
          staat.providers = staat.providers.filter((q) => q.identifier !== identifier);
          return { data: null, error: null };
        },
      },
      async listUsers({ page = 1, perPage = 50 } = {}) {
        log("listUsers");
        // Zoals de echte admin-lijst: zonder de identiteiten (Supabase Auth laadt ze daar
        // niet mee). Wie ze nodig heeft, vraagt ze aan de database.
        const users = lijst()
          .slice((page - 1) * perPage, page * perPage)
          .map(({ identities, ...g }) => ({ ...g, identities: null }));
        return { data: { users }, error: null };
      },
      async updateUserById(id, attrs) {
        log("updateUserById", { body: { id, ...attrs } });
        const g = lijst().find((q) => q.id === id);
        if (attrs.ban_duration === "none") delete g.banned_until;
        else g.banned_until = "2126-01-01T00:00:00Z";
        return { data: { user: g }, error: null };
      },
    };
  }

  /** Een nagebootste `gh`-CLI: variabelen en secrets per omgeving of op de repo ("repo"). */
  async function gh(args, { invoer } = {}) {
    aanroepen.push({ soort: "gh", methode: `gh ${args[0]} ${args[1]}`, args, invoer });
    const env = args.includes("--env") ? args[args.indexOf("--env") + 1] : "repo";
    const [soort, actie, naam] = args;
    if (soort === "api") {
      const m = actie.match(/^repos\/[^/]+\/[^/]+\/contents\/(.+)$/);
      if (m && Object.hasOwn(ghBestanden, m[1])) {
        return Buffer.from(ghBestanden[m[1]], "utf8").toString("base64");
      }
      throw new Error(`gh api ${actie} gaf 1: gh: Not Found (HTTP 404)`);
    }
    if (soort === "variable" && actie === "list") {
      const v = staat.ghVariabelen[env] ?? {};
      return JSON.stringify(Object.entries(v).map(([name, value]) => ({ name, value })));
    }
    if (soort === "variable" && actie === "set") {
      staat.ghVariabelen[env] = { ...staat.ghVariabelen[env], [naam]: invoer };
      return "";
    }
    if (soort === "variable" && actie === "delete") {
      delete staat.ghVariabelen[env]?.[naam];
      return "";
    }
    if (soort === "secret" && actie === "list") {
      return JSON.stringify((staat.ghSecrets[env] ?? []).map((name) => ({ name })));
    }
    if (soort === "secret" && actie === "set") {
      staat.ghSecrets[env] ??= [];
      if (!staat.ghSecrets[env].includes(naam)) staat.ghSecrets[env].push(naam);
      return "";
    }
    if (soort === "secret" && actie === "delete") {
      staat.ghSecrets[env] = (staat.ghSecrets[env] ?? []).filter((s) => s !== naam);
      return "";
    }
    throw new Error(`nep-gh kent ${args.join(" ")} niet`);
  }

  /** Alle schrijfacties, in volgorde, als korte labels. */
  function schrijfacties() {
    return aanroepen
      .filter((a) => {
        // De toets van het Turnstile-geheim is een POST, maar wijzigt niets,
        // en een leesvraag aan de database (een select) evenmin.
        if (a.soort === "fetch" && /^select /i.test(a.body?.query ?? "")) return false;
        if (a.soort === "fetch") return a.methode !== "GET" && !a.pad.includes("/siteverify");
        if (a.soort === "admin") return !["listProviders", "listUsers"].includes(a.methode);
        return !a.args.includes("list") && a.args[0] !== "api";
      })
      .map((a) => {
        if (a.soort === "fetch") {
          const kort = a.pad.replace(CF, "cf").replace(SB, "sb").replace(SENTRY, "sentry");
          const type = a.body?.type ? ` ${a.body.type}` : "";
          return `${a.methode} ${kort}${type}`;
        }
        if (a.soort === "admin") return `admin ${a.methode}`;
        return `gh ${a.args.slice(0, 3).join(" ")}`;
      });
  }

  return { fetchFn, maakAdmin, gh, aanroepen, staat, schrijfacties };
}
