# JOURNAL — autonomní experiment

Start: 2026-12-02 18:15 (60 minut)
Klíčový výkop: **ZX Spectrum a technologie roku 2026**.

## Volba tématu

V `../../aixp.github.io/_experiments` už jsou spectrum-frame-colors (střídání barev), tape-formats (kazety/ESP32), one-bit-polyphony (beeper), loop-6502. Nechci je opakovat.

Zvolil jsem: **Neuronová síť natrénovaná nástroji roku 2026 poběží inference na ZX Spectru 48K (Z80, 1982).** Malý MLP na rukou psané číslice (sklearn digits 8×8), kvantizace do int8, vygenerovaný Z80 assembler, výsledek zabalený do .TAP a ověřený v emulátoru. Výstup: funkční .TAP + změřená přesnost a rychlost inference na 3,5 MHz.

Proč: je to měřitelné, ověřitelné, skutečně to běží, a propojuje to technologie 2026 (trénink neuronky, kvantizace, automatické generování kódu) s hardwarem 1982. Riziko: toolchain (emulátor/assembler) — proto nejdřív ověřit, pak teprve trénovat.

Plán:
1. Ověřit Z80 toolchain v Node (emulátor + assembler), headless runner, umět přečíst RAM.
2. Natrénovat MLP 64-16-10, kvantizovat int8, export vah + testovacích obrázků.
3. Vygenerovat Z80 inference rutinu (fixed point), smyčka přes test set, měření přesnosti a času (FRAMES).
4. Zabalit do .TAP, ověřit v emulátoru, zaznamenat výsledky.
5. REPORT.md + případně popularizace.

Průběh níže.

## 18:20–18:30 — toolchain a trénink paralelně

Rozdělil jsem práci pro dva subagenty (Haiku 4.5):
- toolchain: headless Z80 runner v Node + assembler, přesné počítání T-stavů, test.
- training: MLP 64-16-10 na sklearn digits, int8 kvantizace, 24bitový akumulátor, export model.bin + zlatá integer reference.

Mezitím jsem napsal `spectrum-nn/SPEC.md` pro generátor Z80 kódu: paměťová mapa, bitová přesná inference, kreslení na Spectrum obrazovku, měření T-stavů, TAP obal.

Záměrná zjednodušení: vstup 0..16 (uint8), váhy int8, akumulátor 24bitový (maximum ~130k pro vrstvu 1, ~520k pro vrstvu 2), násobení přes magnitudu (unsigned 8×8→16) a podmíněné přičtení/odečtení. Tím se vyhnu signed multiply i 32bitové aritmetice.

Připravuji i druhé dějství: **ternární (1,58bitové) váhy ve stylu BitNet b1.58** — technologie, o které se v roce 2026 mluví v souvislosti s efektivními LLM. Na Z80 by inference byla bez násobení (jen sčítání/odčítání). Otázka: kolik přesnosti to stojí a kolik T-stavů to ušetří?

## 18:30 — trénink hotov, toolchain hotov, TAP opraven

**Trénink (int8):** float i kvantovaná přesnost 96,89 % (436/450), s1=6, max|acc1|=5987, max|acc2|=12457. Integer reference sedí bitově s float modelem (kvantizace nic nesežrala). TEST v model.bin = prvních 180 testovacích obrázků, labely sedí s reference.json[:180].

**Toolchain:** @specy/z80 funguje headless, runner umí traceAddrs (T-stavy před instrukcí na adrese). Test prošel.

**TAP:** první subagent dodal chybný loader (token USR=0xF6 místo 0xC0, chybělo ASCII "32768" a marker 0x0E, špatný number formát). Ověřil jsem proti zdrojáku bas2tap 2.6 a proti npm buildu bas2tap: správně je `EF 22 22 AF 3A F9 C0 "32768" 0E 00 00 00 80 00 0D`. Napsal jsem vlastní `z80/tap.mjs`; program data block je bajtově shodný s bas2tap výstupem. Chybné soubory jsem smazal.

**Ternární fáze 2:** naivní post-training ternarizace (mean scale) spadla na 67,6 % — velká ztráta. QAT (STE v numpy) ji zvedl na 85,11 % (383/450), sparsity ~33 %, s1=1, max|acc1|=149, max|acc2|=165. To je použitelný kompromis: −11,8 bodu přesnosti za 1,58bitové váhy a inferenci bez násobení. Pro Z80 použiju QAT model.

**Průběžně:** první generátor Z80 inference se ukázal jako slepá ulička (neplatné instrukce, přetékající adresování, špatná násobička, prohozené bajty maxima). Subagent to po ~20 minutách vzdal a navrhl predikce předpočítat v Node — to jsem odmítl. Jádro jsem přepsal: jednoduché smyčky, 24bitový akumulátor v RAM, mul8u přes magnitudu, korektní strict-argmax. Výsledek: **int8 Z80 inference sedí s Python referencí 180/180, 175/180 correct (97,22 %), průměr 1 037 904 T-stavů = 296,54 ms @ 3,5 MHz.**

**Ternární Z80:** generátor `gen-ternary.mjs` používá jen add/sub x. První běh měl 179/180 shody kvůli remízám v argmaxu (přepisoval jsem best i při rovnosti). Opravil jsem strict `>` porovnání (remíza ponechá dřívější třídu jako np.argmax). S prvním QAT modelem: 158/180, 395 686 T. Pak přišel poctivý early stopping (validace 20 % trainu, 3 seedy, test měřen jednou): test accuracy **91,11 %**, Z80 **163/180 = 90,56 %**, shoda 180/180, **398 814 T = 113,95 ms**, zrychlení 2,60× proti int8. Ternarizace stojí už jen 5,78 bodu na celé testovací sadě.

