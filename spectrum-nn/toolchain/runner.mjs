import { Z80Machine } from '@specy/z80';

/**
 * Spustí Z80 kód v emulátoru.
 * 
 * @param {Object} opts
 * @param {Buffer} opts.bin - Strojový kód (Z80 binárka)
 * @param {number} opts.loadAddr - Adresa, kam se kód nahraje (default 0x8000)
 * @param {number} opts.startAddr - PC na startu (default 0x8000)
 * @param {number} opts.sp - Stack pointer (default 0xFF00)
 * @param {number} opts.maxTStates - Max počet T-stavů (default 200_000_000)
 * @param {number} opts.stopAddr - Pokud nastaven, zastavit se zde; NULL = žádný stop na adrese
 * @param {Array} opts.readRanges - [{name, addr, len}] - které rozsahy paměti vrátit
 * @param {Array} opts.traceAddrs - [addr, ...] - adresy k tracování; vrací se v poli `trace`
 * @returns {Promise<Object>} { tStates, pc, halted, mem: Buffer(64K), reads: {...}, trace: [...] }
 */
export async function runCode({
  bin,
  loadAddr = 0x8000,
  startAddr = 0x8000,
  sp = 0xFF00,
  maxTStates = 200_000_000,
  stopAddr = null,
  readRanges = [],
  traceAddrs = []
}) {
  const machine = new Z80Machine();
  
  // Nahraj bin na loadAddr
  for (let i = 0; i < bin.length; i++) {
    machine.memory[loadAddr + i] = bin[i];
  }
  
  // Nastav CPU stav
  machine.z80.regs.pc = startAddr;
  machine.z80.regs.sp = sp;
  
  // Spustit emulaci
  let tStates = 0;
  let halted = false;
  const trace = [];
  const traceSet = new Set(traceAddrs);
  
  for (let iter = 0; iter < maxTStates; iter++) {
    // Pokud PC dosáhel stopAddr, zastav
    if (stopAddr !== null && machine.z80.regs.pc === stopAddr) {
      break;
    }
    
    // Zaznamenej trace PŘED vykonáním instrukce
    if (traceSet.has(machine.z80.regs.pc)) {
      trace.push({
        addr: machine.z80.regs.pc,
        tStates
      });
    }
    
    // Přečti opcode a detekuj HALT (0x76)
    const opcode = machine.memory[machine.z80.regs.pc];
    if (opcode === 0x76) {
      halted = true;
      tStates += 4; // HALT je 4 T-stavy
      break;
    }
    
    // Spusť instrukci
    const before = machine.tStateCount;
    machine.step();
    const after = machine.tStateCount;
    
    tStates += (after - before);
    
    if (tStates > maxTStates) {
      break;
    }
  }
  
  // Preparuj reads
  const reads = {};
  for (const { name, addr, len } of readRanges) {
    reads[name] = Buffer.from(machine.memory.slice(addr, addr + len));
  }
  
  // Vrať kopii RAM
  const mem = Buffer.from(machine.memory);
  
  return {
    tStates,
    pc: machine.z80.regs.pc,
    halted,
    mem,
    reads,
    trace
  };
}

/**
 * Pomocná funkce: spustit subroutinu a změřit T-stavy.
 * Zastaví se buď na HALT, nebo když PC dosáhne stopAddr.
 * 
 * @param {Object} opts - Stejné jako runCode, plus:
 * @param {number} opts.setupAddr - Adresa, kudy se začína měřit (optional; default = startAddr)
 * @returns {Promise<Object>} { tStates, pc, halted, mem, reads }
 */
export async function measureSubroutine({
  bin,
  loadAddr = 0x8000,
  startAddr = 0x8000,
  setupAddr = null,
  sp = 0xFF00,
  maxTStates = 200_000_000,
  stopAddr = null,
  readRanges = [],
  traceAddrs = []
}) {
  return runCode({
    bin,
    loadAddr,
    startAddr,
    sp,
    maxTStates,
    stopAddr,
    readRanges,
    traceAddrs
  });
}
