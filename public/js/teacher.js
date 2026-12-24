// Trang quản lý của giáo viên – Bảo Tàng Biến Mất: tài khoản, ngân hàng câu hỏi (mỗi câu hỏi là một nhóm hiện vật: hình ảnh, khái niệm, công thức, đoạn mã),
// nhập Excel/CSV/Word, kiểm tra bộ, tạo phòng (số phòng trưng bày, số câu, số bệ, thời gian quan sát / trả lời, độ khó, tình huống), lịch sử và báo cáo xuất Excel/CSV/PDF
import { $, $$, esc, api, toast, modal, confirmBox, icon, rich, renderMath, TYPE_NAMES, LEVEL_NAMES, fmtTime, copyText } from './common.js';
import { openEditor, showPreview } from './qeditor.js';
import * as G from './shared/gallery.mjs';

const app = $('#app'); let me = null; let meta = null; let portraits = {};
const qRowText = (q) => rich(q.data.text || '', { inline: true });

import('./art.js').then(m => { portraits.g = m.guideSvg(120, 'happy'); G.AVATAR_KEYS.slice(0, 5).forEach((k, i) => { portraits['a' + i] = m.avatarSvg(k, 120, ['#ff5fa2', '#3fa9f5', '#ffc83d', '#7ee06a', '#a855f7'][i]); }); if (!me) renderAuth(); }).catch(() => {});

async function boot() {
  meta = await api('/api/meta');
  try { me = await api('/api/auth/me'); } catch { me = null; }
  window.addEventListener('hashchange', route);
  route();
}
function setNav(k) { $$('[data-nav]').forEach(a => a.classList.toggle('on', a.dataset.nav === k)); }
function route() {
  document.querySelectorAll('.modal-back').forEach(m => m.remove());
  if (!me) return renderAuth();
  $('#topbar').classList.remove('hidden'); $('#who').textContent = me.name;
  const h = location.hash.slice(1) || 'bo-cau-hoi'; const [page, id] = h.split('/');
  loadActive();
  if (page === 'bo' && id) { setNav('bo'); return renderSet(+id); }
  if (page === 'lich-su') { setNav('lich'); return renderHistory(); }
  if (page === 'bao-cao' && id) { setNav('lich'); return renderReport(+id); }
  if (page === 'tai-khoan') { setNav('tai'); return renderAccount(); }
  setNav('bo'); renderSets();
}
$('#logout').onclick = async () => { await api('/api/auth/logout', { method: 'POST' }); location.hash = ''; location.reload(); };

async function loadActive() {
  try {
    const list = await api('/api/rooms/active');
    $('#activeRooms').innerHTML = list.length ? `<div class="active-banner"><div class="panel"><b>Phòng đang mở:</b>${list.map(r => `<a class="btn sm green" href="/trinh-chieu?code=${r.code}" target="_blank">${icon('play')} ${esc(r.title)} – mã ${r.code} (${r.players} HS)</a>`).join('')}</div></div>` : '';
  } catch { /* bỏ qua */ }
}

// ---------- đăng nhập / đăng ký ----------
function renderAuth(tab = 'login') {
  $('#topbar').classList.add('hidden'); $('#activeRooms').innerHTML = '';
  app.innerHTML = `<div class="auth-wrap">
    <div class="auth-hero"><div class="mu-logo"><span class="l1">BẢO TÀNG</span><span class="l2">BIẾN MẤT</span><span class="l3">Thử thách siêu trí nhớ</span></div>
      <div class="heroes">${Object.keys(portraits).map(k => `${portraits[k]}`).join('')}</div>
      <p class="muted">Trò chơi ôn tập 5–7 phút cho cả lớp trong một bảo tàng kỳ bí. Thầy cô biến hình ảnh, khái niệm, công thức, đoạn mã thành hiện vật trưng bày. Học sinh quan sát – đèn tắt – hiện vật biến mất, thay đổi hoặc hóa thành hộp bí ẩn. Học sinh khôi phục bảo tàng bằng trí nhớ rồi làm nhiệm vụ kiến thức về chính các hiện vật: trắc nghiệm, đúng/sai, ghép cặp, phân loại, sắp xếp, điền khuyết, trả lời ngắn. Điểm ghi nhớ và điểm kiến thức tính riêng; không ai bị loại.</p></div>
    <div class="panel fancy"><div class="tabs"><button data-t="login" class="${tab === 'login' ? 'on' : ''}">Đăng nhập</button><button data-t="reg" class="${tab === 'reg' ? 'on' : ''}">Đăng ký giáo viên</button></div>
      <form id="authForm" class="stack">
        ${tab === 'reg' ? '<div><label class="f">Họ và tên</label><input class="input" name="name" required maxlength="80"></div><div><label class="f">Trường (không bắt buộc)</label><input class="input" name="school" maxlength="120"></div>' : ''}
        <div><label class="f">Email</label><input class="input" name="email" type="email" required autocomplete="email" autocapitalize="off" spellcheck="false"></div>
        <div><label class="f">Mật khẩu</label><div class="pw-wrap"><input class="input" name="password" id="pwIn" type="password" required minlength="6" autocomplete="${tab === 'reg' ? 'new-password' : 'current-password'}" autocapitalize="off" autocorrect="off" spellcheck="false"><button type="button" class="pw-eye" id="pwEye" aria-label="Hiện mật khẩu">Hiện</button></div><small class="muted" id="pwWarn"></small></div>
        <button class="btn gold lg" style="width:100%">${tab === 'reg' ? 'Tạo tài khoản' : 'Đăng nhập'}</button>
        <p class="muted small center">Học sinh không cần tài khoản – chỉ cần mã phòng. <a href="/play">Vào trang học sinh</a></p>
      </form></div></div>`;
  $$('.tabs button').forEach(b => b.onclick = () => renderAuth(b.dataset.t));
  $('#pwEye').onclick = () => { const i = $('#pwIn'); const show = i.type === 'password'; i.type = show ? 'text' : 'password'; $('#pwEye').textContent = show ? 'Ẩn' : 'Hiện'; };
  $('#pwIn').oninput = () => { $('#pwWarn').textContent = /[^\x20-\x7e]/.test($('#pwIn').value) ? 'Mật khẩu đang có chữ có dấu – kiểm tra bàn phím tiếng Việt (Telex/VNI) nếu không cố ý.' : ''; };
  $('#authForm').onsubmit = async (e) => {
    e.preventDefault(); const f = Object.fromEntries(new FormData(e.target));
    try { await api(tab === 'reg' ? '/api/auth/register' : '/api/auth/login', { method: 'POST', body: f }); me = await api('/api/auth/me'); toast(tab === 'reg' ? 'Chào mừng thầy cô! Hai bảo tàng mẫu đã được tạo.' : 'Đăng nhập thành công', 'ok'); route(); }
    catch (err) { toast(err.message, 'err'); }
  };
}