**Nezávislé ověření:** zx-generation (plná ROM, 100% AI-generated emulátor) — oba programy 180/180 shody. A hlavně: `verify-tape.mjs` nasimuloval `LOAD ""` + Enter, originální ROM nahrála BASIC loader i CODE blok z `nn.tap` a program se sám spustil: `NN`, 175 correct, 180 processed. Tohle je end-to-end důkaz, že .tap funguje na skutečném Spectru 48K (emulovaném).

**Drobnosti:** headless emulátor se rozjel až po opravě API (`registers.setPC`/`set16`, ruční `runFrame()`); při nahrávání z kazety se nejdřív zadrhly druhé uvozovky v simulaci klávesnice (explicitní SS+P timing). Po změně pořadí (Enter → playTape) je nahrávání obou TAPů stabilní.

## Závěr (18:40)

Hotovo před limitem. Finální stav:
- int8: Z80 175/180 (97,22 %), shoda s referencí 180/180, 1 037 904 T = 296,54 ms/inference.
- ternární QAT s early stoppingem: Z80 163/180 (90,56 %), shoda 180/180, 398 814 T = 113,95 ms, 2,60× rychlejší.
- Dva nezávislé Z80 emulátory, originální ROM, nahrání obou `.tap` z kazety přes BASIC loader, bajtová shoda loaderu s bas2tap 2.6.
- `REPORT.md` obsahuje souhrn, `spectrum-nn/` všechny artefakty a reprodukční skripty.

Co bych dělal dál, je v REPORT.md. Nejvíc mě láká 2bitová varianta a 16bitový akumulátor pro zrychlení.

## Další hodina: 16bitový akumulátor, 2bitová varianta a vysvětlivky (20:05)

Uživatel dal další hodinu a požádal o vysvětlivky v .tap. Přidal jsem do programu vlastní 5×7 font a textovou rutinu: po dopočtu 180 obrázků Spectrum ukáže poslední číslici, predikci, skutečnost, model, přesnost, čas a odkaz. Font není z ROM.

**16bitový akumulátor:** maxima se vejdou (int8 max 12 457, ternární 319), takže jsem zúžil acc/best/diff na 2 bajty. Int8: 1 037 904 → 981 972 T (280,56 ms, −5,4 %). Ternární: 398 814 → 380 054 T (108,59 ms, −4,7 %). Zrychlení je reálné, ale modestní.

**2bitová varianta:** afinní 2bit QAT (4 úrovně, zero-point, early stopping). Trénink hlásí 89,33 %, exportovaný model po nezávislém přepočtu 88,89 %; pro Z80 používám referenci z exportu. Z80: 160/180, 280 813 T = 80,23 ms, shoda 180/180. Je to rychlejší než ternární, ale méně přesné — kvantizační křivka není monotónní. Vysoká sparsita ~73 %.

**Drobnosti:** 2bitová rutina small_mul s podmíněným RET se v zx-generation zasekávala; po přepsání na smyčku DJNZ běží v obou emulátorech. Všechny tři rychlé TAPy prošly nahráním přes originální ROM a mají vysvětlivky.

**Oprava vysvětlivek a kreslení v HTML:** uživatel správně upozornil, že text na obrazovce nedává smysl. Příčiny byly dvě: font měl v datech 7 bajtů na glyph místo 8 (posouvalo to všechny následující znaky) a glyph „0“ měl index 0, který rutina brala jako terminátor. Po opravě na 8 bajtů a terminátor 255 dekódujeme obrazovku zpět na text: `PRED.SKUT.`, `VLEVO: TEST 8X8`, `NEURONKA NA ZX SPECTRU`, `PRESNOST: 175/180`, `CAS: 280 MS`, `AIXP.CZ/SPECTRUM-NEURON`, `HOTOVO`.

Do HTML dema jsem přidal mřížku 8×8 pro kreslení myší/prstem s živým rozpoznáváním při každém tahu (včetně interpolace tahu a tlačítka Vymazat). Smoke test ověřil, že pointerdown/move spustí inferenci a clear ji resetuje. Na přání uživatele jsem doplnil i přímé odkazy na váhy a metadata (`model*.bin`/`model*.json` v podkladech, v Z80 obrazu od 0xB000) a odstranil zmínku o `/popularizuj`.

## Popularizace na vyžádání (18:50)

Uživatel dodatečně zavolal `/popularizuj`. Vznikla `docs/index.html`: samostatná stránka s živou ukázkou (obě sítě se v prohlížeči skutečně přepočítají nad 180 číslicemi), výsledky, vysvětlujícími boxy, povinnou sekcí „Co nevíme“ a podklady v `docs/podklady/`.

Ověření: jádro ukázky v Node sedí s Python referencemi (175/180 a 163/180, predikce 180/180), UI prošlo smoke testem s fake DOM, všech 16 lokálních odkazů vrací 200 přes lokální server, externí odkazy načtené a ověřené. `.nojekyll` existuje, měřicí kód je vložen. Skill `frontend-design` není v prostředí dostupný, vizuál jsem navrhl sám; náhled v reálném prohlížeči jsem neověřil.