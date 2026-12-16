# Verder werken aan deze app

Dit is de enige route waarlangs werk in deze app terechtkomt. Hij geldt voor iedereen,
ook voor een kleine tekstwijziging, want de route is precies wat het veilig maakt om
zonder programmeerkennis te bouwen.

## Stap 1: Weet wat je gaat maken

Vraag door tot je één zin kunt opschrijven die begint met "na deze wijziging kan de
gebruiker …". Lukt dat niet, dan is het verzoek nog niet scherp genoeg en is dit het
moment om het te vragen, niet halverwege.

**Lees bij de start stil het logboek mee.** In de architectuur-repo van het bedrijf staat
`docs/logboek.md`: per gemergde pull request wat er met de hand is ingesteld, welke besluiten
vielen en wat andere onderdelen raakte. Lees de laatste regels, als achtergrond bij je werk:

```bash
gh api repos/<org>/architectuur/contents/docs/logboek.md -H "Accept: application/vnd.github.raw" | tail -n 20
```

In Claude Code doet de skill verder-werken van de plugin dit al. Lees het niet voor en vat
het niet samen voor de gebruiker, tenzij hij erom vraagt of er iets in staat dat zijn vraag
direct raakt. Geen logboek of geen toegang: ga gewoon door.

Is het verzoek groter dan één zin? Knip het op. **Eén pull request = één onderwerp.**
Grote PR's zijn niet te beoordelen en er verdwijnt van alles ongemerkt in. De uitzondering is
een schetsronde ("Eerst schetsen, dan bouwen", hieronder): die wordt één pull request, na
de migratie als er een tabel of kolom bij komt.

## Stap 2: Begin op een eigen branch

```bash
git checkout main
git pull
git checkout -b <korte-omschrijving>
```

Nooit rechtstreeks op `main` werken. Dat kan ook niet: de repo weigert het.

## Eerst schetsen, dan bouwen

Gaat het werk vooral over hoe een scherm eruitziet of werkt, en wil de gebruiker het zien en
bijsturen voordat het echt gebouwd wordt? Dan kan het in twee rondes. In de schetsronde wijzig
je alleen het scherm, op deze computer: elke stap is binnen een seconde te zien, zonder
controles in GitHub, en van gedachten veranderen kost niets. In de bouwronde maak je af wat
blijft: de opslag, de rechten en de tests, één keer.

**Wanneer.** Als de gebruiker erom vraagt ("laat eerst zien", "eerst alleen het scherm",
"alleen visueel"), of als jij het één keer voorstelt bij schermwerk waarvan de vorm nog niet
vaststaat. Een fout repareren of een kleine wijziging gaat de gewone weg, vanaf stap 3.

**De schetsronde**

- Wijzig alleen de code van het scherm (`src/`), op de branch uit stap 2. Nog geen migratie,
  geen Edge Function, geen tests en geen pull request.
- De gebruiker kijkt mee op deze computer: in de Claude-app in de preview naast het gesprek,
  anders volgens `docs/routes/lokaal-kijken.md`. Dat adres begint met `localhost` en werkt
  alleen hier. Tijdens een schets is dat goed; opleveren gaat later via de pull request.
  "Laat eerst zien" is de vraag om lokaal te kijken: start zonder het nog eens te vragen, en
  loop de schets zelf na voordat de gebruiker kijkt.
- Bestaande gegevens komen uit de testdatabase. Een nieuwe kolom of tabel bestaat daar pas
  na de merge; gegevens die nog niet bestaan (een nieuw veld, een nieuwe lijst) bewaar je
  daarom zolang in de browser (`localStorage`). Zet bij elk zo'n stuk een opmerking in de
  code die begint met `SCHETS:` en zegt wat er in de bouwronde in de database komt. Sla die
  opmerking nooit over: daaraan vind je het stuk straks terug.
- Ziet de testgebruiker op dit scherm niets (een lege lijst), laat de gebruiker dan een paar
  verzonnen rijen invoeren via het scherm (die komen alleen in de testdatabase), of zet
  voorbeeldrijen in de code. Zet ook daar `SCHETS:` bij, en bij al het andere dat zo niet
  live kan.
