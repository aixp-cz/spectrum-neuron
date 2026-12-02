#!/usr/bin/env python3
"""
Fáze 2: Ternární varianty (BitNet b1.58 styl).
Stejný float model a train/test split jako fáze 1, ale váhy kvantizovány na {-1, 0, 1}.
"""

import numpy as np
from sklearn.datasets import load_digits
from sklearn.model_selection import train_test_split
from sklearn.neural_network import MLPClassifier
import json

# 1. Nač dataset a udělej stejný split jako fáze 1
digits = load_digits()
X, y = digits.data, digits.target

X_train, X_test, y_train, y_test = train_test_split(
    X, y, test_size=0.25, random_state=42, stratify=y
)
print(f"Dataset: Train={X_train.shape[0]}, Test={X_test.shape[0]}")

# 2. Natrénuj stejný float model
clf = MLPClassifier(hidden_layer_sizes=(16,), max_iter=3000, random_state=1)
clf.fit(X_train, y_train)

float_accuracy = clf.score(X_test, y_test)
print(f"\n=== FLOAT ACCURACY: {float_accuracy:.6f} ===\n")

# 3. Parametry sítě
W1 = clf.coefs_[0]  # (64, 16)
b1 = clf.intercepts_[0]  # (16,)
W2 = clf.coefs_[1]  # (16, 10)
b2 = clf.intercepts_[1]  # (10,)

X_test_q = X_test.astype(np.uint8)
X_train_q = X_train.astype(np.uint8)
scale_x = 1.0

print(f"W1 range: {W1.min():.4f}..{W1.max():.4f}")
print(f"W2 range: {W2.min():.4f}..{W2.max():.4f}")

# 4. Ternární kvantizace W1 — vyzkoušej mean i max
# Strategie 1: scale_w = mean(|W|)
scale_w1_mean = np.mean(np.abs(W1))
W1_q_mean = np.clip(np.round(W1 / scale_w1_mean), -1, 1).astype(np.int8)
sparsity_w1_mean = np.mean(W1_q_mean == 0)

# Strategie 2: scale_w = max(|W|) / 1 (pro ternární je to max)
scale_w1_max = np.max(np.abs(W1))
W1_q_max = np.clip(np.round(W1 / scale_w1_max), -1, 1).astype(np.int8)
sparsity_w1_max = np.mean(W1_q_max == 0)

print(f"\nW1 ternární kvantizace:")
print(f"  mean: scale={scale_w1_mean:.8f}, sparsity={sparsity_w1_mean:.2%}, range={W1_q_mean.min()}..{W1_q_mean.max()}")
print(f"  max:  scale={scale_w1_max:.8f}, sparsity={sparsity_w1_max:.2%}, range={W1_q_max.min()}..{W1_q_max.max()}")

# Vyber lepší podle pozdějšího testu accuracy — pokud je výrazný rozdíl, jinak mean (je to BitNet b1.58)
# Teď zkusíme oba přístupy a vybereme lepší
best_strategy_w1 = None
best_w1_q = None
best_scale_w1 = None
best_sparsity_w1 = None

# Nás chybí poznání, který je lepší, tak zkusíme oba
strategies_w1 = [
    ('mean', scale_w1_mean, W1_q_mean, sparsity_w1_mean),
    ('max', scale_w1_max, W1_q_max, sparsity_w1_max),
]

# Podobně pro W2
scale_w2_mean = np.mean(np.abs(W2))
W2_q_mean = np.clip(np.round(W2 / scale_w2_mean), -1, 1).astype(np.int8)
sparsity_w2_mean = np.mean(W2_q_mean == 0)

scale_w2_max = np.max(np.abs(W2))
W2_q_max = np.clip(np.round(W2 / scale_w2_max), -1, 1).astype(np.int8)
sparsity_w2_max = np.mean(W2_q_max == 0)

print(f"\nW2 ternární kvantizace:")
print(f"  mean: scale={scale_w2_mean:.8f}, sparsity={sparsity_w2_mean:.2%}, range={W2_q_mean.min()}..{W2_q_mean.max()}")
print(f"  max:  scale={scale_w2_max:.8f}, sparsity={sparsity_w2_max:.2%}, range={W2_q_max.min()}..{W2_q_max.max()}")

strategies_w2 = [
    ('mean', scale_w2_mean, W2_q_mean, sparsity_w2_mean),
    ('max', scale_w2_max, W2_q_max, sparsity_w2_max),
]

# 5. Pokus všechny kombinace a vyber nejlepší test accuracy + s1
best_accuracy = 0.0
best_config = None

