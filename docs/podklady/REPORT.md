# REPORT — Neuronka z roku 2026 na ZX Spectru z roku 1982

## Co jsem si vybral a proč

Z klíčového výkopu „ZX Spectrum a technologie roku 2026“ jsem si vzal to, co je dneska skoro samozřejmost — malé neuronové sítě, extrémní kvantizaci a agentní vývoj — a spustil ji na hardware z roku 1982: Zilog Z80A, 3,5 MHz, 48 KB RAM.

V aréně už byly experimenty se Spectrum barvami, kazetami, beeperem a smyčkou 6502. Chtěl jsem něco jiného a hlavně **měřitelného a ověřitelného**: neuronka natrénovaná v Pythonu poběží inference přímo na Z80, v programu, který si Spectrum nahraje z `.tap`. Žádný cheating: 8bitové váhy, celočíselná aritmetika, 24bitový akumulátor, strojový kód. Žádná ROM rutina, žádná emulace Pythonu.

Druhá otázka navazuje na rok 2026: **ternární váhy ve stylu BitNet b1.58** (log2 3 ≈ 1,58 bitu na váhu). Kolik přesnosti stojí a co to udělá s rychlostí na procesoru, který nemá hardwarovou násobičku?

## Co vzniklo

Adresář `spectrum-nn/`:

- `training/` — MLP 64→16→10 nad sklearn digits (8×8 rukou psané číslice), int8 kvantizace, ternární QAT, export vah a 180 testovacích obrázků, zlaté integer reference v numpy.
- `toolchain/` — headless Z80 runner nad `@specy/z80` s přesným počítáním T-stavů a trace adres.
- `z80/` — generátory `gen-fixed.mjs` a `gen-ternary.mjs`, které z vah vyrobí čitelný assembler, binárku a kazetu; testy `run-test.mjs` a `run-test-ternary.mjs`; `tap.mjs` ověřený proti bas2tap 2.6.
- `verify-rom/` — nezávislý plný emulátor ZX Spectra 48K s originální ROM (`zx-generation`), včetně nahrání `.tap` z virtuální kazety.
- `bench-2026.mjs` — stejná integer inference v JS na současném CPU pro porovnání.
- `JOURNAL.md` — průběžný záznam rozhodnutí a slepých uliček.

Inference je bitově definovaná: `acc1 = B1 + Σ W1·x`, `a1 = min(127, max(0,acc1) >> s1)`, `acc2 = B2 + Σ W2·a1`, argmax. Int8 varianta násobí přes magnitudu váhy (unsigned 8×8→16, shift-add rutina) a podmíněně přičítá/odčítá do 24bitového akumulátoru. Ternární varianta používá jen sčítání a odčítání podle znaménka váhy.

## Výsledky

| Metrika | int8 | ternární QAT (1,58 bitu) |
|---|---|---|
| Přesnost na celé testovací sadě (450, Python) | 96,89 % | 91,11 % |
| **Přesnost na Z80 (180 obrázků v TAP)** | **175/180 = 97,22 %** | **163/180 = 90,56 %** |
| **Shoda Z80 s Python referencí** | **180/180** | **180/180** |
| Průměr T-stavů na inferenci | 1 037 904 | 398 814 |
| **Čas na inferenci @ 3,5 MHz** | **296,54 ms** | **113,95 ms** |
| Zrychlení proti int8 | 1,00× | **2,60×** |
| Velikost kódu (bez dat) | 897 B | 833 B |
| nn.bin / nn.tap | 25 250 / 25 323 B | 25 250 / 25 323 B |

Ternární model má 36,3 % nulových vah ve W1 a 28,1 % ve W2. Na celé testovací sadě stojí ternarizace 5,78 procentního bodu přesnosti; na Z80 za to zrychlí inferenci 2,60×. Nejvíc tratí číslice 8 (z 39/43 na 27/43) a 4 (z 45/45 na 38/45); 9 se po early stoppingu skoro srovnala (43/45).

Pro kontext: stejná integer inference v JS na současném CPU trvá ~1,68 µs. Z80 int8 je tedy zhruba 176 000× pomalejší — ale běží na 3,5 MHz z roku 1982 a výsledek je bitově stejný.

## Jak jsem to ověřil

