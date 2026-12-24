// Âm thanh của Bảo Tàng Biến Mất – tổng hợp hoàn toàn bằng Web Audio API, không dùng tệp nhạc có sẵn (nguyên bản, viết riêng cho trò chơi):
// nhạc nền bí ẩn mà vui (đàn celesta, pizzicato, kèn gỗ), tiếng đồng hồ khi quan sát, tiếng cửa kẽo kẹt, tắt / bật đèn, tượng đá dịch chuyển,
// mở khóa hộp bí ẩn, nhạc cao trào khi bảo tàng thức tỉnh, hành khúc diễu hành và tiếng vỗ tay. Giọng hướng dẫn viên dùng bộ đọc tiếng Việt có sẵn của trình duyệt.
const LS = 'bm_audio';
const saved = JSON.parse(localStorage.getItem(LS) || '{}');
export const audioSettings = {
  music: saved.music ?? 0.55, sfx: saved.sfx ?? 0.8, muted: saved.muted ?? false, voice: saved.voice ?? true,
  calm: saved.calm ?? (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches),
};
let ctx = null, master, comp, musicBus, sfxBus, noiseBuf, duck = 1;
function save() { localStorage.setItem(LS, JSON.stringify(audioSettings)); }
export function setCalm(v) { audioSettings.calm = !!v; save(); }
export function ensureAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return ctx; }
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
  ctx = new AC({ latencyHint: 'interactive' });
  master = ctx.createGain(); master.connect(ctx.destination);
  comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; comp.connect(master);
  musicBus = ctx.createGain(); sfxBus = ctx.createGain(); musicBus.connect(comp); sfxBus.connect(comp);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  applyVolumes(); if (pendingMood) { const m = pendingMood; pendingMood = null; playMusic(m); }
  return ctx;
}
export function applyVolumes() {
  if (!ctx) return;
  master.gain.value = audioSettings.muted ? 0 : 1;
  musicBus.gain.setTargetAtTime(audioSettings.music * 0.5 * duck, ctx.currentTime, 0.15);
  sfxBus.gain.value = audioSettings.sfx;
}
export function setVolume(kind, v) { audioSettings[kind] = v; applyVolumes(); save(); }
export function setMuted(m) { audioSettings.muted = m; applyVolumes(); save(); }
// giảm nhạc khi học sinh đang đọc câu hỏi
export function setDuck(on) { duck = on ? 0.3 : 1; applyVolumes(); }

// ---------------- Nhạc cụ tổng hợp ----------------
const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
function tone(t, midi, dur, { type = 'triangle', vol = 0.2, bus = musicBus, att = 0.01, rel = 0.12, detune = 0, slide = 0, vib = 0 } = {}) {
  const o = ctx.createOscillator(); const g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(hz(midi), t); o.detune.value = detune; if (slide) o.frequency.exponentialRampToValueAtTime(hz(midi + slide), t + dur);
  if (vib) { const l = ctx.createOscillator(); const lg = ctx.createGain(); l.frequency.value = 5.5; lg.gain.value = vib; l.connect(lg); lg.connect(o.detune); l.start(t); l.stop(t + dur + 0.05); }
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + att); g.gain.setValueAtTime(vol, t + Math.max(att, dur - rel)); g.gain.linearRampToValueAtTime(0, t + dur);
  o.connect(g); g.connect(bus); o.start(t); o.stop(t + dur + 0.05);
}
function noise(t, dur, { vol = 0.2, f = 3000, q = 1, type = 'bandpass', bus = musicBus, fEnd } = {}) {
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = dur > 0.9; const bf = ctx.createBiquadFilter(); bf.type = type; bf.frequency.setValueAtTime(f, t); bf.Q.value = q; if (fEnd) bf.frequency.exponentialRampToValueAtTime(fEnd, t + dur);
  const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(bf); bf.connect(g); g.connect(bus); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
}
function kick(t, v = 0.5, bus = musicBus) { const o = ctx.createOscillator(); const g = ctx.createGain(); o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(45, t + 0.12); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.2); o.connect(g); g.connect(bus); o.start(t); o.stop(t + 0.22); }
const snare = (t, v = 0.2) => { noise(t, 0.14, { vol: v, f: 2200, q: 0.8 }); tone(t, 55, 0.06, { type: 'triangle', vol: v * 0.5 }); };
const hat = (t, v = 0.07) => noise(t, 0.04, { vol: v, f: 8000, type: 'highpass' });
const brush = (t, v = 0.05) => noise(t, 0.12, { vol: v, f: 5000, q: 0.5 });
const timp = (t, n, v = 0.35) => { tone(t, n, 0.5, { type: 'sine', vol: v, slide: -2 }); noise(t, 0.08, { vol: v * 0.3, f: 300 }); };

