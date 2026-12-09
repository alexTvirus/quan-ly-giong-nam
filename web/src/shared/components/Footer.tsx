import { Phone, User } from 'lucide-react';
import { useMushroom } from '../../state/MushroomStore';

export default function Footer() {
  const s = useMushroom();
  return (
    <footer className="mt-8 border-t border-[var(--line)] py-4 text-center text-[13px] leading-relaxed text-[var(--muted)]">
      <p>Bản web prototype - dữ liệu lưu tạm trên trình duyệt, sau này kết nối Google Sheet qua Apps Script</p>
      {s.saveNote && <p className="mt-1 font-semibold text-[var(--green)]">{s.saveNote}</p>}
      <p className="mt-1 flex flex-wrap items-center justify-center gap-1"><User size={13} /> Tồn kho không lưu sẵn — luôn tính từ Tổng bịch − Đã bán − Đã đặt <Phone size={13} className="ml-2" /> Hủy đặt sẽ trả tồn kho tự động</p>
    </footer>
  );
}
