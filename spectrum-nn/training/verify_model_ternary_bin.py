#!/usr/bin/env python3
"""
Ověří integritu model_ternary.bin - stejné kontroly jako model.bin.
"""

import struct
import json
import numpy as np

with open('model_ternary.json', 'r') as f:
    metadata = json.load(f)

print("Metadata ze model_ternary.json:")
print(json.dumps(metadata, indent=2))

with open('model_ternary.bin', 'rb') as f:
    file_size = f.seek(0, 2)
    f.seek(0)
    
    print(f"\nmodel_ternary.bin size: {file_size} bytes")
    
    # Čti W1: 16×64 int8 ternární
    w1_data = f.read(16 * 64)
    assert len(w1_data) == 1024, f"W1 nesprávná velikost: {len(w1_data)}"
    # Interpretuj jako signed int8
    w1_array = np.frombuffer(w1_data, dtype=np.int8)
    w1_values = w1_array.tolist()
    w1_ternary = [v for v in w1_values if v not in [-1, 0, 1]]
    print(f"W1 (16x64 ternary int8): {len(w1_data)} bytes read")
    print(f"  Non-ternary values found: {len(w1_ternary)} (should be 0)")
    print(f"  W1 range: {min(w1_values)}..{max(w1_values)}")
    assert len(w1_ternary) == 0, "W1 není správně ternární"
    
    # Čti B1: 16 × 3 byty
    b1_data = f.read(16 * 3)
    assert len(b1_data) == 48, f"B1 nesprávná velikost: {len(b1_data)}"
    b1_values = []
    for i in range(16):
        b0, b1_b, b2 = b1_data[i*3:i*3+3]
        val = b0 | (b1_b << 8) | (b2 << 16)
        if val & 0x800000:
            val = val - 0x1000000
        b1_values.append(val)
    print(f"B1 (16x3 bytes): {len(b1_data)} bytes read")
    print(f"  B1 range: {min(b1_values)}..{max(b1_values)}")
    
    # Čti W2: 10×16 int8 ternární
    w2_data = f.read(10 * 16)
    assert len(w2_data) == 160, f"W2 nesprávná velikost: {len(w2_data)}"
    # Interpretuj jako signed int8
    w2_array = np.frombuffer(w2_data, dtype=np.int8)
    w2_values = w2_array.tolist()
    w2_ternary = [v for v in w2_values if v not in [-1, 0, 1]]
    print(f"W2 (10x16 ternary int8): {len(w2_data)} bytes read")
    print(f"  Non-ternary values found: {len(w2_ternary)} (should be 0)")
    print(f"  W2 range: {min(w2_values)}..{max(w2_values)}")
    assert len(w2_ternary) == 0, "W2 není správně ternární"
    
    # Čti B2: 10 × 3 byty
    b2_data = f.read(10 * 3)
    assert len(b2_data) == 30, f"B2 nesprávná velikost: {len(b2_data)}"
    b2_values = []
    for i in range(10):
        b0, b1_b, b2 = b2_data[i*3:i*3+3]
        val = b0 | (b1_b << 8) | (b2 << 16)
        if val & 0x800000:
            val = val - 0x1000000
        b2_values.append(val)
    print(f"B2 (10x3 bytes): {len(b2_data)} bytes read")
    print(f"  B2 range: {min(b2_values)}..{max(b2_values)}")
    
    # Čti TEST
    N = metadata['N_test']
    test_data = f.read(N * 65)
    expected_size = N * 65
    assert len(test_data) == expected_size, f"TEST nesprávná velikost: {len(test_data)} vs {expected_size}"
    print(f"TEST ({N}x65 bytes): {len(test_data)} bytes read")
    
    # Dekóduj prvních 3
    print(f"\n  First 3 test samples:")
    for i in range(min(3, N)):
        pixels = test_data[i*65:i*65+64]
        label = test_data[i*65+64]
        pixel_sum = sum(pixels)
        print(f"    [{i}] label={label}, pixel_sum={pixel_sum}")
    
    # Počet zbývajících bytů
    remaining = len(f.read())
    assert remaining == 0, f"Soubor má neočekávaný konec, zbývá {remaining} bytů"

print("\n[PASS] model_ternary.bin je správně formátován a ternární")
