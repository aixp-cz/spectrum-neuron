# SPEC — Z80 inference pro Spectrum 48K (generátor + runtime)

Vstup: `training/model.bin` (layout níže), `training/model.json`, `training/reference.json`.
Výstup: `z80/nn.asm`, `z80/nn.bin`, `z80/nn.tap`, `z80/run-test.mjs`, `z80/README.md`.

## model.bin layout (little endian)
- W1: 16×64 signed int8, row-major (neuron j, pixel i)
- B1: 16 × 3 B signed 24-bit LE
- W2: 10×16 signed int8
- B2: 10 × 3 B signed 24-bit LE
- TEST: N × (64 B pixelů uint8 0..16 + 1 B label), N=180 (viz model.json)

## Integer inference (musí bitově sedět s training/reference_infer.py)
- acc1[j] = B1[j] + Σ_i W1[j][i] * x[i]   (24-bit signed, two's complement)
- a1[j] = min(127, max(0, acc1[j]) >> s1)  (logický shift, s1 z model.json)
- acc2[k] = B2[k] + Σ_j W2[k][j] * a1[j]
- pred = první k s maximálním acc2[k] (signed porovnání)

Násobení: |w| (0..127) × x (0..255) unsigned 8×8→16, pak acc += nebo acc -= podle znaménka w. w=0 přeskočit. Akumulátor 24-bit v RAM, little endian.

## Paměťová mapa (pevné adresy, kód a data odděleně)
- 0x8000: kód (`.org 0x8000`, entry `start` = 0x8000). Kód musí zůstat pod 0xA000.
- 0xA000: proměnné (pevné adresy přiřazené generátorem): input_buf[64], hidden[16], acc[3], best[3], diff[3], best_idx, mul_a, mul_b, mul_sign, čítače, correct, processed, remaining, test_ptr, src_ptr, screen_line_base, char_base, pred_current, label_current.
- 0xB000: model.bin (W1, B1, W2, B2, TEST) — 12962 B, končí na 0xE2A2. Kód používá konstanty W1_ADDR=0xB000, B1_ADDR=0xB000+1024, W2_ADDR=0xB000+1072, B2_ADDR=0xB000+1232, TEST_ADDR=0xB000+1262 (raději dopočítat z model.json offsets).
- RESULT_ADDR = 0xF000: po dokončení: bajty 'N','N', correct, processed. PRED_ADDR = 0xF010: predictions[0..N-1].
- 0xFF00: zásobník.
- Výsledný `nn.bin` = souvislý obraz od 0x8000 do konce TEST dat (0xE2A2); mezery vyplnit nulami. Sestavení: `assemble(asm)` → `Z80Machine.loadAssembly(result)` → zapsat model.bin do machine.memory na 0xB000 → vyříznout `machine.memory.slice(0x8000, 0xE2A2)`. Tím se vyhneš extrakci binárky po řádcích a `.org` je korektní.
- POZOR: kód nesmí přetéct přes 0xA000 (proměnné) a data nesmí přepsat RESULT (0xF000).

## Průběh programu
1. `di`, `ld sp,0xFF00`, vyčistit bitmapu 0x4000-0x57FF a attrs 0x5800-0x5AFF (attrs = 0x38 = černá na bílé? Bitmapy fill 0).
2. Pro každý testovací obrázek (N=180):
   a. zkopírovat 64 pixelů do input_buf, label do label_current
   b. inference → pred_current
   c. predictions[processed] = pred; pokud pred == label: correct++
   d. vykreslit obrázek a predikci (viz níže)
   e. processed++, test_ptr += 65
3. Na konec: uložit 'N','N', correct, processed na RESULT_ADDR; HALT (0x76).

## Inference rutina (volatelná, vstup: input_buf; výstup A=pred; zachovat IX/IY netřeba)
- Vrstva 1: IX = hidden ptr; IY = W1 ptr; 16 neuronů. Pro každý: acc = 3 B z B1; 64× MAC; aktivace; hidden[j]=a1[j].
- Aktivace: pokud acc<0 → 0; jinak 24-bit logický shift vpravo s1× (unrolled), pak clamp: pokud high/mid nonzero nebo low>127 → 127, jinak low.
- Vrstva 2: 10 tříd, 16 MACů, acc = B2 + Σ W2*hidden. Pro k=0: best = acc, best_idx = 0 (inicializace bez porovnání — vyhne se přetečení diff). Pro k=1..9: porovnat signed 24-bit s best (diff = acc - best; pokud diff>=0: best=acc, best_idx=k). diff počítat 24-bit two's complement; oba operandy jsou v rozsahu ±~520k, takže diff nepřeteče.
- Návrat A = best_idx.
- Násobící rutina mul8u: vstupy v RAM mul_a (|w|) a mul_b (x), výstup HL = mul_a*mul_b (unsigned 16-bit), zachová BC, DE. Implementace: shift-add, 8 iterací.

## Kreslení (runtime, kompaktní smyčky, NE unrolled přes všechny pixely)
- Obrázek 8×8 zvětšený 8× (64×64 px) vlevo nahoře (bitmapa od 0x4000). Pixel > 7 → 0xFF, jinak 0x00 (práh 8: cp 8; sbc a,a). Řádkování Spectrum bitmapy: adresa = 0x4000 + (r & 7)*0x100 + ((r >> 3) & 7)*0x20 pro r=0..63 v rámci наших 8 znakových řádků (r = y*8+sy; y=0..7 → char row y, base 0x4000+y*0x20; sy = scanline v rámci char řádku).
- Atributy: 8×8 buněk vlevo nahoře (0x5800 + y*32 + x, x,y=0..7) = 0x40 | (7<<3) | (pred & 7) → barva INK podle predikce, PAPER bílá, BRIGHT.
- Predikce a pravda jako 8×8 číslice: font 10 číslic × 8 bajtů v datech; pred na znakový sloupec 10, label na sloupec 12 (bitmapa, rows 0..7).
- Font: jednoduchý 8×8 (navrhni čitelný, např. z bekannten 8x8 fontu; stačí vlastní bitmapy 0-9).

## Měření rychlosti
- Runner musí umět zaznamenat T-stavy při průchodu adresou (trace). Označ v asm labely `infer_entry` (hned na začátku inference) a `infer_done` (těsně před ret). run-test spočítá rozdíly a vypíše průměr/min/max T-stavů na inferenci a přepočet na ms při 3,5 MHz.

## run-test.mjs
- Použije toolchain runner (viz toolchain/README.md) s trace na infer_entry/infer_done, maxTStates dostatečné (např. 2×10^9), stop na HALT.
- Načte nn.bin, spustí, počká na HALT, přečte RESULT_ADDR a PRED_ADDR.
- Ověří: 'N','N', processed == N, correct == počet sedících predictions; porovná predictions s training/reference.json (musí být 100% shoda). Vypíše accuracy, shodu s referencí, průměrné T-stavy inference, ms/inference.
- Ověří kreslení: bitmapa vlevo nahoře odpovídá POSLEDNÍMU testovacímu obrázku (práh 8) a attrs mají INK == pred & 7. Vypíše OK/FAIL.

## TAP balíček
- nn.tap: BASIC loader `10 LOAD ""CODE: RANDOMIZE USR 32768` (tokenizovaný), header type 3 (CODE), jméno "NN", start 0x8000, délka = délka nn.bin, data block. Standardní TAP checksums (XOR). Ověř round-trip parsováním vlastním parserem (vypiš bloky a checksums OK).

## Omezení
- Windows/PowerShell, Node 24. Pracuj jen ve z80/ (čti z toolchain/, training/). Nic nepublikuj.
- Priorita: bitová shoda s referencí > funkční TAP > hezké kreslení. Když něco hoří, zjednoduš kreslení, ne inferenci.