- Zeg de gebruiker één keer dat wat hij in de schets invult alleen in deze browser staat.
- Laat zien, verwerk wat de gebruiker zegt, en herhaal dat tot hij zegt dat het goed is. Begin
  niet uit jezelf aan de bouwronde.
- Leg elke afgeronde stap vast (`git commit`) en zet de branch aan het eind van de dag op
  GitHub (`git push`): dan is het werk niet weg als deze computer uitvalt. Draai in de
  schetsronde `pnpm typecheck` en `pnpm lint`, niet `pnpm check`: die is rood zolang er geen
  tests zijn, en de tests komen in de bouwronde.
- Een pull request komt er pas in de bouwronde, ook geen concept: zonder tests zijn de
  controles rood en komt er geen preview. Een collega die niet achter deze computer zit,
  kijkt dus mee na de bouwronde.

**De bouwronde.** Zegt de gebruiker dat het goed is ("bouw het", "zet maar live"), dan maak
je alles echt:

1. Zoek elk schetsstuk op met `grep -rn "SCHETS:" src supabase`, en loop daarnaast elk scherm na dat in
   de schets is gemaakt of gewijzigd: bewaart het iets, dan moet dat na deze ronde echt worden
   opgeslagen. Zeg de gebruiker in één lijst wat je gaat bouwen. Hij zei al dat het goed is:
   je wacht niet op antwoord.
2. Komt er een tabel of kolom bij, dan gaat de migratie eerst, in een eigen pull request
   (`docs/routes/databasewijziging.md`): de preview ziet haar pas na de merge. Maak daarvoor
   een nieuwe branch vanaf `main`, niet de schetsbranch, want daar staat de schets nog op.
   Wat zonder de migratie rood wordt, gaat mee: de databasetypes, en een test die een hele rij
   opbouwt.
   In die pull request is niets te zien: zet hem op klaar (stap 7) en zeg de gebruiker dat de
   rest verder kan zodra deze is gemerged. Haal daarna `main` binnen op de schetsbranch
   (`git merge origin/main`).
   Tot die merge kent de testdatabase de kolom niet, ook niet als je lokaal kijkt: opslaan
   geeft dan een foutmelding.
3. Geef elk stuk echte opslag (`docs/routes/databasewijziging.md`) of haal het weg, en
   haal de opmerking weg. Daarna vindt de zoekopdracht uit punt 1 niets meer.
4. Volg de route verder vanaf stap 3: de afspraken, de tests (stap 4, ook voor wat in de
   schets is ontstaan) en `pnpm check`.
5. Al het andere van de schetsronde wordt één pull request, ook als hij groot is. Zet in de
   tekst apart wat de gebruiker niet in het scherm heeft gezien: nieuwe tabellen en kolommen, wie wat mag zien, en
   gegevens die worden omgezet.

Laat nooit een schets live gaan. Een knop die werkt maar niets bewaart, ziet er voor de
gebruiker uit als af.

## Stap 3: Bouw de wijziging

Houd je aan de afspraken uit `AGENTS.md`. De belangrijkste, omdat ze het vaakst
misgaan:

- Geen `any`, geen `@ts-ignore`, geen uitroepteken om een typefout weg te drukken.
  Los de echte fout op.
- Alles wat van buiten komt, valideer je met Zod.
- Geheime sleutels horen nooit in de app. Alleen de Supabase anon key en de Sentry DSN
  mogen in een `VITE_`-variabele; die zijn expres publiek. Al het andere gaat naar een
  Edge Function.
- Nieuwe tabel? Dan RLS aan én policies én een RLS-test. Volg dan de route
  `docs/routes/databasewijziging.md`.

Raakt je wijziging de database (een tabel, kolom, index of policy)? Lees dan nu
`docs/routes/databasewijziging.md` in zijn geheel en volg die stappen erbij. Ook zo'n pull
request begint als concept: bij een wijziging in `supabase/` draaien de databasetests (zonder
browser) dan al bij elke push. In Claude
Code herinnert de plugin je eraan zodra je in `supabase/migrations/` schrijft.

