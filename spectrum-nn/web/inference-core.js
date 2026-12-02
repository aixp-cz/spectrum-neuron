/* Celočíselná inference pro ukázku v prohlížeči.
 * Stejná matematika jako na Z80: 24bitové akumulátory, ReLU + posun, argmax.
 * Používá se v docs/index.html a v testu test-core.mjs.
 */
(function (global) {
  'use strict';

  function parseModel(bytes, meta) {
    const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    const o = meta.offsets;
    const i8 = v => (v > 127 ? v - 256 : v);
    const i24 = off => {
      let v = b[off] | (b[off + 1] << 8) | (b[off + 2] << 16);
      if (v & 0x800000) v -= 0x1000000;
      return v;
    };
    const W1 = [], B1 = [], W2 = [], B2 = [];
    for (let j = 0; j < 16; j++) {
      const row = [];
      for (let i = 0; i < 64; i++) row.push(i8(b[o.W1 + j * 64 + i]));
      W1.push(row);
      B1.push(i24(o.B1 + j * 3));
    }
    for (let k = 0; k < 10; k++) {
      const row = [];
      for (let j = 0; j < 16; j++) row.push(i8(b[o.W2 + k * 16 + j]));
      W2.push(row);
      B2.push(i24(o.B2 + k * 3));
    }
    const images = [];
    for (let n = 0; n < meta.N_test; n++) {
      const off = o.TEST + n * 65;
      images.push({ x: Array.from(b.slice(off, off + 64)), label: b[off + 64] });
    }
    return { W1, B1, W2, B2, s1: meta.s1, images };
  }

  function predict(model, x) {
    const hidden = new Array(16);
    for (let j = 0; j < 16; j++) {
      let acc = model.B1[j];
      const row = model.W1[j];
      for (let i = 0; i < 64; i++) acc += row[i] * x[i];
      hidden[j] = Math.min(127, Math.max(0, acc) >> model.s1);
    }
    let best = -Infinity, pred = 0;
    const scores = new Array(10);
    for (let k = 0; k < 10; k++) {
      let acc = model.B2[k];
      const row = model.W2[k];
      for (let j = 0; j < 16; j++) acc += row[j] * hidden[j];
      scores[k] = acc;
      if (acc > best) { best = acc; pred = k; }
    }
    return { pred, scores, hidden };
  }

  function evaluate(model) {
    let correct = 0;
    const preds = new Array(model.images.length);
    for (let n = 0; n < model.images.length; n++) {
      const p = predict(model, model.images[n].x).pred;
      preds[n] = p;
      if (p === model.images[n].label) correct++;
    }
    return { correct, total: model.images.length, preds };
  }

  global.NNCore = { parseModel, predict, evaluate };
})(typeof globalThis !== 'undefined' ? globalThis : this);