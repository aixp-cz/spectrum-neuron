#!/usr/bin/env python3
"""Zlatá reference přímo z exportovaného model_2bit.bin (ne z trénovacích parametrů)."""
import json
import numpy as np

meta = json.load(open('model_2bit.json'))
buf = open('model_2bit.bin', 'rb').read()
o = meta['offsets']
s1 = meta['s1']
i8 = lambda v: v - 256 if v > 127 else v
i24 = lambda off: (lambda v: v - 0x1000000 if v & 0x800000 else v)(buf[off] | (buf[off+1] << 8) | (buf[off+2] << 16))
W1 = np.array([[i8(buf[o['W1'] + j*64 + i]) for i in range(64)] for j in range(16)], dtype=np.int64)
B1 = np.array([i24(o['B1'] + j*3) for j in range(16)], dtype=np.int64)
W2 = np.array([[i8(buf[o['W2'] + k*16 + j]) for j in range(16)] for k in range(10)], dtype=np.int64)
B2 = np.array([i24(o['B2'] + k*3) for k in range(10)], dtype=np.int64)
N = meta['N_test']
X, y = [], []
for n in range(N):
    off = o['TEST'] + n*65
    X.append(list(buf[off:off+64]))
    y.append(buf[off+64])
X = np.array(X, dtype=np.int64)
y = np.array(y)
acc1 = X @ W1.T + B1
a1 = np.clip(np.maximum(acc1, 0) >> s1, 0, 127)
acc2 = a1 @ W2.T + B2
pred = np.argmax(acc2, axis=1)
acc = float(np.mean(pred == y))
out = {
    'predictions': pred.tolist(), 'labels': y.tolist(), 'accuracy': acc,
    's1': s1, 'max_abs_acc1': int(np.max(np.abs(acc1))), 'max_abs_acc2': int(np.max(np.abs(acc2))),
    'pocet_test_obrazku': int(N), 'source': 'model_2bit.bin',
}
json.dump(out, open('reference_2bit_bin.json', 'w'), indent=2)
print('accuracy z model_2bit.bin:', acc, 's1:', s1)
print('first 20:', pred[:20].tolist())
print('labels  :', y[:20].tolist())