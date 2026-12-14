# Route: Edge Functions

Lees dit voordat je iets doet in `supabase/functions/`: een functie schrijven of wijzigen, een
sleutel van een ander systeem gebruiken, mail versturen, of een machine een functie laten
aanroepen. Hoort bij `docs/routes/verder-werken.md`: de pull request, de checks en de preview
gaan zoals daar staat.

Alles met een geheime sleutel gaat naar een Edge Function, nooit naar de app zelf: de app-bundel
kan iedereen downloaden.

## Deno, niet Node

`supabase/functions/` draait op Deno, de rest op Node en in de browser. Imports zijn niet
uitwisselbaar tussen die twee, en die map valt buiten `tsconfig.json`. Gedeelde hulpjes voor
functies staan in `supabase/functions/_shared/`.

## Een functie die de browser aanroept

Roept de app een functie aan (`supabase.functions.invoke`), dan beantwoordt de functie zelf de
preflight (OPTIONS) en zet hij de CORS-headers op elk antwoord, met `antwoordOpPreflight` en
`jsonAntwoord` uit `supabase/functions/_shared/cors.ts` (zoals in `voorbeeld-met-geheim`).
Supabase doet dat niet; zonder weigert de browser de aanroep.

## Een sleutel van een ander systeem

Een sleutel van Stripe, Moneybird, een AI-dienst of een ander systeem in een functie zetten is
een architectuurwijziging: dat doet de owner, niet de bouwer. Schrijf de functie zo dat hij een
duidelijke fout geeft als de sleutel ontbreekt (zie `supabase/functions/voorbeeld-met-geheim/`),
en zeg de gebruiker dat de owner hem moet zetten.

## Mail

Mail uit een functie gaat altijd via `richtMail` uit `supabase/functions/_shared/mail.ts`.
Buiten productie gaat hij dan alleen naar het testadres (`testmail` in `stack.config.json`), of
nergens heen. Verstuur nooit mail om die functie heen.

## Een machine die een functie aanroept

Een server, een Pi of een script logt niet in als mens. Hij krijgt een apparaatsleutel:
`pnpm apparaat:nieuw <naam>` zet de vingerafdruk in `supabase/functions/_shared/apparaten.json`
en toont de sleutel één keer. De functie controleert hem met `welkApparaat(request, ["<naam>"])`
uit `_shared/apparaat.ts`, altijd met de namen van de apparaten die déze functie mogen gebruiken,
en staat in `supabase/config.toml` op `verify_jwt = false`. Zet de sleutel zelf nooit in git of
een chat; de gebruiker zet hem op het apparaat.

## Live zetten

Functies gaan live via de beheer-repo, niet vanaf deze computer. Na de merge start je de
workflow **Functies uitrollen** in de beheer-repo van de organisatie:

```bash
gh workflow run functies-uitrollen.yml --repo <org>/stagetwo-beheer-tier2 -f app=<naam>
```

Die zet de functies van `main` eerst op de testdatabase en dan op productie. Draai nooit zelf
`supabase functions deploy` of `supabase secrets set`: op deze computer hoort geen
Supabase-toegang.

## Proberen vóór de merge

Een functie proberen vóór de merge kan met Functies uitrollen vanaf je branch (`-f tak=<tak>`):
alleen naar de testdatabase, nooit naar productie. Zeg de gebruiker dat alle previews die
proefversie dan ook zien (zie `docs/routes/verder-werken.md`).
