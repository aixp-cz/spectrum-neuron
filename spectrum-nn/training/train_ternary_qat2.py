#!/usr/bin/env python3
"""
Fáze 2c: QAT s POCTIVÝM early stopping na validační sadě.
Cíl: překonat 85.11% bez přetrenování pomocí validace.
"""

import numpy as np
from sklearn.datasets import load_digits
from sklearn.model_selection import train_test_split
from sklearn.neural_network import MLPClassifier
import json
import copy

# 1. Nač dataset a udělej stejný split jako fáze 1
digits = load_digits()
X, y = digits.data, digits.target

X_train_all, X_test, y_train_all, y_test = train_test_split(
    X, y, test_size=0.25, random_state=42, stratify=y
)
print(f"Dataset: Train_all={X_train_all.shape[0]}, Test={X_test.shape[0]}")

# 2. Oddělení validace z trainu (20% stratifikovaně)
X_train, X_val, y_train, y_val = train_test_split(
    X_train_all, y_train_all, test_size=0.20, random_state=7, stratify=y_train_all
)
print(f"Train/Val split: Train={X_train.shape[0]}, Val={X_val.shape[0]}\n")

# Float baseline
clf = MLPClassifier(hidden_layer_sizes=(16,), max_iter=3000, random_state=1)
clf.fit(X_train_all, y_train_all)  # Train na všech (jako minule, pro srovnatelnost)
float_accuracy = clf.score(X_test, y_test)
print(f"Float baseline accuracy: {float_accuracy:.6f}\n")

# Extrahuj parametry
W1_init = clf.coefs_[0].astype(np.float32)
b1_init = clf.intercepts_[0].astype(np.float32)
W2_init = clf.coefs_[1].astype(np.float32)
b2_init = clf.intercepts_[1].astype(np.float32)

# 3. QAT s early stoppingem — zkus 2 seeds + 2 learning rates
configs = [
    {'seed': 42, 'lr': 1e-3, 'momentum': 0.9},
    {'seed': 123, 'lr': 1e-3, 'momentum': 0.9},
    {'seed': 42, 'lr': 5e-4, 'momentum': 0.9},
]

best_overall = {
    'config': None,
    'val_acc': 0.0,
    'W1': None,
    'W2': None,
    'b1': None,
    'b2': None,
    'epoch': 0,
}

num_epochs = 400
batch_size = 64
num_batches = (len(X_train) + batch_size - 1) // batch_size

X_train_uint8 = X_train.astype(np.uint8)
X_val_uint8 = X_val.astype(np.uint8)
X_test_uint8 = X_test.astype(np.uint8)

print("QAT with Early Stopping (validace-based):")
print(f"  Configs: {len(configs)} (seeds x learning rates)")
print(f"  Epochs: {num_epochs}, batch_size: {batch_size}\n")

