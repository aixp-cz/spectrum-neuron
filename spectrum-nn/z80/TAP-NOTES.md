# TAP loader — ověřeno proti bas2tap 2.6

`tap.mjs` vytváří TAP s BASIC loaderem:

```
10 LOAD ""CODE: RANDOMIZE USR 32768
```

Bajty řádku (text): `EF 22 22 AF 3A F9 C0 33 32 37 36 38 0E 00 00 00 80 00 0D`
- `C0` = token USR (0xF6 je PLOT)
- `33 32 37 36 38` = ASCII "32768"
- `0E` = marker čísla v BASICu
- `00 00 00 80 00` = 32768 v 5bajtovém celočíselném formátu (00, znaménko, lo, hi, 00)

Program data block je **bajtově shodný** s výstupem referenčního bas2tap 2.6 (npm balíček `bas2tap`, Emscripten build), ověřeno porovnáním:

```
ff000a1300ef2222af3af9c033323736380e00000080000d1e
```

Liší se pouze hlavička: náš PROGRAM header má autostart linku 10 (`param1 = 10`), bas2tap v npm wrapperu dává 0. `param2` = délka programu = 23 v obou případech. Následuje CODE header (type 3, start 0x8000, param2 0x8000) a CODE data blok.

Self-test: `node tap.mjs` → `TAP SELF-TEST OK`.