# Z80 NN Inference Results

- **Accuracy (Z80, 180 obrázků)**: 175/180 = 97.22 %
- **Shoda s Python referencí**: 180/180 ✓
- **T-stavy / inference**: průměr 1037904, min 1032449, max 1043907
- **Čas / inference @ 3,5 MHz**: 296.54 ms
- **Celkem T-stavů (180 inferencí + kreslení)**: 187309458
- **Velikost nn.bin**: 25250 B (kód končí 0x8381)
- **Velikost nn.tap**: 25323 B, 4 bloky, checksums OK
- **Kreslení bitmapy**: OK, atributy: OK
- **Halted**: true, processed: 180, correct: 175
- **Status**: PASS

Pro srovnání: stejná integer inference v JS na současném CPU ~1,68 µs (bench-2026.mjs).
Z80 je tedy zhruba 176,095× pomalejší — ale běží na 3,5 MHz z roku 1982.