for config_idx, config in enumerate(configs):
    seed = config['seed']
    lr = config['lr']
    momentum = config['momentum']
    
    np.random.seed(seed)
    
    print(f"Config {config_idx+1}: seed={seed}, lr={lr}, momentum={momentum}")
    
    # Inicializuj váhy
    W1 = W1_init.copy()
    b1 = b1_init.copy()
    W2 = W2_init.copy()
    b2 = b2_init.copy()
    
    m_W1 = np.zeros_like(W1)
    m_b1 = np.zeros_like(b1)
    m_W2 = np.zeros_like(W2)
    m_b2 = np.zeros_like(b2)
    
    best_val_acc_this_config = 0.0
    best_epoch_this_config = 0
    best_W1_this_config = W1.copy()
    best_W2_this_config = W2.copy()
    best_b1_this_config = b1.copy()
    best_b2_this_config = b2.copy()
    
    patience = 50
    patience_counter = 0
    
    for epoch in range(num_epochs):
        # Shuffle train data
        idx = np.random.permutation(len(X_train))
        X_train_shuffled = X_train_uint8[idx]
        y_train_shuffled = y_train[idx]
        
        # Mini-batch training
        for batch_idx in range(num_batches):
            start = batch_idx * batch_size
            end = min(start + batch_size, len(X_train))
            
            X_batch = X_train_shuffled[start:end].astype(np.float32)
            y_batch = y_train_shuffled[start:end]
            
            # QAT forward
            scale_w1 = np.mean(np.abs(W1)) + 1e-8
            scale_w2 = np.mean(np.abs(W2)) + 1e-8
            
            Q1 = np.clip(np.round(W1 / scale_w1), -1, 1)
            Q2 = np.clip(np.round(W2 / scale_w2), -1, 1)
            
            Weff1 = Q1 * scale_w1
            Weff2 = Q2 * scale_w2
            
            z1 = X_batch @ Weff1 + b1
            a1 = np.maximum(z1, 0)
            z2 = a1 @ Weff2 + b2
            
            # Softmax
            logits = z2 - np.max(z2, axis=1, keepdims=True)
            exp_logits = np.exp(logits)
            probs = exp_logits / np.sum(exp_logits, axis=1, keepdims=True)
            
            # Backward
            batch_size_actual = X_batch.shape[0]
            dz2 = probs.copy()
            dz2[np.arange(batch_size_actual), y_batch] -= 1
            dz2 /= batch_size_actual
            
            dWeff2 = a1.T @ dz2
            dW2_raw = dWeff2 * scale_w2
            db2 = np.sum(dz2, axis=0)
            
            da1 = dz2 @ Weff2.T
            dz1 = da1.copy()
            dz1[z1 <= 0] = 0
            
            dWeff1 = X_batch.T @ dz1
            dW1_raw = dWeff1 * scale_w1
            db1 = np.sum(dz1, axis=0)
            
            # Momentum update
            m_W1 = momentum * m_W1 - lr * dW1_raw
            m_b1 = momentum * m_b1 - lr * db1
            m_W2 = momentum * m_W2 - lr * dW2_raw
            m_b2 = momentum * m_b2 - lr * db2
            
            W1 += m_W1
            b1 += m_b1
            W2 += m_W2
            b2 += m_b2
        
        # Validace každých 5 epoch
        if (epoch + 1) % 5 == 0:
            scale_w1 = np.mean(np.abs(W1)) + 1e-8
            scale_w2 = np.mean(np.abs(W2)) + 1e-8
            Q1 = np.clip(np.round(W1 / scale_w1), -1, 1)
            Q2 = np.clip(np.round(W2 / scale_w2), -1, 1)
            Weff1 = Q1 * scale_w1
            Weff2 = Q2 * scale_w2
            
            z1_val = X_val_uint8.astype(np.float32) @ Weff1 + b1
            a1_val = np.maximum(z1_val, 0)
            z2_val = a1_val @ Weff2 + b2
            val_preds = np.argmax(z2_val, axis=1)
            val_acc = np.mean(val_preds == y_val)
            
            if val_acc > best_val_acc_this_config:
                best_val_acc_this_config = val_acc
                best_epoch_this_config = epoch + 1
                best_W1_this_config = W1.copy()
                best_W2_this_config = W2.copy()
                best_b1_this_config = b1.copy()
                best_b2_this_config = b2.copy()
                patience_counter = 0
            else:
                patience_counter += 1
            
            if (epoch + 1) % 50 == 0:
                print(f"  Epoch {epoch+1:3d}: val_acc={val_acc:.6f} (best={best_val_acc_this_config:.6f} @ ep {best_epoch_this_config})")
            
            # Early stopping
            if patience_counter >= patience:
                print(f"  Early stopping at epoch {epoch+1} (patience exhausted)")
                break
    
    print(f"  Best val_acc: {best_val_acc_this_config:.6f} @ epoch {best_epoch_this_config}\n")
    
    # Porovnání s globálně nejlepším
    if best_val_acc_this_config > best_overall['val_acc']:
        best_overall['val_acc'] = best_val_acc_this_config
        best_overall['W1'] = best_W1_this_config.copy()
        best_overall['W2'] = best_W2_this_config.copy()
        best_overall['b1'] = best_b1_this_config.copy()
        best_overall['b2'] = best_b2_this_config.copy()
        best_overall['epoch'] = best_epoch_this_config
        best_overall['config'] = config

