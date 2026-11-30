// Sintetiza la banda sonora del tráiler (80 s, 48 kHz, estéreo) sincronizada con
// las escenas de milo-trailer.html. Sin dependencias: escribe un WAV de 16 bits.
//   node trailer/audio.cjs [salida.wav]
const fs = require('fs');
const path = require('path');

const OUT = process.argv[2] || path.join(__dirname, 'build', 'milo-trailer.wav');
const SR = 48000, DUR = 80, N = SR * DUR;
const L = new Float32Array(N), R = new Float32Array(N);
const SL = new Float32Array(N), SRv = new Float32Array(N); // envío a reverb
const TAU = Math.PI * 2;
const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);
let seed = 12345;
const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296) * 2 - 1;
const smooth = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };

function put(i, l, r, send = 0) {
  if (i < 0 || i >= N) return;
  L[i] += l; R[i] += r;
  if (send) { SL[i] += l * send; SRv[i] += r * send; }
}

// ---- colchón armónico: Am · F · Dm · F · C · G · C ----
const CHORDS = [
  [0, 11.3, [45, 52, 57, 60, 64], 0.55],
  [11, 18.3, [45, 52, 57, 60, 64, 69], 0.85],
  [18, 29.3, [41, 48, 53, 57, 60], 0.8],
  [29, 41.3, [38, 45, 50, 53, 57], 0.85],
  [41, 51.3, [41, 48, 53, 57, 60, 65], 0.8],
  [51, 60.3, [36, 43, 48, 52, 55, 60], 0.85],
  [60, 71.3, [43, 50, 55, 59, 62, 67], 0.9],
  [71, 80, [36, 43, 48, 52, 55, 60, 64, 72], 1.0],
];
for (const [a, b, notes, gain] of CHORDS) {
  const i0 = Math.floor(a * SR), i1 = Math.min(N, Math.floor(b * SR));
  const g = (0.05 * gain) / Math.sqrt(notes.length);
  for (const n of notes) {
    const f = midi(n), dl = f * Math.pow(2, -5 / 1200), dr = f * Math.pow(2, 5 / 1200);
    const ph = (rand() + 1) * Math.PI;
    for (let i = i0; i < i1; i++) {
      const t = i / SR, lt = t - a;
      let env = smooth(lt / 1.6) * smooth((b - t) / 1.4);
      if (a === 0) env *= smooth((t - 0.5) / 6);
      env *= 0.85 + 0.15 * Math.sin(TAU * 0.13 * t + n);
      const l = Math.sin(TAU * dl * t + ph) + 0.28 * Math.sin(TAU * 2 * dl * t) + 0.08 * Math.sin(TAU * 3 * dl * t);
      const r = Math.sin(TAU * dr * t + ph) + 0.28 * Math.sin(TAU * 2 * dr * t) + 0.08 * Math.sin(TAU * 3 * dr * t);
      put(i, l * g * env, r * g * env, 0.25);
    }
  }
}

// ---- golpe grave ("braam") ----
function hit(t0, strength, f = 55, dur = 5) {
  const i0 = Math.floor(t0 * SR);
  let nl = 0, nr = 0;
  for (let j = 0; j < dur * SR; j++) {
    const dt = j / SR;
    const env = strength * (1 - Math.exp(-dt * 70)) * Math.exp(-dt * 0.95);
    let s = 0;
    for (let k = 1; k <= 10; k++) s += (Math.sin(TAU * f * k * dt * (1 + 0.0012 * (k - 1))) / k) * Math.exp(-dt * k * 0.55);
    const sub = Math.sin(TAU * f * 0.5 * dt) * Math.exp(-dt * 0.7) * 0.9;
    const v = (s * 0.42 + sub) * env;
    // impacto de ruido
    let n = 0;
    if (dt < 0.8) {
      nl += 0.12 * (rand() - nl); nr += 0.12 * (rand() - nr);
      n = Math.exp(-dt * 9) * strength * 0.9;
    }
    put(i0 + j, v + nl * n, v * 0.97 + nr * n, 0.4);
  }
}

// ---- subida de tensión ----
function riser(t0, t1, amp = 0.35) {
  const i0 = Math.floor(t0 * SR), i1 = Math.floor(t1 * SR);
  let yl = 0, yr = 0, ph = 0;
  for (let i = i0; i < i1; i++) {
    const k = (i - i0) / (i1 - i0);
    const a = 0.01 + 0.35 * k * k;
    yl += a * (rand() - yl); yr += a * (rand() - yr);
    const f = 140 * Math.pow(12, k);
    ph += TAU * f / SR;
    const e = k * k * amp;
    const tone = Math.sin(ph) * 0.18 + Math.sin(ph * 1.5) * 0.08;
    put(i, (yl * 1.4 + tone) * e, (yr * 1.4 + tone) * e, 0.5);
  }
}

