// Nhập câu hỏi (nhóm hiện vật) hàng loạt từ Excel / CSV / văn bản dán từ Word, và tạo tệp Excel mẫu – Bảo Tàng Biến Mất.
'use strict';
const XLSX = require('xlsx');
const { normalizeQuestion } = require('./questions');

const TYPE_ALIASES = {
  dragdrop: ['phân loại', 'phan loai', 'dragdrop', 'kéo thả', 'keo tha', 'phân nhóm', 'phân loại khái niệm', 'phân loại đoạn mã'],
  truefalse: ['đúng/sai', 'đúng sai', 'dung/sai', 'dung sai', 'truefalse', 'đ/s'],
  tfgroup: ['nhiều nhận định', 'nhieu nhan dinh', 'tfgroup', 'tình huống đ/s', 'đúng sai nhiều ý', 'nhận định'],
  match: ['ghép cặp', 'ghep cap', 'match', 'nối cặp', 'noi cap', 'ghép', 'ghép hình'],
  order: ['sắp xếp', 'sap xep', 'order', 'thứ tự', 'quy trình', 'sắp xếp quy trình'],
  fill: ['điền khuyết', 'dien khuyet', 'fill', 'điền từ', 'hoàn thành', 'còn thiếu'],
  multiple: ['nhiều đáp án', 'nhieu dap an', 'multiple', 'nhiều lựa chọn', 'chọn nhiều'],
  single: ['trắc nghiệm', 'trac nghiem', 'một đáp án', 'mot dap an', 'single', 'chọn hiện vật'],
  short: ['trả lời ngắn', 'tra loi ngan', 'short', 'tự luận ngắn', 'điền đáp án'],
};
function parseType(s) {
  const t = String(s || '').trim().toLowerCase();
  if (!t) return null;
  for (const [k, arr] of Object.entries(TYPE_ALIASES)) if (k === t || arr.includes(t)) return k;
  for (const [k, arr] of Object.entries(TYPE_ALIASES)) if (arr.some(a => t.includes(a))) return k;
  return null;
}
function parseLevel(s) {
  const t = String(s || '').trim().toLowerCase();
  if (/^3|vận dụng|van dung|vd/.test(t)) return 3;
  if (/^2|thông hiểu|thong hieu|th/.test(t)) return 2;
  return 1;
}
const letterIdx = (s) => { const t = String(s).trim().toUpperCase(); if (/^[A-H]$/.test(t)) return t.charCodeAt(0) - 65; const n = parseInt(t, 10); return Number.isFinite(n) ? n - 1 : -1; };
const isTrue = (s) => /^(đ|d|đúng|dung|true|t|1|x|yes|có)$/i.test(String(s).trim());
function guessMedia(url) {
  url = String(url || '').trim();
  if (!url) return null;
  const type = /\.(mp3|wav|ogg|m4a|aac)(\?|$)/i.test(url) ? 'audio' : /\.(mp4|webm|mov|m4v)(\?|$)/i.test(url) ? 'video' : 'image';
  return { type, url };
}
// tách danh sách: xuống dòng hoặc dấu ; (dấu | dùng cho cách viết khác trong điền khuyết nên không tách)
const splitList = (s) => String(s || '').split(/\n|;/).map(x => x.trim()).filter(Boolean);
// “Bàn phím => Thiết bị vào” hoặc “Bàn phím -> 1”
const splitArrow = (s) => { const m = String(s).match(/^(.*?)\s*(?:=>|->|→|⇒)\s*(.*)$/); return m ? [m[1].trim(), m[2].trim()] : [String(s).trim(), '']; };
function gateIndex(cats, v) {
  const n = letterIdx(v); if (/^\d+$/.test(String(v).trim()) || /^[A-H]$/i.test(String(v).trim())) { if (n >= 0 && n < cats.length) return n; }
  const t = String(v).trim().toLowerCase(); return cats.findIndex(c => c.trim().toLowerCase() === t);
}

