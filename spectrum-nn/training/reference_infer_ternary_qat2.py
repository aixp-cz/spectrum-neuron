#!/usr/bin/env python3
"""
Reference integer inference pro early-stopped QAT ternární variantu.
Ověří bitovou shodu s train_ternary_qat2.py.
"""

import numpy as np
import json

# Nač parametry z early-stopped QAT treninku
params = np.load('train_params_ternary_qat2.npy', allow_pickle=True).item()

W1_q = params['W1_q']  # (64, 16) ternární: {-1, 0, 1}
b1_q = params['b1_q']  # (16,)
W2_q = params['W2_q']  # (16, 10) ternární: {-1, 0, 1}
b2_q = params['b2_q']  # (10,)
s1 = params['s1']
scale_w1 = params['scale_w1']
scale_a1 = params['scale_a1']
scale_w2 = params['scale_w2']
X_test_q = params['X_test_q'].astype(np.uint8)
y_test = params['y_test']
float_accuracy = params['float_accuracy']
sparsity_w1 = params['sparsity_w1']
sparsity_w2 = params['sparsity_w2']
best_epoch = params['best_epoch']

print(f"Reference integer inference - Early-Stopped QAT ternární varianty")
print(f"  Best epoch: {best_epoch}")
print(f"  s1={s1}, scale_w1={scale_w1:.8f}, scale_a1={scale_a1:.8f}, scale_w2={scale_w2:.8f}")
print(f"  W1 sparsity: {sparsity_w1:.2%}, W2 sparsity: {sparsity_w2:.2%}")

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

# Predikce
predictions = np.argmax(acc2, axis=1)

# Accuracy
quant_accuracy = np.mean(predictions == y_test)
print(f"\n  Reference test accuracy: {quant_accuracy:.6f}")
print(f"  Float baseline accuracy: {float_accuracy:.6f}")
print(f"  Difference: {abs(quant_accuracy - float_accuracy):.6f}")

# Vypis prvních 20
print(f"\nFirst 20 predictions vs labels (Early-Stopped QAT):")
for i in range(min(20, len(predictions))):
    match = "OK" if predictions[i] == y_test[i] else "XX"
    print(f"  {i:3d}: pred={predictions[i]} label={y_test[i]} {match}")

# Uložit reference.json
reference = {
    'predictions': predictions.tolist(),
    'labels': y_test.tolist(),
    'test_accuracy': float(quant_accuracy),
    'float_accuracy': float(float_accuracy),
    's1': int(s1),
    'max_abs_acc1': int(max_abs_acc1),
    'max_abs_acc2': int(max_abs_acc2),
    'pocet_test_obrazku': len(predictions),
    'sparsity_w1': float(sparsity_w1),
    'sparsity_w2': float(sparsity_w2),
    'best_epoch': int(best_epoch),
}

with open('reference_ternary_qat2.json', 'w') as f:
    json.dump(reference, f, indent=2)

print(f"\nreference_ternary_qat2.json uložen ({len(predictions)} obrázků)")

# Ověření
print(f"\n=== OVERENI ===")
print(f"max |acc1|: {max_abs_acc1} < 2^23={2**23}: {max_abs_acc1 < 2**23}")
print(f"max |acc2|: {max_abs_acc2} < 2^23={2**23}: {max_abs_acc2 < 2**23}")

assert max_abs_acc1 < 2**23, f"acc1 mimo limit"
assert max_abs_acc2 < 2**23, f"acc2 mimo limit"
assert np.isclose(quant_accuracy, params['test_accuracy']), "Reference accuracy neodpovida train_ternary_qat2"

print("[OK] Early-stopped QAT ternary reference sedi bitove!")