function tick(t0, f = 1800, amp = 0.03, pan = 0) {
  const i0 = Math.floor(t0 * SR);
  for (let j = 0; j < 0.05 * SR; j++) {
    const dt = j / SR, v = Math.sin(TAU * f * dt) * Math.exp(-dt * 160) * amp;
    put(i0 + j, v * (1 - pan), v * (1 + pan), 0.3);
  }
}

function key(t0) { // tecla
  const i0 = Math.floor(t0 * SR);
  let lp = 0;
  for (let j = 0; j < 0.025 * SR; j++) {
    const dt = j / SR, x = rand();
    lp += 0.3 * (x - lp);
    const v = (x - lp) * Math.exp(-dt * 260) * 0.09 + Math.sin(TAU * 2400 * dt) * Math.exp(-dt * 400) * 0.02;
    put(i0 + j, v, v * 0.8, 0.1);
  }
}

function pluck(t0, n, amp = 0.08, pan = 0, decay = 3.2) {
  const f = midi(n), i0 = Math.floor(t0 * SR);
  for (let j = 0; j < 2.5 * SR; j++) {
    const dt = j / SR;
    const e = (1 - Math.exp(-dt * 300)) * Math.exp(-dt * decay) * amp;
    const v = (Math.sin(TAU * f * dt) + 0.35 * Math.sin(TAU * 2 * f * dt) * Math.exp(-dt * 6) + 0.12 * Math.sin(TAU * 3 * f * dt) * Math.exp(-dt * 9)) * e;
    put(i0 + j, v * (1 - pan), v * (1 + pan), 0.6);
  }
}

function whoosh(t0, dur, amp = 0.12) {
  const i0 = Math.floor(t0 * SR);
  let yl = 0, yr = 0;
  for (let j = 0; j < dur * SR; j++) {
    const k = j / (dur * SR);
    const a = 0.02 + 0.2 * Math.sin(Math.PI * k);
    yl += a * (rand() - yl); yr += a * (rand() - yr);
    const e = Math.pow(Math.sin(Math.PI * k), 2) * amp;
    put(i0 + j, yl * e * (1.3 - k), yr * e * (0.7 + k), 0.4);
  }
}

function sweep(t0, dur, f0, f1, amp = 0.04) {
  const i0 = Math.floor(t0 * SR);
  let ph = 0;
  for (let j = 0; j < dur * SR; j++) {
    const k = j / (dur * SR);
    ph += TAU * (f0 * Math.pow(f1 / f0, k)) / SR;
    const v = Math.sin(ph) * Math.sin(Math.PI * k) * amp;
    put(i0 + j, v, v, 0.4);
  }
}

function metal(t0, amp = 0.08) {
  const i0 = Math.floor(t0 * SR);
  const fs_ = [311, 523, 1311, 2177, 3001];
  for (let j = 0; j < 1.5 * SR; j++) {
    const dt = j / SR;
    let v = 0;
    fs_.forEach((f, k) => { v += Math.sin(TAU * f * dt) * Math.exp(-dt * (4 + k * 2)); });
    v *= amp / fs_.length * 2;
    put(i0 + j, v, v, 0.5);
  }
}

// ---- partitura ----
// apertura
whoosh(0.9, 2.2, 0.06);
[4.35, 4.77, 5.19, 5.61, 6.03].forEach((t, i) => pluck(t, [69, 72, 76, 79, 81][i], 0.035, i % 2 ? 0.4 : -0.4, 2));
hit(7.2, 0.35, 55, 4);
riser(8.2, 11.0, 0.42);
hit(11.0, 1.0, 55, 6.5);
pluck(13.0, 76, 0.05, 0); pluck(13.0, 81, 0.035, 0);
[14.4, 14.9, 15.4].forEach((t, i) => pluck(t, [72, 76, 79][i], 0.04, [-0.4, 0, 0.4][i]));

