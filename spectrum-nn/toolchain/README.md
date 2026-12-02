# Z80 Headless Toolchain (Node.js)

## Instalace

```bash
npm install
```

**Nainstalované balíčky:**
- `@specy/z80` — Z80 emulátor + assembler (klíčové: `Z80Machine` pro spuštění, `assemble()` pro překlad)

## API

### `runCode(opts)` → Promise<Result>

Spustí Z80 strojový kód v emulátoru.

**Parametry (`opts`):**

| Param | Type | Default | Popis |
|-------|------|---------|-------|
| `bin` | Buffer | - | Strojový kód (Z80 binárka) |
| `loadAddr` | number | 0x8000 | Kam se kód nahraje do paměti |
| `startAddr` | number | 0x8000 | Počáteční PC (program counter) |
| `sp` | number | 0xFF00 | Stack pointer |
| `maxTStates` | number | 200_000_000 | Max T-stavy před přerušením |
| `stopAddr` | number \| null | null | Pokud nastaven: zastavit se v adrese (není HALT) |
| `readRanges` | Array | [] | Jaké paměťové rozsahy vrátit: `[{name, addr, len}, ...]` |
| `traceAddrs` | Array | [] | Adresy k tracování: `[addr, ...]`; zaznamenávají se před vykonáním instrukce |

**Návrat (`Result`):**

```javascript
{
  tStates: number,        // Počet T-stavů, které prošly
  pc: number,             // Aktuální PC
  halted: boolean,        // Zda CPU narazil na HALT (0x76)
  mem: Buffer,            // Celá 64KB paměť
  reads: {                // Požadované rozsahy paměti (Buffer objekty)
    [name]: Buffer,
    // ...
  },
  trace: Array            // Tracované adresy: [{addr, tStates}, ...]
}
```

**Příklad:**

```javascript
import { assemble } from '@specy/z80';
import { runCode } from './runner.mjs';

// Assembler: LD A, 0x42; LD (0x4000), A; HALT
const asm = `
  LD A, 0x42
  LD (0x4000), A
  HALT
`;
const result = assemble(asm);
const binary = Buffer.concat(
  result.sourceFile.assembledLines
    .filter(l => l.rolledUpBinary?.length)
    .map(l => Buffer.from(l.rolledUpBinary))
);

const output = await runCode({
  bin: binary,
  loadAddr: 0x0000,
  startAddr: 0x0000,
  sp: 0xFFFF,
  readRanges: [
    { name: 'data', addr: 0x4000, len: 4 }
  ]
});

console.log('Halted:', output.halted);
console.log('Data @ 0x4000:', output.reads.data.toString('hex'));
```

**Příklad s tracováním:**

```javascript
// Trace adresu smyčky
const output = await runCode({
  bin: binary,
  loadAddr: 0x0000,
  startAddr: 0x0000,
  traceAddrs: [0x0008]  // Začátek loop1
});

console.log('Hits on loop1:', output.trace.length);
output.trace.forEach((entry, i) => {
  if (i < 3) console.log(`  Hit ${i}: PC=0x${entry.addr.toString(16)}, T-states=${entry.tStates}`);
});
// Output:
//   Hit 0: PC=0x8, T-states=12
//   Hit 1: PC=0x8, T-states=25
//   Hit 2: PC=0x8, T-states=38
//   ...
```

### `measureSubroutine(opts)` → Promise<Result>

Alias pro `runCode()` — měření doby provádění subroutiny.
Stejné parametry i návrat jako `runCode()`.

## Assembler: `@specy/z80`

```javascript
import { assemble } from '@specy/z80';

const asmCode = `
  LD A, 0x42
  HALT
`;

const result = assemble(asmCode);
// result.sourceFile.assembledLines → [{binary, ...}, ...]
// Extrahuj binary z каждого řádku s .rolledUpBinary
```

## Podporované instrukce

Testováno a funguje:
- **Přenosy:** `LD`, `EX DE,HL`
- **Aritmetika:** `ADD A,r`, `ADD HL,rr`, `ADC`, `SUB`, `SBC`, `INC`, `DEC`
- **Logika:** `AND`, `OR`, `XOR`, `CP`
- **Bitové:** `SRL`, `SLA`, `RL`, `RR`, `RLCA`, `RRCA`, `BIT`
- **Skoky:** `JP addr`, `JR offset`, `DJNZ offset`, `CALL addr`, `RET`
- **Stack:** `PUSH rr`, `POP rr`
- **Řetězce:** `LDIR`, `LDDR` (pravděpodobně, ale netestováno)
- **Stop:** `HALT` (0x76) — zastaví emulátor

## Měření T-stavů

Přesné počítání T-stavů je klíčové pro měření inference. Emulator `@specy/z80`:
- Sleduje `machine.tStateCount` (kumulativní počet od startu)
- Rozdíl mezi startem a koncem kroku = T-stavy pro daný krok
- **Úskalí:** HALT (0x76) vrátíme jako 4 T-stavy (podle Z80 spec), ale emulator jej normálně nezpracuje; detekujeme ručně

## Příklad: Měření subroutiny

```javascript
// Kod: funkce od 0x0000 do 0x001F
const result = await runCode({
  bin: mySubroutine,
  loadAddr: 0x0000,
  startAddr: 0x0000,
  stopAddr: 0x001F,  // Zastavit se před instrukcí na 0x001F (RET)
  maxTStates: 1_000_000
});

console.log('Inference čas: ' + result.tStates + ' T-stavů');
// Běžný Z80 @ 3.5 MHz: T-stavy / 3_500_000 = sekundy
```

## Test

```bash
npm test
```

Spustí `test-runner.mjs`: vytvoří Z80 program (vyplnění paměti), zkontroluje výsledek.

## Úskalí a Omezení

1. **ROM:** Žádný ROM; všechny instrukce musí být v RAM.
2. **I/O:** Port read/write nejsou implementovány (není potřeba pro uzavřený kód).
3. **Interrupty:** Nejsou testovány; pokud budeš potřebovat IRQ/NMI, bude třeba rozšíření.
4. **T-stavy:** 
   - HALT se počítá ručně (4 T-stavy)
   - Ostatní instrukce: emulator počítá korektně
   - Přesnost: ±0 (emulator je věrný Z80)
5. **Přesnost emulátoru:** @specy/z80 je velmi věrný — zahrnuje i undocumented instrukce a MEMPTR efekty.

## Příští kroky

- Generátor Z80 kódu (z neuronkových váh)
- Profiling jednotlivých instrukcí (kolik T-stavů každá trvá)
- Benchmarking inference na různých architekturách

---

**Autor:** Spectrum NN Toolchain  
**Node verze:** 24+  
**Platforma:** Windows, Linux, macOS