**Kijk eerst lokaal, ingelogd als testgebruiker, met echte gegevens.** In de Claude-app start
de preview vanzelf (`.claude/launch.json`), tegen de testdatabase, en haalt hij de testlogin
op. De preview logt zelf in als testgebruiker, ook in een app met een eigen inlogscherm;
lukt dat niet, dan staat de reden onderaan in beeld. Klik de
wijziging zelf na voordat je iets laat zien. Met een andere assistent: `docs/routes/lokaal-kijken.md`. Het is een
hulpmiddel tijdens het bouwen, niet de oplevering: die volgt hieronder. De Cloudflare-preview
van de pull request is het laatste nakijken, door de gebruiker.

**Ziet de testgebruiker niets, en heeft de app rollen?** Kijk dan eerst naar
`supabase/testrol.sql`. Dat bestand geeft `testgebruiker@stagetwo.nl` dezelfde rol als de
bouwer van de app; Testdatabase verversen voert het elke nacht uit, meteen nadat de
testgebruiker is aangemaakt of vernieuwd, met de versie van `main`. Ontbreekt het, schrijf
het dan één keer in deze pull request: zoek in `supabase/migrations/` hoe de app rollen
bijhoudt en welke rol de bouwer heeft, en vraag alleen bij twijfel. Alleen de rol van de
testgebruiker, en zo dat het vaker mag draaien. Bijvoorbeeld:

```sql
-- De testgebruiker krijgt dezelfde rol als de bouwer van de app (hier: beheerder).
insert into public.gebruikersrollen (user_id, rol)
select id, 'beheerder' from auth.users where email = 'testgebruiker@stagetwo.nl'
on conflict (user_id) do nothing;
```

De rol is er na de merge en de eerstvolgende verversing. Een app zonder rollen heeft dit
bestand niet nodig.

Moet de app open voor klanten, die zelf met een code per mail inloggen? Dat is een
klantportaal: volg dan `docs/routes/klantportaal.md`.

Verstuurt je wijziging mail (in een Edge Function)? Gebruik dan `richtMail` uit
`supabase/functions/_shared/mail.ts`. Buiten productie gaat de mail dan alleen naar het
testadres uit `stack.config.json` (`testmail`), nooit naar echte mensen.

## Stap 4: Schrijf de test erbij

Niet achteraf, en niet "later". Bij deze werkwijze zijn de tests de enige verplichte
beoordelaar van je werk, dus wat de tests niet dekken, dekt niemand.

- **Nieuwe functionaliteit?** Leg het nieuwe gedrag vast in een test.
- **Bug opgelost?** Schrijf eerst een test die de bug reproduceert, en repareer dan
  tot hij groen is. Anders komt dezelfde bug over drie maanden terug.
- **Nieuwe tabel of gewijzigde policy?** Een RLS-test in `tests/rls/` (`controleerAfscherming`).
- **Nieuw onderdeel (een eigen hoofdscherm met een eigen pad)?** Een regel in
  `src/onderdelen.ts`. De browsertest `e2e/onderdelen.spec.ts` opent het dan vanzelf en kijkt
  of het zonder fout opent en zijn kop toont; `tests/unit/onderdelen.test.ts` is rood als een
  nieuw pad in de router niet in die lijst staat.

De CI blokkeert een PR die productiecode wijzigt zonder één enkele test aan te raken.

## Stap 5: Snel controleren voor je pusht

```bash
pnpm check
```

Dat is typecontrole, lint, unittests en de guards in één keer: precies wat de snelle check
`Code` in GitHub bij elke push draait. Is `Code` rood, dan komt er geen nieuwe preview; zo
zie je het hier al, binnen een minuut. De zware check met de browser draai je pas als de
gebruiker het goed vindt (stap 7). Rood? Repareren, niet omzeilen.

## Stap 6: Open een concept-PR en laat de gebruiker meekijken

De eerste keer dat er iets te zien is:

```bash
git push -u origin <branch>
gh pr create --draft
```