// ---------- danh sách bộ câu hỏi ----------
let filterState = { q: '', subject: '', grade: '', topic: '' };
async function renderSets() {
  const sets = await api('/api/sets');
  const uniq = (k) => [...new Set(sets.map(s => s[k]).filter(Boolean))].sort();
  app.innerHTML = `<div class="row between"><h1>Ngân hàng câu hỏi</h1><div class="row"><a class="btn ghost" href="/api/import/template">${icon('download')} Tải tệp Excel mẫu</a><button class="btn gold" id="newSet">${icon('plus')} Tạo bộ câu hỏi</button></div></div>
    <div class="filters"><input class="input" id="fQ" placeholder="Tìm theo tên, chủ đề, bài học..." value="${esc(filterState.q)}" style="flex:1">
      ${['subject', 'grade', 'topic'].map(k => `<select class="input" data-f="${k}"><option value="">${{ subject: 'Tất cả môn học', grade: 'Tất cả khối lớp', topic: 'Tất cả chủ đề' }[k]}</option>${uniq(k).map(v => `<option ${filterState[k] === v ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select>`).join('')}</div>
    <div class="sets-grid" id="setsGrid"></div>`;
  const draw = () => {
    const f = filterState; const q = f.q.toLowerCase();
    const list = sets.filter(s => (!f.subject || s.subject === f.subject) && (!f.grade || s.grade === f.grade) && (!f.topic || s.topic === f.topic) && (!q || [s.title, s.topic, s.lesson, s.subject, s.description].join(' ').toLowerCase().includes(q)));
    $('#setsGrid').innerHTML = list.map(s => `<div class="panel set-card"><h3>${esc(s.title)}</h3><div class="tags">${s.subject ? `<span class="badge">${esc(s.subject)}</span>` : ''}${s.grade ? `<span class="badge">${esc(s.grade)}</span>` : ''}${s.topic ? `<span class="badge">${esc(s.topic)}</span>` : ''}${s.lesson ? `<span class="badge">${esc(s.lesson)}</span>` : ''}</div>
      <div class="muted small">${s.count} câu hỏi • cập nhật ${fmtTime(s.updated_at)}</div>
      <div class="acts"><button class="btn sm green" data-play="${s.id}" ${s.count ? '' : 'disabled'}>${icon('play')} Tạo phòng chơi</button><a class="btn sm" href="#bo/${s.id}">${icon('edit')} Soạn</a><button class="icon-btn" data-dup="${s.id}" title="Sao chép">${icon('dup')}</button><button class="icon-btn danger" data-del="${s.id}" title="Xóa">${icon('trash')}</button></div></div>`).join('') || '<div class="empty panel">Chưa có bộ câu hỏi nào phù hợp.</div>';
    $$('[data-play]').forEach(b => b.onclick = () => api(`/api/sets/${b.dataset.play}`).then(full => roomSetup(+b.dataset.play, { ...full, count: full.questions.length })).catch(e => toast(e.message, 'err')));
    $$('[data-dup]').forEach(b => b.onclick = async () => { await api(`/api/sets/${b.dataset.dup}/duplicate`, { method: 'POST' }); toast('Đã sao chép bộ câu hỏi', 'ok'); renderSets(); });
    $$('[data-del]').forEach(b => b.onclick = async () => { if (await confirmBox('Xóa bộ này và toàn bộ câu hỏi bên trong? Lịch sử các buổi chơi vẫn được giữ.', 'Xóa')) { await api(`/api/sets/${b.dataset.del}`, { method: 'DELETE' }); toast('Đã xóa', 'ok'); renderSets(); } });
  };
  $('#fQ').oninput = (e) => { filterState.q = e.target.value; draw(); };
  $$('[data-f]').forEach(s => s.onchange = () => { filterState[s.dataset.f] = s.value; draw(); });
  $('#newSet').onclick = () => setMetaDialog(null);
  draw();
}
function setMetaDialog(set) {
  const s = set || {};
  const m = modal(`<header><h2>${set ? 'Thông tin bộ câu hỏi' : 'Tạo bộ câu hỏi mới'}</h2><button class="btn sm ghost" data-close>Đóng</button></header>
    <form id="smf" class="stack"><div><label class="f">Tên bộ *</label><input class="input" name="title" required value="${esc(s.title || '')}"></div>
    <div class="grid2"><div><label class="f">Môn học</label><input class="input" name="subject" list="subjects" value="${esc(s.subject || '')}"></div><div><label class="f">Khối lớp</label><input class="input" name="grade" list="grades" value="${esc(s.grade || '')}"></div>
    <div><label class="f">Chủ đề</label><input class="input" name="topic" value="${esc(s.topic || '')}"></div><div><label class="f">Bài học</label><input class="input" name="lesson" value="${esc(s.lesson || '')}"></div></div>
    <div><label class="f">Mô tả</label><textarea class="input" name="description" rows="2">${esc(s.description || '')}</textarea></div>
    <div class="row" style="justify-content:flex-end"><button class="btn gold">Lưu</button></div></form>
    <datalist id="subjects">${['Toán', 'Tin học', 'Khoa học tự nhiên', 'Vật lí', 'Hóa học', 'Sinh học', 'Công nghệ', 'Khoa học', 'Tự nhiên và Xã hội', 'Ngữ văn', 'Tiếng Anh', 'Lịch sử', 'Địa lí'].map(x => `<option>${x}</option>`).join('')}</datalist>
    <datalist id="grades">${[...Array(12)].map((_, i) => `<option>Lớp ${i + 1}</option>`).join('')}</datalist>`);
  $('#smf', m.el).onsubmit = async (e) => {
    e.preventDefault(); const f = Object.fromEntries(new FormData(e.target));
    try { if (set) { await api(`/api/sets/${set.id}`, { method: 'PUT', body: f }); m.close(); renderSet(set.id); } else { const r = await api('/api/sets', { method: 'POST', body: f }); m.close(); location.hash = `bo/${r.id}`; } toast('Đã lưu', 'ok'); }
    catch (err) { toast(err.message, 'err'); }
  };
}


// ---------- soạn bộ câu hỏi ----------
function rowBadges(q) {
  const d = q.data; const b = [];
  b.push(`<span class="task-chip">${esc(G.TASKS[q.type]?.short || q.type)}</span>`);
  const issue = G.exhibitIssue(q);
  if (!issue) { const e = G.toExhibit(q); b.push(`<span class="badge">${e.items.length} hiện vật${['match', 'classify'].includes(e.mode) ? ` · ${e.labels.length} ${e.mode === 'match' ? 'tên gọi' : 'nhóm'}` : ''}</span>`); }
  if (d.round) b.push(`<span class="badge">Phòng ${d.round}: ${esc(G.roundInfo(d.round - 1).name)}</span>`);
  if (d.media) b.push('<span class="badge">có hình/video</span>');
  if (!d.explanation) b.push('<span class="badge warn-b">thiếu giải thích</span>');
  if (issue) b.push(`<span class="badge warn-b">${esc(issue)}</span>`);
  return b.join('');
}
async function renderSet(id) {
  let set;
  try { set = await api(`/api/sets/${id}`); } catch (e) { toast(e.message, 'err'); location.hash = 'bo-cau-hoi'; return; }
  const qs = set.questions; const nEx = qs.reduce((a, q) => a + (G.exhibitIssue(q) ? 0 : G.toExhibit(q).items.length), 0);
  app.innerHTML = `<div class="row between"><div><a href="#bo-cau-hoi" class="muted">← Ngân hàng câu hỏi</a><h1 style="margin-top:4px">${esc(set.title)}</h1>
      <div class="row small">${[set.subject, set.grade, set.topic, set.lesson].filter(Boolean).map(x => `<span class="badge">${esc(x)}</span>`).join('')}<span class="muted">${qs.length} câu hỏi • ${nEx} hiện vật</span></div></div>
    <div class="row"><button class="btn ghost" id="editMeta">${icon('edit')} Thông tin</button><button class="btn green" id="playSet" ${qs.length ? '' : 'disabled'}>${icon('play')} Tạo phòng chơi</button></div></div>
    <div class="panel" style="margin:14px 0"><div class="row">
      <button class="btn gold" id="addQ">${icon('plus')} Thêm câu hỏi / hiện vật</button>
      <button class="btn blue" id="impFile">${icon('upload')} Nhập Excel / CSV</button>
      <button class="btn blue" id="impWord">${icon('book')} Dán từ Word</button>
      <a class="btn ghost" href="/api/import/template">${icon('download')} Tệp Excel mẫu</a>
      <button class="btn ghost" id="bulkSet">Đặt điểm hàng loạt</button>
      <button class="btn ghost" id="practice">${icon('link')} Link tự học</button>
      <button class="btn purple" id="chkSet">${icon('check')} Kiểm tra bộ</button>
    </div></div>
    <div id="qList">${qs.length ? '' : '<div class="empty panel">Bộ chưa có câu hỏi nào. Bấm “Thêm câu hỏi / hiện vật” hoặc nhập từ Excel/Word.</div>'}</div>`;
  const list = $('#qList');
  list.innerHTML += qs.map((q, i) => `<div class="q-row" draggable="true" data-id="${q.id}"><span class="num" title="Kéo để đổi thứ tự">${i + 1}</span><div class="body"><div class="txt rich">${qRowText(q)}</div>
      <div class="row small" style="gap:6px;margin-top:4px"><span class="badge l${q.level}">${LEVEL_NAMES[q.level]}</span>${rowBadges(q)}<span class="muted">${q.points} điểm</span></div></div>
      <div class="acts"><button class="icon-btn" data-up="${i}" title="Lên">${icon('up')}</button><button class="icon-btn" data-dn="${i}" title="Xuống">${icon('down')}</button><button class="icon-btn" data-pv="${i}" title="Xem trước">${icon('eye')}</button><button class="icon-btn" data-ed="${i}" title="Sửa">${icon('edit')}</button><button class="icon-btn" data-cp="${q.id}" title="Sao chép">${icon('dup')}</button><button class="icon-btn danger" data-rm="${q.id}" title="Xóa">${icon('trash')}</button></div></div>`).join('');
  renderMath(list);
  const saveOrder = async (ids) => { await api(`/api/sets/${id}/order`, { method: 'PUT', body: { ids } }); renderSet(id); };
  const ids = qs.map(q => q.id);
  $$('[data-up]').forEach(b => b.onclick = () => { const i = +b.dataset.up; if (i > 0) { [ids[i - 1], ids[i]] = [ids[i], ids[i - 1]]; saveOrder(ids); } });
  $$('[data-dn]').forEach(b => b.onclick = () => { const i = +b.dataset.dn; if (i < ids.length - 1) { [ids[i + 1], ids[i]] = [ids[i], ids[i + 1]]; saveOrder(ids); } });
  let dragId = null;
  $$('.q-row').forEach(r => {
    r.ondragstart = () => { dragId = +r.dataset.id; };
    r.ondragover = (e) => { e.preventDefault(); r.classList.add('drag-over'); };
    r.ondragleave = () => r.classList.remove('drag-over');
    r.ondrop = (e) => { e.preventDefault(); r.classList.remove('drag-over'); const to = ids.indexOf(+r.dataset.id); const from = ids.indexOf(dragId); if (from < 0 || from === to) return; ids.splice(from, 1); ids.splice(to, 0, dragId); saveOrder(ids); };
  });
  $$('[data-pv]').forEach(b => b.onclick = () => showPreview(qs[+b.dataset.pv]));
  $$('[data-ed]').forEach(b => b.onclick = () => openEditor({ question: qs[+b.dataset.ed], setId: id, onSaved: () => renderSet(id) }));
  $$('[data-cp]').forEach(b => b.onclick = async () => { await api(`/api/questions/${b.dataset.cp}/duplicate`, { method: 'POST' }); toast('Đã sao chép', 'ok'); renderSet(id); });
  $$('[data-rm]').forEach(b => b.onclick = async () => { if (await confirmBox('Xóa câu hỏi này?', 'Xóa')) { await api(`/api/questions/${b.dataset.rm}`, { method: 'DELETE' }); renderSet(id); } });
  $('#editMeta').onclick = () => setMetaDialog(set);
  $('#playSet').onclick = () => roomSetup(id, { ...set, count: qs.length, questions: qs });
  $('#addQ').onclick = () => {
    const m = modal(`<header><h2>Chọn dạng nhiệm vụ kiến thức</h2><button class="btn sm ghost" data-close>Đóng</button></header><p class="muted small">Mỗi câu hỏi trở thành một nhóm hiện vật trưng bày trong phòng. Học sinh quan sát, ghi nhớ vị trí, khôi phục bảo tàng rồi làm nhiệm vụ kiến thức về chính các hiện vật đó.</p>
      <div class="type-grid">${G.TASK_KEYS.map(k => `<button data-t="${k}"><b>${esc(G.TASKS[k].name)}</b><small class="muted">${esc(TASK_HINT[k] || '')}</small></button>`).join('')}</div>`, { wide: true });
    $$('[data-t]', m.el).forEach(b => b.onclick = () => { m.close(); openEditor({ setId: id, question: null, type: b.dataset.t, onSaved: () => renderSet(id) }); });
  };
  $('#chkSet').onclick = () => roomCheck(id, meta.defaults);
  $('#impFile').onclick = () => importDialog(id, 'file');
  $('#impWord').onclick = () => importDialog(id, 'word');
  $('#bulkSet').onclick = () => {
    const m = modal(`<header><h2>Áp dụng cho tất cả</h2><button class="btn sm ghost" data-close>Đóng</button></header><div class="grid2"><div><label class="f">Điểm kiến thức mỗi câu hỏi – để trống nếu giữ nguyên</label><input class="input" id="bP" type="number" min="0"></div></div><div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn gold" id="bOk">Áp dụng</button></div>`);
    $('#bOk', m.el).onclick = async () => { await api(`/api/sets/${id}/bulk-update`, { method: 'POST', body: { points: $('#bP', m.el).value } }); m.close(); toast('Đã cập nhật', 'ok'); renderSet(id); };
  };
  $('#practice').onclick = async () => {
    const enabled = !!set.practice_enabled;
    const m = modal(`<header><h2>Chế độ tự học</h2><button class="btn sm ghost" data-close>Đóng</button></header><p>Học sinh tự tham quan bảo tàng một mình: quan sát, khôi phục hiện vật, trả lời câu hỏi và xem giải thích ngay. Kết quả chỉ gửi cho thầy cô.</p>
      <label class="check"><input type="checkbox" id="pEn" ${enabled ? 'checked' : ''}> Bật link tự học cho bộ này</label><div id="pLink" style="margin-top:10px"></div><h3 style="margin-top:14px">Lượt tự học gần đây</h3><div id="pAtt" class="scroll" style="max-height:240px"></div>`);
    const show = async (en) => {
      const r = await api(`/api/sets/${id}/practice`, { method: 'POST', body: { enabled: en } }); set.practice_enabled = en ? 1 : 0;
      $('#pLink', m.el).innerHTML = en ? `<div class="row"><input class="input" readonly value="${esc(r.url)}" style="flex:1"><button class="btn sm gold" id="pCopy">Sao chép</button></div>` : '<p class="muted">Link đang tắt.</p>';
      const c = $('#pCopy', m.el); if (c) c.onclick = () => copyText(r.url).then(() => toast('Đã sao chép', 'ok'));
    };
    $('#pEn', m.el).onchange = (e) => show(e.target.checked);
    if (enabled) show(true);
    const att = await api(`/api/sets/${id}/practice-attempts`);
    $('#pAtt', m.el).innerHTML = att.length ? `<table class="tbl"><tr><th>Học sinh</th><th>Đúng (nhớ + hiểu)</th><th>Điểm</th><th>Thời gian</th></tr>${att.map(a => `<tr><td>${esc(a.name)} ${a.student_code ? `<small class="muted">${esc(a.student_code)}</small>` : ''}</td><td>${a.correct}/${a.total}</td><td>${Math.round(a.knowledge)}</td><td>${fmtTime(a.created_at)}</td></tr>`).join('')}</table>` : '<p class="muted">Chưa có lượt tự học.</p>';
  };
}
const TASK_HINT = {
  single: 'Mỗi phương án là một hiện vật – chọn 1 hiện vật đúng', multiple: 'Chọn nhiều hiện vật đúng',
  truefalse: 'Một nhận định trên hiện vật: Đúng / Sai', tfgroup: 'Nhiều nhận định, mỗi nhận định một hiện vật',
  match: 'Ghép hiện vật (hình, khái niệm, công thức, đoạn mã) với tên gọi, công dụng, định nghĩa', order: 'Sắp xếp hiện vật theo quy luật (thời gian, kích thước, quy trình…)',
  fill: 'Câu có chỗ trống – chọn hiện vật kiến thức còn thiếu', short: 'Học sinh gõ câu trả lời ngắn (chấp nhận nhiều cách viết)',
  dragdrop: 'Phân loại hiện vật vào các phòng / nhóm',
};

