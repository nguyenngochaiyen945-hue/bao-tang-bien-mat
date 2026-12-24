// Nhân vật du khách nguyên bản của Bảo Tàng Biến Mất (vẽ bằng SVG do mã nguồn tạo ra, không dùng biểu tượng cảm xúc),
// hướng dẫn viên Cú Nhớ Dai, Tượng Đá Tinh Nghịch và hiện vật trưng bày (tủ kính, khung tranh, cuộn giấy, bia đá, quả cầu, bình gốm)
import { AVATARS, exhibitStyle } from './shared/gallery.mjs';
import { rich, esc } from './common.js';

const shade = (hex, f) => {
  const n = parseInt(hex.slice(1), 16); let r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  const t = f < 0 ? 0 : 255, p = Math.abs(f);
  r = Math.round((t - r) * p + r); g = Math.round((t - g) * p + g); b = Math.round((t - b) * p + b);
  return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
};
export { shade };
export const COLORS = ['#ff5fa2', '#3fa9f5', '#ffc83d', '#7ee06a', '#a855f7', '#ff7a3d', '#22d3c5', '#ff4b5c'];
// da, tóc, kiểu tóc, nét mặt riêng cho từng nhân vật
const LOOK = {
  khao: { skin: '#f6c7a1', hair: '#2b1b14', style: 'spike', face: 'grin' },
  hoa: { skin: '#ffd8b8', hair: '#5b3a1e', style: 'bob', face: 'smile' },
  su: { skin: '#e7b48c', hair: '#1f1a17', style: 'short', face: 'proud' },
  chop: { skin: '#f3c29b', hair: '#7a4b22', style: 'curly', face: 'wink' },
  tomo: { skin: '#ffe0c4', hair: '#3b2a1e', style: 'pony', face: 'grin' },
  sao: { skin: '#d9a07a', hair: '#141414', style: 'long', face: 'smile' },
  rang: { skin: '#f0bf96', hair: '#8a3b12', style: 'spike', face: 'proud' },
  mimi: { skin: '#ffe3cc', hair: '#2a1a12', style: 'bun', face: 'wink' },
};
function hairBack(st, H) {
  if (st === 'long') return `<path d="M22 52 Q20 92 34 98 L66 98 Q80 92 78 52 Z" fill="${H}"/>`;
  if (st === 'pony') return `<path d="M74 44 Q94 50 86 78 Q82 66 72 60 Z" fill="${H}"/>`;
  if (st === 'bob') return `<path d="M22 50 Q20 80 30 84 L70 84 Q80 80 78 50 Z" fill="${H}"/>`;
  return '';
}
function hairFront(st, H) {
  switch (st) {
    case 'spike': return `<path d="M24 46 L30 30 L36 40 L42 24 L50 38 L57 22 L63 38 L70 28 L74 44 Q50 34 24 46Z" fill="${H}"/>`;
    case 'curly': return `<g fill="${H}">${[26, 34, 42, 50, 58, 66, 74].map((x, i) => `<circle cx="${x}" cy="${38 - (i % 2) * 4}" r="8"/>`).join('')}</g>`;
    case 'bun': return `<circle cx="50" cy="20" r="10" fill="${H}"/><path d="M24 48 Q30 26 50 26 Q70 26 76 48 Q62 38 50 40 Q38 38 24 48Z" fill="${H}"/>`;
    case 'long': case 'bob': return `<path d="M23 50 Q28 26 50 26 Q72 26 77 50 Q66 40 56 42 Q50 34 44 42 Q32 40 23 50Z" fill="${H}"/>`;
    case 'pony': return `<path d="M24 48 Q30 26 50 26 Q72 26 76 46 Q60 36 42 40 Q30 42 24 48Z" fill="${H}"/>`;
    default: return `<path d="M24 46 Q30 28 50 28 Q70 28 76 46 Q64 38 50 38 Q36 38 24 46Z" fill="${H}"/>`;
  }
}
// mũ / phụ kiện theo vai: mũ thám hiểm, mũ nồi họa sĩ, kính nhà sử học, mũ lưỡi trai, mũ cối, băng đô sao, kính bảo hộ, búi tóc có bút chì
function hat(kind, C) {
  const D = shade(C, -0.3);
  switch (kind) {
    case 'safari': return `<ellipse cx="50" cy="34" rx="38" ry="8" fill="#c8a165" stroke="#7c5a2a" stroke-width="2"/><path d="M28 34 Q30 14 50 13 Q70 14 72 34 Z" fill="#d8b47a" stroke="#7c5a2a" stroke-width="2"/><rect x="29" y="27" width="42" height="5" fill="${C}"/>`;
    case 'beret': return `<ellipse cx="46" cy="28" rx="30" ry="12" fill="${C}" stroke="${D}" stroke-width="2"/><circle cx="46" cy="16" r="3.5" fill="${D}"/><path d="M70 26 l12 -10" stroke="#facc15" stroke-width="3" stroke-linecap="round"/><circle cx="83" cy="15" r="3" fill="#ef4444"/>`;
    case 'glasses': return `<g fill="none" stroke="#3b2a1e" stroke-width="2.6"><circle cx="39" cy="58" r="9"/><circle cx="61" cy="58" r="9"/><path d="M48 58 h4 M30 56 L22 52 M70 56 L78 52"/></g><path d="M33 24 Q50 14 67 24" stroke="${C}" stroke-width="5" fill="none" stroke-linecap="round"/>`;
    case 'cap': return `<path d="M24 40 Q26 20 50 18 Q74 20 76 40 Z" fill="${C}" stroke="${D}" stroke-width="2"/><path d="M60 40 Q84 38 90 44 Q76 46 58 44 Z" fill="${D}"/><circle cx="50" cy="28" r="5" fill="#fff"/><circle cx="50" cy="28" r="2.5" fill="#1f2937"/>`;
    case 'pith': return `<path d="M18 40 Q20 12 50 12 Q80 12 82 40 Q50 32 18 40Z" fill="#f1e4c3" stroke="#8b7a55" stroke-width="2"/><path d="M50 12 V34" stroke="#c9b98f" stroke-width="2"/><rect x="22" y="34" width="56" height="5" rx="2" fill="${C}"/>`;
    case 'star': return `<path d="M24 40 Q50 26 76 40" stroke="${C}" stroke-width="6" fill="none" stroke-linecap="round"/><path d="M50 10 l4.5 9 10 1.4 -7.2 7 1.7 10 -9 -4.7 -9 4.7 1.7 -10 -7.2 -7 10 -1.4Z" fill="#facc15" stroke="#a16207" stroke-width="1.5"/>`;
    case 'goggles': return `<path d="M22 40 Q50 30 78 40" stroke="#5b3a1e" stroke-width="6" fill="none"/><circle cx="38" cy="36" r="8" fill="#7dd3fc" stroke="${C}" stroke-width="4"/><circle cx="62" cy="36" r="8" fill="#7dd3fc" stroke="${C}" stroke-width="4"/><circle cx="35" cy="33" r="2" fill="#fff"/><circle cx="59" cy="33" r="2" fill="#fff"/>`;
    case 'bun': return `<path d="M58 8 L66 30" stroke="#f59e0b" stroke-width="4" stroke-linecap="round"/><path d="M58 8 l-2 -5 4 1Z" fill="#1f2937"/><circle cx="50" cy="20" r="3" fill="${C}"/>`;
  }
  return '';
}
const ITEM_SVG = {
  helmet: `<g transform="translate(2 4)"><path d="M2 20 Q2 2 18 2 Q34 2 34 20 Z" fill="#38bdf8" stroke="#0369a1" stroke-width="2"/><rect x="0" y="18" width="36" height="5" rx="2" fill="#0ea5e9"/></g>`,
  scanner: `<g transform="translate(66 64)"><rect x="0" y="0" width="22" height="13" rx="3" fill="#1f2937" stroke="#94a3b8" stroke-width="1.5"/><rect x="3" y="3" width="10" height="7" fill="#ef4444"/><path d="M8 13 l4 14 h6 l-4 -14Z" fill="#334155"/></g>`,
  badge: `<g transform="translate(30 84)"><rect x="0" y="0" width="16" height="12" rx="2" fill="#fff" stroke="#3b82f6" stroke-width="1.5"/><rect x="2" y="2" width="5" height="6" fill="#93c5fd"/><path d="M9 3h5 M9 6h5 M9 9h3" stroke="#3b82f6" stroke-width="1"/></g>`,
  cart: `<g transform="translate(0 74)"><path d="M2 4 h6 l4 14 h14 l3 -10 h-19" stroke="#475569" stroke-width="2.4" fill="none"/><rect x="11" y="2" width="13" height="10" fill="#d4a373" stroke="#92400e" stroke-width="1.2"/><circle cx="13" cy="22" r="2.6" fill="#1f2937"/><circle cx="24" cy="22" r="2.6" fill="#1f2937"/></g>`,
  star: `<g transform="translate(70 4)"><path d="M12 0 l3.6 7.6 8.4 1.2 -6 5.8 1.4 8.4 -7.4 -4 -7.4 4 1.4 -8.4 -6 -5.8 8.4 -1.2Z" fill="#facc15" stroke="#a16207" stroke-width="1.5"/></g>`,
  key: `<g transform="translate(76 80)"><circle cx="6" cy="6" r="5.5" fill="none" stroke="#f59e0b" stroke-width="3"/><path d="M10 10 l10 10 M16 16 l3 -3 M19 19 l3 -3" stroke="#f59e0b" stroke-width="3" stroke-linecap="round"/></g>`,
};
function face(kind) {
  const eyes = kind === 'wink'
    ? `<path d="M34 58 Q39 54 44 58" stroke="#1f1530" stroke-width="3" fill="none" stroke-linecap="round"/><ellipse cx="61" cy="58" rx="4.6" ry="5.4" fill="#1f1530"/><circle cx="62.6" cy="56" r="1.8" fill="#fff"/>`
    : `<ellipse cx="39" cy="58" rx="4.6" ry="5.4" fill="#1f1530"/><ellipse cx="61" cy="58" rx="4.6" ry="5.4" fill="#1f1530"/><circle cx="40.6" cy="56" r="1.8" fill="#fff"/><circle cx="62.6" cy="56" r="1.8" fill="#fff"/>`;
  const mouth = kind === 'grin' ? `<path d="M40 68 Q50 80 60 68 Z" fill="#7f1d1d"/><path d="M42 69 h16" stroke="#fff" stroke-width="2.5"/>`
    : kind === 'proud' ? `<path d="M42 70 Q50 75 58 69" stroke="#7f1d1d" stroke-width="3" fill="none" stroke-linecap="round"/>`
    : `<path d="M43 69 Q50 76 57 69 Q50 72 43 69Z" fill="#7f1d1d" stroke="#7f1d1d" stroke-width="2" stroke-linejoin="round"/>`;
  return eyes + mouth + `<ellipse cx="30" cy="66" rx="5.5" ry="3.5" fill="#fb7185" opacity=".45"/><ellipse cx="70" cy="66" rx="5.5" ry="3.5" fill="#fb7185" opacity=".45"/>`;
}
export function avatarSvg(key, size = 64, color, items = []) {
  const A = AVATARS[key] || AVATARS.khao; const Lk = LOOK[key] || LOOK.khao; const ring = color || '#ffffff';
  const S = Lk.skin, H = Lk.hair, C = A.color;
  const id = 'g' + key + (color || '').replace('#', '');
  // áo khoác du khách màu riêng, dây đeo vé tham quan và sổ ghi chép
  const vest = `<path d="M16 104 Q18 82 38 78 L50 88 L62 78 Q82 82 84 104 Z" fill="${C}" stroke="${shade(C, -0.3)}" stroke-width="1.5"/><path d="M40 78 L50 92 L60 78" stroke="#fff" stroke-width="3" fill="none"/><path d="M44 80 L50 94 L56 80" stroke="#facc15" stroke-width="1.6" fill="none"/><rect x="45" y="93" width="11" height="9" rx="1.5" fill="#fff7d6" stroke="#a16207" stroke-width="1"/><path d="M47 96 h7 M47 99 h5" stroke="#a16207" stroke-width="1"/>`;
  const acc = ['cart', 'badge', 'scanner', 'key', 'star'].filter(k => (items || []).includes(k)).map(k => ITEM_SVG[k]).join('');
  return `<svg class="av-svg" width="${size}" height="${size}" viewBox="0 0 100 104" aria-hidden="true"><defs><radialGradient id="${id}" cx=".4" cy=".35" r=".75"><stop offset="0" stop-color="${shade(S, 0.25)}"/><stop offset=".7" stop-color="${S}"/><stop offset="1" stop-color="${shade(S, -0.18)}"/></radialGradient></defs>`
    + `<circle cx="50" cy="54" r="48" fill="${ring}" opacity=".22"/>`
    + vest + hairBack(Lk.style, H)
    + `<ellipse cx="21" cy="60" rx="5" ry="7" fill="${S}"/><ellipse cx="79" cy="60" rx="5" ry="7" fill="${S}"/>`
    + `<ellipse cx="50" cy="56" rx="29" ry="28" fill="url(#${id})"/>`
    + hairFront(Lk.style, H) + face(Lk.face) + hat(A.hat, C) + acc + `</svg>`;
}
export function itemSvg(key, size = 36) {
  const body = ITEM_SVG[key] || ''; const box = { helmet: '0 2 40 30', scanner: '62 60 30 34', badge: '26 80 24 20', cart: '0 72 32 30', star: '68 2 28 28', key: '72 76 28 28' }[key] || '0 0 100 104';
  return `<svg width="${size}" height="${size}" viewBox="${box}" aria-hidden="true">${body}</svg>`;
}
const avImgCache = new Map();
export function avatarImage(key, color, items = []) {
  const k = key + '|' + (color || '') + '|' + items.join(','); if (avImgCache.has(k)) return avImgCache.get(k);
  const img = new Image(); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(avatarSvg(key, 128, color, items).replace('class="av-svg" ', 'xmlns="http://www.w3.org/2000/svg" '));
  avImgCache.set(k, img); return img;
}
// khung canvas tự co giãn theo phần tử chứa
export function makeCanvas(el) {
  const cv = document.createElement('canvas'); cv.className = 'fx-canvas'; el.appendChild(cv);
  const ctx = cv.getContext('2d'); const st = { w: 0, h: 0, dpr: 1 };
  const fit = () => { const r = el.getBoundingClientRect(); st.dpr = Math.min(2, window.devicePixelRatio || 1); st.w = Math.max(1, r.width); st.h = Math.max(1, r.height); cv.width = Math.round(st.w * st.dpr); cv.height = Math.round(st.h * st.dpr); cv.style.width = st.w + 'px'; cv.style.height = st.h + 'px'; ctx.setTransform(st.dpr, 0, 0, st.dpr, 0, 0); };
  new ResizeObserver(fit).observe(el); fit();
  return { cv, ctx, st };
}