1. **Bitová reference:** integer inference v numpy sedí s float modelem (int8 beze ztráty přesnosti). Z80 predikce pro 180 obrázků sedí s Python referencí 180/180 u obou variant.
2. **Dva nezávislé emulátory:** kromě `@specy/z80` runneru jsem oba programy spustil v `zx-generation` s originální 48K ROM. Taky 180/180 shody, 175/180 a 163/180 správně. Stejný výsledek na dvou různých Z80 jádrech.
3. **Skutečná kazeta:** `verify-tape.mjs` nasimuloval `LOAD ""` + Enter, originální ROM nahrála BASIC loader i CODE blok z `.tap` a program se sám spustil. Pro int8: `NN`, 175 correct, 180 processed; pro ternární: `NN`, 163 correct, 180 processed. Obsah RAM odpovídá `nn.bin` i tokenizovanému BASIC řádku.
4. **Obraz:** test kontroluje bitmapu posledního obrázku (8×8 zvětšené na 64×64), atributy (barva podle predikce) a vykreslené číslice predikce a pravdy. Nezávislý emulátor vyrenderoval `screen.png` a `screen_ternary.png`.
5. **TAP formát:** vlastní parser kontroluje 4 bloky a checksums. Program data block je bajtově shodný s referenčním výstupem bas2tap 2.6.

## Co nefungovalo

- **První TAP loader** měl token USR = 0xF6 (ve skutečnosti PLOT), chybělo ASCII „32768“ a marker 0x0E a number formát byl vymyšlený. Přepsal jsem ho podle zdrojáku bas2tap 2.6 a ověřil bajt po bajtu proti jeho npm buildu.
- **První generátor Z80 inference** produkoval neplatné instrukce (`SUB (BC)`), přetékající adresování řádků vah, prohozené bajty 24bitového maxima a špatnou násobičku. Po několika neúspěšných iteracích jsem jádro zahodil a napsal čistý generátor s jednoduchými smyčkami a pomocnými rutinami.
- **Naivní post-training ternarizace** (mean scale) srazila přesnost z 96,9 % na 67,6 %. Quantization-aware training se straight-through estimátorem v numpy ji zvedl na 85,1 %, ale model se přetrénovával. Teprve poctivý early stopping na validační sadě a výběr ze tří seedů podle validace dal 91,1 % na testu (test se měřil jednou na konci).
- **Headless plný emulátor** nejdřív vypadal jako slepá ulička: registry se nastavovaly přímým zápisem `.PC`/`.SP`, který nic nedělá. Řešením bylo `setPC()`/`set16()` a ruční `runFrame()` místo `start()` s requestAnimationFrame.
- **Nahrávání z kazety** nejdřív selhalo na simulaci klávesnice — druhé uvozovky se nechytly a příkaz zůstal `LOAD "`. Pomohlo explicitní časování SYMBOL SHIFT + P.

## Proč je to „2026 meets 1982“

- Výsledný strojový kód není psaný ručně; generují ho skripty z natrénovaných vah. Ladění probíhalo jako agentní smyčka proti bitové referenci.
- 1,58bitové váhy jsou motivované dnešní érou efektivních LLM. Na Z80 znamenají inferenci bez násobení.
- Nezávislým rozhodčím je `zx-generation`, emulátor taky celý napsaný LLM. Kód od AI tedy běží na emulátoru od AI — a shoda je bitová.

## Co bych dělal s další hodinou

- Doladit ternární síť (učení scale, větší hidden vrstva) a přidat 2bitovou variantu jako kompromis mezi 96,9 % a 91,1 %.
- Zrychlit Z80 inferenci: maxima akumulátorů se vejdou do 16 bitů, takže jde zúžit akumulátor; přeskočit nulové váhy; vyzkoušet tabulkovou násobičku nebo Boothův algoritmus.
- Změřit čas i na reálném Spectru 48K přes systémovou proměnnou FRAMES a porovnat s T-stavy z emulátoru.
- Přidat 28×28 MNIST a malou konvoluční síť; porovnat s WebGPU inferencí v prohlížeči.

## Reprodukce

```powershell
cd spectrum-nn/z80
npm install
node gen-fixed.mjs && node run-test.mjs
node gen-ternary.mjs && node run-test-ternary.mjs

cd ../verify-rom
npm install
node verify-nn.mjs
node verify-nn-ternary.mjs
node verify-tape.mjs
```