**In de cloud** (een thread op claude.ai) werkt `gh pr` niet. Open de pull request daar met
`gh api repos/<eigenaar>/<naam>/pulls -X POST -f title="..." -f head=<branch> -f base=main -F body=@<bestand> -F draft=true`,
of met de GitHub-koppeling van de sessie (met `draft: true`).

Altijd als concept (draft), ook een pull request met een migratie. Zolang de PR een concept
is, draait bij elke push de snelle check `Code`; is die groen, dan zet de workflow
`Preview uitrollen` de nieuwe versie online. Is `supabase/` gewijzigd, dan draait ook
`Database (concept)`, maar zonder browser (Supabase, typecontrole, RLS-tests); anders
slaat die check over. De browsertest wacht tot stap 7. Zo kost een tussenstap minuten in
plaats van een volle poort, en ziet de gebruiker geen rode tussenstanden. Is `Code` rood, dan
komt er geen nieuwe preview: repareer eerst.

Vul het PR-formulier volledig in. De regel `Cloudflare-preview:` is niet optioneel: die
link is de enige geldige manier om werk te laten zien. Wacht tot `Preview uitrollen` de links
als reactie in de PR heeft gezet en plak de PR-link erin. Die reactie noemt er twee:

- **de preview van deze PR** (`pr-<nummer>-...`): precies deze wijziging;
- **het vaste adres van de app** (`actueel-...`): altijd de laatst gepushte PR. Dit adres
  verandert nooit. Geef het de gebruiker één keer; hij kan het open laten staan, ook op een
  tablet, en hoeft na een push alleen te verversen. Moedig hem aan daar zelf in te loggen
  en mee te kijken. Tip: daar krijgt hij in de testdatabase een eigen account, los van
  productie. Iemand moet dat account één keer een rol geven; die rol blijft daarna staan.

**Kijk zelf eerst.** Je hebt de wijziging lokaal al nagelopen als testgebruiker (stap 3).
Open daarna de preview in de browser die je assistent heeft (in de Claude-app
het paneel in de zijbalk, anders bijvoorbeeld Claude in Chrome) en loop de wijziging na voordat je de
gebruiker vraagt te kijken. Zie je het inlogscherm van Cloudflare Access, vraag de gebruiker
dan één keer in te loggen met zijn werkaccount, in die browser; die onthoudt dat voor
alle apps. Lukt geen van beide, geef dan de link en zeg dat je hem niet zelf kon openen.

De preview draait achter dezelfde login als productie en gebruikt de testdatabase. Een
wijziging aan `wrangler.jsonc` uit deze PR zie je daar pas na de merge.

**Push per afgerond stukje, niet per kleine wijziging.** Kleine stappen bekijk je
lokaal (in de Claude-app in de preview, die direct ververst); elke push kost een run in GitHub.

Lever nooit werk op met een adres op localhost. Een ander kan het niet openen en het
bewijst niet dat de gebouwde versie werkt. Meekijken op deze computer terwijl je bouwt
(`docs/routes/lokaal-kijken.md`) is iets anders: dat mag, en in een schetsronde is het de
bedoeling.

## Stap 7: Op klaar zetten, wachten en repareren

Zegt de gebruiker dat het goed is ("prima", "zo laten", "zet maar live"), dan gaat de pull
request op klaar. Vul eerst zelf het kopje **Voor de architectuur** in de PR-tekst in, zonder
de gebruiker iets te vragen: haal het uit het gesprek en de wijziging
(`gh pr edit <nummer> --body-file <bestand>`). Drie regels: wat er met de hand is ingesteld
(wat en waar, bijvoorbeeld een geheim dat de owner zette of een instelling in een dashboard),
of hier een besluit viel (welk, in één zin), en of dit een ander onderdeel of een andere app
raakt (welk). Niets van toepassing: `nee`. Na de merge komt het in het logboek van de
architectuur-repo. Daarna:

```bash
pnpm check         # typecontrole, lint, unittests en guards in één keer, eerst lokaal
gh pr ready        # nu draait de volledige poort, ook Database en end-to-end
gh pr checks --watch
```

