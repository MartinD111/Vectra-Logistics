# Toyota reference → splošne zmožnosti mini programov

Datum: 2026-10-24. Vir: uporabnikov `Pasted text.txt` iz priponke `3cec2c6a-4ff7-4c29-9862-f30765d5ceba`, naslov HTML `TOYOTA TRAIN LOADING | Modern Dashboard`.

## Produktna odločitev

Uporabnik opiše rezultat. AI pripravi program iz podprtih zmožnosti; uporabnik pregleda predlog, ga sprejme, preizkusi in shrani. Za popravek označi blok in napiše npr. »Pri tem seštevku manjka drugi vagon; upoštevaj vse vrstice.« Ročne palete `/` in konfiguracijskih obrazcev v Mini Program graditelju ni več. Projektne strani imajo ločen način urejanja.

Toyota HTML je merilo funkcionalne zahtevnosti. Cilj ni vgraditi njegovega HTML/JavaScript ali ustvariti posebnega bloka Toyota. Enake zmožnosti morajo omogočiti tudi drug program za uvoz, povezovanje, izračun in pripravo izvozov. To ni razvoj globalnega rail/yard modula.

## Dejanski tok priloženega programa

1. Uvoz »odstrelka« in loading plana; alternativno neposreden uvoz že dopolnjenega WAG. `handleFile` (1426–1547) prepoznava več oblik glav, tudi poročilo brez glave, ter preoblikuje podatke.
2. `runPhase1` (1550–1601) poveže vrstico odstrelka z loading planom po obrezanem VIN. Prenese model, težo, destinacijo, MRN, več polj poškodb in pri T1 vrednost/tarifo. Vagon vzame iz odstrelka; iz oznake izpelje LF (vsebuje 429 → 10, sicer vsebuje 437 → 13). Pripravi zaporedno številčenje in datum. `downloadWAG` (1603–1619) izvozi vmesni seznam, pri T1 tudi vsoto vrednosti.
3. `runPhase2` (1621–1664) izračuna težo/vrednost po vagonih, število in težo po MRN ter skupno število vozil/težo/vrednost. Loči seznam poškodb in po prvotnem vrstnem redu spodnjo/zgornjo sekvenco: meja je prvi povratek k prvemu vagonu po vrsti drugih vagonov.
4. Prikaže eTL, MRN poročilo, VIN seznam, sekvence, poškodbe in tri e-poštne predloge. T1 spremeni vidna polja in izvoze. `renderEmailTab` (1735–1755) samo pripravi besedilo iz podatkov in obrazca; e-pošte ne pošlje.
5. `exportEtl`, `exportVinList`, `exportSeq`, `exportDmg` in `exportStyledExcel` (1770–1997, 2014–2055) pripravijo različne Excel dokumente: različno strukturo stolpcev, številčne formate, barve/meje, združevanje celic, vmesne vsote in vsebino poročila. `copyColumn`/`copyReport` omogočata kopiranje.
6. `saveDraftAndReset`, `confirmSave`, `renderHistoryList`, `restoreHistory`, `confirmDelete` (1077–1149, 1253–1417) shranijo osnutek/končen zapis, iščejo zgodovino po času/destinaciji in obnovijo stanje. Vir uporablja `localStorage` z globalnim ključem `toyota_history`; Vectra potrebuje obseg uporabnika/podjetja/programa in eksplicitno pogodbo obnovitve.

Priloženi HTML nima izvoza TXT. Ta zahteva je pripadala prejšnjemu DVH primeru in se ne šteje za dokazano funkcijo tega vira.

## Kaj trenutni Mini Program omogoča

