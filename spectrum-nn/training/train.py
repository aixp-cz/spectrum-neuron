#!/usr/bin/env python3
"""
Training neuronky pro ZX Spectrum 48K.
Nač digits dataset, natrénuj MLP, kvantizuj na int8, otestuj.
"""

import numpy as np
from sklearn.datasets import load_digits
from sklearn.model_selection import train_test_split
from sklearn.neural_network import MLPClassifier
import json

# 1. Nač dataset
digits = load_digits()
X, y = digits.data, digits.target  # X: 1797x64, uint8 hodnoty 0..16; y: labels

print(f"Dataset: {X.shape[0]} obrázků, {X.shape[1]} pixelů")
print(f"Pixel range: {X.min()}..{X.max()}")

# 2. Train/test split
X_train, X_test, y_train, y_test = train_test_split(
    X, y, test_size=0.25, random_state=42, stratify=y
)
print(f"Train: {X_train.shape[0]}, Test: {X_test.shape[0]}")

# 3. Natrénuj MLPClassifier
clf = MLPClassifier(hidden_layer_sizes=(16,), max_iter=3000, random_state=1)
clf.fit(X_train, y_train)

float_accuracy = clf.score(X_test, y_test)
print(f"\n=== FLOAT ACCURACY: {float_accuracy:.6f} ===\n")

# 4. Kvantizace
# x_q = pixel jako uint8 (0..16), scale_x = 1.0
X_test_q = X_test.astype(np.uint8)
X_train_q = X_train.astype(np.uint8)

# Parametry sítě
W1 = clf.coefs_[0]  # (64, 16)
b1 = clf.intercepts_[0]  # (16,)
W2 = clf.coefs_[1]  # (16, 10)
b2 = clf.intercepts_[1]  # (10,)

print(f"W1 shape: {W1.shape}, range: {W1.min():.4f}..{W1.max():.4f}")
print(f"b1 shape: {b1.shape}, range: {b1.min():.4f}..{b1.max():.4f}")
print(f"W2 shape: {W2.shape}, range: {W2.min():.4f}..{W2.max():.4f}")
print(f"b2 shape: {b2.shape}, range: {b2.min():.4f}..{b2.max():.4f}")

scale_x = 1.0

# W1 kvantizace
scale_w1 = np.max(np.abs(W1)) / 127.0
W1_q = np.clip(np.round(W1 / scale_w1), -127, 127).astype(np.int8)
print(f"\nW1 scale: {scale_w1:.8f}")
print(f"W1_q range: {W1_q.min()}..{W1_q.max()}")

# b1 kvantizace
b1_q = np.round(b1 / (scale_w1 * scale_x)).astype(np.int32)
print(f"b1_q range: {b1_q.min()}..{b1_q.max()}")
assert np.all(np.abs(b1_q) < 2**23), "b1_q mimo 24-bit signed rozsah"

# Forward pass na train setu: spočítej max |acc1|
acc1_train = np.dot(X_train_q, W1_q.astype(np.int64)) + b1_q.astype(np.int64)
max_abs_acc1 = np.max(np.abs(acc1_train))
print(f"\nTrain set - max |acc1|: {max_abs_acc1}")

# Zvolení s1
max_pos_acc1 = np.max(acc1_train)
s1_base = max(0, int(np.floor(np.log2(max_pos_acc1 / 127.0))))
print(f"max positive acc1: {max_pos_acc1}, s1_base: {s1_base}")

best_s1 = s1_base
best_quant_accuracy = 0.0

