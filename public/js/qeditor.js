// Trình soạn câu hỏi (Bảo Tàng Biến Mất): mỗi câu hỏi là một nhóm HIỆN VẬT (chữ, hình ảnh, công thức, đoạn mã) cùng nhiệm vụ kiến thức,
// giải thích và phòng trưng bày. Xem trước đúng như máy chủ sẽ bày hiện vật (POST /api/exhibit-preview).
import { $, $$, esc, api, toast, modal, icon, rich, renderMath, mediaHtml, TYPE_NAMES } from './common.js';
import * as G from './shared/gallery.mjs';
import { exhibitHtml } from './art.js';

const DEFAULTS = {
  single: () => ({ options: [{ text: '' }, { text: '' }, { text: '' }, { text: '' }], correct: 0 }),
  multiple: () => ({ options: [{ text: '' }, { text: '' }, { text: '' }, { text: '' }], correct: [0] }),
  truefalse: () => ({ correct: true }),
  tfgroup: () => ({ statements: [{ text: '', correct: true }, { text: '', correct: false }, { text: '', correct: true }] }),
  match: () => ({ pairs: [{ left: '', right: '' }, { left: '', right: '' }, { left: '', right: '' }] }),
  order: () => ({ items: ['', '', '', ''] }),
  fill: () => ({ distractors: [] }),
  short: () => ({ accepted: [''] }),
  dragdrop: () => ({ categories: ['Nhóm 1', 'Nhóm 2'], items: [{ text: '', cat: 0 }, { text: '', cat: 1 }, { text: '', cat: 0 }, { text: '', cat: 1 }] }),
};
const TEXT_LABEL = {
  single: 'Câu hỏi – mỗi phương án bên dưới là một hiện vật trưng bày', multiple: 'Câu hỏi – học sinh chọn nhiều hiện vật đúng',
  truefalse: 'Nhận định ghi trên hiện vật – học sinh chọn Đúng hoặc Sai', tfgroup: 'Yêu cầu chung (không bắt buộc)',
  match: 'Yêu cầu (không bắt buộc), ví dụ: Ghép mỗi hiện vật với tên gọi / công dụng', order: 'Quy luật sắp xếp, ví dụ: Sắp xếp các hành tinh theo khoảng cách tới Mặt Trời',
  fill: 'Câu có chỗ trống – đặt từ cần điền trong ngoặc vuông, ví dụ: Thiết bị [chuột] dùng để điều khiển con trỏ',
  short: 'Câu hỏi – học sinh gõ câu trả lời ngắn (nội dung này cũng là hiện vật trưng bày)',
  dragdrop: 'Yêu cầu (không bắt buộc), ví dụ: Đưa mỗi hiện vật vào đúng phòng',
};
const MODE_NOTE = {
  pick: 'Học sinh chạm chọn hiện vật đúng', tf: 'Học sinh chọn Đúng / Sai', tfmulti: 'Học sinh chọn Đúng / Sai cho từng hiện vật',
  match: 'Học sinh ghép từng hiện vật với tên gọi', classify: 'Học sinh đưa từng hiện vật vào nhóm', order: 'Học sinh chạm hiện vật theo đúng thứ tự',
  fill: 'Học sinh chọn hiện vật kiến thức còn thiếu cho từng chỗ trống', short: 'Học sinh gõ câu trả lời (không phân biệt hoa thường, dấu cách)',
};

async function upload(file) {
  const fd = new FormData(); fd.append('file', file);
  return api('/api/upload', { method: 'POST', body: fd });
}