const MOODS = {
  // phòng chờ: điệu nhạc bí ẩn mà vui – celesta, pizzicato bass, tiếng đồng hồ quả lắc
  lobby: { bpm: 96, chords: [[57, 60, 64], [53, 57, 60], [55, 59, 62], [52, 56, 59]], bass: [[33, 40], [29, 36], [31, 38], [28, 35]],
    mel: [[76, null, 77, 76, null, 72, null, null, 69, null, 72, null, 76, null, null, null], [77, null, 76, 74, null, 72, null, null, 69, null, null, 65, 69, null, null, null], [74, null, 76, 74, null, 71, null, null, 67, null, 71, null, 74, null, null, null], [76, null, null, 75, 76, null, 80, null, 83, null, null, null, 80, null, null, null]] },
  // quan sát: đệm nhẹ, tiếng tích tắc để tập trung ghi nhớ
  observe: { bpm: 100, chords: [[60, 64, 67, 71], [57, 60, 64, 67], [65, 69, 72, 76], [62, 65, 69, 72]], bass: [[36, 43], [33, 40], [29, 36], [38, 45]], mel: null },
  // khôi phục bảo tàng: pizzicato tinh nghịch, kèn gỗ, nhịp rón rén
  task: { bpm: 116, chords: [[57, 60, 64], [62, 65, 69], [55, 59, 62], [57, 61, 64]], bass: [[33, 45], [38, 50], [31, 43], [33, 45]],
    mel: [[69, null, 72, null, 76, null, 74, 72, 71, null, 72, null, 69, null, null, null], [74, null, 77, null, 81, null, 79, 77, 76, null, 74, null, 72, null, null, null], [71, null, 74, null, 79, null, 77, 76, 74, null, 72, null, 71, null, null, null], [69, null, 73, null, 76, null, 79, null, 81, null, null, null, null, null, null, null]] },
  // phòng cuối cùng: dồn dập hơn, bí ẩn hơn
  final: { bpm: 132, chords: [[57, 60, 64], [58, 62, 65], [55, 58, 62], [56, 59, 64]], bass: [[33, 45], [34, 46], [31, 43], [32, 44]],
    mel: [[76, null, 76, 77, 76, null, 72, null, 69, null, 72, 76, 81, null, null, null], [82, null, 81, 77, 74, null, 70, null, 74, null, 77, null, 82, null, null, null], [79, null, 77, 74, 70, null, 67, null, 70, null, 74, null, 79, null, null, null], [80, null, 76, null, 83, null, 80, null, 88, null, null, null, 83, null, null, null]] },
  // bảo tàng thức tỉnh: cao trào, trống định âm, kèn đồng, rồi hành khúc diễu hành vui nhộn
  awaken: { bpm: 124, chords: [[60, 64, 67], [65, 69, 72], [67, 71, 74], [60, 64, 67]], bass: [[36, 43], [41, 48], [43, 50], [36, 43]],
    mel: [[72, null, 72, 74, 76, null, 79, null, 84, null, 83, null, 81, null, 79, null], [77, null, 77, 79, 81, null, 77, null, 84, null, 81, null, 79, null, null, null], [79, null, 79, 81, 83, null, 79, null, 86, null, 84, null, 83, null, 81, null], [84, null, 79, null, 76, null, 79, null, 84, null, null, null, 88, null, null, null]] },
};
MOODS.results = MOODS.awaken;
let currentMood = null, pendingMood = null, schedTimer = null, nextT = 0, step = 0, tempoK = 1;
export function setTempo(k) { tempoK = Math.max(0.6, Math.min(1.6, +k || 1)); }
export function playMusic(mood) {
  if (!ctx) { pendingMood = mood; return; }
  if (mood === currentMood) return;
  currentMood = mood; step = 0; nextT = ctx.currentTime + 0.1;
  clearInterval(schedTimer);
  if (!mood) return;
  schedTimer = setInterval(tick, 25);
}
export function hush(sec = 1.2) { if (!ctx) return; const t = ctx.currentTime; musicBus.gain.cancelScheduledValues(t); musicBus.gain.setTargetAtTime(0, t, 0.05); setTimeout(() => applyVolumes(), sec * 1000); }
export function stopMusic() { currentMood = null; clearInterval(schedTimer); }
export const musicMood = () => currentMood;
function tick() {
  const M = MOODS[currentMood] || MOODS.task; const bpm = M.bpm * tempoK;
  const spb = 60 / bpm / 4;
  while (nextT < ctx.currentTime + 0.15) { playStep(nextT, step, spb); nextT += spb; step++; }
}
const celesta = (t, n, d, v = 0.05) => { tone(t, n, d, { type: 'sine', vol: v, att: 0.003, rel: d * 0.8 }); tone(t, n + 12, d * 0.6, { type: 'sine', vol: v * 0.35, att: 0.002, rel: d * 0.5 }); tone(t, n + 19, d * 0.3, { type: 'triangle', vol: v * 0.12, att: 0.002 }); };
const pizz = (t, n, v = 0.12) => tone(t, n, 0.16, { type: 'triangle', vol: v, att: 0.003, rel: 0.14 });
const clock = (t, hi) => noise(t, 0.03, { vol: hi ? 0.05 : 0.035, f: hi ? 4200 : 3000, q: 6 });
function playStep(t, s, spb) {
  const m = currentMood; const M = MOODS[m] || MOODS.task; const bar = Math.floor(s / 16) % 4, i = s % 16; const ch = M.chords[bar];
  const mel = M.mel ? M.mel[bar][i] : null;
  if (m === 'lobby') {
    if (i % 4 === 0) clock(t, i % 8 === 0);
    if (i === 0 || i === 8) pizz(t, M.bass[bar][0], 0.14); if (i === 4 || i === 12) pizz(t, M.bass[bar][1], 0.1);
    if (i === 4 || i === 12) ch.forEach(n => tone(t, n, spb * 1.5, { type: 'triangle', vol: 0.012, att: 0.02 }));
    if (mel) celesta(t, mel, spb * 2.4, 0.055);
    if (s % 64 === 0) tone(t, ch[0] - 12, spb * 30, { type: 'sine', vol: 0.03, att: 1.2, rel: 2 });
    return;
  }
  if (m === 'observe') {
    clock(t, i % 4 === 0);
    if (i === 0) { tone(t, M.bass[bar][0], spb * 16, { type: 'sine', vol: 0.08, att: 0.4, rel: 1 }); ch.forEach(n => tone(t, n, spb * 16, { type: 'triangle', vol: 0.012, att: 0.8, rel: 1.2 })); }
    if (i % 4 === 2) celesta(t, ch[(s >> 2) % ch.length] + 12, spb * 2, 0.025);
    return;
  }
  if (m === 'task' || m === 'final') {
    const big = m === 'final';
    if (i % 4 === 0) kick(t, big ? 0.3 : 0.18); if (i === 12) snare(t, big ? 0.08 : 0.04); if (i % 2 === 1) noise(t, 0.03, { vol: 0.02, f: 7000, type: 'highpass' });
    if (i % 2 === 0) pizz(t, M.bass[bar][(i >> 1) % 2], big ? 0.13 : 0.11);
    if (i === 2 || i === 10) ch.forEach(n => pizz(t, n + 12, 0.03));
    if (mel) { tone(t, mel, spb * 1.2, { type: 'triangle', vol: big ? 0.05 : 0.045, vib: 6 }); tone(t, mel + 12, spb * 0.5, { type: 'sine', vol: 0.015 }); }
    if (big && s % 32 === 28) noise(t, spb * 4, { vol: 0.04, f: 500, q: 0.8, fEnd: 4000 });
    return;
  }
  // awaken / results: hành khúc diễu hành của hiện vật
  if (i % 4 === 0) kick(t, 0.34); if (i % 4 === 2) snare(t, 0.07); if (i === 14) snare(t, 0.05); if (i % 2 === 1) hat(t, 0.03);
  if (s % 64 === 0) timp(t, 36, 0.3);
  if (i % 4 === 0) tone(t, M.bass[bar][(i >> 2) % 2], spb * 3, { type: 'triangle', vol: 0.15 });
  if (i === 0 || i === 8) ch.forEach(n => { tone(t, n + 12, spb * 3, { type: 'sawtooth', vol: 0.018, att: 0.01 }); tone(t, n, spb * 3, { type: 'square', vol: 0.01 }); });
  if (mel) { tone(t, mel, spb * 1.4, { type: 'square', vol: 0.03, detune: 3 }); celesta(t, mel + 12, spb * 1.2, 0.025); }
}