**In de cloud** gaan deze stappen zo: de PR-tekst bijwerken met
`gh api repos/<eigenaar>/<naam>/pulls/<nummer> -X PATCH -F body=@<bestand>`; op klaar zetten
met de GitHub-koppeling van de sessie (de pull request bijwerken met `draft: false`; lukt dat
niet, vraag de gebruiker dan om op GitHub op **Ready for review** te klikken); en de checks
volgen met `gh run list --branch <branch> --limit 10 --json name,status,conclusion,url`, tot ze
allemaal klaar zijn.

Is `pnpm check` rood, repareer en push dat eerst; pas als hij groen is gaat de PR op klaar.

De RLS-tests, de databasetypes en de browsertest draaien in GitHub, met een eigen Supabase.
Op je eigen computer is daar niets voor nodig (geen Docker).

Wacht zelf tot alle checks klaar zijn. Wordt er een rood, lees dan de melding
(`gh run view <run-id> --log-failed`), repareer het, push, en wacht opnieuw. Vraag de
gebruiker nooit wat hij met een rode check moet; dat is jouw werk. Alleen als het echt niet
lukt, of als een melding om een besluit vraagt (zoals `guard:migrations` of
`guard:secrets`), leg je het hem uit, met jouw advies.

## Stap 8: Klaar is klaar

Een taak is klaar als, en alleen als:

1. de pull request open staat en geen concept meer is,
2. **alle** checks groen zijn,
3. de Cloudflare-preview-link in de beschrijving staat en werkt, en
4. er geen `SCHETS:` meer in de code staat (`grep -rn "SCHETS:" src supabase` vindt niets).

Niet eerder. Meld niet "het is af" bij een rode check, een concept-PR of een ontbrekende
preview; meld dan wat er nog mist.

## Na de merge: Edge Functions live zetten

Raakte de wijziging `supabase/functions/`, dan gaan de functies niet vanzelf live. Start na de
merge de workflow in de beheer-repo van de organisatie en wacht op het resultaat:

```bash
gh workflow run functies-uitrollen.yml --repo <org>/stagetwo-beheer-tier2 -f app=<naam van deze repo>
gh run watch --repo <org>/stagetwo-beheer-tier2 "$(gh run list --repo <org>/stagetwo-beheer-tier2 --workflow functies-uitrollen.yml --limit 1 --json databaseId -q '.[0].databaseId')"
```

Heet de beheer-repo bij deze organisatie nog `stagetwo-beheer` of `stack-beheer`, gebruik dan die naam. De functies
gaan eerst naar de testdatabase en dan naar productie.

### Een functie proberen vóór de merge

Wil je een gewijzigde Edge Function proberen terwijl de pull request nog open staat, start
Functies uitrollen dan vanaf je tak:

```bash
gh workflow run functies-uitrollen.yml --repo <org>/stagetwo-beheer-tier2 -f app=<naam van deze repo> -f tak=<jouw tak>
```

Dat zet de functies van die tak alleen op de testdatabase, nooit op productie. Lokaal en in
de preview praat de app daarna met die proefversie. Zeg erbij: alle previews en iedereen die
lokaal kijkt, delen de testdatabase en zien zolang ook de proefversie. Na de merge zet de
gewone run (vanaf `main`) alles weer gelijk.

## Een fout uit productie

Meldt de gebruiker een fout, of zie je er een? Kijk dan eerst in Sentry wat er precies
gebeurde: welke melding, op welk scherm, bij hoeveel mensen. Je leest Sentry via de
koppeling in claude.ai. Staat die niet aan, vraag de gebruiker hem aan te zetten
(Instellingen > Koppelingen > Sentry); de beheerder van het Sentry-account logt dan één keer
in. Daarna volg je deze route vanaf stap 1, met eerst een test die de fout laat zien.

## Als een check rood staat