function importDialog(setId, mode) {
  const m = modal(`<header><h2>${mode === 'file' ? 'Nhập câu hỏi từ Excel / CSV' : 'Dán nội dung từ Word'}</h2><button class="btn sm ghost" data-close>Đóng</button></header>
    ${mode === 'file' ? `<p class="muted">Dùng <a href="/api/import/template">tệp Excel mẫu</a>: mỗi dòng là một câu hỏi (một nhóm hiện vật) với các cột Dạng, Nội dung, Phương án / Nhóm, Hiện vật, Đáp án, Từ gây nhiễu, Giải thích, Mức độ, Vòng, Điểm, Hình ảnh. Hỗ trợ 9 dạng: trắc nghiệm, nhiều đáp án, đúng/sai, nhiều nhận định, ghép cặp, phân loại, sắp xếp, điền khuyết, trả lời ngắn. Tệp .xlsx, .xls, .csv (UTF-8), .ods.</p><label class="btn blue">${icon('upload')} Chọn tệp<input type="file" id="impF" accept=".xlsx,.xls,.csv,.ods,.txt" hidden></label>`
      : `<p class="muted small">Mỗi câu bắt đầu bằng <b>Câu 1:</b> nội dung. Trắc nghiệm dùng <b>A.</b> <b>B.</b> … và <b>Đáp án:</b> B · phân loại: <b>Nhóm:</b> Thiết bị vào; Thiết bị ra rồi mỗi dòng <b>Hiện vật:</b> Bàn phím => Thiết bị vào (ghép cặp: Vế trái => Vế phải) · trả lời ngắn: <b>Đáp án:</b> Hà Nội | Ha Noi · điền khuyết: đặt đáp án trong [ngoặc vuông] · <b>Giải thích:</b> … · <b>Mức độ:</b> 1–3 · <b>Vòng:</b> 1–3.</p>
      <textarea class="input mono" id="impT" rows="12" placeholder="Câu 1: Phân loại thiết bị\nNhóm: Thiết bị vào; Thiết bị ra\nHiện vật: Bàn phím => Thiết bị vào\nHiện vật: Màn hình => Thiết bị ra\nGiải thích: Thiết bị vào đưa dữ liệu vào máy tính, thiết bị ra đưa kết quả ra.\n\nCâu 2: Thủ đô của Việt Nam là thành phố nào?\nĐáp án: Hà Nội | Ha Noi"></textarea><div class="row" style="justify-content:space-between;margin-top:8px"><label class="btn ghost">${icon('upload')} Hoặc chọn tệp Word (.docx)<input type="file" id="impF" accept=".docx,.txt" hidden></label><button class="btn blue" id="impParse">Phân tích</button></div>`}
    <div id="impRes" style="margin-top:12px"></div>`, { wide: true });
  const showRes = (r) => {
    const qs = r.questions;
    $('#impRes', m.el).innerHTML = `${r.errors.length ? `<div class="panel" style="border-color:var(--red)"><b>Có ${r.errors.length} lỗi:</b><ul>${r.errors.slice(0, 30).map(e => `<li>${esc(e)}</li>`).join('')}</ul></div>` : ''}
      <h3>Xem trước: ${qs.length} câu hỏi hợp lệ (${qs.reduce((a, q) => a + (G.exhibitIssue(q) ? 0 : G.toExhibit(q).items.length), 0)} hiện vật)</h3><div class="scroll" style="max-height:320px">${qs.map((q, i) => `<div class="q-row"><span class="num">${i + 1}</span><div class="body"><div class="txt rich">${qRowText(q)}</div><div class="row small" style="gap:6px"><span class="badge l${q.level}">${LEVEL_NAMES[q.level]}</span>${rowBadges(q)}</div></div><button class="icon-btn" data-pvi="${i}">${icon('eye')}</button></div>`).join('')}</div>
      <div class="row" style="justify-content:flex-end;margin-top:10px;gap:8px">${qs.length ? `<button class="btn gold" id="impSave">Thêm ${qs.length} câu hỏi vào bộ</button>` : ''}</div>`;
    renderMath($('#impRes', m.el));
    $$('[data-pvi]', m.el).forEach(b => b.onclick = () => showPreview(qs[+b.dataset.pvi]));
    const s = $('#impSave', m.el); if (s) s.onclick = async () => { try { const x = await api(`/api/sets/${setId}/questions/bulk`, { method: 'POST', body: { questions: qs } }); toast(`Đã thêm ${x.added} câu hỏi`, 'ok'); m.close(); renderSet(setId); } catch (e) { toast(e.message, 'err'); } };
  };
  $('#impF', m.el).onchange = async (e) => { const f = e.target.files[0]; if (!f) return; const fd = new FormData(); fd.append('file', f); try { showRes(await api('/api/import/parse', { method: 'POST', body: fd })); } catch (err) { toast(err.message, 'err'); } };
  if (mode !== 'file') $('#impParse', m.el).onclick = async () => { try { showRes(await api('/api/import/parse', { method: 'POST', body: { text: $('#impT', m.el).value } })); } catch (err) { toast(err.message, 'err'); } };
}

