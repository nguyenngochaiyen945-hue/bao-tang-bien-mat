// BẢO TÀNG BIẾN MẤT – THỬ THÁCH SIÊU TRÍ NHỚ: dữ liệu và luật dùng chung cho trình duyệt và máy chủ.
// Mỗi câu hỏi của giáo viên trở thành một nhóm HIỆN VẬT trưng bày trong phòng. Học sinh quan sát, đèn tắt, bảo tàng biến đổi;
// học sinh làm nhiệm vụ GHI NHỚ (khôi phục vị trí, tìm thay đổi, mở hộp bí ẩn) rồi nhiệm vụ KIẾN THỨC (câu hỏi về các hiện vật).
// Hai loại điểm được tính riêng: điểm ghi nhớ và điểm kiến thức.

// ---------------- Thời gian ----------------
export const DEFAULTS = {
  joinSec: 60, introSec: 15, rounds: 3, briefSec: 4, observeSec: 12, darkSec: 4, answerSec: 45, revealSec: 10, awakenSec: 40, resultsSec: 20, minutes: 6,
  perRound: 2, exhibits: 6, difficulty: 'normal',
};
export const MAX_ROUNDS = 5;
export const MAX_ITEMS = 8;          // số hiện vật tối đa của một câu hỏi
export const MAX_ROOM = 8;           // số bệ trưng bày tối đa của một phòng
export const MEM_PTS = 50;           // điểm cho mỗi hiện vật nhớ đúng
export const roundSec = (obs = DEFAULTS.observeSec, ans = DEFAULTS.answerSec) => DEFAULTS.briefSec + obs + DEFAULTS.darkSec + ans + DEFAULTS.revealSec;
export const estimateSec = (rounds = DEFAULTS.rounds, obs, ans) => DEFAULTS.joinSec + DEFAULTS.introSec + rounds * roundSec(obs, ans) + DEFAULTS.awakenSec + DEFAULTS.resultsSec;
export function suggestRounds(minutes = 6, obs, ans) {
  const play = minutes * 60 - DEFAULTS.joinSec - DEFAULTS.introSec - DEFAULTS.awakenSec - DEFAULTS.resultsSec;
  return clamp(Math.round(play / roundSec(obs, ans)), 1, MAX_ROUNDS);
}
export const PHASES = {
  lobby: 'Phòng chờ', intro: 'Hướng dẫn tham quan', brief: 'Mở cửa phòng trưng bày', observe: 'Quan sát & ghi nhớ', dark: 'Tắt đèn!',
  task: 'Khôi phục bảo tàng', reveal: 'Bật đèn – xem lại', awaken: 'Bảo tàng thức tỉnh', results: 'Công bố kết quả', ended: 'Đã kết thúc',
};
// Ba phòng trưng bày (vòng). Từ vòng 4 trở đi lặp lại các kiểu thử thách.
export const ROUNDS = [
  { key: 'restore', name: 'Phòng Ký Ức', desc: 'Ghi nhớ vị trí và khôi phục những hiện vật đã biến mất.', mem: 'Kéo hiện vật về đúng bệ trưng bày' },
  { key: 'change', name: 'Phòng Gương Bí Ẩn', desc: 'Tìm những hiện vật đã bị thay đổi khi đèn tắt.', mem: 'Chạm vào những hiện vật đã bị thay đổi' },
  { key: 'boxes', name: 'Phòng Hộp Bí Ẩn', desc: 'Hiện vật biến thành hộp bí ẩn – đặt lại đúng hiện vật và bổ sung kiến thức còn thiếu.', mem: 'Đặt đúng hiện vật vào từng hộp bí ẩn' },
];
export const roundInfo = (i) => ROUNDS[((i % ROUNDS.length) + ROUNDS.length) % ROUNDS.length];
export const DIFFICULTY = {
  easy: { name: 'Dễ', k: 2, obs: 1.25 },
  normal: { name: 'Vừa', k: 3, obs: 1 },
  hard: { name: 'Khó', k: 4, obs: 0.85 },
};
export const memCount = (diff, slots) => clamp((DIFFICULTY[diff] || DIFFICULTY.normal).k, 1, Math.max(1, slots - 1));