// Một bản ghi (dạng bảng) → câu hỏi đã chuẩn hóa
// r: { type, text, gates (phương án / nhóm), parcels (danh sách hiện vật), answer, distractors, explanation, level, points, round, media }
function inferType(r) {
  const arrows = r.parcels.filter(p => /=>|->|→|⇒/.test(p));
  if (r.parcels.length && r.gates.length) return 'dragdrop';
  if (r.parcels.length) { if (arrows.length && arrows.every(p => /^(đúng|sai|đ|s|true|false)$/i.test(splitArrow(p)[1]))) return 'tfgroup'; return arrows.length ? 'match' : 'order'; }
  if (/\[[^\]]+\]/.test(r.text)) return 'fill';
  if (!r.gates.length && /^(đúng|sai|đ|s|true|false)$/i.test(String(r.answer || '').trim())) return 'truefalse';
  if (r.gates.length) return String(r.answer || '').split(/[,;\s]+/).filter(Boolean).length > 1 ? 'multiple' : 'single';
  if (String(r.answer || '').trim()) return 'short';
  return null;
}
function rowToQuestion(r) {
  const type = parseType(r.type) || inferType(r);
  if (!type) throw new Error(`Không nhận ra dạng nhiệm vụ "${r.type || ''}"`);
  const data = { text: String(r.text || '').trim(), explanation: String(r.explanation || '').trim(), media: guessMedia(r.media), round: parseInt(r.round, 10) || 0 };
  const gates = r.gates; const parcels = r.parcels;
  switch (type) {
    case 'single': case 'multiple': {
      data.options = gates.map(g => ({ text: g }));
      const idx = String(r.answer || '').split(/[,;\s]+/).filter(Boolean).map(a => { const i = gateIndex(gates, a); return i; }).filter(i => i >= 0);
      if (!idx.length) throw new Error('Chưa có đáp án đúng (ví dụ: A hoặc A, C)');
      data.correct = type === 'multiple' ? idx : idx[0];
      break;
    }
    case 'truefalse': data.correct = isTrue(r.answer); break;
    case 'tfgroup': data.statements = parcels.map(p => { const [a, b] = splitArrow(p); return { text: a, correct: isTrue(b) }; }); break;
    case 'dragdrop': {
      data.categories = gates;
      data.items = parcels.map(p => { const [a, b] = splitArrow(p); const ci = gateIndex(gates, b); if (ci < 0) throw new Error(`Hiện vật “${a}”: không có nhóm “${b}”`); return { text: a, cat: ci }; });
      break;
    }
    case 'match': data.pairs = parcels.map(p => { const [a, b] = splitArrow(p); return { left: a, right: b }; }); break;
    case 'order': data.items = parcels.length ? parcels : gates; break;
    case 'fill': data.distractors = splitList(r.distractors); break;
    case 'short': data.accepted = String(r.answer || '').split('|').map(x => x.trim()).filter(Boolean); break;
  }
  return normalizeQuestion({ type, level: parseLevel(r.level), points: parseInt(r.points, 10) || 100, time_limit: 40, data });
}

function cell(row, ...names) {
  for (const n of names) {
    const key = Object.keys(row).find(k => k.trim().toLowerCase() === n.toLowerCase());
    if (key && row[key] !== '' && row[key] != null) return row[key];
  }
  return '';
}
function parseSheetRows(rows) {
  const out = []; const errors = [];
  rows.forEach((row, i) => {
    const text = cell(row, 'Nội dung', 'Câu hỏi', 'Nội dung / Câu hỏi', 'Question', 'Noi dung');
    const type = cell(row, 'Dạng', 'Dạng nhiệm vụ', 'Dạng câu hỏi', 'Type');
    const gatesCol = cell(row, 'Phương án / Nhóm', 'Phương án', 'Nhóm', 'Cổng giao hàng', 'Cổng', 'Gates');
    const optCols = ['Phương án A', 'Phương án B', 'Phương án C', 'Phương án D', 'Phương án E', 'Phương án F'].map(c => cell(row, c)).filter(x => String(x).trim());
    const gates = optCols.length ? optCols.map(String) : splitList(gatesCol);
    const parcels = splitList(cell(row, 'Hiện vật', 'Các hiện vật', 'Kiện hàng', 'Mục', 'Items'));
    if (!String(text).trim() && !parcels.length && !String(type).trim()) return;
    try {
      out.push(rowToQuestion({ type, text, gates, parcels, answer: cell(row, 'Đáp án', 'Đáp án đúng', 'Answer'), distractors: cell(row, 'Từ gây nhiễu', 'Gây nhiễu', 'Distractors'),
        explanation: cell(row, 'Giải thích', 'Lời giải', 'Explanation'), level: cell(row, 'Mức độ', 'Level'), points: cell(row, 'Điểm', 'Points'), round: cell(row, 'Vòng', 'Round'),
        media: cell(row, 'Hình ảnh / video (URL)', 'Hình ảnh (URL)', 'Media URL', 'Media') }));
    } catch (e) { errors.push(`Dòng ${i + 2}: ${e.message}`); }
  });
  return { questions: out, errors };
}