// ---------- kiểm tra bộ & tạo phòng ----------
const qsOf = (o) => Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== '').map(([k, v]) => `${k}=${encodeURIComponent(Array.isArray(v) ? v.join(',') : typeof v === 'boolean' ? (v ? 1 : 0) : v)}`).join('&');
async function roomCheck(setId, { silent, ...o } = {}) {
  let r; try { r = await api(`/api/sets/${setId}/room-check?${qsOf(o)}`); } catch (e) { toast(e.message, 'err'); return null; }
  if (silent) return r;
  const nT = Object.values(r.byType).filter(Boolean).length;
  const m = modal(`<header><h2>Kiểm tra bộ câu hỏi</h2><button class="btn sm ghost" data-close>Đóng</button></header>
    <div class="tiles"><div class="panel tile"><b>${r.usable}</b>câu hỏi dùng được</div><div class="panel tile"><b>${r.exhibits}</b>hiện vật</div><div class="panel tile"><b>${nT}/${G.TASK_KEYS.length}</b>dạng nhiệm vụ</div><div class="panel tile"><b>${r.skipped.length}</b>câu chưa dùng được</div></div>
    <div class="row small" style="gap:6px;margin:8px 0">${G.TASK_KEYS.map(k => `<span class="badge ${r.byType[k] ? '' : 'warn-b'}">${esc(G.TASKS[k].short)}: ${r.byType[k] || 0}</span>`).join('')}</div>
    ${!r.usable ? '<div class="panel warn-box"><b>Cần ít nhất 1 câu hỏi hợp lệ để mở bảo tàng.</b></div>' : r.unused.length ? `<div class="panel warn-box">${r.unused.length} câu hỏi chưa được xếp vào phòng nào với cài đặt hiện tại (tăng số phòng hoặc số câu mỗi phòng để dùng thêm).</div>` : `<div class="panel ok-box">${icon('check')} Bảo tàng sẵn sàng mở cửa.</div>`}
    <h3>Dự kiến các phòng trưng bày</h3><div class="plan-check">${r.plan.map(x => `<div class="r-${x.key}"><b>Phòng ${x.round}: ${esc(x.name)}</b><small>${x.exhibits} bệ trưng bày · ${x.items.length} câu hỏi · ${esc(x.mem)}${x.event ? ` · tình huống: ${esc(G.EVENTS[x.event]?.name || x.event)}` : ''}</small>${x.items.map(it => `<div class="small">#${it.index} <span class="task-chip">${esc(G.TASKS[it.type]?.short || it.type)}</span> ${it.items} hiện vật · ${esc(it.text || '')}</div>`).join('')}</div>`).join('')}</div>
    ${r.skipped.length ? `<h3>Câu hỏi chưa dùng được (${r.skipped.length})</h3><ul>${r.skipped.slice(0, 40).map(x => `<li>Câu <b>${x.index}</b> (${esc(TYPE_NAMES[x.type] || x.type)}): ${esc(x.reason)}</li>`).join('')}</ul>` : ''}`, { wide: true });
  renderMath(m.el); return r;
}
function roomSetup(setId, set) {
  const d = meta.defaults; const T = meta.timing || G.DEFAULTS;
  const sw = (k, label, desc = '') => `<div class="opt-line"><div><b>${label}</b>${desc ? `<div class="muted small">${desc}</div>` : ''}</div><label class="switch"><input type="checkbox" data-s="${k}" ${d[k] ? 'checked' : ''}><span></span></label></div>`;
  const num = (k, label, desc, min, max, step = 1) => `<div class="opt-line"><div><b>${label}</b><div class="muted small">${desc}</div></div><input class="input" type="number" data-n="${k}" value="${d[k]}" min="${min}" max="${max}" step="${step}" style="width:100px"></div>`;
  let chk = null; let timer = 0;
  const m = modal(`<header><h2>Mở bảo tàng: ${esc(set?.title || '')}</h2><button class="btn sm ghost" data-close>Đóng</button></header>
    <div class="room-setup">
      <div class="panel" id="chkBox"><span class="muted">Đang kiểm tra bộ câu hỏi…</span></div>
      <div class="muted small">Chương trình: vào phòng (${T.joinSec}s) → hướng dẫn (${T.introSec}s) → mỗi phòng trưng bày: mở cửa (${T.briefSec}s) → quan sát → tắt đèn (${T.darkSec}s) → khôi phục bảo tàng & trả lời câu hỏi → bật đèn xem lại (${T.revealSec}s) → bảo tàng thức tỉnh (${T.awakenSec}s) → công bố kết quả (${T.resultsSec}s). Mỗi học sinh có cách bày hiện vật riêng; nhớ sai không bị loại.</div>
      <label class="f">Thời lượng buổi chơi</label><div class="mode-cards four" id="minPick">
        ${[5, 6, 7].map(n => `<label><input type="radio" name="minutes" value="${n}" ${d.minutes === n ? 'checked' : ''}><b>${n} phút</b><span class="muted small">Gợi ý ${G.suggestRounds(n, d.observeSec, d.answerSec)} phòng</span></label>`).join('')}
        <label><input type="radio" name="minutes" value="custom"><b>Tùy chỉnh</b><span class="muted small"><input class="input" type="number" id="minCustom" min="3" max="30" value="10" style="width:80px"> phút</span></label></div>
      <label class="f">Độ khó ghi nhớ</label><div class="mode-cards" id="diffPick">${Object.entries(G.DIFFICULTY).map(([k, v]) => `<label><input type="radio" name="difficulty" value="${k}" ${d.difficulty === k ? 'checked' : ''}><b>${esc(v.name)}</b><span class="muted small">${v.k} hiện vật biến mất / thay đổi mỗi phòng · thời gian quan sát ×${v.obs}</span></label>`).join('')}</div>
      ${num('rounds', 'Số phòng trưng bày (vòng)', `Mặc định ${T.rounds} phòng: ${G.ROUNDS.map(r => r.name).join(' → ')} (tối đa ${G.MAX_ROUNDS})`, 1, G.MAX_ROUNDS)}
      ${num('perRound', 'Số câu hỏi mỗi phòng', 'Mỗi câu hỏi là một nhóm hiện vật và một nhiệm vụ kiến thức (1–4)', 1, 4)}
      ${num('exhibits', 'Số bệ trưng bày mỗi phòng', 'Số hiện vật học sinh phải ghi nhớ (4–8)', 4, 8)}
      ${num('observeSec', 'Thời gian quan sát (giây)', `Mặc định ${T.observeSec} giây, nhân theo độ khó`, 5, 60)}
      ${num('answerSec', 'Thời gian khôi phục & trả lời mỗi phòng (giây)', `Mặc định ${T.answerSec} giây`, 20, 300)}
      <label class="f">Mức độ được dùng (bỏ trống = tất cả)</label><div class="row" id="lvPick">${[1, 2, 3].map(l => `<label class="check"><input type="checkbox" data-lv="${l}" ${(d.levels || []).includes(l) ? 'checked' : ''}> ${esc(LEVEL_NAMES[l])}</label>`).join('')}</div>
      <div class="panel warn-box" id="estBox"></div>
      <div class="opt-line"><div><b>Tên lớp trên màn trình chiếu</b><div class="muted small">Ví dụ 7A. Để trống nếu không muốn hiện.</div></div><input class="input" data-t="className" maxlength="20" placeholder="7A" style="width:120px"></div>
      ${sw('events', 'Tình huống bất ngờ', 'Đèn tắt dần, tượng bí mật đổi chỗ, khung tranh xoay ngược, hộp bí ẩn, tượng trêu hướng dẫn viên… chỉ để vui, không làm mất bài hay điểm')}
      ${sw('voice', 'Giọng hướng dẫn viên Cú Nhớ Dai', 'Đọc lời dẫn bằng giọng tiếng Việt có sẵn trên máy trình chiếu')}
      ${sw('showLeaderboard', 'Hiển thị bảng xếp hạng', 'Chỉ nêu các bạn dẫn đầu, không bao giờ nêu tên học sinh điểm thấp')}
      ${sw('requireStudentCode', 'Bắt buộc nhập mã học sinh')}
      <div class="row" style="justify-content:flex-end;margin-top:14px"><button class="btn gold lg" id="mkRoom">${icon('play')} Tạo phòng & mở màn hình trình chiếu</button></div></div>`, { wide: true });
  const minutes = () => { const v = $$('[name=minutes]', m.el).find(r => r.checked)?.value; return v === 'custom' ? +$('#minCustom', m.el).value || 6 : +v; };
  const diff = () => $$('[name=difficulty]', m.el).find(r => r.checked)?.value || 'normal';
  const val = (k) => { const v = +$(`[data-n=${k}]`, m.el).value; return Number.isFinite(v) && v > 0 ? v : d[k]; };
  const levels = () => $$('[data-lv]', m.el).filter(c => c.checked).map(c => +c.dataset.lv);
  const obsEff = () => Math.max(5, Math.min(60, Math.round(val('observeSec') * (G.DIFFICULTY[diff()]?.obs || 1))));
  const est = () => {
    const n = val('rounds') || 1, o = obsEff(), a = val('answerSec');
    const sec = G.estimateSec(n, o, a); const min = minutes(); const warn = [];
    if (sec > min * 60 + 40) warn.push(`Với ${n} phòng × ${Math.round(G.roundSec(o, a))} giây, buổi chơi dài khoảng ${Math.round(sec / 60 * 10) / 10} phút, vượt ${min} phút. Nên dùng ${G.suggestRounds(min, o, a)} phòng.`);
    if (chk && chk.unused.length) warn.push(`${chk.unused.length} câu hỏi chưa được xếp vào phòng nào (sẽ không xuất hiện).`);
    if (chk && !chk.usable) warn.push('Không có câu hỏi nào dùng được với mức độ đã chọn.');
    $('#estBox', m.el).innerHTML = `<b>Dự kiến: khoảng ${Math.round(sec / 60 * 10) / 10} phút</b> (vào phòng ${T.joinSec}s, hướng dẫn ${T.introSec}s, ${n} phòng × (mở cửa ${T.briefSec}s + quan sát ${o}s + tắt đèn ${T.darkSec}s + khôi phục ${a}s + xem lại ${T.revealSec}s), thức tỉnh ${T.awakenSec}s, kết quả ${T.resultsSec}s)${chk ? `<div>Các phòng: ${chk.plan.map(x => `${esc(x.name)} – ${x.exhibits} hiện vật, ${x.items.length} câu`).join(' · ')}</div>` : ''}${warn.map(x => `<div class="warn">${esc(x)}</div>`).join('')}`;
  };
  const opts = () => ({ silent: true, rounds: val('rounds'), perRound: val('perRound'), exhibits: val('exhibits'), observeSec: val('observeSec'), answerSec: val('answerSec'), difficulty: diff(), levels: levels(), events: $('[data-s=events]', m.el).checked });
  const recheck = () => { clearTimeout(timer); timer = setTimeout(() => roomCheck(setId, opts()).then(r => {
    chk = r; if (!r) return;
    $('#chkBox', m.el).innerHTML = `<b>${r.usable}</b> câu hỏi dùng được · <b>${r.exhibits}</b> hiện vật · ${Object.values(r.byType).filter(Boolean).length}/${G.TASK_KEYS.length} dạng nhiệm vụ${r.skipped.length ? ` · ${r.skipped.length} câu chưa dùng được` : ''} <button class="btn sm ghost" id="chkMore">Xem chi tiết</button>`;
    $('#chkMore', m.el).onclick = () => roomCheck(setId, { ...opts(), silent: false });
    $('#mkRoom', m.el).disabled = !r.usable; $('#mkRoom', m.el).title = r.usable ? '' : 'Cần ít nhất 1 câu hỏi';
    est();
  }), 250); };
  const sug = () => { $('[data-n=rounds]', m.el).value = G.suggestRounds(minutes(), obsEff(), val('answerSec')); est(); recheck(); };
  $$('[name=minutes]', m.el).forEach(r => r.onchange = sug);
  $('#minCustom', m.el).oninput = () => { $$('[name=minutes]', m.el).find(r => r.value === 'custom').checked = true; sug(); };
  $$('[data-n], [name=difficulty], [data-lv], [data-s=events]', m.el).forEach(i => i.addEventListener('change', () => { est(); recheck(); }));
  $$('[data-n]', m.el).forEach(i => i.addEventListener('input', est));
  $('[data-t=className]', m.el).value = localStorage.getItem('bm_class') || '';
  est(); recheck();
  $('#mkRoom', m.el).onclick = async () => {
    const settings = { minutes: minutes(), difficulty: diff(), levels: levels() };
    $$('[data-s]', m.el).forEach(c => { settings[c.dataset.s] = c.checked; });
    $$('[data-n]', m.el).forEach(c => { settings[c.dataset.n] = +c.value; });
    $$('[data-t]', m.el).forEach(c => { settings[c.dataset.t] = c.value.trim(); }); localStorage.setItem('bm_class', settings.className || '');
    const w = window.open('about:blank', '_blank');
    try { const r = await api('/api/rooms', { method: 'POST', body: { setId, settings } }); m.close(); const url = `/trinh-chieu?code=${r.code}`; if (w) w.location = url; else location.href = url; toast(`Đã tạo phòng ${r.code}`, 'ok'); loadActive(); }
    catch (e) { w?.close(); toast(e.message, 'err'); }
  };
}