// ---------------- Tình huống bất ngờ (chỉ hiệu ứng, không đổi bài làm hay điểm) ----------------
export const EVENTS = {
  flicker: { name: 'Đèn bảo tàng tắt dần', line: 'Ơ kìa! Đèn bảo tàng đang tắt dần… Bình tĩnh, bài làm của các em vẫn an toàn!' },
  statue: { name: 'Tượng bí mật đổi chỗ', line: 'Các bức tượng bí mật vừa lén đổi chỗ cho nhau! Chỉ là tượng thôi, hiện vật của em không sao.' },
  flip: { name: 'Khung tranh xoay ngược', line: 'Khung tranh tự xoay ngược! Ai đang đùa nghịch trong bảo tàng vậy?' },
  boxes: { name: 'Hiện vật hóa hộp bí ẩn', line: 'Pụp! Những chiếc hộp bí ẩn mọc ra khắp hành lang!' },
  tease: { name: 'Tượng trêu hướng dẫn viên', line: 'Ối! Tượng Đá Tinh Nghịch vừa trêu bác Cú Nhớ Dai một vố!' },
};
export const EVENT_KEYS = Object.keys(EVENTS);
export const FINAL_ROOM = { name: 'Căn phòng cuối cùng mở ra', line: 'Cánh cửa căn phòng cuối cùng bất ngờ mở ra! Kho báu trí nhớ đang chờ các em!' };

export const TITLES = {
  champion: { name: 'Nhà bảo tàng học xuất sắc', desc: 'Tổng điểm ghi nhớ và kiến thức cao nhất' },
  memory: { name: 'Siêu trí nhớ', desc: 'Điểm ghi nhớ vị trí cao nhất' },
  scholar: { name: 'Nhà thông thái', desc: 'Điểm hiểu kiến thức cao nhất' },
  eagle: { name: 'Mắt thần quan sát', desc: 'Tìm ra nhiều hiện vật bị thay đổi nhất' },
};
export function classTitle(rate) {
  if (rate >= 0.85) return 'Bảo tàng huyền thoại';
  if (rate >= 0.65) return 'Đội phục chế siêu đẳng';
  if (rate >= 0.4) return 'Nhà sưu tầm triển vọng';
  return 'Du khách tò mò';
}
export const GUIDE = 'Cú Nhớ Dai';
export const MC_LINES = {
  intro: 'Chào mừng các nhà thám hiểm đến Bảo Tàng Biến Mất! Hãy quan sát thật kỹ. Khi đèn tắt, hiện vật sẽ biến mất hoặc thay đổi. Hãy khôi phục bảo tàng bằng trí nhớ và kiến thức nhé!',
  brief: ['Phòng Ký Ức mở cửa! Nhớ kỹ vị trí từng hiện vật!', 'Phòng Gương Bí Ẩn! Có thứ gì đó sẽ thay đổi…', 'Phòng Hộp Bí Ẩn! Hiện vật sắp biến thành hộp!'],
  observe: ['Quan sát thật kỹ nhé!', 'Ghi nhớ từng hiện vật và vị trí của nó!'],
  dark: 'Tắt đèn!',
  task: ['Bật đèn! Khôi phục bảo tàng nào!', 'Chuyện gì đã thay đổi? Tìm ra nào!', 'Mở hộp bí ẩn thôi!'],
  reveal: 'Bật đèn! Cùng xem lại bảo tàng ban đầu nhé.',
  good: ['Trí nhớ siêu đẳng!', 'Chính xác tuyệt đối!', 'Bảo tàng cảm ơn em!', 'Đúng rồi, hiện vật đã về chỗ!'],
  bad: ['Chưa đúng rồi, xem lời giải thích nhé!', 'Suýt nữa thôi! Đọc giải thích nào.'],
  awaken: 'Các em đã khôi phục bảo tàng! Nhìn kìa, các hiện vật đang thức tỉnh và bước ra diễu hành!',
};

// ---------------- Nhân vật tham quan ----------------
export const AVATARS = {
  khao: { name: 'Tí Khảo Cổ', role: 'Nhà khảo cổ', color: '#d97706', hat: 'safari' },
  hoa: { name: 'Bé Họa', role: 'Họa sĩ nhí', color: '#ec4899', hat: 'beret' },
  su: { name: 'Sử Ký', role: 'Nhà sử học', color: '#7c3aed', hat: 'glasses' },
  chop: { name: 'Chớp', role: 'Nhiếp ảnh gia', color: '#0ea5e9', hat: 'cap' },
  tomo: { name: 'Tò Mò', role: 'Nhà thám hiểm', color: '#16a34a', hat: 'pith' },
  sao: { name: 'Sao Băng', role: 'Nhà thiên văn', color: '#4f46e5', hat: 'star' },
  rang: { name: 'Bánh Răng', role: 'Nhà phát minh', color: '#f97316', hat: 'goggles' },
  mimi: { name: 'Mi Mi', role: 'Nhà điêu khắc', color: '#14b8a6', hat: 'bun' },
};
export const AVATAR_KEYS = Object.keys(AVATARS);