// ---------------- Hướng dẫn viên Cú Nhớ Dai ----------------
// Cú mèo tròn vo, đeo mũ hướng dẫn viên, kính một mắt, khăn quàng và cầm đèn lồng nhỏ. mood: 'talk' | 'happy' | 'shock' | 'think'
export function guideSvg(size = 120, mood = 'talk') {
  const eye = mood === 'happy' ? `<path d="M30 46 Q38 38 46 46" stroke="#1f1530" stroke-width="4" fill="none" stroke-linecap="round"/><path d="M54 46 Q62 38 70 46" stroke="#1f1530" stroke-width="4" fill="none" stroke-linecap="round"/>`
    : mood === 'shock' ? `<circle cx="38" cy="45" r="9" fill="#1f1530"/><circle cx="62" cy="45" r="9" fill="#1f1530"/><circle cx="40" cy="42" r="3" fill="#fff"/><circle cx="64" cy="42" r="3" fill="#fff"/>`
    : `<circle cx="38" cy="45" r="7" fill="#1f1530"/><circle cx="62" cy="45" r="7" fill="#1f1530"/><circle cx="40" cy="42" r="2.5" fill="#fff"/><circle cx="64" cy="42" r="2.5" fill="#fff"/>`;
  const beak = mood === 'shock' ? `<ellipse cx="50" cy="60" rx="5" ry="6" fill="#f59e0b" stroke="#b45309" stroke-width="1.5"/>` : `<path d="M44 55 L50 66 L56 55 Z" fill="#f59e0b" stroke="#b45309" stroke-width="1.5" stroke-linejoin="round"/>`;
  return `<svg class="guide-svg" width="${size}" height="${size * 1.2}" viewBox="0 0 100 120" aria-hidden="true">
<defs><radialGradient id="owlB" cx=".45" cy=".35" r=".7"><stop offset="0" stop-color="#b98a5e"/><stop offset="1" stop-color="#6b4a2c"/></radialGradient><radialGradient id="lantG" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#fff7c2"/><stop offset="1" stop-color="#facc15" stop-opacity="0"/></radialGradient></defs>
<ellipse cx="50" cy="114" rx="30" ry="5" fill="#000" opacity=".2"/>
<path d="M28 108 l-4 6 M34 109 l0 6 M66 109 l0 6 M72 108 l4 6" stroke="#f59e0b" stroke-width="3" stroke-linecap="round"/>
<ellipse cx="50" cy="78" rx="34" ry="34" fill="url(#owlB)"/>
<ellipse cx="50" cy="86" rx="22" ry="22" fill="#f3dfc1"/>
<path d="M36 80 q4 4 8 0 M46 88 q4 4 8 0 M56 80 q4 4 8 0 M40 96 q4 4 8 0 M52 96 q4 4 8 0" stroke="#c9a77a" stroke-width="2" fill="none"/>
<path d="M17 70 Q6 88 18 104 Q24 90 26 76 Z" fill="#5a3d24"/><path d="M83 70 Q96 82 90 98 Q80 92 76 78 Z" fill="#5a3d24"/>
<circle cx="93" cy="100" r="13" fill="url(#lantG)"/><rect x="88" y="94" width="10" height="12" rx="2" fill="#facc15" stroke="#92400e" stroke-width="1.5"/><path d="M93 88 v6" stroke="#92400e" stroke-width="1.5"/>
<path d="M22 30 L30 14 L40 28 Z" fill="#6b4a2c"/><path d="M78 30 L70 14 L60 28 Z" fill="#6b4a2c"/>
<ellipse cx="50" cy="46" rx="34" ry="26" fill="url(#owlB)"/>
<circle cx="38" cy="45" r="13" fill="#fff8e7"/><circle cx="62" cy="45" r="13" fill="#fff8e7"/>${eye}
<circle cx="62" cy="45" r="14" fill="none" stroke="#d4a017" stroke-width="2.5"/><path d="M75 49 Q80 62 76 70" stroke="#d4a017" stroke-width="1.5" fill="none"/>
${beak}
<path d="M26 68 Q50 80 74 68 L70 76 Q50 86 30 76 Z" fill="#7c3aed"/><path d="M62 74 l6 14 l-8 -2 Z" fill="#6d28d9"/>
<path d="M28 24 Q50 4 72 24 Z" fill="#1e3a8a" stroke="#172554" stroke-width="2"/><rect x="24" y="22" width="52" height="6" rx="3" fill="#172554"/><path d="M44 16 h12" stroke="#facc15" stroke-width="3"/><circle cx="50" cy="12" r="2.5" fill="#facc15"/>
</svg>`;
}
// Tượng Đá Tinh Nghịch: tượng bán thân bằng đá xám, nháy mắt, lè lưỡi trêu hướng dẫn viên
export function statueSvg(size = 110, tease = false) {
  return `<svg class="statue-svg" width="${size}" height="${size * 1.3}" viewBox="0 0 100 130" aria-hidden="true">
<defs><linearGradient id="stoneG" x1="0" x2="1"><stop offset="0" stop-color="#cbd5e1"/><stop offset=".55" stop-color="#94a3b8"/><stop offset="1" stop-color="#64748b"/></linearGradient></defs>
<rect x="18" y="104" width="64" height="22" rx="3" fill="#475569"/><rect x="12" y="98" width="76" height="9" rx="2" fill="#64748b"/>
<path d="M22 98 Q24 74 50 70 Q76 74 78 98 Z" fill="url(#stoneG)" stroke="#475569" stroke-width="1.5"/>
<ellipse cx="50" cy="44" rx="24" ry="28" fill="url(#stoneG)" stroke="#475569" stroke-width="1.5"/>
<path d="M26 34 Q30 12 50 12 Q70 12 74 34 Q64 22 50 24 Q36 22 26 34Z" fill="#94a3b8" stroke="#475569" stroke-width="1.5"/>
<path d="M30 28 q4 -6 8 0 q4 -6 8 0 q4 -6 8 0 q4 -6 8 0 q4 -6 8 0" stroke="#64748b" stroke-width="1.5" fill="none"/>
${tease ? `<path d="M34 44 Q39 40 44 44" stroke="#334155" stroke-width="3" fill="none" stroke-linecap="round"/>` : `<ellipse cx="39" cy="44" rx="3.5" ry="4" fill="#334155"/>`}
<ellipse cx="61" cy="44" rx="3.5" ry="4" fill="#334155"/>
<path d="M48 48 Q50 54 52 48" stroke="#475569" stroke-width="2" fill="none"/>
${tease ? `<path d="M40 58 Q50 66 60 58 Z" fill="#334155"/><path d="M46 60 Q50 72 55 60 Z" fill="#f472b6"/>` : `<path d="M42 60 Q50 64 58 60" stroke="#334155" stroke-width="2.5" fill="none" stroke-linecap="round"/>`}
<path d="M30 80 q6 6 12 2 M58 82 q6 4 12 -2" stroke="#64748b" stroke-width="1.5" fill="none"/>
<path d="M60 18 l6 -6 M66 30 l8 -3" stroke="#e2e8f0" stroke-width="1" opacity=".7"/>
</svg>`;
}
const svgImg = (svg) => { const img = new Image(); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg.replace(/class="[^"]*" /, 'xmlns="http://www.w3.org/2000/svg" ')); return img; };
const gImg = {};
export function guideImage(mood = 'talk') { return gImg[mood] || (gImg[mood] = svgImg(guideSvg(240, mood))); }
export function statueImage(tease = false) { const k = 'st' + tease; return gImg[k] || (gImg[k] = svgImg(statueSvg(220, tease))); }

// ---------------- Hiện vật trưng bày (DOM) ----------------
// Mỗi hiện vật là một nội dung kiến thức do giáo viên soạn (chữ, hình, công thức, đoạn mã) đặt trong một kiểu trưng bày.
const STYLE_NAME = { vitrine: 'Tủ kính', frame: 'Khung tranh', scroll: 'Cuộn giấy cổ', tablet: 'Bia đá', orb: 'Quả cầu pha lê', vase: 'Bình gốm' };
export function exhibitHtml(it, { salt = 0, num = null, cls = '', style } = {}) {
  if (!it) return '';
  const st = style || exhibitStyle(it, salt);
  const img = it.image ? `<img src="${esc(it.image)}" alt="" loading="lazy" draggable="false">` : '';
  const txt = it.text ? `<div class="ex-txt">${rich(it.text, { inline: !/```/.test(it.text) })}</div>` : '';
  return `<div class="exhibit ex-${st} ${cls}" data-style="${st}" title="${STYLE_NAME[st] || ''}"><div class="ex-in">${img}${txt}</div>${num != null ? `<span class="ex-num">${num}</span>` : ''}<i class="ex-shine"></i></div>`;
}
export function emptyPedestal(num, label = 'Bệ trống') { return `<div class="exhibit ex-empty"><div class="ex-in"><span class="ex-q">?</span><small>${esc(label)}</small></div>${num != null ? `<span class="ex-num">${num}</span>` : ''}</div>`; }
export function mysteryBox(num) { return `<div class="exhibit ex-box"><div class="ex-in"><svg viewBox="0 0 60 60" width="58" height="58" aria-hidden="true"><rect x="8" y="20" width="44" height="34" rx="4" fill="#7c3aed" stroke="#3b0764" stroke-width="2"/><rect x="5" y="14" width="50" height="10" rx="3" fill="#8b5cf6" stroke="#3b0764" stroke-width="2"/><rect x="26" y="14" width="8" height="40" fill="#facc15"/><path d="M30 14 Q20 2 16 10 Q20 16 30 14 Q40 2 44 10 Q40 16 30 14" fill="#facc15" stroke="#a16207" stroke-width="1.5"/><text x="30" y="46" text-anchor="middle" font-size="16" font-weight="900" fill="#fff">?</text></svg><small>Hộp bí ẩn ${num}</small></div><i class="ex-shine"></i></div>`; }
