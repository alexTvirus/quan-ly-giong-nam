/** Khóa so sánh: chữ thường (Unicode), gộp khoảng trắng. "Nấm  mèo" = "nấm mèo". Giữ dấu để "Nấm" khác "Nam". */
export function normKey(s: string): string {
  return s.normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();
}

export function removeDiacritics(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
}

/** Khóa "gọn" để khớp ký hiệu: bỏ dấu, chữ thường, bỏ mọi ký tự không phải chữ/số. "T 30", "t-30", "T30" đều ra "t30". */
export function compactKey(s: string): string {
  return removeDiacritics(s).replace(/[^a-z0-9]/g, '');
}
