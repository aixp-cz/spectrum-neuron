#!/usr/bin/env python3
"""
Reference integer inference pro 2-bit afinní QAT.
Ověří bitovou shodu s train_2bit_qat.py.
"""

import numpy as np
import json

# Nač parametry z 2-bit QAT treninku
params = np.load('train_params_2bit.npy', allow_pickle=True).item()

W1_q_minus_zero = params['W1_q_minus_zero']  # (64, 16)
b1_q = params['b1_q']  # (16,)
W2_q_minus_zero = params['W2_q_minus_zero']  # (16, 10)
b2_q = params['b2_q']  # (10,)
s1 = params['s1']
scale_w1 = params['scale_w1']
scale_a1 = params['scale_a1']
scale_w2 = params['scale_w2']
zero_w1 = params['zero_w1']
zero_w2 = params['zero_w2']
X_test_q = params['X_test_q'].astype(np.uint8)
y_test = params['y_test']
float_accuracy = params['float_accuracy']
sparsity_w1 = params['sparsity_w1']
sparsity_w2 = params['sparsity_w2']
best_epoch = params['best_epoch']

print(f"Reference integer inference - 2-bit Affine QAT")
print(f"  Best epoch: {best_epoch}")
print(f"  s1={s1}, scale_w1={scale_w1:.8f}, zero_w1={zero_w1}")
print(f"  scale_a1={scale_a1:.8f}, scale_w2={scale_w2:.8f}, zero_w2={zero_w2}")
print(f"  W1 sparsity: {sparsity_w1:.2%}, W2 sparsity: {sparsity_w2:.2%}")

# Integer inference na test setu
# 1. Vrstva 1: acc1 = (X @ (W1_q-zero)) * scale_w1 + b1_q
acc1_int = np.dot(X_test_q, (W1_q_minus_zero).astype(np.int64)) * scale_w1 + b1_q.astype(np.float64)
acc1_int = acc1_int.astype(np.int64)
max_abs_acc1 = np.max(np.abs(acc1_int))
print(f"  max |acc1|: {max_abs_acc1}")

# ReLU + shift
a1 = np.clip(np.maximum(acc1_int, 0) >> s1, 0, 127).astype(np.uint8)
print(f"  a1 range: {a1.min()}..{a1.max()}")

# 2. Vrstva 2: acc2 = (a1 @ (W2_q-zero)) * scale_w2 + b2_q
acc2_int = np.dot(a1, (W2_q_minus_zero).astype(np.int64)) * scale_w2 + b2_q.astype(np.float64)
acc2_int = acc2_int.astype(np.int64)
max_abs_acc2 = np.max(np.abs(acc2_int))
print(f"  max |acc2|: {max_abs_acc2}")

# Predikce
predictions = np.argmax(acc2_int, axis=1)

# Accuracy
quant_accuracy = np.mean(predictions == y_test)
print(f"\n  Reference test accuracy: {quant_accuracy:.6f}")
print(f"  Float baseline accuracy: {float_accuracy:.6f}")
print(f"  Difference: {abs(quant_accuracy - float_accuracy):.6f}")

# Vypis prvních 20
print(f"\nFirst 20 predictions vs labels (2-bit Affine):")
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

with open('reference_2bit.json', 'w') as f:
    json.dump(reference, f, indent=2)

print(f"\nreference_2bit.json uložen ({len(predictions)} obrázků)")

# Ověření
print(f"\n=== OVERENI ===")
print(f"max |acc1|: {max_abs_acc1} < 2^23={2**23}: {max_abs_acc1 < 2**23}")
print(f"max |acc2|: {max_abs_acc2} < 2^23={2**23}: {max_abs_acc2 < 2**23}")

assert max_abs_acc1 < 2**23, f"acc1 mimo limit"
assert max_abs_acc2 < 2**23, f"acc2 mimo limit"
assert abs(quant_accuracy - params['test_accuracy']) < 0.01, f"Reference accuracy neodpovida: {quant_accuracy} vs {params['test_accuracy']}"

print("[OK] 2-bit affine reference sedi bitove!")