// ---------------- Hiệu ứng âm thanh ----------------
const now = () => ctx.currentTime;
const S = (fn) => (...a) => { if (!ctx || audioSettings.muted) return; try { fn(...a); } catch { /* bỏ qua */ } };
const T = (t, n, d, o) => tone(t, n, d, { bus: sfxBus, ...o });
const N = (t, d, o) => noise(t, d, { bus: sfxBus, ...o });
export const sfx = {
  select: S(() => T(now(), 84, 0.05, { type: 'triangle', vol: 0.07 })),
  tick: S(() => T(now(), 96, 0.03, { type: 'sine', vol: 0.06 })),
  page: S(() => N(now(), 0.12, { vol: 0.05, f: 3000, q: 0.7 })),
  whoosh: S(() => N(now(), 0.5, { vol: 0.16, f: 400, q: 0.8, fEnd: 4000 })),
  // cửa gỗ lớn kẽo kẹt mở ra
  door: S(() => { const t = now(); T(t, 50, 1.1, { type: 'sawtooth', vol: 0.035, slide: 5, vib: 70 }); N(t, 1.1, { vol: 0.05, f: 900, q: 6, fEnd: 1600 }); kick(t + 1.05, 0.45, sfxBus); N(t + 1.05, 0.3, { vol: 0.08, f: 300 }); }),
  // công tắc tắt đèn + tiếng điện tắt dần
  lightsOff: S(() => { const t = now(); N(t, 0.03, { vol: 0.25, f: 2500, q: 2 }); T(t + 0.02, 62, 0.9, { type: 'sawtooth', vol: 0.05, slide: -24 }); T(t + 0.02, 50, 1.2, { type: 'sine', vol: 0.08, slide: -12 }); }),
  lightsOn: S(() => { const t = now(); N(t, 0.03, { vol: 0.22, f: 2500, q: 2 }); [0, 0.07, 0.15].forEach((d, k) => N(t + d, 0.02, { vol: 0.08, f: 5000 - k * 500, q: 3 })); T(t + 0.2, 72, 0.5, { type: 'sine', vol: 0.06, slide: 12 }); }),
  // tượng đá trượt trên sàn
  move: S(() => { const t = now(); N(t, 0.8, { vol: 0.12, f: 220, q: 0.7, fEnd: 160 }); N(t, 0.8, { vol: 0.04, f: 1200, q: 3 }); kick(t + 0.75, 0.3, sfxBus); }),
  // đặt hiện vật lên bệ
  place: S(() => { const t = now(); T(t, 79, 0.08, { type: 'triangle', vol: 0.08 }); N(t, 0.05, { vol: 0.06, f: 1800, q: 2 }); }),
  grab: S(() => { const t = now(); T(t, 72, 0.06, { type: 'triangle', vol: 0.05, slide: 5 }); }),
  // mở khóa hộp bí ẩn: lạch cạch rồi chuông
  unlock: S(() => { const t = now(); [0, 0.08, 0.16].forEach(d => N(t + d, 0.03, { vol: 0.12, f: 3500, q: 5 })); [84, 88, 91, 96].forEach((n, i) => T(t + 0.25 + i * 0.06, n, 0.3, { type: 'sine', vol: 0.08 })); }),
  box: S(() => { const t = now(); T(t, 60, 0.3, { type: 'square', vol: 0.04, slide: 7 }); N(t, 0.25, { vol: 0.06, f: 600, q: 1 }); }),
  flip: S(() => { const t = now(); N(t, 0.35, { vol: 0.1, f: 1200, q: 1, fEnd: 300 }); T(t + 0.3, 67, 0.2, { type: 'sine', vol: 0.07, slide: -5 }); }),
  // tượng đá trêu hướng dẫn viên: tiếng cười khúc khích
  tease: S(() => { const t = now(); [0, 0.12, 0.24, 0.36].forEach((d, k) => T(t + d, 76 - k * 2, 0.09, { type: 'square', vol: 0.04, vib: 30 })); }),
  hoot: S(() => { const t = now(); T(t, 64, 0.25, { type: 'sine', vol: 0.12, slide: -2 }); T(t + 0.32, 64, 0.4, { type: 'sine', vol: 0.12, slide: -3 }); }),
  magic: S(() => { const t = now(); for (let i = 0; i < 10; i++) T(t + i * 0.04, 84 + (i * 5) % 14, 0.12, { type: 'sine', vol: 0.06 }); }),
  // cánh cửa bí mật của phòng cuối cùng mở ra
  secret: S(() => { const t = now(); T(t, 36, 1.6, { type: 'sawtooth', vol: 0.05, slide: 7 }); N(t, 1.5, { vol: 0.1, f: 200, q: 0.6, fEnd: 900 }); [72, 75, 79, 84].forEach((n, i) => T(t + 1.2 + i * 0.1, n, 0.5, { type: 'sine', vol: 0.07 })); }),
  start: S(() => { const t = now(); [60, 64, 67, 72].forEach((n, i) => T(t + i * 0.1, n, 0.25, { type: 'triangle', vol: 0.08 })); }),
  correct: S(() => { const t = now(); [72, 76, 79, 84].forEach((n, i) => T(t + i * 0.08, n, 0.22, { vol: 0.14 })); }),
  partial: S(() => { const t = now(); [72, 76].forEach((n, i) => T(t + i * 0.09, n, 0.2, { vol: 0.12 })); }),
  wrong: S(() => { const t = now(); T(t, 62, 0.18, { type: 'triangle', vol: 0.1 }); T(t + 0.2, 58, 0.35, { type: 'triangle', vol: 0.1, slide: -2 }); }),
  encourage: S(() => { const t = now(); [67, 71, 74].forEach((n, i) => T(t + i * 0.09, n, 0.2, { type: 'sine', vol: 0.1 })); }),
  fanfare: S(() => { const t = now(); [[67, 0, 0.18], [72, 0.18, 0.18], [76, 0.36, 0.18], [79, 0.54, 0.6]].forEach(([n, d, l]) => { T(t + d, n, l, { type: 'sawtooth', vol: 0.07 }); T(t + d, n - 12, l, { type: 'square', vol: 0.04 }); }); }),
  victory: S(() => { const t = now(); const mel = [[72, 0.15], [72, 0.15], [72, 0.15], [76, 0.45], [74, 0.15], [76, 0.15], [79, 0.8]]; let d = 0; for (const [n, l] of mel) { T(t + d, n, l, { type: 'square', vol: 0.07 }); T(t + d, n - 12, l, { type: 'triangle', vol: 0.06 }); d += l; } }),
  // bảo tàng thức tỉnh: định âm dồn + hợp âm lớn
  awaken: S(() => { const t = now(); for (let i = 0; i < 8; i++) timp(t + i * 0.12, 36 + (i % 2) * 7, 0.2 + i * 0.03); [60, 64, 67, 72, 76].forEach(n => T(t + 1, n, 1.6, { type: 'sawtooth', vol: 0.03, att: 0.05 })); }),
  pop: S(() => { const t = now(); N(t, 0.05, { vol: 0.2, f: 2500, q: 1 }); T(t, 90, 0.05, { type: 'sine', vol: 0.06, slide: -12 }); }),
  confetti: S(() => { const t = now(); for (let i = 0; i < 8; i++) N(t + i * 0.05, 0.06, { vol: 0.12, f: 3000 + i * 400, q: 1.5 }); }),
  applause: S((dur = 2.2) => { const t = now(); for (let i = 0; i < dur * 60; i++) N(t + Math.random() * dur, 0.04, { vol: 0.05 + Math.random() * 0.06, f: 1800 + Math.random() * 2000, q: 1 }); }),
};