// Văn bản dán từ Word. Mỗi lô bắt đầu bằng “Câu 1:”. Các dòng nhận biết:
//   A. … / B. …          phương án (= hiện vật) của trắc nghiệm
//   Đáp án: B  (hoặc A, C / Đúng / Sai / đáp án trả lời ngắn, nhiều cách viết cách nhau dấu |)
//   Dạng: Phân loại       (không bắt buộc – tự nhận ra)
//   Nhóm: Thiết bị vào; Thiết bị ra
//   Hiện vật: Bàn phím => Thiết bị vào     (mỗi dòng một hiện vật; nối cặp: Vế trái => Vế phải; nhận định: … => Đúng)
//   Gây nhiễu: từ 1; từ 2   (điền khuyết)
//   Giải thích: …   Mức độ: …   Vòng: 1..3
function parseQuestionText(text) {
  const lines = String(text).replace(/\r/g, '').split('\n').map(l => l.replace(/\u00a0/g, ' ').trimEnd());
  const blocks = []; let cur = null;
  for (const line of lines) {
    const m = line.match(/^\s*(?:Câu|Cau|Question)\s*(\d+)\s*[:.)\-]?\s*(.*)$/i);
    if (m) { cur = { head: m[2], lines: [] }; blocks.push(cur); continue; }
    if (cur) cur.lines.push(line);
  }
  const questions = []; const errors = [];
  blocks.forEach((b, bi) => {
    const r = { type: '', text: [b.head], gates: [], parcels: [], answer: '', distractors: '', explanation: '', level: '', round: '', starred: [] };
    let key = 'text';
    for (const raw of b.lines) {
      const line = raw.trim(); if (!line) continue; let m;
      if ((m = line.match(/^\*?\s*([A-H])[.)]\s+(.*)$/))) { if (raw.trim().startsWith('*')) r.starred.push(m[1]); r.gates.push(m[2].trim()); key = null; continue; }
      if ((m = line.match(/^(?:Đáp án|Dap an|ĐA)\s*[:：]\s*(.*)$/i))) { r.answer = m[1].trim(); key = null; continue; }
      if ((m = line.match(/^(?:Dạng|Dang)\s*[:：]\s*(.*)$/i))) { r.type = m[1]; key = null; continue; }
      if ((m = line.match(/^(?:Cổng|Cong|Nhóm|Nhom)\s*[:：]\s*(.*)$/i))) { r.gates.push(...splitList(m[1])); key = null; continue; }
      if ((m = line.match(/^(?:Hiện vật|Hien vat|Kiện|Kiện hàng|Mục)\s*[:：]\s*(.*)$/i))) { r.parcels.push(...splitList(m[1])); key = 'parcels'; continue; }
      if ((m = line.match(/^(?:Gây nhiễu|Gay nhieu|Từ gây nhiễu)\s*[:：]\s*(.*)$/i))) { r.distractors = m[1]; key = null; continue; }
      if ((m = line.match(/^(?:Giải thích|Giai thich|Lời giải)\s*[:：]\s*(.*)$/i))) { r.explanation = m[1]; key = 'explanation'; continue; }
      if ((m = line.match(/^(?:Mức độ|Muc do)\s*[:：]\s*(.*)$/i))) { r.level = m[1]; key = null; continue; }
      if ((m = line.match(/^(?:Vòng|Vong)\s*[:：]\s*(.*)$/i))) { r.round = m[1]; key = null; continue; }
      if (key === 'text') r.text.push(line); else if (key === 'explanation') r.explanation += ' ' + line; else if (key === 'parcels') r.parcels.push(...splitList(line));
    }
    if (!r.answer && r.starred.length) r.answer = r.starred.join(', ');
    try { questions.push(rowToQuestion({ ...r, text: r.text.join('\n').trim() })); }
    catch (e) { errors.push(`Câu ${bi + 1}: ${e.message}`); }
  });
  return { questions, errors, found: blocks.length > 0 };
}
function parseWordText(text) {
  const q = parseQuestionText(text);
  if (!q.found) q.errors.push('Không tìm thấy câu hỏi nào. Mỗi câu bắt đầu bằng "Câu 1:".');
  return { questions: q.questions, errors: q.errors };
}

