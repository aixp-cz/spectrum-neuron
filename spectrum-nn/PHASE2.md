# FÁZE 2 — ternární inference ve stylu BitNet b1.58 (1,58 bitu na váhu)

Kontext: 1-bitové/ternární LLM jsou technologie let 2024–2026. Otázka experimentu: kolik přesnosti stojí ternární váhy na úloze, kterou zvládne Z80, a kolik T-stavů ušetří inference bez násobení?

## training/train_ternary.py
- STEJNÝ split (random_state=42, stratify) a stejná architektura 64-16-10.
- Natrénuj float model (můžeš načíst/zkopírovat z train.py, ať je porovnatelné; ideálně stejný seed a stejný natrénovaný model jako fáze 1).
- Kvantizace vah per tensor, BitNet b1.58 styl:
  - scale_w = mean(|W|) přes celou matici (případně vyzkoušej i max/1 a vyber lepší test accuracy; zdokumentuj).
  - Wq = clip(round(W/scale_w), -1, 1) → int8 hodnoty -1, 0, +1.
  - b_q = round(b / (scale_w * scale_x)) int32 (24-bit assert).
  - a1 = clip(relu(acc1) >> s1, 0, 127), s1 zvolit stejně jako ve fázi 1 (max/127 + zkouška ±1).
  - scale_a1 = scale_w1 * 2^s1; W2 stejně; b2_q = round(b2/(scale_w2*scale_a1)).
- Export `model_ternary.bin` ve STEJNÉM layoutu jako model.bin (W1 16×64 int8, B1 16×3B, W2 10×16 int8, B2 10×3B, TEST stejných 180 obrázků).
- `reference_ternary.json` + `reference_ternary.py` (nebo přepínač v reference_infer.py): integer inference, accuracy, predictions.
- Vypiš: float accuracy, ternary quantized accuracy, s1, max|acc1|, max|acc2|, podíl nulových vah.

## z80: ternární režim (až po funkční int8 verzi)
- `gen.mjs --ternary` (nebo samostatný gen_ternary.mjs) načte model_ternary.bin a vygeneruje nn_ternary.bin.
- MAC smyčka: váha -1 → acc -= x (24-bit), 0 → skip, +1 → acc += x. Žádné volání mul8u. x je uint8 (0..16 v vrstvě 1, 0..127 ve vrstvě 2). Posun x do mul? Ne — přímý 24-bit add/sub hodnoty x (x je 8bit, high byte 0).
- Vše ostatní (aktivace, argmax, kreslení, testovací smyčka, měření) stejné. Výsledky do RESULT_ADDR/PRED_ADDR stejně, aby run-test fungoval beze změny (parametr: který bin a který reference json).
- run-test pro ternární: accuracy, shoda s reference_ternary.json, průměrné T-stavy inference, ms/inference. Porovnání s int8 verzí do `z80/RESULTS.md`.

## Výsledek
Tabulka: int8 vs ternární — přesnost, T-stavy/inference, ms/inference, velikost kódu+dat, podíl nulových vah. Komentář: co se na Z80 vyplatí víc.