// ---------- lịch sử ----------
async function renderHistory() {
  const list = await api('/api/sessions');
  app.innerHTML = `<h1>Lịch sử các buổi tổ chức</h1><div class="panel scroll"><table class="tbl"><tr><th>Thời gian</th><th>Bộ câu hỏi</th><th>Mã phòng</th><th>Học sinh</th><th>Trạng thái</th><th></th></tr>
    ${list.map(s => `<tr><td>${fmtTime(s.created_at)}</td><td>${esc(s.set_title)}</td><td>${s.code}</td><td>${s.players}</td><td>${s.live ? '<span class="badge l1">Đang mở</span>' : s.status === 'ended' ? '<span class="badge">Đã kết thúc</span>' : '<span class="badge">Chưa hoàn tất</span>'}</td>
      <td class="row" style="gap:4px;flex-wrap:nowrap">${s.live ? `<a class="btn sm green" href="/trinh-chieu?code=${s.code}" target="_blank">Trình chiếu</a>` : ''}<a class="btn sm" href="#bao-cao/${s.id}">${icon('report')} Báo cáo</a><button class="icon-btn danger" data-del="${s.id}">${icon('trash')}</button></td></tr>`).join('') || '<tr><td colspan="7" class="muted">Chưa có buổi chơi nào.</td></tr>'}</table></div>`;
  $$('[data-del]').forEach(b => b.onclick = async () => { if (await confirmBox('Xóa vĩnh viễn buổi chơi và kết quả?', 'Xóa')) { await api(`/api/sessions/${b.dataset.del}`, { method: 'DELETE' }); renderHistory(); } });
}

