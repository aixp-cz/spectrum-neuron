# Nezávislé ověření v plném ZX Spectru 48K

Emulátor: `zx-generation` (100% AI-generated, obsahuje originální 48K ROM). Headless v Node: fake canvas, ROM načtená z `rom/48k.rom`, CPU se krokuje ručně přes `spectrum.runFrame()`. Důležité: registry se musí nastavit metodami `cpu.registers.setPC(0x8000)` a `cpu.registers.set16('SP', 0xFF00)`; přímý zápis `registers.PC`/`SP` nic nedělá.

## 1. Přímé nahrání nn.bin do RAM

| Model | Marker | Processed | Correct | Shoda s Python referencí |
|---|---|---|---|---|
| int8 | NN | 180 | 175/180 (97,22 %) | 180/180 |
| ternární QAT | NN | 180 | 163/180 (90,56 %) | 180/180 |

Skripty: `verify-nn.mjs`, `verify-nn-ternary.mjs`. Oba také vyrenderují Spectrum obrazovku do `screen.png` / `screen_ternary.png` (a `.scr`).

## 2. Nahrání z kazety přes originální ROM

`verify-tape.mjs` nasimuluje na BASIC klávesnici `LOAD ""` + Enter, spustí `.tap` a nechá ROM nahrát BASIC loader i CODE blok. Funguje pro obě varianty:

```
int8:    marker 'NN', correct 175, processed 180, frames 9840
ternary: marker 'NN', correct 163, processed 180, frames 7900
TAPE LOAD OK (ROM -> BASIC loader -> CODE -> NN)
```

Druhá varianta se spustí jako `node verify-tape.mjs ../z80/nn_ternary.tap ../z80/nn_ternary.bin`.

Ověřeno i obsahem paměti: BASIC program na 0x5CCB odpovídá `10 LOAD ""CODE: RANDOMIZE USR 32768`, kód na 0x8000 odpovídá `nn.bin`.

Pozn.: Při prvním pokusu se simulace klávesnice zadrhla na druhých uvozovkách (zůstalo `LOAD "`). Pomohlo explicitní časování SYMBOL SHIFT + P přes `ula.setKey`.

## 3. Rychlé 16bitové varianty s vysvětlivkami

`gen-fast.mjs` vygeneroval varianty s 16bitovým akumulátorem a textem přímo na obrazovce (vlastní 5×7 font). Ověření:

| Model | Přímé nahrání (verify-fast.mjs) | Nahrání z kazety (verify-tape.mjs) |
|---|---|---|
| int8 16bit | 180/180 shody, 175 correct | TAPE LOAD OK, 175 correct, 9720 framů |
| ternární 16bit | 180/180 shody, 163 correct | TAPE LOAD OK, 163 correct, 7880 framů |
| 2bit 16bit | 180/180 shody, 160 correct | TAPE LOAD OK, 160 correct, 7560 framů |

Screenshoty: `screen-fast-int8.png`, `screen-fast-ternary.png`, `screen-fast-twobit.png`. Text na obrazovce je čitelný a odpovídá modelu.

## Spuštění

```powershell
npm install
node verify-nn.mjs
node verify-nn-ternary.mjs
node verify-fast.mjs int8
node verify-fast.mjs ternary
node verify-fast.mjs twobit
node verify-tape.mjs
node verify-tape.mjs ../z80/fast-int8.tap ../z80/fast-int8.bin
node verify-tape.mjs ../z80/fast-ternary.tap ../z80/fast-ternary.bin
node verify-tape.mjs ../z80/fast-twobit.tap ../z80/fast-twobit.bin
```