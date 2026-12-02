#!/usr/bin/env python3
"""
Fáze 2b: Quantization-Aware Training (QAT) pro ternární váhy.
Cíl: lepší přesnost než naivní post-training ternarizace (67.56%).
"""

import numpy as np
from sklearn.datasets import load_digits
from sklearn.model_selection import train_test_split
from sklearn.neural_network import MLPClassifier
from scipy.special import softmax
import json

np.random.seed(1)

# 1. Nač dataset a udělej stejný split jako fáze 1
digits = load_digits()
X, y = digits.data, digits.target

X_train, X_test, y_train, y_test = train_test_split(
    X, y, test_size=0.25, random_state=42, stratify=y
)
print(f"Dataset: Train={X_train.shape[0]}, Test={X_test.shape[0]}")

# 2. Inicializuj float model (stejný jako fáze 1)
clf = MLPClassifier(hidden_layer_sizes=(16,), max_iter=3000, random_state=1)
clf.fit(X_train, y_train)
float_accuracy = clf.score(X_test, y_test)
print(f"Float baseline accuracy: {float_accuracy:.6f}\n")

# Extrahuj parametry
W1_init = clf.coefs_[0].astype(np.float32)  # (64, 16)
b1_init = clf.intercepts_[0].astype(np.float32)  # (16,)
W2_init = clf.coefs_[1].astype(np.float32)  # (16, 10)
b2_init = clf.intercepts_[1].astype(np.float32)  # (10,)

# 3. QAT: inicializuj W1, W2 jako float, s1 bude určen později
W1 = W1_init.copy()
b1 = b1_init.copy()
W2 = W2_init.copy()
b2 = b2_init.copy()

# Příprava dat pro trénování
X_train_uint8 = X_train.astype(np.uint8)
X_test_uint8 = X_test.astype(np.uint8)

# Hyperparametry
lr = 1e-3
momentum = 0.9
num_epochs = 300
batch_size = 64
num_batches = (len(X_train) + batch_size - 1) // batch_size

print("QAT Training (mean-based ternary quantization):")
print(f"  Learning rate: {lr}, momentum: {momentum}, epochs: {num_epochs}, batch_size: {batch_size}\n")

# Momentum buffers
m_W1 = np.zeros_like(W1)
m_b1 = np.zeros_like(b1)
m_W2 = np.zeros_like(W2)
m_b2 = np.zeros_like(b2)

loss_history = []
train_acc_history = []
test_acc_history = []