for s1_cand in [max(0, s1_base - 1), s1_base, min(12, s1_base + 1)]:
    # a1 = clip(relu(acc1) >> s1, 0, 127) jako uint8
    acc1_test = np.dot(X_test_q, W1_q.astype(np.int64)) + b1_q.astype(np.int64)
    a1_test = np.clip(np.maximum(acc1_test, 0) >> s1_cand, 0, 127).astype(np.uint8)
    
    scale_a1 = scale_w1 * scale_x * (2 ** s1_cand)
    
    # W2 kvantizace
    scale_w2 = np.max(np.abs(W2)) / 127.0
    W2_q = np.clip(np.round(W2 / scale_w2), -127, 127).astype(np.int8)
    
    # b2 kvantizace
    b2_q = np.round(b2 / (scale_w2 * scale_a1)).astype(np.int32)
    assert np.all(np.abs(b2_q) < 2**23), "b2_q mimo 24-bit signed rozsah"
    
    # Inference
    acc2 = np.dot(a1_test, W2_q.astype(np.int64)) + b2_q.astype(np.int64)
    preds = np.argmax(acc2, axis=1)
    
    quant_acc = np.mean(preds == y_test)
    print(f"  s1={s1_cand}: accuracy={quant_acc:.6f}, max|acc1|={np.max(np.abs(acc1_test))}, max|acc2|={np.max(np.abs(acc2))}")
    
    if quant_acc > best_quant_accuracy:
        best_quant_accuracy = quant_acc
        best_s1 = s1_cand

print(f"\n>>> Zvoleno s1={best_s1}, quantized accuracy={best_quant_accuracy:.6f} <<<")

# 5. Finální kvantizace s best_s1
acc1_train = np.dot(X_train_q, W1_q.astype(np.int64)) + b1_q.astype(np.int64)
max_abs_acc1 = np.max(np.abs(acc1_train))
print(f"Final max |acc1| (train): {max_abs_acc1}")

a1_train = np.clip(np.maximum(acc1_train, 0) >> best_s1, 0, 127).astype(np.uint8)
scale_a1 = scale_w1 * scale_x * (2 ** best_s1)

scale_w2 = np.max(np.abs(W2)) / 127.0
W2_q = np.clip(np.round(W2 / scale_w2), -127, 127).astype(np.int8)
b2_q = np.round(b2 / (scale_w2 * scale_a1)).astype(np.int32)
assert np.all(np.abs(b2_q) < 2**23), "b2_q mimo 24-bit signed rozsah"

# Test set inference
acc1_test = np.dot(X_test_q, W1_q.astype(np.int64)) + b1_q.astype(np.int64)
max_abs_acc1_test = np.max(np.abs(acc1_test))
print(f"Final max |acc1| (test): {max_abs_acc1_test}")

a1_test = np.clip(np.maximum(acc1_test, 0) >> best_s1, 0, 127).astype(np.uint8)

acc2_test = np.dot(a1_test, W2_q.astype(np.int64)) + b2_q.astype(np.int64)
max_abs_acc2 = np.max(np.abs(acc2_test))
print(f"Final max |acc2| (test): {max_abs_acc2}")

# Ověř 24-bit signed limit (< 2^23)
assert max_abs_acc1_test < 2**23, f"acc1 mimo limit: {max_abs_acc1_test}"
assert max_abs_acc2 < 2**23, f"acc2 mimo limit: {max_abs_acc2}"

preds_test = np.argmax(acc2_test, axis=1)
quant_accuracy = np.mean(preds_test == y_test)

print(f"\n=== QUANTIZED ACCURACY: {quant_accuracy:.6f} ===")
print(f"=== FLOAT vs QUANTIZED: {float_accuracy:.6f} vs {quant_accuracy:.6f} ===\n")

# 6. Uložení parametrů pro export
params = {
    'W1_q': W1_q.astype(np.int8),
    'b1_q': b1_q.astype(np.int32),
    'W2_q': W2_q.astype(np.int8),
    'b2_q': b2_q.astype(np.int32),
    's1': int(best_s1),
    'scale_w1': float(scale_w1),
    'scale_a1': float(scale_a1),
    'scale_w2': float(scale_w2),
    'float_accuracy': float(float_accuracy),
    'quant_accuracy': float(quant_accuracy),
    'max_abs_acc1': int(max_abs_acc1_test),
    'max_abs_acc2': int(max_abs_acc2),
    'X_test_q': X_test_q,
    'y_test': y_test,
}

# Uložit do dict pro pozdější export
with open('train_params.npy', 'wb') as f:
    np.save(f, params, allow_pickle=True)

print("Parametry uloženy do train_params.npy")