// ---------- xem trước hiện vật ----------
function exHtml(r) {
  const e = r.exhibit; const right = new Set(e.mode === 'pick' ? e.ans : []);
  const lab = (i) => e.mode === 'match' || e.mode === 'classify' ? e.labels[e.ans[i]] : e.mode === 'tfmulti' ? e.labels[e.ans[i]] : e.mode === 'order' ? `Thứ tự ${i + 1}` : '';
  return `<div class="ex-prev">
    ${e.prompt ? `<div class="rich"><b>${rich(e.prompt)}</b></div>` : ''}${e.media ? mediaHtml(e.media) : ''}
    <div class="pv-row">${e.items.map((it, i) => `<div style="text-align:center">${exhibitHtml(it, { num: i + 1, style: e.styles?.[i], cls: right.has(i) ? 'pv-right' : '' })}${lab(i) ? `<small class="rich">${rich(String(lab(i)), { inline: true })}</small>` : right.has(i) ? `<small class="ok-txt">${icon('check')} đúng</small>` : ''}</div>`).join('')}</div>
    <div class="small"><b>Đáp án:</b> <span class="rich">${rich(r.answerText || '', { inline: true })}</span></div>
    <small class="muted">${e.items.length} hiện vật · ${esc(MODE_NOTE[e.mode] || '')}. Khi chơi, hiện vật được xáo trộn vị trí riêng cho mỗi học sinh và kết hợp với câu hỏi khác thành phòng trưng bày.</small></div>`;
}
export async function showPreview(q) {
  const m = modal(`<header><h2>Xem trước hiện vật</h2><button class="btn sm ghost" data-close>Đóng</button></header><div class="row small muted" style="margin-bottom:8px"><span class="badge l${q.level}">${['', 'Nhận biết', 'Thông hiểu', 'Vận dụng'][q.level] || ''}</span><span class="task-chip">${esc(G.TASKS[q.type]?.name || q.type)}</span><span>${q.points} điểm</span></div><div id="pvBox"><span class="muted">Đang chuẩn bị…</span></div><div id="pvExp" style="margin-top:10px"></div>`, { wide: true });
  try {
    const r = await api('/api/exhibit-preview', { method: 'POST', body: q });
    if (!r.ok) { $('#pvBox', m.el).innerHTML = `<p class="err">${esc(r.error)}</p>`; return; }
    $('#pvBox', m.el).innerHTML = exHtml(r);
    if (q.data.explanation) $('#pvExp', m.el).innerHTML = `<div class="rv-exp">${icon('bulb')} <b>Giải thích:</b> ${rich(q.data.explanation)}</div>`;
    renderMath(m.el);
  } catch (e) { $('#pvBox', m.el).innerHTML = `<p class="err">${esc(e.message)}</p>`; }
}