// ---------------- Dạng nhiệm vụ kiến thức ----------------
export const TASKS = {
  single: { name: 'Trắc nghiệm – chọn hiện vật đúng', short: 'Trắc nghiệm' },
  multiple: { name: 'Nhiều đáp án – chọn nhiều hiện vật', short: 'Nhiều đáp án' },
  truefalse: { name: 'Đúng hay sai', short: 'Đúng/Sai' },
  tfgroup: { name: 'Nhiều nhận định đúng/sai', short: 'Đúng/Sai' },
  match: { name: 'Ghép hiện vật với tên gọi, công dụng, định nghĩa', short: 'Ghép cặp' },
  order: { name: 'Sắp xếp hiện vật theo quy luật', short: 'Sắp xếp' },
  fill: { name: 'Điền khuyết – chọn hiện vật còn thiếu', short: 'Điền khuyết' },
  short: { name: 'Trả lời ngắn', short: 'Trả lời ngắn' },
  dragdrop: { name: 'Phân loại hiện vật vào phòng', short: 'Phân loại' },
};
export const TASK_KEYS = Object.keys(TASKS);

export function parseBlanks(text) {
  const blanks = [];
  const display = String(text || '').replace(/\[([^\[\]]+)\]/g, (_, inner) => { blanks.push(inner.split('|').map(s => s.trim()).filter(Boolean)); return `{{${blanks.length - 1}}}`; });
  return { display, blanks };
}