| Zmožnost iz reference | Stanje v trenutnem AI/runtime | Potrebna razširitev |
|---|---|---|
| Ločena uvoza Excel/CSV, vhod WAG, ročni parametri | Osnovni file-input/paste-input/form/dropdown obstajajo. Več datotek enega vhoda se združi v en dataset. | Poimenovani vhodni viri, jasna prisotnost obveznih vhodov in izbor rezultata »združeno ali ročno dopolnjeni WAG«. |
| Več oblik glav, ponovljeni DAMAGE stolpci, datumi in številke | Samodejna detekcija glave in projekcija/tipi obstajajo delno. | Stabilne identitete podvojenih stolpcev, dovoljene alias poti, pravila za headless vrstice/Excel datume/lokalne številke in preverljiva opozorila. |
| Združevanje odstrelka in plana po VIN | `DataSourceRef` lahko izbere en zgodnejši izhod; to ni join. `evaluateAsync` in `aiPatch` nimata deklarativnega lookup/join. | Tipiziran lookup/join dveh poimenovanih virov; normalizacija ključev; eksplicitna politika dvojnic in neujemanj; prikaz vrstic, ki se niso povezale. |
| LF, T1, večstolpčni pogoji in stabilno zaporedje | AI ima trim/case/replace/extract/split/concat/computed/rename/drop/filter. | Omejen izrazni/pravilski model za literale, več polj/vars, pogoje in zaporedja; brez generirane poljubne kode. |
| Vsote po vagonu/MRN, števila in KPI | Ni deklarativnega group/aggregate; document placeholders ne seštevajo vrstic. | Group/count/sum nad eksplicitnim virom, kontrola številčnih napak in objava rezultatov kot dataset/vars za druge izhode. |
| Več izhodov, VIN/poškodbe/sekvence, vidnost T1 | Več tabel s svojim `dataSource` je možno; vsi bloki so prikazani v zaporedju. | Razvejanje izračunov, stabilno razvrščanje/sekvenčna meja, tab/panel postavitev in pogojna vidnost. |
| Kopiranje in e-poštne predloge | Copy (tudi rowSeparator), TSV in document/EML z row/vars placeholders obstajajo. | Povezava agregatov in obrazcev v predloge; preview natanko istega besedila, ki ga uporabnik kopira/izvozi. Pošiljanje ni zahteva reference. |
| WAG/eTL/VIN/sekvence/poškodbe XLSX | Osnovni XLSX/CSV/PDF export obstaja. | Deklarativen workbook: listi, glave, širine, številčni formati, slogi, skupine/vmesne vsote in imena iz vars. Preveriti dejansko podporo izbranega obstoječega izvoznika, preden jo obljubimo. |
| Osnutek/končen zapis, obnova, brisanje zgodovine | Save programa hrani konfiguracijo; runtime `inputs`, `vars`, `records` so stanje zavihka. | Ločeni zapisi izvedb/snapshotov s tenant/program/user obsegom, statusom, podatki in konfiguracijsko verzijo. Refresh in restore ne smeta izgubiti surovih vrstic. |

Viri v Vectri: `lib/miniProgram/blocks.ts`, `evaluate.ts`, `runtime.tsx`, `aiPatch.ts`, `validation.ts`, `lib/programBuilder/types.ts`, `engine.ts`, `parse.ts` in `components/miniProgram/miniProgramBlockViews.tsx` (vse pod `apps/workspaces/src/`).

## Vrstni red implementacije splošnih zmožnosti

To je implementacijski predlog za nadaljevanje, ne evidence že izvedenega dela:

1. **Povezana vhodna podatka:** imenovana vhoda → normalizacija/aliasi → lookup po ključu → projekcija → tabela in osnovni WAG izvoz. Razširitev pogodbe, validatorja, evaluatorja in AI kataloga skupaj. Najprej ta tok deluje iz prompta na vzorcu; noben poseben Toyota blok.
2. **Izračuni in pravila:** literali/pogoji/vars, tipi in diagnostika; group/count/sum; povzetki kot dataset/vars. Izpeljave LF/T1 so konfiguracija programa. Dodaj stabilne sekvenčne operacije z opredeljeno mejo in vrstnim redom.
3. **Aplikacijski prikaz:** poimenovane sekcije/zavihki, KPI, vezave parametrov in pogojna vidnost; uporabnik lahko označi vsak uporabniški sklop za AI popravek. Potrebna je politika popravka bloka, katerega vedenje je odvisno od drugih blokov: razširitev obsega mora biti vidna, ne tiha.
4. **Pogodba izvozov:** več neodvisnih dokumentov iz istega izračunanega stanja, predloge poročil/e-pošte, workbook postavitev in primerjava podatkov/dejanskih XLSX datotek.
5. **Trajne izvedbe:** shranitev osnutka/končnega runa in varna obnova s pravo konfiguracijsko verzijo. Razširitev obstoječe API/repository osnove z novo idempotentno SQL migracijo; avtorizacija in tenant pogoji na vsaki poti. Shranjevanje definicije programa in izvedbenih podatkov ostaneta ločeni operaciji.

Vsak korak potrebuje lasten izvedbeni načrt in dokaz v runtime; dodajanje imen sposobnosti v prompt brez implementacije ni sprejemljivo. UI-only naloga `261024-fh9` ne zaključuje teh petih korakov ali faze 97.8.

## Konkreten sprejemni scenarij

Uporabi sintetične identifikatorje TESTVIN-A/B/C (niso resnični VIN in niso primer preverjanja dolžine 17 znakov).

- Plan: A = 1000 kg / 10000 USD / MRN-1, B = 1500 kg / 20000 USD / MRN-1, C = 1200 kg / 15000 USD / MRN-2. B ima dve polji poškodb.
- Odstrelek v vrstnem redu: A → vagon 429001, C → 437002, B → 429001. Vhodi imajo drugačen vrstni red stolpcev in presledke okoli VIN.
- Združitev ohrani vrstni red A/C/B in podrobnosti poškodb. LF je 10/13/10. Vsi trije ključi se povežejo enkrat. Dodaten neujemajoči VIN in podvojen VIN morata imeti viden rezultat po dogovorjeni politiki, ne tihega zadnjega prepisovanja.
- Povzetek 429001 = 2500 kg / 30000 USD, 437002 = 1200 kg / 15000 USD; skupaj 3 vozila, 2 vagona, 3700 kg / 45000 USD. MRN-1 = 2 vozili / 2500 kg, MRN-2 = 1 vozilo / 1200 kg.
- Sekvenčna meja je pred B: spodnja A/C, zgornja B. Seznam poškodb vsebuje B in obe poškodbi. Obnašanje »prvo prazno, drugo izpolnjeno polje poškodbe« je treba potrditi kot poslovno pravilo; reference tega ne implementira dosledno.
- Vklop/izklop T1 spremeni prikaz in izvoz vrednosti/tarife; ne spremeni teže ali podvoji vrstic.
- Dopolni WAG, ga ponovno uvozi in preveri, kateri vir izhod uporablja. Vsi izvozi in kopirana poročila morajo slediti istemu aktivnemu viru.
- Popravek izbranega bloka ohrani pogovor/priloge, sprejem je ena undoable transakcija in ne spremeni drugih blokov. Menjava izbire med odgovorom zavrne stari rezultat.
- Save programa + reopen ohrani definicijo. Save izvedbe + refresh + restore ohrani parametre in vse vhodne/izhodne vrstice. Drugo podjetje ne vidi zgodovine ali datotek. Izvožene vsote se ujemajo s prikazom.

## Kaj ni dokazano

Pregled je statična analiza izvorne kode. Priloženi HTML ni bil izvršen z resničnimi datotekami; njegov napis »100 %« ne dokazuje pravilnosti. `setLanguage` je prazen, history deloma odstrani `rawData`, planMap prepiše podvojen ključ in del obravnave poškodb gleda samo prvi stolpec. Želeno vedenje je treba preveriti s fixtures in poslovnimi pričakovanji, ne slepo preslikati teh podrobnosti.
