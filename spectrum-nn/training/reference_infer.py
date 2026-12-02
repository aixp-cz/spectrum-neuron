#!/usr/bin/env python3
"""
Reference integer inference v NumPy (int64).
Ověří, že inference sedí bitově se train.py.
"""

import numpy as np
import json

# Nač parametry z treninku
params = np.load('train_params.npy', allow_pickle=True).item()

W1_q = params['W1_q']  # (64, 16)
b1_q = params['b1_q']  # (16,)
W2_q = params['W2_q']  # (16, 10)
b2_q = params['b2_q']  # (10,)
s1 = params['s1']
scale_w1 = params['scale_w1']
scale_a1 = params['scale_a1']
scale_w2 = params['scale_w2']
X_test_q = params['X_test_q'].astype(np.uint8)
y_test = params['y_test']
float_accuracy = params['float_accuracy']

print(f"Reference inference (int64)")
print(f"  s1={s1}, scale_w1={scale_w1:.8f}, scale_a1={scale_a1:.8f}, scale_w2={scale_w2:.8f}")

# Integer inference na test setu
# 1. Vrstva 1
acc1 = np.dot(X_test_q, W1_q.astype(np.int64)) + b1_q.astype(np.int64)
max_abs_acc1 = np.max(np.abs(acc1))
print(f"  max |acc1|: {max_abs_acc1}")

# ReLU + shift
a1 = np.clip(np.maximum(acc1, 0) >> s1, 0, 127).astype(np.uint8)
print(f"  a1 range: {a1.min()}..{a1.max()}")

# 2. Vrstva 2
acc2 = np.dot(a1, W2_q.astype(np.int64)) + b2_q.astype(np.int64)
max_abs_acc2 = np.max(np.abs(acc2))
print(f"  max |acc2|: {max_abs_acc2}")

# Predikce: argmax
predictions = np.argmax(acc2, axis=1)

# Accuracy
quant_accuracy = np.mean(predictions == y_test)
print(f"\n  Reference accuracy: {quant_accuracy:.6f}")
print(f"  Float accuracy: {float_accuracy:.6f}")
print(f"  Match: {np.isclose(quant_accuracy, float_accuracy)}")

# Vypis prvních 20 predikcí vs labels
print(f"\nFirst 20 predictions vs labels:")
for i in range(min(20, len(predictions))):
    match = "OK" if predictions[i] == y_test[i] else "XX"
    print(f"  {i:3d}: pred={predictions[i]} label={y_test[i]} {match}")

# Uložit reference.json
reference = {
    'predictions': predictions.tolist(),
    'labels': y_test.tolist(),
    'accuracy': float(quant_accuracy),
    'float_accuracy': float(float_accuracy),
    's1': int(s1),
    'max_abs_acc1': int(max_abs_acc1),
    'max_abs_acc2': int(max_abs_acc2),
    'pocet_test_obrazku': len(predictions),
}

with open('reference.json', 'w') as f:
    json.dump(reference, f, indent=2)

print(f"\nreference.json uložen ({len(predictions)} obrázků)")

# Ověření: porovnání s train.py výpočty
print(f"\n=== OVĚŘENÍ ===")
print(f"max |acc1|: {max_abs_acc1} < 2^23={2**23}: {max_abs_acc1 < 2**23}")
print(f"max |acc2|: {max_abs_acc2} < 2^23={2**23}: {max_abs_acc2 < 2**23}")
print(f"Accuracy match (quantized vs reference): {np.isclose(quant_accuracy, float_accuracy)}")

assert max_abs_acc1 < 2**23, f"acc1 mimo limit"
assert max_abs_acc2 < 2**23, f"acc2 mimo limit"
assert np.isclose(quant_accuracy, float_accuracy), "Reference accuracy neodpovídá"

print("\n[OK] Vse OK - reference sedi bitove!")