function parseWorkbook(buffer, filename = '') {
  // CSV (không phải tệp nén ZIP/OLE của Excel) được đọc như văn bản UTF-8 để giữ đúng dấu tiếng Việt
  const isBinary = buffer[0] === 0x50 && buffer[1] === 0x4b || buffer[0] === 0xd0 && buffer[1] === 0xcf;
  const wb = !isBinary || /\.csv$/i.test(filename)
    ? XLSX.read(buffer.toString('utf8').replace(/^\ufeff/, ''), { type: 'string' })
    : XLSX.read(buffer, { type: 'buffer' });
  const out = { questions: [], errors: [] };
  for (const name of wb.SheetNames) {
    if (/hướng dẫn|huong dan|guide/i.test(name)) continue;
    const r = parseSheetRows(XLSX.utils.sheet_to_json(wb.Sheets[name], { defval: '' }));
    out.questions.push(...r.questions); out.errors.push(...r.errors.map(e => wb.SheetNames.length > 1 ? `[${name}] ${e}` : e));
  }
  return out;
}

// Tệp Word .docx: giải nén (thư viện xlsx có sẵn bộ đọc ZIP) rồi lấy văn bản theo từng đoạn
function docxToText(buffer) {
  const zip = XLSX.CFB.read(buffer, { type: 'buffer' });
  const i = zip.FullPaths.findIndex(p => /(^|\/)word\/document\.xml$/i.test(p)); const entry = i >= 0 ? zip.FileIndex[i] : null;
  if (!entry) throw new Error('Không đọc được tệp Word (.docx).');
  const xml = Buffer.from(entry.content).toString('utf8');
  const dec = (t) => t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
  return xml.split(/<\/w:p>/).map(p => {
    let out = ''; const runs = p.match(/<w:r[ >][\s\S]*?<\/w:r>/g) || [];
    for (const r of runs) { if (/<w:tab\/>/.test(r)) out += ' '; if (/<w:br\/>/.test(r)) out += '\n'; const ts = r.match(/<w:t[^>]*>[\s\S]*?<\/w:t>/g) || []; out += ts.map(t => dec(t.replace(/<[^>]+>/g, ''))).join(''); }
    return out;
  }).join('\n');
}