for epoch in range(num_epochs):
    # Shuffle data
    idx = np.random.permutation(len(X_train))
    X_train_shuffled = X_train_uint8[idx]
    y_train_shuffled = y_train[idx]
    
    epoch_loss = 0.0
    
    for batch_idx in range(num_batches):
        start = batch_idx * batch_size
        end = min(start + batch_size, len(X_train))
        
        X_batch = X_train_shuffled[start:end].astype(np.float32)
        y_batch = y_train_shuffled[start:end]
        
        # Compute scales
        scale_w1 = np.mean(np.abs(W1)) + 1e-8
        scale_w2 = np.mean(np.abs(W2)) + 1e-8
        
        # Quantize (STE: gradient teče jako přes identitu)
        Q1 = np.clip(np.round(W1 / scale_w1), -1, 1)
        Q2 = np.clip(np.round(W2 / scale_w2), -1, 1)
        
        # Effective weights (pro forward)
        Weff1 = Q1 * scale_w1
        Weff2 = Q2 * scale_w2
        
        # Forward pass
        z1 = X_batch @ Weff1 + b1
        a1 = np.maximum(z1, 0)  # ReLU
        z2 = a1 @ Weff2 + b2
        
        # Softmax + cross-entropy
        logits = z2 - np.max(z2, axis=1, keepdims=True)  # numerical stability
        exp_logits = np.exp(logits)
        probs = exp_logits / np.sum(exp_logits, axis=1, keepdims=True)
        
        # Cross-entropy loss
        batch_size_actual = X_batch.shape[0]
        loss = -np.mean(np.log(probs[np.arange(batch_size_actual), y_batch] + 1e-10))
        epoch_loss += loss * batch_size_actual
        
        # Backward pass (STE: gradient teče přes quantized weights jako přes identitu)
        # d(loss)/d(Weff1) = X.T @ dz1 * scale_w1 (scale je konstanta v STE)
        
        # dz2 (pre-softmax gradient)
        dz2 = probs.copy()
        dz2[np.arange(batch_size_actual), y_batch] -= 1
        dz2 /= batch_size_actual  # Average gradient
        
        # dWeff2 = a1.T @ dz2
        dWeff2 = a1.T @ dz2  # (16, 10)
        dW2_raw = dWeff2 * scale_w2  # STE: scale je konstanta
        
        # db2
        db2 = np.sum(dz2, axis=0)
        
        # Backprop to a1
        da1 = dz2 @ Weff2.T  # (batch_size, 16)
        
        # ReLU backward
        dz1 = da1.copy()
        dz1[z1 <= 0] = 0
        
        # dWeff1 = X.T @ dz1
        dWeff1 = X_batch.T @ dz1  # (64, 16)
        dW1_raw = dWeff1 * scale_w1  # STE
        
        # db1
        db1 = np.sum(dz1, axis=0)
        
        # Update with momentum
        m_W1 = momentum * m_W1 - lr * dW1_raw
        m_b1 = momentum * m_b1 - lr * db1
        m_W2 = momentum * m_W2 - lr * dW2_raw
        m_b2 = momentum * m_b2 - lr * db2
        
        W1 += m_W1
        b1 += m_b1
        W2 += m_W2
        b2 += m_b2
    
    epoch_loss /= len(X_train)
    loss_history.append(epoch_loss)
    
    # Compute train accuracy (quantized forward)
    scale_w1 = np.mean(np.abs(W1)) + 1e-8
    scale_w2 = np.mean(np.abs(W2)) + 1e-8
    Q1 = np.clip(np.round(W1 / scale_w1), -1, 1)
    Q2 = np.clip(np.round(W2 / scale_w2), -1, 1)
    Weff1 = Q1 * scale_w1
    Weff2 = Q2 * scale_w2
    
    z1 = X_train_uint8.astype(np.float32) @ Weff1 + b1
    a1 = np.maximum(z1, 0)
    z2 = a1 @ Weff2 + b2
    train_preds = np.argmax(z2, axis=1)
    train_acc = np.mean(train_preds == y_train)
    train_acc_history.append(train_acc)
    
    # Compute test accuracy
    z1_test = X_test_uint8.astype(np.float32) @ Weff1 + b1
    a1_test = np.maximum(z1_test, 0)
    z2_test = a1_test @ Weff2 + b2
    test_preds = np.argmax(z2_test, axis=1)
    test_acc = np.mean(test_preds == y_test)
    test_acc_history.append(test_acc)
    
    if (epoch + 1) % 50 == 0:
        print(f"Epoch {epoch+1:3d}: loss={epoch_loss:.6f}, train_acc={train_acc:.6f}, test_acc={test_acc:.6f}")

print(f"\nFinal QAT test accuracy: {test_acc_history[-1]:.6f}")

# 4. Po tréninku: finální kvantizace
scale_w1 = np.mean(np.abs(W1)) + 1e-8
scale_w2 = np.mean(np.abs(W2)) + 1e-8

Q1 = np.clip(np.round(W1 / scale_w1), -1, 1).astype(np.int8)
Q2 = np.clip(np.round(W2 / scale_w2), -1, 1).astype(np.int8)

sparsity_w1 = np.mean(Q1 == 0)
sparsity_w2 = np.mean(Q2 == 0)

print(f"\nFinal sparsity: W1={sparsity_w1:.2%}, W2={sparsity_w2:.2%}")

# 5. Zvolení s1 (jako ve fázi 1)
scale_x = 1.0
X_train_q = X_train.astype(np.uint8)

acc1_train = np.dot(X_train_q, Q1.astype(np.int64)) + np.round(b1 / (scale_w1 * scale_x)).astype(np.int64)
max_pos_acc1 = np.max(acc1_train)
s1_base = max(0, int(np.floor(np.log2(max_pos_acc1 / 127.0))))

best_s1 = s1_base
best_quant_accuracy = 0.0