# Nejlepší checkpoint
print(f"\n>>> Best overall: config seed={best_overall['config']['seed']}, lr={best_overall['config']['lr']}")
print(f"    val_acc={best_overall['val_acc']:.6f} @ epoch {best_overall['epoch']}\n")

W1 = best_overall['W1']
W2 = best_overall['W2']
b1 = best_overall['b1']
b2 = best_overall['b2']

# 4. Zvolení s1 (na train+validaci, NE testu)
scale_x = 1.0
scale_w1 = np.mean(np.abs(W1)) + 1e-8
scale_w2 = np.mean(np.abs(W2)) + 1e-8

Q1 = np.clip(np.round(W1 / scale_w1), -1, 1).astype(np.int8)
Q2 = np.clip(np.round(W2 / scale_w2), -1, 1).astype(np.int8)

# S1 vyber podle train+val (kombinované)
X_trainval = np.concatenate([X_train, X_val]).astype(np.uint8)
b1_q = np.round(b1 / (scale_w1 * scale_x)).astype(np.int32)

acc1_trainval = np.dot(X_trainval, Q1.astype(np.int64)) + b1_q.astype(np.int64)
max_pos_acc1 = np.max(acc1_trainval)
s1_base = max(0, int(np.floor(np.log2(max_pos_acc1 / 127.0))))

best_s1 = s1_base
best_quant_accuracy = 0.0

print("Testing s1 values (na train+val, ne test):")
for s1_cand in [max(0, s1_base - 1), s1_base, min(12, s1_base + 1)]:
    scale_a1 = scale_w1 * scale_x * (2 ** s1_cand)
    b2_q = np.round(b2 / (scale_w2 * scale_a1)).astype(np.int32)
    
    acc1_trainval = np.dot(X_trainval, Q1.astype(np.int64)) + b1_q.astype(np.int64)
    a1_trainval = np.clip(np.maximum(acc1_trainval, 0) >> s1_cand, 0, 127).astype(np.uint8)
    
    acc2_trainval = np.dot(a1_trainval, Q2.astype(np.int64)) + b2_q.astype(np.int64)
    preds = np.argmax(acc2_trainval, axis=1)
    y_trainval = np.concatenate([y_train, y_val])
    
    quant_acc = np.mean(preds == y_trainval)
    print(f"  s1={s1_cand}: accuracy={quant_acc:.6f}")
    
    if quant_acc > best_quant_accuracy:
        best_quant_accuracy = quant_acc
        best_s1 = s1_cand

print(f"\nChosen s1={best_s1}\n")

# 5. JEDINKRÁT měr na testu (bez cvičení na něm)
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
test_accuracy = np.mean(preds_test == y_test)

sparsity_w1 = np.mean(Q1 == 0)
sparsity_w2 = np.mean(Q2 == 0)

print(f"=== RESULTS (Early Stopping QAT) ===")
print(f"Validation accuracy: {best_val_acc_this_config:.6f} (at epoch {best_overall['epoch']})")
print(f"Test accuracy: {test_accuracy:.6f}")
print(f"Float baseline: {float_accuracy:.6f}")
print(f"s1: {best_s1}")
print(f"max |acc1|: {max_abs_acc1}, max |acc2|: {max_abs_acc2}")
print(f"Sparsity W1: {sparsity_w1:.2%}, W2: {sparsity_w2:.2%}")
print(f"Model info: seed={best_overall['config']['seed']}, lr={best_overall['config']['lr']}, epoch={best_overall['epoch']}\n")

# 6. Uložení parametrů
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
    'val_accuracy': float(best_val_acc_this_config),
    'test_accuracy': float(test_accuracy),
    'max_abs_acc1': int(max_abs_acc1),
    'max_abs_acc2': int(max_abs_acc2),
    'X_test_q': X_test_uint8,
    'y_test': y_test,
    'sparsity_w1': float(sparsity_w1),
    'sparsity_w2': float(sparsity_w2),
    'best_config': best_overall['config'],
    'best_epoch': int(best_overall['epoch']),
}

with open('train_params_ternary_qat2.npy', 'wb') as f:
    np.save(f, params, allow_pickle=True)

print("Parametry uloženy do train_params_ternary_qat2.npy")
