// Dạng nhiệm vụ của Bảo Tàng Biến Mất: chuẩn hóa dữ liệu giáo viên gửi lên, mã hóa mã hiện vật, tạo văn bản đáp án.
// Mỗi câu hỏi được gallery.mjs chuyển thành một nhóm hiện vật trưng bày + nhiệm vụ kiến thức.
'use strict';
const crypto = require('crypto');
const P = require('../public/js/shared/gallery.mjs');

// Khóa bí mật để mã hóa mã hiện vật (học sinh không đoán được vị trí / đáp án từ mã); lưu trong thư mục dữ liệu
function loadSecret() {
  if (process.env.TOKEN_SECRET) return process.env.TOKEN_SECRET;
  const fs = require('fs'); const path = require('path');
  const dir = process.env.DATA_DIR || path.join(__dirname, '..', 'data'); const file = path.join(dir, '.token-secret');
  try { return fs.readFileSync(file, 'utf8').trim(); } catch { }
  const s = crypto.randomBytes(24).toString('hex');
  try { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(file, s, { mode: 0o600 }); } catch { }
  return s;
}
const SECRET = loadSecret();

const TYPES = {
  single: 'Trắc nghiệm – chọn hiện vật đúng',
  multiple: 'Nhiều đáp án – chọn nhiều hiện vật',
  truefalse: 'Đúng hoặc sai',
  tfgroup: 'Nhiều nhận định đúng/sai',
  match: 'Nối cặp (hiện vật – tên gọi, công dụng, định nghĩa)',
  order: 'Sắp xếp hiện vật theo quy luật',
  fill: 'Điền khuyết (chọn hiện vật còn thiếu)',
  short: 'Trả lời ngắn',
  dragdrop: 'Phân loại hiện vật vào nhóm',
};
const LEVELS = { 1: 'Nhận biết', 2: 'Thông hiểu', 3: 'Vận dụng' };