// Một câu hỏi → nhóm hiện vật + nhiệm vụ kiến thức (có đáp án – CHỈ dùng ở máy chủ và trình soạn của giáo viên).
// { kind, mode, prompt, media, items:[{text,image}], labels:[string], ans, multi, blanks }
//   mode pick: ans = [chỉ số hiện vật đúng]; tf: ans = 0 (Đúng) / 1 (Sai); tfmulti: ans[i] = 0/1;
//   match / classify: ans[i] = chỉ số nhãn của hiện vật i; order: items theo đúng thứ tự (ans = [0..n-1]);
//   fill: ans[b] = [chỉ số hiện vật chấp nhận cho chỗ trống b]; short: ans = [đáp án chấp nhận]
export function toExhibit(q) {
  const d = q.data || {}; const t = q.type; const media = d.media || null;
  const I = (text, image) => ({ text: String(text || ''), image: image || '' });
  switch (t) {
    case 'single': case 'multiple': {
      const items = (d.options || []).slice(0, MAX_ITEMS).map(o => I(o.text, o.image));
      const ans = t === 'multiple' ? (d.correct || []).filter(i => i < items.length) : [Math.min(d.correct | 0, items.length - 1)];
      return { kind: t, mode: 'pick', multi: t === 'multiple', prompt: d.text || '', media, items, labels: [], ans };
    }
    case 'truefalse':
      return { kind: t, mode: 'tf', prompt: 'Nhận định trên hiện vật này đúng hay sai?', media: null, items: [I(d.text, media && media.type === 'image' ? media.url : '')], labels: ['Đúng', 'Sai'], ans: d.correct ? 0 : 1 };
    case 'tfgroup': {
      const st = (d.statements || []).slice(0, MAX_ITEMS);
      return { kind: t, mode: 'tfmulti', prompt: d.text || 'Mỗi hiện vật mang một nhận định: đúng hay sai?', media, items: st.map(s => I(s.text)), labels: ['Đúng', 'Sai'], ans: st.map(s => (s.correct ? 0 : 1)) };
    }
    case 'match': {
      const pairs = (d.pairs || []).slice(0, MAX_ITEMS);
      return { kind: t, mode: 'match', prompt: d.text || 'Ghép mỗi hiện vật với tên gọi, công dụng hoặc định nghĩa', media, items: pairs.map(p => I(p.left, p.image)), labels: pairs.map(p => p.right), ans: pairs.map((_, i) => i) };
    }
    case 'dragdrop': {
      const cats = (d.categories || []).slice(0, 6);
      const items = (d.items || []).filter(it => it.cat < cats.length).slice(0, MAX_ITEMS);
      return { kind: t, mode: 'classify', prompt: d.text || 'Đưa mỗi hiện vật vào đúng phòng trưng bày', media, items: items.map(it => I(it.text, it.image)), labels: cats, ans: items.map(it => it.cat) };
    }
    case 'order': {
      const items = (d.items || []).slice(0, MAX_ITEMS);
      return { kind: t, mode: 'order', prompt: d.text || 'Sắp xếp các hiện vật theo đúng thứ tự', media, items: items.map(s => I(s)), labels: [], ans: items.map((_, i) => i) };
    }
    case 'fill': {
      const { display, blanks } = parseBlanks(d.text);
      const words = []; const key = new Map();
      const add = (s) => { const k = foldVN(s); if (!k) return -1; if (key.has(k)) return key.get(k); if (words.length >= MAX_ITEMS) return -1; key.set(k, words.length); words.push(s); return words.length - 1; };
      const bl = blanks.slice(0, 4);
      bl.forEach(b => add(b[0]));
      for (const x of (d.distractors || [])) add(x);
      const ans = bl.map(b => words.map((w, i) => (b.some(a => foldVN(a) === foldVN(w)) ? i : -1)).filter(i => i >= 0));
      const shown = display.replace(/\{\{(\d+)\}\}/g, (_, k) => (+k < bl.length ? `【${+k + 1}】` : '…'));
      return { kind: t, mode: 'fill', prompt: shown, media, items: words.map(w => I(w)), labels: [], ans, blanks: bl.length };
    }
    case 'short':
      return { kind: t, mode: 'short', prompt: d.text || '', media, items: [I(d.text, media && media.type === 'image' ? media.url : '')], labels: [], ans: (d.accepted || []).slice() };
  }
  return null;
}
// Kiểm tra một câu hỏi dùng được trong bảo tàng; trả về lý do nếu không
export function exhibitIssue(q) {
  if (!TASKS[q.type]) return 'Dạng câu hỏi chưa dùng được trong Bảo Tàng';
  const e = toExhibit(q);
  if (!e) return 'Không tạo được hiện vật';
  if (!e.items.length) return 'Chưa có hiện vật nào';
  if (e.items.some(it => !String(it.text).trim() && !it.image)) return 'Có hiện vật để trống';
  switch (e.mode) {
    case 'pick': if (e.items.length < 2) return 'Cần ít nhất 2 hiện vật (phương án)'; if (!e.ans.length) return 'Chưa đánh dấu hiện vật đúng'; break;
    case 'match': case 'classify': if (e.labels.length < 2) return 'Cần ít nhất 2 tên gọi / nhóm'; if (e.items.length < 2) return 'Cần ít nhất 2 hiện vật'; break;
    case 'order': if (e.items.length < 2) return 'Cần ít nhất 2 hiện vật để sắp xếp'; break;
    case 'fill': if (!e.blanks) return 'Điền khuyết: đặt đáp án trong ngoặc vuông, ví dụ [Hà Nội]'; if (e.items.length < 2) return 'Điền khuyết: thêm từ gây nhiễu để có ít nhất 2 hiện vật'; if (e.ans.some(a => !a.length)) return 'Điền khuyết: quá nhiều từ, hãy bớt từ gây nhiễu'; break;
    case 'short': if (!e.ans.length) return 'Trả lời ngắn: cần ít nhất một đáp án chấp nhận'; break;
  }
  return '';
}
// Chấm nhiệm vụ kiến thức. Trả về { ratio (0..1), parts: [true/false…] }
export function gradeTask(e, a) {
  const arr = (x) => (Array.isArray(x) ? x : []);
  switch (e.mode) {
    case 'pick': {
      const c = [...new Set(arr(a).map(Number).filter(Number.isInteger))].sort((x, y) => x - y);
      const ans = [...new Set(e.ans)].sort((x, y) => x - y);
      if (!e.multi) return { ratio: c.length === 1 && ans.includes(c[0]) ? 1 : 0, parts: [] };
      const ok = c.length === ans.length && ans.every((v, i) => v === c[i]);
      if (ok) return { ratio: 1, parts: [] };
      const hit = c.filter(x => ans.includes(x)).length, bad = c.length - hit;
      return { ratio: Math.max(0, (hit - bad) / ans.length) * 0.5, parts: [] };
    }
    case 'tf': return { ratio: Number(a) === e.ans ? 1 : 0, parts: [] };
    case 'tfmulti': case 'match': case 'classify': {
      const v = arr(a); const parts = e.ans.map((x, i) => Number(v[i]) === x);
      return { ratio: parts.filter(Boolean).length / Math.max(1, parts.length), parts };
    }
    case 'order': {
      const v = arr(a).map(Number); const parts = e.ans.map((x, i) => v[i] === x);
      return { ratio: parts.filter(Boolean).length / Math.max(1, parts.length), parts };
    }
    case 'fill': {
      const v = arr(a); const parts = e.ans.map((acc, i) => acc.includes(Number(v[i])));
      return { ratio: parts.filter(Boolean).length / Math.max(1, parts.length), parts };
    }
    case 'short': {
      const s = foldVN(a); return { ratio: s && e.ans.some(x => foldVN(x) === s) ? 1 : 0, parts: [] };
    }
  }
  return { ratio: 0, parts: [] };
}
// Văn bản đáp án đúng (lời giải sau khi nộp, báo cáo)
export function answerText(e) {
  const txt = (i) => plain(e.items[i]?.text || '') || '(hình ảnh)';
  switch (e.mode) {
    case 'pick': return e.ans.map(txt).join(' + ');
    case 'tf': return e.labels[e.ans];
    case 'tfmulti': return e.items.map((it, i) => `${plain(it.text).slice(0, 60)} → ${e.labels[e.ans[i]]}`).join('; ');
    case 'match': case 'classify': return e.items.map((it, i) => `${txt(i).slice(0, 60)} → ${e.labels[e.ans[i]]}`).join('; ');
    case 'order': return e.items.map((it, i) => `${i + 1}. ${txt(i).slice(0, 50)}`).join('  ');
    case 'fill': return e.ans.map((acc, b) => `【${b + 1}】 ${acc.map(txt).join(' / ')}`).join('  ');
    case 'short': return e.ans.join(' | ');
  }
  return '';
}
// kiểu tủ trưng bày (chỉ để vẽ): tranh có khung, tủ kính, cuộn giấy (đoạn mã), bia đá (công thức), quả cầu, bình gốm
export const STYLES = ['vitrine', 'frame', 'scroll', 'tablet', 'orb', 'vase'];
export function exhibitStyle(it, salt = 0) {
  if (it.image) return 'frame';
  const s = String(it.text || '');
  if (/```/.test(s)) return 'scroll';
  if (/\$/.test(s)) return 'tablet';
  return ['vitrine', 'orb', 'vase', 'vitrine'][(hashSeed(s, salt) >>> 3) % 4];
}
// độ khó ước lượng để xếp vào vòng
export function difficulty(q) {
  const d = q.data || {}; let s = q.level || 1;
  if (d.media || /```|\$/.test(d.text || '') || (d.items || []).some(it => it.image) || (d.pairs || []).some(p => p.image)) s += 1;
  if (['multiple', 'order', 'fill', 'short', 'match'].includes(q.type)) s += 0.5;
  if (q.type === 'truefalse') s -= 0.5;
  return s;
}