// capítulos
for (const [t, f] of [[18, 43.65], [29, 36.71], [41, 43.65], [51, 32.7]]) {
  whoosh(t - 0.9, 1.0, 0.1);
  hit(t, 0.7, f, 5);
}
// reloj de fondo
for (let t = 18.5; t < 50.8; t += 0.5) tick(t, (Math.round(t * 2) % 2) ? 1500 : 1900, 0.022, (Math.round(t * 2) % 2) ? 0.5 : -0.5);
// consultor: tipeo, consulta y respuesta
const Q = '¿Qué puedo cubrir hasta mi próximo cobro?';
for (let i = 0; i < Q.length; i++) if (Q[i] !== ' ') key(20.4 + (2.6 * i) / Q.length + (rand() * 0.012));
tick(23.05, 1200, 0.06);
sweep(23.2, 1.0, 600, 900, 0.015);
pluck(24.35, 76, 0.06, -0.3); pluck(24.95, 79, 0.06, 0.3); pluck(25.8, 84, 0.035, 0);
// reglas: tarjetas, saldo que baja, sello
whoosh(30.2, 0.8, 0.06); whoosh(31.4, 0.8, 0.06);
pluck(32.6, 74, 0.05);
sweep(33.2, 1.3, 520, 300, 0.03);
hit(35.0, 1.0, 55, 4.5); metal(35.0, 0.09);
pluck(36.9, 69, 0.06, -0.2); pluck(36.9, 76, 0.05, 0.2);
// registro: entradas
[43.1, 43.65, 44.2, 44.75, 45.3].forEach((t, i) => pluck(t, [65, 69, 72, 69, 77][i], 0.045, (i - 2) * 0.25, 4));
// vos decidís
pluck(52.5, 72, 0.05); pluck(52.5, 79, 0.04);
for (let i = 0; i < 5; i++) {
  const t = 55.8 + i * 0.75;
  hit(t, 0.18 + (i === 3 ? 0.2 : 0), 65.4, 1.2);
  pluck(t, [60, 64, 67, 72, 76][i], i === 3 ? 0.08 : 0.05, (i - 2) * 0.3);
}
sweep(55.8, 3.0, 200, 400, 0.02);
// montaje
whoosh(59.2, 0.9, 0.1);
hit(60, 0.75, 49, 5);
const PENTA = [67, 69, 71, 74, 76, 79, 81, 83, 86, 88, 91, 93];
PENTA.forEach((n, i) => pluck(60.9 + i * 0.3, n, 0.045, ((i % 6) - 2.5) * 0.25, 4.5));
// seguridad
hit(67.0, 0.3, 49, 3);
[67.3, 67.9, 68.5].forEach((t, i) => pluck(t, [79, 76, 72][i], 0.05, 0));
riser(68.6, 71.0, 0.4);
// final
hit(71.0, 1.1, 65.41, 8);
pluck(72.8, 84, 0.05); pluck(72.8, 88, 0.04); pluck(72.8, 91, 0.03);
pluck(75.4, 79, 0.035); pluck(75.6, 84, 0.03);

// ---- reverb (Freeverb reducido) ----
function reverb(input, offset) {
  const out = new Float32Array(N);
  const combs = [1557, 1617, 1491, 1422, 1277, 1356].map((d) => Math.round((d + offset) * SR / 44100) * 2);
  for (const d of combs) {
    const buf = new Float32Array(d); let idx = 0, store = 0;
    for (let i = 0; i < N; i++) {
      const y = buf[idx];
      store = y * 0.75 + store * 0.25;
      buf[idx] = input[i] + store * 0.86;
      idx = (idx + 1) % d;
      out[i] += y / combs.length;
    }
  }
  for (const d0 of [556, 441, 341]) {
    const d = Math.round((d0 + offset) * SR / 44100);
    const buf = new Float32Array(d); let idx = 0;
    for (let i = 0; i < N; i++) {
      const b = buf[idx], x = out[i];
      out[i] = -x + b; buf[idx] = x + b * 0.5;
      idx = (idx + 1) % d;
    }
  }
  return out;
}
const WL = reverb(SL, 0), WR = reverb(SRv, 23);

// ---- mezcla ----
let peak = 0;
const mixL = new Float32Array(N), mixR = new Float32Array(N);
for (let i = 0; i < N; i++) {
  const t = i / SR;
  const master = smooth(t / 0.6) * smooth((DUR - t) / 2.6);
  const l = Math.tanh((L[i] + WL[i] * 0.45) * 1.25) * master;
  const r = Math.tanh((R[i] + WR[i] * 0.45) * 1.25) * master;
  mixL[i] = l; mixR[i] = r;
  peak = Math.max(peak, Math.abs(l), Math.abs(r));
}
const norm = 0.89 / peak;
const data = Buffer.alloc(N * 4);
for (let i = 0; i < N; i++) {
  data.writeInt16LE(Math.round(mixL[i] * norm * 32767), i * 4);
  data.writeInt16LE(Math.round(mixR[i] * norm * 32767), i * 4 + 2);
}
const head = Buffer.alloc(44);
head.write('RIFF', 0); head.writeUInt32LE(36 + data.length, 4); head.write('WAVE', 8);
head.write('fmt ', 12); head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(2, 22);
head.writeUInt32LE(SR, 24); head.writeUInt32LE(SR * 4, 28); head.writeUInt16LE(4, 32); head.writeUInt16LE(16, 34);
head.write('data', 36); head.writeUInt32LE(data.length, 40);
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, Buffer.concat([head, data]));
console.log('Banda sonora:', OUT);
