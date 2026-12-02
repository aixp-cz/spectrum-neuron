import { assemble } from '@specy/z80';
import { runCode } from './runner.mjs';

const asmCode = `
  ; Vyplň 0x4000-0x40FF = 0xAA
  LD HL, 0x4000
  LD A, 0xAA
  LD B, 0x00     ; B = 0 => 256 iterací (256 bajtů)
loop1:
  LD (HL), A
  INC HL
  DJNZ loop1
  
  ; Vyplň 0x4100-0x41FF = 0x55
  LD HL, 0x4100
  LD A, 0x55
  LD B, 0x00     ; B = 0 => 256 iterací
loop2:
  LD (HL), A
  INC HL
  DJNZ loop2
  
  HALT
`;

console.log('--- Assembling test program...');
const result = assemble(asmCode);

if (result.diagnostics && result.diagnostics.length > 0) {
  console.error('Assembly errors:', result.diagnostics);
  process.exit(1);
}

// Extrahuj binárku z assembledLines
let binary = Buffer.alloc(0);
for (const line of result.sourceFile.assembledLines) {
  if (line.rolledUpBinary && line.rolledUpBinary.length > 0) {
    const lineBuffer = Buffer.from(line.rolledUpBinary);
    binary = Buffer.concat([binary, lineBuffer]);
  }
}

console.log('Binary length:', binary.length);
console.log('Binary (hex):', binary.toString('hex'));

console.log('\n--- Running Z80 code...');

// Najdi adresu loop1 - byl to v pořádí?
// loop1 je na bytě 6 (LD HL + LD A + LD B = 2+2+2 = 6)
const output = await runCode({
  bin: binary,
  loadAddr: 0x0000,
  startAddr: 0x0000,
  sp: 0xFFFF,
  maxTStates: 1_000_000,
  stopAddr: null,
  readRanges: [
    { name: 'area1', addr: 0x4000, len: 0x100 },
    { name: 'area2', addr: 0x4100, len: 0x100 }
  ],
  traceAddrs: [0x0007]  // loop1 adresa (LD (HL), A)
});

console.log('Execution result:');
console.log('  Halted:', output.halted);
console.log('  PC:', '0x' + output.pc.toString(16).padStart(4, '0'));
console.log('  T-States:', output.tStates);

// Kontrola výsledku
const area1 = output.reads.area1;
const area2 = output.reads.area2;

console.log('\n--- Verifying memory contents...');

let area1Ok = true;
for (let i = 0; i < 0x100; i++) {
  if (area1[i] !== 0xAA) {
    console.error(`area1[0x${i.toString(16)}] = 0x${area1[i].toString(16)}, expected 0xAA`);
    area1Ok = false;
    break;
  }
}
console.log('Area1 (0x4000-0x40FF = 0xAA):', area1Ok ? 'OK' : 'FAIL');

let area2Ok = true;
for (let i = 0; i < 0x100; i++) {
  if (area2[i] !== 0x55) {
    console.error(`area2[0x${i.toString(16)}] = 0x${area2[i].toString(16)}, expected 0x55`);
    area2Ok = false;
    break;
  }
}
console.log('Area2 (0x4100-0x41FF = 0x55):', area2Ok ? 'OK' : 'FAIL');

// Test tracování
console.log('\n--- Verifying trace...');
const traceOk = output.trace.length >= 256;
console.log('Trace hits on loop1 (0x0006):', output.trace.length, traceOk ? 'OK' : 'FAIL');

if (output.trace.length >= 3) {
  // Ověř, že tStates rostou
  let traceTStatesOk = true;
  for (let i = 1; i < output.trace.length; i++) {
    if (output.trace[i].tStates <= output.trace[i - 1].tStates) {
      traceTStatesOk = false;
      break;
    }
  }
  console.log('T-States increasing:', traceTStatesOk ? 'OK' : 'FAIL');
  
  if (traceTStatesOk) {
    console.log('  First 3 hits:');
    for (let i = 0; i < 3; i++) {
      console.log(`    Hit ${i}: addr=0x${output.trace[i].addr.toString(16).padStart(4, '0')}, tStates=${output.trace[i].tStates}`);
    }
  }
} else {
  console.log('T-States increasing: N/A (< 3 hits)');
}

if (output.halted && area1Ok && area2Ok && traceOk) {
  console.log('\n✓ ALL TESTS PASSED');
  process.exit(0);
} else {
  console.log('\n✗ TESTS FAILED');
  process.exit(1);
}
