import type { DashboardSettings } from './types';

// Danh sách giống, lô, đặt/bán giờ nằm ở server (DB). Chỉ còn mặc định giao diện ở đây.
export const DEFAULT_SETTINGS: DashboardSettings = {
  sapNgay: 3,
  banMode: '1',
  banMonths: 1,
  datMode: 'all',
  datNgay: 7,
  tonMode: 'all',
  soLoTrangChu: 10,
};

export const DEFAULT_SO_NGAY = 15;