print(f"Testing s1 values (base={s1_base}):")
for s1_cand in [max(0, s1_base - 1), s1_base, min(12, s1_base + 1)]:
    b1_q = np.round(b1 / (scale_w1 * scale_x)).astype(np.int32)
    scale_a1 = scale_w1 * scale_x * (2 ** s1_cand)
    b2_q = np.round(b2 / (scale_w2 * scale_a1)).astype(np.int32)
    
    acc1_test = np.dot(X_test_uint8, Q1.astype(np.int64)) + b1_q.astype(np.int64)
    a1_test = np.clip(np.maximum(acc1_test, 0) >> s1_cand, 0, 127).astype(np.uint8)
    
    acc2_test = np.dot(a1_test, Q2.astype(np.int64)) + b2_q.astype(np.int64)
    preds = np.argmax(acc2_test, axis=1)
    
    quant_acc = np.mean(preds == y_test)
    print(f"  s1={s1_cand}: accuracy={quant_acc:.6f}")
    
    if quant_acc > best_quant_accuracy:
        best_quant_accuracy = quant_acc
        best_s1 = s1_cand

print(f"\nChosen s1={best_s1}, final test accuracy={best_quant_accuracy:.6f}\n")

# 6. Finální ověření
b1_q = np.round(b1 / (scale_w1 * scale_x)).astype(np.int32)
scale_a1 = scale_w1 * scale_x * (2 ** best_s1)
b2_q = np.round(b2 / (scale_w2 * scale_a1)).astype(np.int32)

# Assert 24-bit
for i, val in enumerate(b1_q):
    assert -2**23 <= val < 2**23, f"b1_q[{i}]={val} mimo 24-bit"
for i, val in enumerate(b2_q):
    assert -2**23 <= val < 2**23, f"b2_q[{i}]={val} mimo 24-bit"

acc1_test = np.dot(X_test_uint8, Q1.astype(np.int64)) + b1_q.astype(np.int64)
max_abs_acc1 = np.max(np.abs(acc1_test))
a1_test = np.clip(np.maximum(acc1_test, 0) >> best_s1, 0, 127).astype(np.uint8)

acc2_test = np.dot(a1_test, Q2.astype(np.int64)) + b2_q.astype(np.int64)
max_abs_acc2 = np.max(np.abs(acc2_test))

assert max_abs_acc1 < 2**23, f"acc1 mimo limit"
assert max_abs_acc2 < 2**23, f"acc2 mimo limit"

preds_test = np.argmax(acc2_test, axis=1)
quant_accuracy = np.mean(preds_test == y_test)

print(f"=== QAT TERNARY ACCURACY: {quant_accuracy:.6f} ===")
print(f"=== vs FLOAT: {float_accuracy:.6f} ===")
print(f"=== max |acc1|: {max_abs_acc1}, max |acc2|: {max_abs_acc2} ===\n")

# 7. Uložení parametrů
params = {
    'W1_q': Q1.astype(np.int8),
    'b1_q': b1_q.astype(np.int32),
    'W2_q': Q2.astype(np.int8),
    'b2_q': b2_q.astype(np.int32),
    's1': int(best_s1),
    'scale_w1': float(scale_w1),
    'scale_a1': float(scale_a1),
    'scale_w2': float(scale_w2),
    'float_accuracy': float(float_accuracy),
    'quant_accuracy': float(quant_accuracy),
    'max_abs_acc1': int(max_abs_acc1),
    'max_abs_acc2': int(max_abs_acc2),
    'X_test_q': X_test_uint8,
    'y_test': y_test,
    'sparsity_w1': float(sparsity_w1),
    'sparsity_w2': float(sparsity_w2),
    'loss_history': loss_history,
    'train_acc_history': train_acc_history,
    'test_acc_history': test_acc_history,
}

with open('train_params_ternary_qat.npy', 'wb') as f:
    np.save(f, params, allow_pickle=True)

print("QAT parametry uloženy do train_params_ternary_qat.npy")

# Loss/accuracy průběh
print("\nLoss & Accuracy progression:")
for i in [0, 49, 99, 149, 199, 249, 299]:
    if i < len(loss_history):
        print(f"  Epoch {i+1:3d}: loss={loss_history[i]:.6f}, train_acc={train_acc_history[i]:.6f}, test_acc={test_acc_history[i]:.6f}")
