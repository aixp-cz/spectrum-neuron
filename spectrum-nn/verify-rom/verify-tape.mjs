// End-to-end test: originální ROM 48K nahraje nn.tap z virtuální kazety a spustí ho.
import fs from 'fs';
import { ZXSpectrum } from './node_modules/zx-generation/dist/zxgeneration.esm.js';

class FakeCanvas {
  constructor() { this.width = 512; this.height = 384; this.style = {}; this.listeners = {}; }
  getContext() { return new FakeContext(); }
  addEventListener(e, h) { (this.listeners[e] ??= []).push(h); }
  removeEventListener(e, h) { if (this.listeners[e]) this.listeners[e] = this.listeners[e].filter(x => x !== h); }
}
class FakeContext {
  fillRect() {} strokeRect() {} drawImage() {} clearRect() {} fillText() {} putImageData() {}
  createImageData(w, h) { return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }; }
  getImageData(x, y, w, h) { return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }; }
  set fillStyle(v) {} set strokeStyle(v) {} set lineWidth(v) {} set font(v) {}
}
globalThis.HTMLCanvasElement = FakeCanvas;
globalThis.HTMLElement = Object;
globalThis.EventTarget = class { addEventListener() {} removeEventListener() {} dispatchEvent() {} };
globalThis.document = {
  createElement: tag => (tag === 'canvas' ? new FakeCanvas() : {}),
  addEventListener() {}, removeEventListener() {}, hidden: false,
};

const spectrum = new ZXSpectrum(new FakeCanvas(), {
  sound: false, autoStart: false, handleKeyboard: false, touchKeyboard: false,
});
spectrum.loadROM(new Uint8Array(fs.readFileSync('./node_modules/zx-generation/rom/48k.rom')));
spectrum.reset();

function frames(n) { for (let i = 0; i < n; i++) spectrum.runFrame(); }
function key(k, downFrames = 6, upFrames = 6) {
  spectrum.keyDown(k); frames(downFrames);
  spectrum.keyUp(k); frames(upFrames);
}
function quote() {
  // SYMBOL SHIFT + P, s malym casovym odstupem
  spectrum.ula.setKey(7, 1, true); frames(2);
  spectrum.ula.setKey(5, 0, true); frames(4);
  spectrum.ula.setKey(5, 0, false); frames(2);
  spectrum.ula.setKey(7, 1, false); frames(4);
}

function screenText() {
  const glyph = addr => Array.from({ length: 8 }, (_, i) => spectrum.memory.read(addr + i)).join(',');
  const map = new Map();
  for (let c = 0x20; c < 0x80; c++) map.set(glyph(0x3D00 + (c - 0x20) * 8), String.fromCharCode(c));
  const lines = [];
  for (let row = 0; row < 24; row++) {
    let line = '';
    for (let col = 0; col < 32; col++) {
      const y = row * 8;
      const addr = 0x4000 + ((y & 0xC0) << 5) + ((y & 0x38) << 2) + col;
      const g = [];
      for (let sy = 0; sy < 8; sy++) g.push(spectrum.memory.read(addr + sy * 0x100));
      line += map.get(g.join(',')) ?? '?';
    }
    lines.push(line.trimEnd());
  }
  return lines;
}

frames(120); // ROM init do BASIC editoru
console.log('--- obrazovka po startu ---'); console.log(screenText().filter(Boolean).join('\n'));
const tapPath = process.argv[2] || '../z80/nn.tap';
const binPath = process.argv[3] || '../z80/nn.bin';
const tap = new Uint8Array(fs.readFileSync(tapPath));
spectrum.loadTape(tap, tapPath.split('/').pop());
key('J');      // LOAD (K-mode keyword)
quote();       // ""
quote();
console.log('--- obrazovka po zadani prikazu ---'); console.log(screenText().filter(Boolean).join('\n'));
frames(10);
key('Enter');  // spustí LOAD ""
spectrum.playTape();

const t0 = Date.now();
let f = 0;
const maxFrames = 40000;
while (f < maxFrames) {
  spectrum.runFrame();
  f++;
  if (f % 20 === 0 && spectrum.memory.read(0xF000) === 0x4E && spectrum.memory.read(0xF001) === 0x4E) break;
}
const marker = String.fromCharCode(spectrum.memory.read(0xF000), spectrum.memory.read(0xF001));
const correct = spectrum.memory.read(0xF002);
const processed = spectrum.memory.read(0xF003);
console.log('--- obrazovka po kazete ---'); console.log(screenText().filter(Boolean).join('\n'));
const codeBytes = Array.from({ length: 16 }, (_, i) => spectrum.memory.read(0x8000 + i).toString(16).padStart(2, '0')).join(' ');
const expectedBytes = Array.from(fs.readFileSync(binPath).subarray(0, 16)).map(b => b.toString(16).padStart(2, '0')).join(' ');
console.log('code @8000:', codeBytes);
console.log('expected :', expectedBytes);
const prog = Array.from({ length: 32 }, (_, i) => spectrum.memory.read(0x5CCB + i).toString(16).padStart(2, '0')).join(' ');
console.log('BASIC @5CCB:', prog);
console.log({ marker, correct, processed, frames: f, elapsedMs: Date.now() - t0 });
console.log(marker === 'NN' && processed === 180 ? 'TAPE LOAD OK (ROM -> BASIC loader -> CODE -> NN)' : 'TAPE LOAD FAIL');
if (!(marker === 'NN' && processed === 180)) process.exit(1);