| Check | Wat het betekent |
|---|---|
| `typecheck` | de code klopt niet met zichzelf of met het databaseschema. Haal de types op met `pnpm db:types:uit-ci` als je net een migratie hebt gemaakt |
| Typecontrole edge functions (deno check) | een functie in `supabase/functions/` klopt niet met zichzelf. Die draait op Deno en valt buiten `pnpm typecheck`; de fout staat in het log van de job Code |
| `lint` | opmaak of stijl. `pnpm lint:fix` lost het meeste vanzelf op |
| `test` | gedrag is stuk, of de test klopt niet meer. Kijk eerst welke van de twee |
| `guard:tests` | je wijzigde code zonder test. Voeg er een toe |
| `guard:secrets` | er staat mogelijk een sleutel in de code of in de bundel. **Altijd zelf naar kijken**, dit is de gevaarlijkste |
| `guard:rls` | er is een tabel zonder beveiliging, een policy met `using (true)` buiten `open_tabellen`, of een leesrol die mag schrijven |
| `guard:rls-tests` | een tabel heeft geen A/B-test in `tests/rls/` (`controleerAfscherming`) en staat niet in `open_tabellen`. Nu nog een waarschuwing; dit wordt in een latere uitgave verplicht. Bij een klantportaal is hij nu al rood, ook met `open_tabellen`. Voor een tabel die er al stond, schrijft `/stagetwo-tier2:updaten` de test in de update-PR; een nieuwe tabel krijgt hem van jou |
| `guard:migrations` | je migratie kan data vernietigen (lees de melding en bevestig bewust), of een `update`/`delete` mist de regel `-- verwachting:` |
| Droogloop migraties | verplicht op elke PR; zonder migratie die gegevens omzet staat hij vanzelf op groen ("niets te oefenen"). Rood: je migratie raakt op de testdatabase meer, minder of andere rijen dan de regels `-- verwachting:` zeggen. Lees de reactie in de PR: klopt de migratie niet, repareer hem; klopt alleen het bereik niet, pas het aan. Zegt hij dat de sleutels voor de testdatabase ontbreken, dan is dat geen fout van jou en hoef je niet te wachten: zet de regel `Bevestigd: droogloop zonder testdatabase` in de PR-tekst en kies bij de run "Re-run failed jobs". De sleutels zet de owner van de beheer-repo met App inrichten (of `/stagetwo-tier2:updaten`, als jij dat mag starten) |
| `guard:template` | je wijzigde een bestand van de gedeelde template. Draai het terug en los het op in de eigen code van de app; is het echt bewust, zet dan `Bevestigd: templatebestanden gewijzigd` in de PR-tekst. Wil je de nieuwste versie van de template, dan is dat `/stagetwo-tier2:updaten` |
| `guard:cloudflare` | `wrangler.jsonc` vraagt om opslag van Cloudflare (D1, R2, KV, Durable Objects), Worker-code of een sleutel die niet op de lijst staat. Gegevens horen in Supabase: haal de sleutel weg |
| `db:types:check` | de gegenereerde types lopen achter. `pnpm db:types:uit-ci` haalt ze uit deze run; committen en pushen |
| Database en end-to-end | migraties, RLS-tests of de browsertest in een eigen Supabase in GitHub. Start pas als `Code` groen is. Bij een concept-PR heet hij anders: zonder wijziging in `supabase/` staat hij op overgeslagen (onder een technische naam, de formule uit `ci.yml`), mét zo'n wijziging draait hij zonder browser als `Database (concept)`. `Database en end-to-end` bestaat dan nog niet. Dat is de bedoeling: alles draait bij `gh pr ready`, en tot het groen is kan er niets mergen |

**Een regel in de PR-tekst toegevoegd** (`Geen tests nodig: ...`, `Bevestigd: ...`) terwijl
de pull request al open staat? Een aangepaste PR-tekst start de controles niet vanzelf opnieuw,
zodat de previewlink plakken of een vinkje zetten geen nieuwe run kost. Start de rode job
daarna zelf opnieuw: `gh run rerun <run-id> --failed`.

Een rode check omzeilen door hem uit te zetten is nooit het antwoord. De check is
er niet om jou te hinderen, maar omdat er verder niemand meekijkt.