// ---------------- Tiện ích ----------------
export function hashSeed(...xs) { let h = 2166136261; for (const x of xs) { const s = String(x); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } h ^= 0x9e37; } return h >>> 0; }
export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export function shuffled(arr, r) { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
export function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
export const speakable = (s) => String(s || '').replace(/\$[^$]*\$/g, ' công thức ').replace(/```[\s\S]*?```/g, ' đoạn mã ').replace(/[*_`#>\[\]{}【】]/g, '').replace(/\s+/g, ' ').trim();
export const plain = (s) => String(s || '').replace(/```[\s\S]*?```/g, m => m.replace(/```\w*\n?/g, '').trim()).replace(/[*_`]/g, '').replace(/\s+/g, ' ').trim();
export function foldVN(s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); }
const BAD_EXACT = ['lồn', 'cặc', 'buồi', 'địt', 'đụ', 'đéo', 'đếch', 'đĩ', 'óc chó', 'mặt lồn', 'con chó', 'thằng chó', 'đồ chó', 'ngu như', 'mẹ mày', 'bố mày', 'chết mẹ', 'vãi lồn', 'cứt'];
const BAD_FOLD = ['dm', 'dmm', 'dcm', 'dkm', 'dmcs', 'vl', 'vcl', 'vkl', 'clgt', 'cmm', 'cmn', 'dit', 'loz', 'lozz', 'fuck', 'fck', 'shit', 'bitch', 'dume', 'duma', 'dmay', 'ditme', 'occho', 'oc cho'];
export function hasBadWords(s) {
  const low = ' ' + String(s || '').normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ') + ' ';
  if (BAD_EXACT.some(w => low.includes(' ' + w + ' '))) return true;
  const f = ' ' + foldVN(s) + ' ';
  return BAD_FOLD.some(w => f.includes(' ' + w + ' '));
}