// ---------- báo cáo ----------
async function renderReport(id) {
  let r; try { r = await api(`/api/sessions/${id}/report`); } catch (e) { toast(e.message, 'err'); return; }
  const s = r.summary, g = r.game, st = g.settings;
  const binsOf = (k, n) => { const b = Array(10).fill(0); r.students.filter(p => p[n]).forEach(p => { b[Math.min(9, Math.floor(p[k] / 10))]++; }); return b; };
  const bm = binsOf('memAcc', 'memTotal'), bk = binsOf('knowAcc', 'knowN'); const bmax = Math.max(1, ...bm, ...bk);
  const chart = (bins, color) => `<div class="chart-bars">${bins.map((v, i) => `<div class="c"><b>${v || ''}</b><i style="height:${v / bmax * 120}px;background:${color}"></i><span>${i * 10}-${i * 10 + 10}%</span></div>`).join('')}</div>`;
  const bar = (v) => `<div class="hbar" style="margin:0"><span class="b" style="width:70px"><i style="width:${v}%;background:${v >= 70 ? '#3ddc84' : v >= 40 ? '#ffd36b' : '#ff6b7a'}"></i></span>${v}%</div>`;
  app.innerHTML = `<div class="row between"><div><a href="#lich-su" class="muted">← Lịch sử</a><h1 style="margin-top:4px">Báo cáo: ${esc(r.session.title)}</h1><div class="muted">${fmtTime(r.session.started_at || r.session.created_at)} • mã ${r.session.code}${st.className ? ` • lớp ${esc(st.className)}` : ''} • ${st.rounds || '?'} phòng trưng bày • ${st.perRound || '?'} câu/phòng • ${st.exhibits || '?'} bệ • quan sát ${st.observeSec || '?'}s • trả lời ${st.answerSec || '?'}s • độ khó ${esc(st.difficulty)}${st.levels?.length ? ` • ${st.levels.map(esc).join(', ')}` : ''}</div></div>
    <div class="row"><a class="btn sm green" href="/api/sessions/${id}/export.xlsx">${icon('download')} Excel</a><a class="btn sm blue" href="/api/sessions/${id}/export.csv">${icon('download')} CSV</a><a class="btn sm red" href="/api/sessions/${id}/export.pdf">${icon('download')} PDF</a></div></div>
    <div class="tiles"><div class="panel tile"><b>${s.players}</b>học sinh</div><div class="panel tile"><b>${s.rounds}</b>phòng · ${s.questions} nhiệm vụ kiến thức</div>
      <div class="panel tile"><b>${s.memRate}%</b>ghi nhớ đúng (${s.memHit}/${s.memTotal} hiện vật)</div><div class="panel tile"><b>${s.knowRate}%</b>hiểu kiến thức (${s.knowOk}/${s.knowN} câu đúng hoàn toàn)</div>
      <div class="panel tile"><b>${s.avgMem}</b>điểm ghi nhớ trung bình</div><div class="panel tile"><b>${s.avgKnow}</b>điểm kiến thức trung bình</div><div class="panel tile"><b>${s.avgScore}</b>tổng điểm trung bình</div>
      <div class="panel tile"><b style="font-size:1.05rem;line-height:1.25">${esc(g.classTitle || '-')}</b>danh hiệu tập thể</div></div>
    ${g.titles.length ? `<div class="panel" style="margin-top:14px"><h3>Danh hiệu</h3><div class="row">${g.titles.map(t => `<span class="badge gold">${esc(t.name)}: <b>${esc(t.player || '')}</b></span>`).join('')}</div></div>` : ''}
    <div class="grid2"><div class="panel"><h3>Phân bố học sinh</h3><div class="small muted">Tỉ lệ ghi nhớ đúng</div>${chart(bm, '#22d3ee')}<div class="small muted" style="margin-top:8px">Tỉ lệ hiểu kiến thức</div>${chart(bk, '#a78bfa')}</div>
      <div class="panel"><h3>Kiến thức lớp còn nhầm lẫn – cần củng cố</h3>${r.confusions.length ? r.confusions.map(c => `<div class="conf-row"><div class="small"><b>#${c.number} ${esc(c.prompt.slice(0, 120))}</b> · ${esc(c.roomName)} · <b>${c.rate}%</b> đúng</div><div class="small">Đáp án: <b>${esc(c.answer)}</b></div>${c.confused ? `<div class="small">Hay nhầm: ${esc(c.confused)}</div>` : ''}${c.explanation ? `<div class="small muted">${esc(c.explanation.slice(0, 220))}</div>` : ''}</div>`).join('') : '<p class="muted">Lớp hiểu đúng hầu hết kiến thức.</p>'}</div></div>
    <div class="panel scroll" style="margin-top:14px"><h3>Kết quả từng học sinh <small class="muted">(điểm ghi nhớ và điểm kiến thức tính riêng)</small></h3><table class="tbl"><tr><th>#</th><th>Họ tên</th><th>Mã HS</th><th>Nhân vật</th><th>Tổng</th><th>Ghi nhớ</th><th>Kiến thức</th><th>Nhớ đúng</th><th>Tỉ lệ nhớ</th><th>Câu đúng</th><th>Tỉ lệ hiểu</th><th>Khôi phục</th><th>Tìm thay đổi</th><th>Hộp bí ẩn</th><th>Phòng trọn vẹn</th><th>Chuỗi</th><th>Danh hiệu</th></tr>
      ${r.students.map(p => `<tr><td>${p.rank}</td><td>${esc(p.name)}</td><td>${esc(p.studentCode || '')}</td><td class="small">${esc(p.avatarName)}</td><td><b>${p.score}</b></td><td>${p.memScore}</td><td>${p.knowScore}</td><td>${p.memHit}/${p.memTotal}</td><td>${bar(p.memAcc)}</td><td>${p.knowOk}/${p.knowN}</td><td>${bar(p.knowAcc)}</td><td>${p.restore}</td><td>${p.change}</td><td>${p.boxes}</td><td>${p.perfectRooms}</td><td>${p.bestStreak}</td><td class="small">${p.titles.map(t => `<span class="badge gold">${esc(t)}</span>`).join(' ')}</td></tr>`).join('') || '<tr><td colspan="17" class="muted">Chưa có học sinh.</td></tr>'}</table></div>
    <div class="panel scroll" style="margin-top:14px"><h3>Các phòng trưng bày</h3><table class="tbl"><tr><th>Phòng</th><th>Tên phòng</th><th>Thử thách ghi nhớ</th><th>Nhớ đúng</th><th>Hiện vật</th><th>Nhớ trọn vẹn</th><th>Hiện vật khó nhớ</th><th>Câu hỏi (tỉ lệ đúng)</th><th>Tình huống</th></tr>
      ${r.rooms.map(x => `<tr><td>${x.round}</td><td>${esc(x.name)}</td><td class="small">${esc(x.mode)}</td><td>${bar(x.memRate)}</td><td>${x.hits}/${x.total}</td><td>${x.perfect}</td><td class="small">${esc(x.hard)}</td><td class="small">${esc(x.items)}</td><td class="small">${esc(x.event)}</td></tr>`).join('') || '<tr><td colspan="9" class="muted">Chưa có phòng nào.</td></tr>'}</table></div>
    <div class="panel scroll" style="margin-top:14px"><h3>Thống kê theo câu hỏi</h3><table class="tbl"><tr><th>#</th><th>Phòng</th><th>Dạng</th><th>Nội dung</th><th>Đáp án</th><th>Đã làm</th><th>Đúng hoàn toàn</th><th>Sai hoàn toàn</th><th>Tỉ lệ</th><th>Hay nhầm</th></tr>
      ${r.questions.map(c => `<tr><td>${c.number}</td><td>${c.round}</td><td class="small">${esc(c.task)}</td><td class="small">${esc(c.prompt.slice(0, 140))}</td><td class="small"><b>${esc(c.answer.slice(0, 140))}</b></td><td>${c.attempted}</td><td>${c.full}</td><td>${c.none}</td><td>${bar(c.rate)}</td><td class="small">${esc(c.confused)}</td></tr>`).join('') || '<tr><td colspan="10" class="muted">Chưa có câu hỏi nào.</td></tr>'}</table></div>
    <div class="panel scroll" style="margin-top:14px;max-height:480px"><h3>Chi tiết bài làm</h3><table class="tbl"><tr><th>Học sinh</th><th>Phòng</th><th>Loại</th><th>Nội dung</th><th>Bài làm</th><th>Đáp án</th><th>Đúng</th><th>Điểm</th></tr>
      ${r.detail.slice(0, 600).map(x => `<tr><td>${esc(x.player)}</td><td>${esc(x.round)}</td><td>${x.kind === 'Ghi nhớ' ? '<span class="badge l1">Ghi nhớ</span>' : '<span class="badge l2">Kiến thức</span>'}</td><td class="small">${esc(x.content)}</td><td class="small">${esc(x.answer)}</td><td class="small">${esc(x.correct)}</td><td>${x.ratio}%</td><td>${x.points}</td></tr>`).join('') || '<tr><td colspan="8" class="muted">Chưa có bài làm.</td></tr>'}</table>${r.detail.length > 600 ? `<p class="muted small">Hiển thị 600/${r.detail.length} dòng – tải Excel để xem đầy đủ.</p>` : ''}</div>`;
  renderMath(app);
}

// ---------- tài khoản ----------
function renderAccount() {
  app.innerHTML = `<h1>Tài khoản giáo viên</h1><div class="grid2"><form class="panel stack" id="pf"><h3>Thông tin</h3><div><label class="f">Email</label><input class="input" value="${esc(me.email)}" disabled></div><div><label class="f">Họ tên</label><input class="input" name="name" value="${esc(me.name)}"></div><div><label class="f">Trường</label><input class="input" name="school" value="${esc(me.school || '')}"></div><button class="btn gold">Lưu thông tin</button></form>
    <form class="panel stack" id="pw"><h3>Đổi mật khẩu</h3><div><label class="f">Mật khẩu hiện tại</label><input class="input" type="password" name="password" required></div><div><label class="f">Mật khẩu mới</label><input class="input" type="password" name="newPassword" minlength="6" required></div><button class="btn blue">Đổi mật khẩu</button></form></div>
    <div class="panel" style="margin-top:14px"><h3>Bảo vệ thông tin học sinh</h3><p class="muted">Học sinh không cần tài khoản. Hệ thống chỉ lưu họ tên, mã học sinh (nếu có) và kết quả tham quan (điểm ghi nhớ, điểm kiến thức); chỉ giáo viên tạo phòng mới xem được báo cáo. Thầy cô có thể xóa vĩnh viễn một buổi chơi trong mục Lịch sử.</p></div>`;
  $('#pf').onsubmit = async (e) => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)); try { await api('/api/auth/me', { method: 'PUT', body: f }); me = await api('/api/auth/me'); toast('Đã lưu', 'ok'); route(); } catch (err) { toast(err.message, 'err'); } };
  $('#pw').onsubmit = async (e) => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)); try { await api('/api/auth/me', { method: 'PUT', body: f }); toast('Đã đổi mật khẩu', 'ok'); e.target.reset(); } catch (err) { toast(err.message, 'err'); } };
}

boot();
