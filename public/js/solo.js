// Chế độ tự luyện: một học sinh tự tham quan bảo tàng của bộ đề (máy chủ chấm, không có bạn ảo, không lưu vào lịch sử lớp)
import { $, esc, api } from './common.js';

const code = new URLSearchParams(location.search).get('ma') || '';
const main = $('#main');
async function start() {
  let d; try { d = await api(`/api/practice/${encodeURIComponent(code)}`); } catch (e) { main.innerHTML = `<div class="panel mu-panel center"><h2>Không mở được bài tự luyện</h2><p>${esc(e.message)}</p></div>`; return; }
  main.innerHTML = `<div class="panel mu-panel stack center"><h2>${esc(d.title)}</h2><p class="muted">${d.count} câu hỏi · ${d.exhibits} hiện vật${[d.subject, d.grade].filter(Boolean).length ? ' • ' + esc([d.subject, d.grade].filter(Boolean).join(' • ')) : ''}</p>
    <p>Cú Nhớ Dai đã bày sẵn các hiện vật kiến thức. Em quan sát thật kỹ, khi đèn tắt hãy khôi phục bảo tàng bằng trí nhớ rồi trả lời câu hỏi về hiện vật!</p>
    <a class="btn neon xl" href="/play?tuhoc=${encodeURIComponent(code)}">Bắt đầu tự luyện</a>
    <p class="muted small">Không cần tài khoản. Kết quả chỉ gửi cho thầy cô đã chia sẻ đường link này.</p></div>`;
}
start();
