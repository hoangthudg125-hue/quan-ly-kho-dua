// v14.12-238: TỒN KHO CHO SẾP XEM — chỉ trả ra tồn còn lại (ngày, nguồn, loại, hạng, thùng, ký).
// Không có giá, PO, khách, lãi lỗ; chỉ nhận GET, không ghi gì. Phải có khoá trong link; ở đây chỉ lưu dấu vân tay SHA-256 của khoá.
// Mỗi nơi dùng 1 khoá riêng. Đổi khoá = tạo khoá ngẫu nhiên dài mới rồi thay dòng tương ứng.
// Công thức giống app (gkCanLai / gkBan / gkHet / thungCon trong index.html) — sửa bên kia thì sửa cả ở đây.
const { createHash } = require('crypto');
const KHOA_SHA256 = {
  '34736a760067d853e1f4340a314f65a605b079f2358e9f08813e090d16cf0b5d': 'Link của sếp',
  '64a359404ee0d1c382f90ec0ed1b5548567822a59bdf20b14ff48de6b42bd330': 'AF App (Sơn)'
}; // xoá 1 dòng = tắt riêng khoá đó
const URL_DB = 'https://tbbicihaaubszdbdkfia.supabase.co/rest/v1/';
const KEY_DB = 'sb_publishable_W0iCEofkjeARdUhjB9h8WQ_P5rDTtLp';
const r1 = n => Math.round((Number(n) || 0) * 10) / 10;

async function doc(duong) {
  const out = [];
  for (let i = 0; ; i += 1000) { // máy chủ trả tối đa 1.000 dòng mỗi lần → đọc tới hết
    const r = await fetch(URL_DB + duong, { headers: { apikey: KEY_DB, Range: `${i}-${i + 999}`, 'Range-Unit': 'items' }, cache: 'no-store' });
    if (!r.ok) throw new Error('db ' + r.status);
    const a = await r.json(); out.push(...a);
    if (a.length < 1000) return out;
  }
}

function tinhTon(phieu, xuat, lo, tenNgan, tenKhach = {}) {
  const lay = {}; // mã dòng phiếu → đã lấy ra (làm PO + bán / bốc)
  const cong = (id, ky, thung) => { const o = lay[id] = lay[id] || { ky: 0, thung: 0 }; o.ky += Number(ky || 0); o.thung += Number(thung || 0); };
  lo.forEach(l => new Set([...String(l.ghi_chu || '').matchAll(/\[GK:([^\]]+)\]/g)].map(m => m[1])).forEach(id => cong(id, l.tong_ky_thuc, l.tong_so_thung)));
  xuat.forEach(px => (px.dong || []).forEach(d => { if (d.gk_line) cong(d.gk_line, d.ky, d.thung); }));
  const ds = [];
  phieu.forEach(ph => (ph.dong || []).forEach(l => {
    const da = lay[l.id] || { ky: 0, thung: 0 }, t = parseInt(l.thung) || 0, con = r1(Number(l.ky || 0) - da.ky);
    if (l.xong || con <= 0.05 || (t > 0 && da.thung >= t)) return;
    const h = String(l.hang == null ? '' : l.hang), g = l.hang_goc == null ? '' : String(l.hang_goc);
    ds.push({
      nb: ph.noi_bo ? (ph.loai_nb || (/trả\s*(ncc|anfarm)/i.test(ph.tai_xe || '') ? 'tra' : 'ton')) : '', // giống nhóm trong Báo cáo tồn: '' hàng nhập, ton, hubtra, datkho, tra
      po: ph.loai_nb === 'datkho' ? (tenKhach[ph.kh_po || 'BHX'] || ph.kh_po || 'BHX') : '',
      ngay: ph.ngay || '', loai: tenNgan[l.loai_dua] || l.loai_dua || '', hang: h, goc: g && g !== h ? g : '',
      ten: ph.noi_bo ? String(ph.tai_xe || '').replace(/^Kho BN trả /i, 'Trả ').replace(/^Dạt PO /i, 'Dạt ') : ph.vuon || ph.tai_xe || '',
      thung: Math.max(0, t - da.thung), dv: ph.loai_nb === 'hubtra' && ph.dv !== 'thung' && !l.dong_thung ? 'rổ' : 'thùng', ky: con
    });
  }));
  return ds.sort((a, b) => b.ngay.localeCompare(a.ngay) || a.ten.localeCompare(b.ten, 'vi') || a.hang.localeCompare(b.hang));
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store'); res.setHeader('X-Robots-Tag', 'noindex');
  if (req.method !== 'GET') return res.status(405).json({ loi: 'chi_doc' });
  const khoa = String(req.headers['x-khoa'] || '');
  if (!Object.hasOwn(KHOA_SHA256, createHash('sha256').update(khoa).digest('hex'))) return res.status(401).json({ loi: 'sai_khoa' });
  try {
    const [cfg, lo] = await Promise.all([
      doc('kho_cai_dat?select=ma_cai_dat,gia_tri&ma_cai_dat=in.(GUI_KHO_PHIEU,GUI_KHO_XUAT,TEN_NGAN_DUA,KHACH_TEN)&order=ma_cai_dat'),
      doc('kho_lo_nhap?select=id,ghi_chu,tong_ky_thuc,tong_so_thung&ghi_chu=like.*GK:*&order=id')
    ]);
    const lay = k => { const r = cfg.find(x => x.ma_cai_dat === k); return r && r.gia_tri ? JSON.parse(r.gia_tri) : null; };
    const phieu = lay('GUI_KHO_PHIEU'), xuat = lay('GUI_KHO_XUAT') || [];
    if (!Array.isArray(phieu) || !Array.isArray(xuat)) throw new Error('thiếu dữ liệu'); // thà báo lỗi còn hơn báo tồn 0
    const ten = { 'Dưa tròn ruột cam': 'TL3', 'Dưa lưới hoàng kim': 'Vàng', ...(lay('TEN_NGAN_DUA') || {}) };
    res.status(200).json({ luc: new Date().toISOString(), ds: tinhTon(phieu, xuat, lo, ten, lay('KHACH_TEN') || {}) });
  } catch (e) { console.error(e); res.status(502).json({ loi: 'khong_doc_duoc' }); }
};
module.exports.tinhTon = tinhTon;
