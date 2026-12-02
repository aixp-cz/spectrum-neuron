# Výsledky: int8 vs ternární inference na Z80

> **Novější výsledky:** 16bitový akumulátor, 2bitová varianta a vysvětlivky na obrazovce jsou v `RESULTS_FAST.md`. Tato stránka zachovává původní 24bitové srovnání.


| Metrika | int8 | ternární QAT (1,58 bitu) |
|---|---|---|
| Přesnost na celé testovací sadě (450, Python) | 96,89 % | 91,11 % |
| Přesnost na Z80 (180 obrázků v TAP) | 175/180 = 97,22 % | 163/180 = 90,56 % |
| Shoda Z80 s Python referencí | 180/180 | 180/180 |
| Průměr T-stavů na inferenci | 1 037 904 | 398 814 |
| Čas na inferenci @ 3,5 MHz | 296,54 ms | 113,95 ms |
| Zrychlení proti int8 | 1,00× | 2,60× |
| Kód (bez dat) | 897 B | 833 B |
| nn.bin / nn.tap | 25 250 / 25 323 B | 25 250 / 25 323 B |

Poznámky:
- Testovací sada v Z80 je prvních 180 obrázků z test splitu; Python reference má pro ně stejné predikce jako Z80 (bitová shoda).
- Ternární model (QAT s early stoppingem) má 36,3 % nulových vah ve W1 a 28,1 % ve W2; inference nepoužívá násobení, jen sčítání/odčítání.
- Pro kontext: stejná integer inference v JS na současném CPU ~1,68 µs (`bench-2026.mjs`), tedy Z80 int8 je ~176 000× pomalejší a ternární ~68 000×.
- Nezávislé ověření v plném emulátoru ZX Spectra 48K s originální ROM: `../verify-rom/RESULTS.md`. Kromě přímého nahrání do RAM prošlo i kompletní nahrání `nn.tap` z virtuální kazety přes BASIC loader.

## Reprodukce

```powershell
cd z80
npm install
node gen-fixed.mjs      # int8: nn.asm, nn.bin, nn.tap, nn-meta.json
node run-test.mjs       # RESULTS.md
node gen-ternary.mjs    # ternární: nn_ternary.*
node run-test-ternary.mjs  # RESULTS_TERNARY.md
```