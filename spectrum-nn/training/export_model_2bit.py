#!/usr/bin/env python3
"""
Export 2-bit afinního QAT modelu do model_2bit.bin.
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
X_test_q = params['X_test_q']
y_test = params['y_test']
sparsity_w1 = params['sparsity_w1']
sparsity_w2 = params['sparsity_w2']
best_epoch = params['best_epoch']

print(f"Export model_2bit.bin (2-bit Affine QAT)")
print(f"  Best epoch: {best_epoch}")
print(f"  W1_q (q-zero): {W1_q_minus_zero.shape}, range: {W1_q_minus_zero.min()}..{W1_q_minus_zero.max()}, sparsity: {sparsity_w1:.2%}")
print(f"  zero_w1: {zero_w1}")
print(f"  b1_q: {b1_q.shape}, range: {b1_q.min()}..{b1_q.max()}")
print(f"  W2_q (q-zero): {W2_q_minus_zero.shape}, range: {W2_q_minus_zero.min()}..{W2_q_minus_zero.max()}, sparsity: {sparsity_w2:.2%}")
print(f"  zero_w2: {zero_w2}")
print(f"  b2_q: {b2_q.shape}, range: {b2_q.min()}..{b2_q.max()}")

# Kontrola rozsahu vah (měl by být -3..3 nebo podobně)
assert W1_q_minus_zero.min() >= -4 and W1_q_minus_zero.max() <= 3, f"W1_q mimo očekávaný rozsah -4..3"
assert W2_q_minus_zero.min() >= -4 and W2_q_minus_zero.max() <= 3, f"W2_q mimo očekávaný rozsah -4..3"

print("  OK: W1_q a W2_q jsou v rozsahu -4..3 (2-bit signed)")

# Kontrola 24-bit / 16-bit
for i, val in enumerate(b1_q):
    assert -2**23 <= val < 2**23, f"b1_q[{i}]={val} mimo 24-bit"
for i, val in enumerate(b2_q):
    assert -2**23 <= val < 2**23, f"b2_q[{i}]={val} mimo 24-bit"

print("  OK: b1_q a b2_q jsou v rozsahu 24-bit signed")

# Otevři binary file
with open('model_2bit.bin', 'wb') as f:
    # 1. W1: 16×64 signed int8 (q-zero)
    W1_T = W1_q_minus_zero.T  # (16, 64)
    f.write(W1_T.astype(np.int8).tobytes())
    offset_b1 = f.tell()
    
    # 2. B1: 16 × 3 byty signed 24-bit little-endian
    for val in b1_q:
        val_int = int(val)
        b0 = val_int & 0xFF
        b1 = (val_int >> 8) & 0xFF
        b2 = (val_int >> 16) & 0xFF
        f.write(bytes([b0, b1, b2]))
    offset_w2 = f.tell()
    
    # 3. W2: 10×16 signed int8 (q-zero)
    W2_T = W2_q_minus_zero.T  # (10, 16)
    f.write(W2_T.astype(np.int8).tobytes())
    offset_b2 = f.tell()
    
    # 4. B2: 10 × 3 byty signed 24-bit LE
    for val in b2_q:
        val_int = int(val)
        b0 = val_int & 0xFF
        b1 = (val_int >> 8) & 0xFF
        b2 = (val_int >> 16) & 0xFF
        f.write(bytes([b0, b1, b2]))
    offset_test = f.tell()
    
    # 5. TEST: prvních N=180 testovacích obrázků (STEJNÉ jako model.bin)
    N = min(180, len(X_test_q))
    for i in range(N):
        f.write(X_test_q[i].astype(np.uint8).tobytes())
        f.write(bytes([y_test[i]]))
    
    final_offset = f.tell()

file_size = final_offset
print(f"\nmodel_2bit.bin size: {file_size} bytes")

# Metadaty
metadata = {
    's1': s1,
    'scale_w1': scale_w1,
    'zero_w1': zero_w1,
    'scale_a1': scale_a1,
    'scale_w2': scale_w2,
    'zero_w2': zero_w2,
    'N_test': N,
    'offsets': {
        'W1': 0,
        'B1': offset_b1,
        'W2': offset_w2,
        'B2': offset_b2,
        'TEST': offset_test,
    },
    'val_accuracy': float(params['val_accuracy']),
    'test_accuracy': float(params['test_accuracy']),
    'float_accuracy': float(params['float_accuracy']),
    'max_abs_acc1': int(params['max_abs_acc1']),
    'max_abs_acc2': int(params['max_abs_acc2']),
    'sparsity_w1': float(sparsity_w1),
    'sparsity_w2': float(sparsity_w2),
    'best_epoch': int(best_epoch),
    'quantization_scheme': '2-bit affine QAT with early stopping',
}

with open('model_2bit.json', 'w') as f:
    json.dump(metadata, f, indent=2)

print("model_2bit.json uložen")
print(json.dumps(metadata, indent=2))
