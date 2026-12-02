# Neuronka z roku 2026 na ZX Spectru z roku 1982

Malá neuronová síť natrénovaná moderními nástroji (Python, scikit-learn) běží inference na ZX Spectru 48K (Zilog Z80A, 3,5 MHz). Model čte rukou psané číslice 8×8, projde kvantizací, přeloží se do Z80 assembleru, zabalí do `.tap` a ověří v emulátoru — včetně kompletního nahrání z virtuální kazety přes originální ROM.

Druhé dějství: tatáž síť s ternárními vahami ve stylu BitNet b1.58 (1,58 bitu na váhu) — inference úplně bez násobení.

## Hlavní výsledky

| | int8 16bit | ternární 16bit | 2bit 16bit |
|---|---|---|---|
| Přesnost na Z80 (180 obrázků) | 97,22 % | 90,56 % | 88,89 % |
| Shoda s referencí exportu | 180/180 | 180/180 | 180/180 |
| Čas inference @ 3,5 MHz | 280,56 ms | 108,59 ms | 80,23 ms |
| T-stavů na inferenci | 981 972 | 380 054 | 280 813 |

Podrobnosti: `z80/RESULTS_FAST.md`, `z80/RESULTS_SUMMARY.md`, starší 24bitové výsledky `z80/RESULTS.md` a `z80/RESULTS_TERNARY.md`, nezávislé ověření `verify-rom/RESULTS.md`. Programy v `.tap` mají na obrazovce vlastní vysvětlivky.

## Struktura

- `training/` — MLP 64-16-10 nad sklearn digits, int8 kvantizace, ternární QAT, export `model.bin`, zlaté integer reference.
- `toolchain/` — headless Z80 runner nad `@specy/z80` s přesným počítáním T-stavů a trace adres.
- `z80/` — `gen-fixed.mjs` (int8) a `gen-ternary.mjs` (ternární) vyrobí `nn.asm`, `nn.bin`, `nn.tap`; testy `run-test*.mjs`; `tap.mjs` (ověřený proti bas2tap 2.6).
- `verify-rom/` — nezávislý plný emulátor ZX Spectra 48K s originální ROM (`zx-generation`), včetně nahrání `.tap` z kazety.
- `bench-2026.mjs` — stejná integer inference v JS na současném CPU (~1,68 µs) pro kontext.
- `SPEC.md`, `PHASE2.md` — zadání jednotlivých částí.
- `../JOURNAL.md`, `../REPORT.md` — průběh a závěry.

## Reprodukce

```powershell
cd training
python train.py
python export_model.py
python reference_infer.py
python train_ternary_qat2.py
python export_model_ternary_qat2.py
python reference_infer_ternary_qat2.py

cd ../z80
npm install
node gen-fixed.mjs
node run-test.mjs
node gen-ternary.mjs
node run-test-ternary.mjs
node gen-fast.mjs int8
node run-fast-test.mjs int8
node gen-fast.mjs ternary
node run-fast-test.mjs ternary
node gen-fast.mjs twobit
node run-fast-test.mjs twobit

cd ../verify-rom
npm install
node verify-nn.mjs
node verify-nn-ternary.mjs
node verify-fast.mjs int8
node verify-fast.mjs ternary
node verify-fast.mjs twobit
node verify-tape.mjs
```

## Ověřovací kritéria

- integer inference v Z80 musí bitově souhlasit s Python referencí (180 testovacích obrázků, 100% shoda predikcí) — splněno pro int8 i ternární;
- `.tap` projde vlastním parserem (struktura bloků + checksums) a originální ROM ho nahraje z kazety a spustí — splněno;
- nezávislý emulátor s jiným Z80 jádrem potvrdí stejné predikce — splněno (`zx-generation`);
- kreslení: obrazovka obsahuje poslední testovací číslici a barva atributů odpovídá predikci — splněno.