const HEADERS = ['STT', 'Dạng', 'Nội dung', 'Phương án / Nhóm', 'Hiện vật', 'Đáp án', 'Từ gây nhiễu', 'Giải thích', 'Mức độ', 'Vòng', 'Điểm', 'Hình ảnh / video (URL)'];
function templateWorkbook() {
  const rows = [
    [1, 'Trắc nghiệm', 'Hiện vật nào là thiết bị dùng để nhập chữ vào máy tính?', 'Bàn phím; Loa; Máy chiếu; Tai nghe', '', 'A', '', 'Bàn phím là thiết bị vào.', 'Nhận biết', '', 100, ''],
    [2, 'Phân loại', 'Thiết bị vào hay thiết bị ra?', 'Thiết bị vào; Thiết bị ra; Vừa vào vừa ra', 'Bàn phím => Thiết bị vào\nChuột => Thiết bị vào\nMáy in => Thiết bị ra\nLoa => Thiết bị ra\nMàn hình cảm ứng => Vừa vào vừa ra', '', '', 'Thiết bị vào đưa thông tin vào máy; thiết bị ra đưa kết quả ra.', 'Nhận biết', 1, 100, ''],
    [3, 'Đúng/Sai', 'Ổ cứng là thiết bị lưu trữ dữ liệu.', '', '', 'Đúng', '', 'Ổ cứng lưu dữ liệu lâu dài.', 'Nhận biết', '', 100, ''],
    [4, 'Nhiều nhận định', 'An toàn trên Internet', '', 'Không chia sẻ mật khẩu => Đúng\nBấm mọi đường link lạ => Sai', '', '', 'Giữ bí mật mật khẩu, cẩn thận với link lạ.', 'Nhận biết', '', 100, ''],
    [5, 'Nối cặp', 'Ghép thiết bị mạng với công dụng', '', 'Router => Chuyển dữ liệu giữa các mạng\nWi-Fi => Kết nối không dây\nCáp mạng => Đường truyền có dây', '', '', 'Router dẫn đường cho dữ liệu; Wi-Fi không dây; cáp có dây.', 'Thông hiểu', 2, 100, ''],
    [6, 'Sắp xếp', 'Sắp xếp đơn vị dung lượng từ nhỏ đến lớn', '', 'Bit\nByte\nKilôbyte\nMêgabyte', '', '', '1 byte = 8 bit; 1 KB ≈ 1024 byte…', 'Thông hiểu', '', 100, ''],
    [7, 'Điền khuyết', 'Lệnh [print] dùng để hiển thị dữ liệu ra màn hình.', '', '', '', 'input; if; for', 'print() in ra màn hình.', 'Thông hiểu', '', 100, ''],
    [8, 'Nhiều đáp án', 'Thiết bị nào là thiết bị lưu trữ?', 'USB; Ổ cứng; Loa; Thẻ nhớ', '', 'A, B, D', '', 'Loa là thiết bị ra.', 'Vận dụng', 3, 100, ''],
    [9, 'Trả lời ngắn', 'Đơn vị nhỏ nhất dùng để lưu trữ thông tin là gì?', '', '', 'Bit | bít', '', 'Bit (0 hoặc 1) là đơn vị nhỏ nhất.', 'Vận dụng', 3, 100, ''],
  ];
  const ws = XLSX.utils.aoa_to_sheet([HEADERS, ...rows]);
  ws['!cols'] = [5, 14, 40, 34, 46, 12, 16, 40, 11, 6, 6, 24].map(w => ({ wch: w }));
  const guide = [
    ['HƯỚNG DẪN NHẬP CÂU HỎI – BẢO TÀNG BIẾN MẤT'],
    [''],
    ['Cột', 'Cách điền'],
    ['Dạng', 'Trắc nghiệm, Nhiều đáp án, Đúng/Sai, Nhiều nhận định, Nối cặp, Sắp xếp, Điền khuyết, Trả lời ngắn, Phân loại.'],
    ['Nội dung', 'Câu hỏi. Đúng/Sai: chính là nhận định trên hiện vật. Điền khuyết: đặt đáp án trong ngoặc vuông, ví dụ “Thủ đô là [Hà Nội]”. Trả lời ngắn: câu hỏi.'],
    ['Phương án / Nhóm', 'Trắc nghiệm / Nhiều đáp án: các phương án (mỗi phương án là một hiện vật trưng bày). Phân loại: các nhóm. Cách nhau dấu ; hoặc xuống dòng (tối đa 8).'],
    ['Hiện vật', 'Mỗi dòng (hoặc cách nhau dấu ;) một hiện vật. Phân loại: “Hiện vật => Tên nhóm”. Nối cặp: “Hiện vật => Tên gọi / công dụng / định nghĩa”. Nhiều nhận định: “Nhận định => Đúng/Sai”. Sắp xếp: liệt kê theo ĐÚNG thứ tự.'],
    ['Đáp án', 'Trắc nghiệm: A (hoặc số 1). Nhiều đáp án: A, C. Đúng/Sai: Đúng hoặc Sai. Trả lời ngắn: đáp án, nhiều cách viết cách nhau dấu | (không phân biệt hoa thường, dấu cách thừa).'],
    ['Từ gây nhiễu', 'Chỉ cho Điền khuyết: các hiện vật sai thêm vào (cách nhau dấu ;).'],
    ['Vòng', 'Không bắt buộc: 1 = Phòng Ký Ức, 2 = Phòng Gương Bí Ẩn, 3 = Phòng Hộp Bí Ẩn. Để trống = tự xếp theo độ khó.'],
    ['Hình ảnh / video', 'Đường dẫn https://… (có thể tải tệp lên trong trang soạn). Ảnh cho từng hiện vật thêm trong trang soạn.'],
    [''],
    ['Công thức toán đặt trong $...$ (LaTeX). Đoạn mã đặt giữa ``` và ```. Mỗi câu hỏi tạo ra một nhóm hiện vật trong phòng trưng bày.'],
  ];
  const ws2 = XLSX.utils.aoa_to_sheet(guide);
  ws2['!cols'] = [{ wch: 18 }, { wch: 130 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Câu hỏi');
  XLSX.utils.book_append_sheet(wb, ws2, 'Hướng dẫn');
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
}

module.exports = { docxToText, parseWorkbook, parseWordText, templateWorkbook, HEADERS, rowToQuestion };