// ---------------- Giọng đọc tiếng Việt của hướng dẫn viên Cú Nhớ Dai ----------------
// Dùng bộ đọc văn bản có sẵn của trình duyệt (không gửi dữ liệu ra ngoài). Không có giọng tiếng Việt thì Cú Nhớ Dai chỉ "nói" bằng bong bóng chữ.
let viVoice = null;
function pickVoice() { if (typeof speechSynthesis === 'undefined') return; const vs = speechSynthesis.getVoices(); viVoice = vs.find(v => /^vi/i.test(v.lang)) || null; }
if (typeof speechSynthesis !== 'undefined') { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; }
export const hasVoice = () => !!viVoice;
export function setVoice(on) { audioSettings.voice = !!on; save(); if (!on && typeof speechSynthesis !== 'undefined') speechSynthesis.cancel(); }
export function speak(text, { onStart, onEnd, rate = 1.08, pitch = 1.1 } = {}) {
  if (typeof speechSynthesis === 'undefined' || !viVoice || audioSettings.muted || !audioSettings.voice || !text) { onEnd && setTimeout(onEnd, Math.min(6000, 900 + String(text || '').length * 55)); return false; }
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(String(text).slice(0, 400)); u.voice = viVoice; u.lang = viVoice.lang; u.rate = rate; u.pitch = pitch; u.volume = Math.min(1, 0.4 + audioSettings.sfx * 0.6);
  u.onstart = () => { setDuck(true); onStart && onStart(); }; u.onend = u.onerror = () => { setDuck(false); onEnd && onEnd(); };
  speechSynthesis.speak(u); return true;
}
export function stopSpeak() { if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel(); setDuck(false); }