// ---------- trình soạn ----------
export function openEditor({ question = null, setId, onSaved, type = 'single' }) {
  let q = question ? JSON.parse(JSON.stringify(question)) : { type, level: 1, points: 100, time_limit: 60, data: { text: '', explanation: '', media: null, round: 0, ...DEFAULTS[type]() } };
  if (!DEFAULTS[q.type]) { q.type = 'single'; q.data = { ...q.data, ...DEFAULTS.single() }; }
  if (q.type === 'short' && !q.data.accepted?.length) q.data.accepted = [''];
  const MAX = G.MAX_ITEMS;
  const m = modal(`<header><h2>${question ? 'Sửa câu hỏi / hiện vật' : 'Thêm câu hỏi / hiện vật'}</h2><button class="btn sm ghost" data-close>Đóng</button></header><div id="edBody"></div><div id="edPv" style="margin-top:12px"></div>
    <div class="row" style="justify-content:flex-end;margin-top:14px;position:sticky;bottom:-18px;background:rgba(36,18,72,.97);padding:10px 0"><button class="btn ghost" id="edPrev">${icon('eye')} Xem trước</button><button class="btn ghost" data-close>Hủy</button><button class="btn green" id="edSave">${icon('check')} Lưu</button></div>`, { wide: true });
  const body = $('#edBody', m.el);

  const draw = () => {
    const d = q.data; const t = q.type;
    body.innerHTML = `
      <div class="grid3">
        <div><label class="f">Dạng nhiệm vụ kiến thức</label><select class="input" id="eType">${G.TASK_KEYS.map(k => `<option value="${k}" ${k === t ? 'selected' : ''}>${esc(G.TASKS[k].name)}</option>`).join('')}</select></div>
        <div><label class="f">Mức độ</label><select class="input" id="eLevel"><option value="1">Nhận biết</option><option value="2">Thông hiểu</option><option value="3">Vận dụng</option></select></div>
        <div class="row" style="gap:8px;flex-wrap:nowrap"><div class="grow"><label class="f">Phòng trưng bày</label><select class="input" id="eRound"><option value="0">Tự động</option>${G.ROUNDS.map((r, i) => `<option value="${i + 1}" ${d.round === i + 1 ? 'selected' : ''}>${i + 1}. ${esc(r.name)}</option>`).join('')}</select></div><div class="grow"><label class="f">Điểm kiến thức</label><input class="input" type="number" id="ePoints" min="0" max="10000" value="${q.points}"></div></div>
      </div>
      <div style="margin-top:12px"><label class="f">${esc(TEXT_LABEL[t] || 'Nội dung')}</label>
        <div class="row" style="gap:6px;margin-bottom:6px"><button class="icon-btn" data-ins="math">Chèn công thức $x^2$</button><button class="icon-btn" data-ins="block">Công thức khối $$…$$</button><button class="icon-btn" data-ins="code">Chèn đoạn mã</button><button class="icon-btn" data-ins="bold">In đậm</button></div>
        <textarea class="input" id="eText" rows="3">${esc(d.text || '')}</textarea></div>
      <div class="row" style="margin-top:8px"><label class="f" style="margin:0">${t === 'truefalse' || t === 'short' ? 'Hình ảnh trên hiện vật' : 'Hình ảnh / âm thanh / video kèm câu hỏi'} (không bắt buộc)</label>
        <label class="btn sm ghost">${icon('upload')} Tải tệp lên<input type="file" id="eFile" accept="image/*,audio/*,video/*" hidden></label>
        <input class="input" id="eUrl" placeholder="hoặc dán đường dẫn https://..." style="flex:1;min-width:200px" value="${esc(d.media?.url || '')}">
        ${d.media ? `<button class="icon-btn danger" id="eRmMedia">${icon('trash')} Gỡ</button>` : ''}</div>
      ${d.media ? `<div class="qmedia">${mediaHtml(d.media)}</div>` : ''}
      <div class="panel" style="margin-top:12px;background:rgba(0,0,0,.18)" id="eSpecific"></div>
      <div style="margin-top:12px"><label class="f">Giải thích (hiện cho học sinh ngay sau khi trả lời và khi bật đèn xem lại)</label><textarea class="input" id="eExp" rows="2">${esc(d.explanation || '')}</textarea></div>
      <div class="row" style="margin-top:8px"><label class="check"><input type="checkbox" id="eShuffle" ${d.shuffle !== false ? 'checked' : ''}> Xáo trộn thứ tự phương án / tên gọi cho mỗi học sinh</label></div>`;
    $('#eLevel', body).value = q.level;
    drawSpecific();
    $('#eType', body).onchange = (e) => {
      collect(); const nt = e.target.value; const keep = { text: q.data.text, explanation: q.data.explanation, media: q.data.media, round: q.data.round, shuffle: q.data.shuffle };
      const opts = q.data.options; q.type = nt; q.data = { ...keep, ...DEFAULTS[nt]() };
      if (opts && ['single', 'multiple'].includes(nt)) q.data.options = opts;
      draw();
    };
    $$('[data-ins]', body).forEach(b => b.onclick = () => {
      const ta = $('#eText', body); const s = ta.selectionStart, e = ta.selectionEnd; const sel = ta.value.slice(s, e);
      const ins = { math: `$${sel || 'x^2 + 1'}$`, block: `$$${sel || '\\frac{a}{b}'}$$`, code: `\n\`\`\`\n${sel || 'print("Xin chào")'}\n\`\`\`\n`, bold: `**${sel || 'chữ đậm'}**` }[b.dataset.ins];
      ta.setRangeText(ins, s, e, 'end'); ta.focus();
    });
    $('#eFile', body).onchange = async (e) => { const f = e.target.files[0]; if (!f) return; try { collect(); toast('Đang tải lên...'); const r = await upload(f); q.data.media = { type: r.type, url: r.url }; toast('Đã tải lên', 'ok'); draw(); } catch (err) { toast(err.message, 'err'); } };
    $('#eUrl', body).onchange = (e) => { collect(); const u = e.target.value.trim(); if (!u) q.data.media = null; else { const type = /\.(mp3|wav|ogg|m4a)(\?|$)/i.test(u) ? 'audio' : /\.(mp4|webm|mov)(\?|$)/i.test(u) ? 'video' : 'image'; q.data.media = { type, url: u }; } draw(); };
    const rm = $('#eRmMedia', body); if (rm) rm.onclick = () => { collect(); q.data.media = null; draw(); };
  };

  const imgBtn = (key, i, url) => `<label class="icon-btn" title="Hình ảnh hiện vật">${url ? `<img src="${esc(url)}" style="height:22px;border-radius:4px">` : icon('camera')}<input type="file" accept="image/*" data-img="${key}:${i}" hidden></label>${url ? `<button class="icon-btn" data-noimg="${key}:${i}" title="Gỡ hình">${icon('x')}</button>` : ''}`;
  const row = (inner, i) => `<div class="row" style="gap:6px;margin-bottom:6px;flex-wrap:nowrap" data-row="${i}">${inner}<button class="icon-btn" data-mv="${i}" title="Lên">${icon('up')}</button><button class="icon-btn danger" data-del="${i}" title="Xóa">${icon('trash')}</button></div>`;
  const max = (n, lim, what) => { if (n >= lim) { toast(`Tối đa ${lim} ${what}`, 'err'); return true; } return false; };
  function drawSpecific() {
    const box = $('#eSpecific', body); const d = q.data; const t = q.type;
    const listOps = (arr, min = 1) => {
      $$('[data-del]', box).forEach(b => b.onclick = () => { collect(); if (arr().length <= min) return toast(`Cần ít nhất ${min}`, 'err'); arr().splice(+b.dataset.del, 1); fixCorrect(); drawSpecific(); });
      $$('[data-mv]', box).forEach(b => b.onclick = () => { collect(); const i = +b.dataset.mv; const a = arr(); if (i > 0) { [a[i - 1], a[i]] = [a[i], a[i - 1]]; if (t === 'single' && (d.correct === i || d.correct === i - 1)) d.correct = d.correct === i ? i - 1 : i; if (t === 'multiple') d.correct = d.correct.map(c => c === i ? i - 1 : c === i - 1 ? i : c); } drawSpecific(); });
    };
    if (t === 'single' || t === 'multiple') {
      const multi = t === 'multiple';
      box.innerHTML = `<label class="f">Các hiện vật (phương án) – đánh dấu ${multi ? 'các hiện vật' : 'hiện vật'} đúng. Hiện vật có thể là chữ, hình ảnh, công thức $…$ hoặc đoạn mã. Tối đa ${MAX}.</label>` + d.options.map((o, i) => row(`<input type="${multi ? 'checkbox' : 'radio'}" name="corr" data-c="${i}" ${multi ? (d.correct.includes(i) ? 'checked' : '') : d.correct === i ? 'checked' : ''} style="width:22px;height:22px;accent-color:#3ddc84"><b>${i + 1}</b><input class="input" data-o="${i}" value="${esc(o.text)}" placeholder="Hiện vật ${i + 1}">${imgBtn('o', i, o.image)}`, i)).join('') + `<button class="btn sm ghost" id="addOpt">${icon('plus')} Thêm hiện vật</button>`;
      $('#addOpt', box).onclick = () => { collect(); if (max(d.options.length, MAX, 'hiện vật')) return; d.options.push({ text: '' }); drawSpecific(); };
      listOps(() => d.options, 2);
    } else if (t === 'truefalse') {
      box.innerHTML = `<label class="f">Nhận định trên hiện vật là</label><div class="row"><label class="check"><input type="radio" name="tf" value="1" ${d.correct ? 'checked' : ''}> Đúng</label><label class="check"><input type="radio" name="tf" value="0" ${!d.correct ? 'checked' : ''}> Sai</label></div><p class="muted small">Nội dung nhận định chính là hiện vật trưng bày; hình ảnh (nếu có) được in lên hiện vật.</p>`;
    } else if (t === 'tfgroup') {
      box.innerHTML = `<label class="f">Các nhận định – mỗi nhận định là một hiện vật, học sinh chọn Đúng hoặc Sai (tối đa ${MAX})</label>` + d.statements.map((s, i) => row(`<b>${i + 1}</b><input class="input" data-s="${i}" value="${esc(s.text)}" placeholder="Nhận định ${i + 1}"><select class="input" data-sc="${i}" style="width:90px"><option value="1" ${s.correct ? 'selected' : ''}>Đúng</option><option value="0" ${!s.correct ? 'selected' : ''}>Sai</option></select>`, i)).join('') + `<button class="btn sm ghost" id="addSt">${icon('plus')} Thêm nhận định</button>`;
      $('#addSt', box).onclick = () => { collect(); if (max(d.statements.length, MAX, 'nhận định')) return; d.statements.push({ text: '', correct: true }); drawSpecific(); };
      listOps(() => d.statements);
    } else if (t === 'fill') {
      const blanks = [...(d.text || '').matchAll(/\[([^\[\]]+)\]/g)].map(x => x[1]);
      box.innerHTML = `<label class="f">Các chỗ trống (tối đa 4) – từ cần điền trở thành hiện vật kiến thức</label>${blanks.length ? blanks.map((b, i) => `<div><span class="badge gold">【${i + 1}】</span> ${b.split('|').map(esc).join(' <span class="muted">hoặc</span> ')}</div>`).join('') : '<p class="muted">Chưa có chỗ trống. Hãy viết từ cần điền trong ngoặc vuông ngay trong nội dung.</p>'}
        <label class="f" style="margin-top:10px">Hiện vật gây nhiễu (mỗi dòng một từ, tối đa 5)</label><textarea class="input" id="eDis" rows="2" placeholder="bàn phím\nloa">${esc((d.distractors || []).join('\n'))}</textarea>`;
    } else if (t === 'short') {
      box.innerHTML = `<label class="f">Các đáp án được chấp nhận (tối đa 10) – không phân biệt chữ hoa/thường, dấu cách thừa; có thể thêm cách viết không dấu</label>` + d.accepted.map((a, i) => row(`<b>${i + 1}</b><input class="input" data-acc="${i}" value="${esc(a)}" placeholder="${i ? 'Cách viết khác' : 'Đáp án đúng'}">`, i)).join('') + `<button class="btn sm ghost" id="addAcc">${icon('plus')} Thêm cách viết</button>`;
      $('#addAcc', box).onclick = () => { collect(); if (max(d.accepted.length, 10, 'đáp án')) return; d.accepted.push(''); drawSpecific(); };
      listOps(() => d.accepted);
    } else if (t === 'match') {
      box.innerHTML = `<label class="f">Các cặp: vế trái là hiện vật (chữ, hình, công thức, đoạn mã), vế phải là tên gọi / công dụng / định nghĩa (tối đa ${MAX} cặp)</label>` + d.pairs.map((p, i) => row(`<input class="input" data-pl="${i}" value="${esc(p.left)}" placeholder="Hiện vật">${imgBtn('p', i, p.image)}<span>→</span><input class="input" data-pr="${i}" value="${esc(p.right)}" placeholder="Tên gọi / công dụng">`, i)).join('') + `<button class="btn sm ghost" id="addPair">${icon('plus')} Thêm cặp</button>`;
      $('#addPair', box).onclick = () => { collect(); if (max(d.pairs.length, MAX, 'cặp')) return; d.pairs.push({ left: '', right: '' }); drawSpecific(); };
      listOps(() => d.pairs, 2);
    } else if (t === 'dragdrop') {
      box.innerHTML = `<label class="f">Các nhóm / phòng – tối đa 6</label>` + d.categories.map((c, i) => `<div class="row" style="gap:6px;margin-bottom:6px;flex-wrap:nowrap"><b>${i + 1}</b><input class="input" data-cat="${i}" value="${esc(c)}"><button class="icon-btn danger" data-delc="${i}" title="Xóa">${icon('trash')}</button></div>`).join('') + `<button class="btn sm ghost" id="addCat">${icon('plus')} Thêm nhóm</button>
        <label class="f" style="margin-top:12px">Hiện vật và nhóm đúng – tối đa ${MAX} hiện vật (có thể dùng hình ảnh hoặc đoạn mã)</label>` + d.items.map((it, i) => row(`<input class="input" data-it="${i}" value="${esc(it.text)}" placeholder="Hiện vật ${i + 1}">${imgBtn('i', i, it.image)}<select class="input" data-itc="${i}" style="width:180px">${d.categories.map((c, ci) => `<option value="${ci}" ${it.cat === ci ? 'selected' : ''}>${esc(c || `Nhóm ${ci + 1}`)}</option>`).join('')}</select>`, i)).join('') + `<button class="btn sm ghost" id="addIt">${icon('plus')} Thêm hiện vật</button>`;
      $('#addCat', box).onclick = () => { collect(); if (max(d.categories.length, 6, 'nhóm')) return; d.categories.push(`Nhóm ${d.categories.length + 1}`); drawSpecific(); };
      $('#addIt', box).onclick = () => { collect(); if (max(d.items.length, MAX, 'hiện vật')) return; d.items.push({ text: '', cat: 0 }); drawSpecific(); };
      $$('[data-delc]', box).forEach(b => b.onclick = () => { collect(); const ci = +b.dataset.delc; if (d.categories.length <= 2) return toast('Cần ít nhất 2 nhóm', 'err'); d.categories.splice(ci, 1); d.items.forEach(it => { if (it.cat === ci) it.cat = 0; else if (it.cat > ci) it.cat--; }); drawSpecific(); });
      listOps(() => d.items);
    } else if (t === 'order') {
      box.innerHTML = `<label class="f">Các hiện vật theo ĐÚNG thứ tự của quy luật (tối đa ${MAX}) – khi chơi sẽ được xáo trộn</label>` + d.items.map((it, i) => row(`<span class="badge gold">${i + 1}</span><input class="input" data-ord="${i}" value="${esc(it)}">`, i)).join('') + `<button class="btn sm ghost" id="addOrd">${icon('plus')} Thêm hiện vật</button>`;
      $('#addOrd', box).onclick = () => { collect(); if (max(d.items.length, MAX, 'hiện vật')) return; d.items.push(''); drawSpecific(); };
      listOps(() => d.items, 2);
    }
    $$('[data-img]', box).forEach(inp => inp.onchange = async () => {
      const f = inp.files[0]; if (!f) return; collect(); const [k, i] = inp.dataset.img.split(':');
      try { toast('Đang tải lên...'); const r = await upload(f); if (r.type !== 'image') throw new Error('Chỉ dùng tệp hình ảnh'); listOf(k)[+i].image = r.url; drawSpecific(); } catch (e) { toast(e.message, 'err'); }
    });
    $$('[data-noimg]', box).forEach(b => b.onclick = () => { collect(); const [k, i] = b.dataset.noimg.split(':'); listOf(k)[+i].image = ''; drawSpecific(); });
  }
  const listOf = (k) => ({ o: q.data.options, p: q.data.pairs, i: q.data.items }[k]);
  function fixCorrect() {
    const d = q.data;
    if (q.type === 'single') d.correct = Math.min(d.correct, d.options.length - 1);
    if (q.type === 'multiple') d.correct = d.correct.filter(i => i < d.options.length);
  }
  function collect() {
    const d = q.data; const g = (s) => $(s, body);
    q.level = +g('#eLevel').value; q.points = +g('#ePoints').value; d.round = +g('#eRound').value; d.text = g('#eText').value; d.explanation = g('#eExp').value; d.shuffle = g('#eShuffle').checked;
    const t = q.type;
    if (t === 'single' || t === 'multiple') { $$('[data-o]', body).forEach(i => { d.options[+i.dataset.o].text = i.value; }); if (t === 'multiple') d.correct = $$('[data-c]', body).filter(c => c.checked).map(c => +c.dataset.c); else { const c = $$('[data-c]', body).find(c => c.checked); d.correct = c ? +c.dataset.c : 0; } }
    if (t === 'truefalse') d.correct = $$('[name=tf]', body).find(r => r.checked)?.value === '1';
    if (t === 'tfgroup') { $$('[data-s]', body).forEach(i => { d.statements[+i.dataset.s].text = i.value; }); $$('[data-sc]', body).forEach(s => { d.statements[+s.dataset.sc].correct = s.value === '1'; }); }
    if (t === 'fill' && g('#eDis')) d.distractors = g('#eDis').value.split('\n').map(s => s.trim()).filter(Boolean).slice(0, 5);
    if (t === 'short') $$('[data-acc]', body).forEach(i => { d.accepted[+i.dataset.acc] = i.value; });
    if (t === 'match') { $$('[data-pl]', body).forEach(i => { d.pairs[+i.dataset.pl].left = i.value; }); $$('[data-pr]', body).forEach(i => { d.pairs[+i.dataset.pr].right = i.value; }); }
    if (t === 'dragdrop') { $$('[data-cat]', body).forEach(i => { d.categories[+i.dataset.cat] = i.value; }); $$('[data-it]', body).forEach(i => { d.items[+i.dataset.it].text = i.value; }); $$('[data-itc]', body).forEach(s => { d.items[+s.dataset.itc].cat = +s.value; }); }
    if (t === 'order') $$('[data-ord]', body).forEach(i => { d.items[+i.dataset.ord] = i.value; });
  }
  const cleaned = () => {
    const c = JSON.parse(JSON.stringify(q)); const d = c.data;
    if (d.options) d.options = d.options.filter(o => o.text.trim() || o.image);
    if (d.statements) d.statements = d.statements.filter(s => s.text.trim());
    if (d.pairs) d.pairs = d.pairs.filter(p => (p.left.trim() || p.image) && p.right.trim());
    if (c.type === 'short') d.accepted = (d.accepted || []).map(s => s.trim()).filter(Boolean);
    if (c.type === 'order') d.items = d.items.filter(s => s.trim());
    if (c.type === 'dragdrop') d.items = d.items.filter(s => s.text.trim() || s.image);
    return c;
  };
  // xem trước trực tiếp ngay dưới trình soạn
  let pvT = null;
  const livePreview = () => { clearTimeout(pvT); pvT = setTimeout(async () => {
    collect(); const box = $('#edPv', m.el);
    try { const r = await api('/api/exhibit-preview', { method: 'POST', body: cleaned() }); box.innerHTML = r.ok ? `<label class="f">Học sinh sẽ thấy</label>${exHtml(r)}` : `<div class="ex-prev"><span class="err">${esc(r.error)}</span></div>`; renderMath(box); } catch { /* bỏ qua */ }
  }, 450); };
  draw(); livePreview();
  body.addEventListener('input', (e) => { if (e.target.id === 'eText' && q.type === 'fill') { clearTimeout(pvT); setTimeout(() => { collect(); drawSpecific(); }, 300); } livePreview(); });
  body.addEventListener('change', livePreview);
  body.addEventListener('click', (e) => { if (e.target.closest('button')) livePreview(); });
  $('#edPrev', m.el).onclick = () => { collect(); showPreview(cleaned()); };
  $('#edSave', m.el).onclick = async () => {
    collect(); const c = cleaned();
    try {
      const saved = question?.id ? await api(`/api/questions/${question.id}`, { method: 'PUT', body: c }) : await api(`/api/sets/${setId}/questions`, { method: 'POST', body: c });
      toast('Đã lưu câu hỏi', 'ok'); m.close(); onSaved && onSaved(saved);
    } catch (e) { toast(e.message, 'err'); }
  };
}
void TYPE_NAMES;