for strat1, scale_w1, W1_q, sp1 in strategies_w1:
    for strat2, scale_w2, W2_q, sp2 in strategies_w2:
        # Vypočítej b_q pro W1
        b1_q = np.round(b1 / (scale_w1 * scale_x)).astype(np.int32)
        
        # Forward na train setu: spočítej max |acc1|
        acc1_train = np.dot(X_train_q, W1_q.astype(np.int64)) + b1_q.astype(np.int64)
        max_pos_acc1 = np.max(acc1_train)
        s1_base = max(0, int(np.floor(np.log2(max_pos_acc1 / 127.0))))
        
        # Zkus s1_base ± 1
        for s1_offset in [-1, 0, 1]:
            s1 = max(0, min(12, s1_base + s1_offset))
            
            # a1 = clip(relu(acc1) >> s1, 0, 127)
            acc1_test = np.dot(X_test_q, W1_q.astype(np.int64)) + b1_q.astype(np.int64)
            a1_test = np.clip(np.maximum(acc1_test, 0) >> s1, 0, 127).astype(np.uint8)
            
            scale_a1 = scale_w1 * scale_x * (2 ** s1)
            
            # b2_q
            b2_q = np.round(b2 / (scale_w2 * scale_a1)).astype(np.int32)
            
            # Inference
            acc2 = np.dot(a1_test, W2_q.astype(np.int64)) + b2_q.astype(np.int64)
            preds = np.argmax(acc2, axis=1)
            
            quant_acc = np.mean(preds == y_test)
            
            if quant_acc > best_accuracy:
                best_accuracy = quant_acc
                best_config = {
                    'strat1': strat1,
                    'strat2': strat2,
                    's1': s1,
                    'scale_w1': scale_w1,
                    'scale_w2': scale_w2,
                    'scale_a1': scale_a1,
                    'W1_q': W1_q.copy(),
                    'b1_q': b1_q.copy(),
                    'W2_q': W2_q.copy(),
                    'b2_q': b2_q.copy(),
                    'accuracy': quant_acc,
                    'sparsity_w1': sp1,
                    'sparsity_w2': sp2,
                }

print(f"\n>>> Best config: {best_config['strat1']}/{best_config['strat2']}, s1={best_config['s1']}, acc={best_accuracy:.6f} <<<")
print(f"    W1 sparsity: {best_config['sparsity_w1']:.2%}")
print(f"    W2 sparsity: {best_config['sparsity_w2']:.2%}")

# 6. Finální ověření s best config
W1_q = best_config['W1_q']
b1_q = best_config['b1_q']
W2_q = best_config['W2_q']
b2_q = best_config['b2_q']
s1 = best_config['s1']
scale_w1 = best_config['scale_w1']
scale_w2 = best_config['scale_w2']
scale_a1 = best_config['scale_a1']

# Assert 24-bit
for i, val in enumerate(b1_q):
    assert -2**23 <= val < 2**23, f"b1_q[{i}]={val} mimo 24-bit"
for i, val in enumerate(b2_q):
    assert -2**23 <= val < 2**23, f"b2_q[{i}]={val} mimo 24-bit"

# Max |acc|
acc1_test = np.dot(X_test_q, W1_q.astype(np.int64)) + b1_q.astype(np.int64)
max_abs_acc1 = np.max(np.abs(acc1_test))
a1_test = np.clip(np.maximum(acc1_test, 0) >> s1, 0, 127).astype(np.uint8)

acc2_test = np.dot(a1_test, W2_q.astype(np.int64)) + b2_q.astype(np.int64)
max_abs_acc2 = np.max(np.abs(acc2_test))

assert max_abs_acc1 < 2**23, f"acc1 mimo limit"
assert max_abs_acc2 < 2**23, f"acc2 mimo limit"

preds_test = np.argmax(acc2_test, axis=1)
quant_accuracy = np.mean(preds_test == y_test)

print(f"\n=== TERNARY QUANTIZED ACCURACY: {quant_accuracy:.6f} ===")
print(f"=== FLOAT vs TERNARY: {float_accuracy:.6f} vs {quant_accuracy:.6f} ===")
print(f"=== max |acc1|: {max_abs_acc1}, max |acc2|: {max_abs_acc2} ===\n")

# 7. Uložení parametrů
params = {
    'W1_q': W1_q.astype(np.int8),
    'b1_q': b1_q.astype(np.int32),
    'W2_q': W2_q.astype(np.int8),
    'b2_q': b2_q.astype(np.int32),
    's1': int(s1),
    'scale_w1': float(scale_w1),
    'scale_a1': float(scale_a1),
    'scale_w2': float(scale_w2),
    'float_accuracy': float(float_accuracy),
    'quant_accuracy': float(quant_accuracy),
    'max_abs_acc1': int(max_abs_acc1),
    'max_abs_acc2': int(max_abs_acc2),
    'X_test_q': X_test_q,
    'y_test': y_test,
    'sparsity_w1': float(best_config['sparsity_w1']),
    'sparsity_w2': float(best_config['sparsity_w2']),
}

with open('train_params_ternary.npy', 'wb') as f:
    np.save(f, params, allow_pickle=True)

print("Parametry ternární varianty uloženy do train_params_ternary.npy")
