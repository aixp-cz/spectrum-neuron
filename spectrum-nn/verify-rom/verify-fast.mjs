// Nezávislé ověření nn.bin v plném ZX Spectru 48K (zx-generation, originální ROM).
// Headless: fake canvas, ruční krokování runFrame(), žádné RAF.
import fs from 'fs';
import { ZXSpectrum } from './node_modules/zx-generation/dist/zxgeneration.esm.js';
import { PNG } from 'pngjs';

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

const mode = process.argv[2] || 'int8';
const cfg = {
  int8: { bin: '../z80/fast-int8.bin', ref: '../training/reference.json' },
  ternary: { bin: '../z80/fast-ternary.bin', ref: '../training/reference_ternary_qat2.json' },
  twobit: { bin: '../z80/fast-twobit.bin', ref: '../training/reference_2bit_bin.json' },
}[mode];
if (!cfg) { console.error('Neznámý režim'); process.exit(1); }
const bin = fs.readFileSync(cfg.bin);
for (let i = 0; i < bin.length; i++) spectrum.memory.write(0x8000 + i, bin[i]);
spectrum.cpu.reset();
spectrum.cpu.registers.setPC(0x8000);
spectrum.cpu.registers.set16('SP', 0xFF00);
spectrum.cpu.iff1 = false;
spectrum.cpu.iff2 = false;

const t0 = Date.now();
let frames = 0;
const maxFrames = 20000;
while (frames < maxFrames) {
  spectrum.runFrame();
  frames++;
  if (frames % 10 === 0 && spectrum.memory.read(0xF000) === 0x4E && spectrum.memory.read(0xF001) === 0x4E) break;
}
const elapsedMs = Date.now() - t0;
const marker = String.fromCharCode(spectrum.memory.read(0xF000), spectrum.memory.read(0xF001));
const correct = spectrum.memory.read(0xF002);
const processed = spectrum.memory.read(0xF003);
const predictions = Array.from({ length: 180 }, (_, i) => spectrum.memory.read(0xF010 + i));
const ref = JSON.parse(fs.readFileSync(cfg.ref, 'utf8'));
let match = 0;
for (let i = 0; i < 180; i++) if (predictions[i] === ref.predictions[i]) match++;

// Render obrazovky do PNG (Spectrum paleta).
const normal = [0, 0, 215], bright = [0, 0, 255];
const rgb = (c, brightOn) => {
  const v = brightOn ? 255 : 215;
  return [(c & 2) ? v : 0, (c & 4) ? v : 0, (c & 1) ? v : 0];
};
const png = new PNG({ width: 256, height: 192 });
const scr = Buffer.alloc(6912);
for (let i = 0; i < 6144; i++) scr[i] = spectrum.memory.read(0x4000 + i);
for (let i = 0; i < 768; i++) scr[6144 + i] = spectrum.memory.read(0x5800 + i);
fs.writeFileSync(`screen-fast-${mode}.scr`, scr);
for (let y = 0; y < 192; y++) {
  for (let x = 0; x < 256; x++) {
    const addr = 0x4000 + ((y & 0xC0) << 5) + ((y & 0x07) << 8) + ((y & 0x38) << 2) + (x >> 3);
    const bits = spectrum.memory.read(addr);
    const attr = spectrum.memory.read(0x5800 + ((y >> 3) << 5) + (x >> 3));
    const ink = attr & 7, paper = (attr >> 3) & 7, brightOn = (attr & 0x40) !== 0;
    const on = (bits & (0x80 >> (x & 7))) !== 0;
    const [r, g, b] = rgb(on ? ink : paper, brightOn);
    const idx = (y * 256 + x) * 4;
    png.data[idx] = r; png.data[idx + 1] = g; png.data[idx + 2] = b; png.data[idx + 3] = 255;
  }
}
fs.writeFileSync(`screen-fast-${mode}.png`, PNG.sync.write(png));

const out = {
  marker, frames, elapsedMs, correct, processed,
  accuracy: correct / 180,
  referenceMatch: `${match}/180`,
  predictionsFirst20: predictions.slice(0, 20),
  labelsFirst20: ref.labels.slice(0, 20),
};
fs.writeFileSync(`verify-fast-${mode}-results.json`, JSON.stringify(out, null, 2));
console.log(mode, out);
console.log(marker === 'NN' && processed === 180 && match === 180 ? 'INDEPENDENT VERIFY OK' : 'INDEPENDENT VERIFY FAIL');