const str = (v, max = 5000) => (v == null ? '' : String(v)).slice(0, max);
const clampInt = (v, lo, hi, d) => { const n = parseInt(v, 10); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
const okUrl = (u) => { u = str(u, 1000).trim(); return /^(\/uploads\/|\/mau\/|https?:\/\/)/.test(u) ? u : ''; };

function normMedia(m) {
  if (!m || !m.url) return null;
  const type = ['image', 'audio', 'video'].includes(m.type) ? m.type : 'image';
  const url = okUrl(m.url);
  return url ? { type, url } : null;
}
function parseBlanks(text) {
  const blanks = [];
  const display = String(text || '').replace(/\[([^\[\]]+)\]/g, (_, inner) => { blanks.push(inner.split('|').map(s => s.trim()).filter(Boolean)); return `{{${blanks.length - 1}}}`; });
  return { display, blanks };
}

// Chuẩn hoá dữ liệu câu hỏi do giáo viên gửi lên. Ném lỗi tiếng Việt nếu sai.
function normalizeQuestion(input) {
  const type = input.type;
  if (!TYPES[type]) throw new Error('Dạng nhiệm vụ không hợp lệ');
  const d = input.data || {};
  const out = { type, level: clampInt(input.level, 1, 3, 1), points: clampInt(input.points, 0, 10000, 100), time_limit: clampInt(input.time_limit, 5, 3600, 30) };
  const data = {
    text: str(d.text, 10000),
    media: normMedia(d.media),
    explanation: str(d.explanation, 10000),
    round: clampInt(d.round, 0, 3, 0), // 0 = tự xếp vòng theo độ khó
    shuffle: d.shuffle !== false,
  };
  const needText = !['dragdrop', 'match', 'order', 'tfgroup'].includes(type);
  if (needText && !data.text.trim()) throw new Error(type === 'fill' ? 'Điền khuyết: hãy nhập câu có chỗ trống' : 'Nội dung câu hỏi không được để trống');
  const opts = (arr) => (Array.isArray(arr) ? arr : []).map(o => ({
    text: str(typeof o === 'string' ? o : o && o.text, 500),
    image: typeof o === 'object' && o && o.image ? okUrl(o.image) : '',
  })).filter(o => o.text.trim() || o.image);

  switch (type) {
    case 'single': {
      data.options = opts(d.options);
      if (data.options.length < 2) throw new Error('Cần ít nhất 2 phương án (hiện vật)');
      if (data.options.length > P.MAX_ITEMS) throw new Error(`Tối đa ${P.MAX_ITEMS} phương án`);
      data.correct = clampInt(d.correct, 0, data.options.length - 1, 0);
      break;
    }
    case 'multiple': {
      data.options = opts(d.options);
      if (data.options.length < 2) throw new Error('Cần ít nhất 2 phương án (hiện vật)');
      if (data.options.length > P.MAX_ITEMS) throw new Error(`Tối đa ${P.MAX_ITEMS} phương án`);
      data.correct = [...new Set((d.correct || []).map(Number).filter(i => i >= 0 && i < data.options.length))].sort();
      if (!data.correct.length) throw new Error('Đánh dấu ít nhất một phương án đúng');
      break;
    }
    case 'truefalse': data.correct = d.correct === true || d.correct === 'true'; break;
    case 'tfgroup': {
      data.statements = (d.statements || []).map(s => ({ text: str(s.text, 1000), correct: !!s.correct })).filter(s => s.text.trim());
      if (data.statements.length < 1) throw new Error('Cần ít nhất 1 nhận định');
      if (data.statements.length > P.MAX_ITEMS) throw new Error(`Tối đa ${P.MAX_ITEMS} nhận định`);
      break;
    }
    case 'fill': {
      const { blanks } = parseBlanks(data.text);
      if (!blanks.length) throw new Error('Điền khuyết: đặt đáp án trong ngoặc vuông, ví dụ: Thủ đô của Việt Nam là [Hà Nội]');
      data.distractors = (Array.isArray(d.distractors) ? d.distractors : String(d.distractors || '').split(/\n|;/)).map(x => str(x, 200).trim()).filter(Boolean).slice(0, 5);
      break;
    }
    case 'match': {
      data.pairs = (d.pairs || []).map(p => ({ left: str(p.left, 500), right: str(p.right, 200), image: okUrl(p.image) })).filter(p => (p.left.trim() || p.image) && p.right.trim());
      if (data.pairs.length < 2) throw new Error('Cần ít nhất 2 cặp');
      if (data.pairs.length > P.MAX_ITEMS) throw new Error(`Tối đa ${P.MAX_ITEMS} cặp`);
      if (!data.text.trim()) data.text = 'Ghép mỗi hiện vật với tên gọi, công dụng hoặc định nghĩa';
      break;
    }
    case 'dragdrop': {
      data.categories = (d.categories || []).map(c => str(c, 120)).filter(c => c.trim());
      if (data.categories.length < 2) throw new Error('Cần ít nhất 2 nhóm phân loại');
      if (data.categories.length > 6) throw new Error('Tối đa 6 nhóm phân loại');
      data.items = (d.items || []).map(it => ({ text: str(it.text, 500), image: okUrl(it.image), cat: clampInt(it.cat, 0, data.categories.length - 1, 0) })).filter(it => it.text.trim() || it.image);
      if (data.items.length < 2) throw new Error('Cần ít nhất 2 hiện vật');
      if (data.items.length > P.MAX_ITEMS) throw new Error(`Tối đa ${P.MAX_ITEMS} hiện vật`);
      if (!data.text.trim()) data.text = 'Đưa mỗi hiện vật vào đúng nhóm';
      break;
    }
    case 'order': {
      data.items = (d.items || []).map(s => str(typeof s === 'string' ? s : s.text, 500)).filter(s => s.trim());
      if (data.items.length < 2) throw new Error('Cần ít nhất 2 hiện vật');
      if (data.items.length > P.MAX_ITEMS) throw new Error(`Tối đa ${P.MAX_ITEMS} hiện vật để sắp xếp`);
      if (!data.text.trim()) data.text = 'Sắp xếp các hiện vật theo đúng thứ tự';
      break;
    }
    case 'short': {
      data.accepted = (Array.isArray(d.accepted) ? d.accepted : String(d.accepted || '').split('|')).map(x => str(x, 200).trim()).filter(Boolean).slice(0, 10);
      if (!data.accepted.length) throw new Error('Trả lời ngắn: cần ít nhất một đáp án chấp nhận');
      break;
    }
  }
  out.data = data;
  const issue = P.exhibitIssue(out);
  if (issue) throw new Error(issue);
  return out;
}

function tok(qkey, kind, i) {
  return crypto.createHmac('sha256', SECRET).update(`${qkey}|${kind}|${i}`).digest('base64url').slice(0, 10);
}

// Văn bản đáp án (báo cáo, tổng kết)
function answerText(q) {
  const e = P.toExhibit(q); return e ? P.answerText(e) : '';
}

module.exports = { TYPES, LEVELS, normalizeQuestion, answerText, parseBlanks, tok };
