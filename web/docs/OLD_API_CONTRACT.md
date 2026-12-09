# API Contract — backend thật phải giữ đúng contract này

Frontend chỉ gọi **duy nhất 1 endpoint**: `POST /actions` với body JSON.
Backend FAKE (`server/`) và backend thật (Apps Script / Node / Firestore...)
đều phải nói cùng 1 thứ tiếng này, nên đổi backend không cần sửa `src/`.

## Endpoint

```
POST /actions
Content-Type: application/json

Request:  { "action": string, "args": object }
Success:  { "data": ... }
Error:    { "error": string }  + HTTP status != 200
```

> Hiện tại `src/api/client.ts` dùng `VITE_API_BASE || '/actions'`.
> Ở dev, `/actions` được Vite proxy sang `http://localhost:3001` (backend fake).
> Ở prod với backend thật, đặt `VITE_API_BASE=<URL backend thật>`.

## Actions

### 1. `records.list`

```json
// Request
{ "action": "records.list", "args": { "collection": "lo_giong" } }

// Response
{ "data": { "records": [ { "id": "rec_...", "value": { "maLo": "...", "...": "..." } } ] } }
```

### 2. `records.create`

```json
// Request
{
  "action": "records.create",
  "args": {
    "collection": "phan_bo",
    "value": { "clientId": "pb-...", "maLo": "20261201-01", "ten": "Chị Lan", "soBich": 4, "trangThai": "DAT_TRUOC", "...": "..." },
    "idempotency_key": "pb-abc-123"
  }
}

// Response — LUÔN trả về id để frontend dùng cho replace sau này
{ "data": { "id": "rec_...", "record": { "id": "rec_...", "value": { "...": "..." } } } }
```

**Idempotency (bắt buộc):** nếu nhận lại đúng `idempotency_key` đã có,
trả về record cũ, **không tạo thêm dòng mới**. Frontend tạo key dạng
`lot-<maLo>`, `pb-<clientId>`, `pb-override-<clientId>-<trangThai>`,
`cai-dat-trang-chu`, `lot-cancel-<maLo>-<timestamp>`...

### 3. `records.replace`

```json
// Request
{ "action": "records.replace", "args": { "collection": "cai_dat_trang_chu", "id": "rec_...", "value": { "sapNgay": 3, "...": "..." } } }

// Response
{ "data": { "id": "rec_...", "record": { "id": "rec_...", "value": { "...": "..." } } } }
```

Nếu `id` không tồn tại → `{ "error": "..." }` + HTTP 404.

### 4. (Tùy chọn) `records.delete` + `ping`

```json
{ "action": "records.delete", "args": { "collection": "lo_giong", "id": "rec_..." } } → { "data": { "deleted": true, "id": "rec_..." } }
{ "action": "ping", "args": {} } → { "data": { "ok": true } }
```

App hiện không dùng `delete` (hủy = đổi trạng thái, không xóa dòng).

## Collections

| Collection | 1 record (`value`) là gì | Ai tạo |
|---|---|---|
| `lo_giong` | 1 lô: `{ maLo, maGiong, tongKg, tongBich, ngayCay, nguoiCay, ghiChu, clientId, ngaySanSang, trangThaiLo, lyDoHuy }` | Tạo lô / Sửa lô / Hủy lô (ghi thêm record mới, không sửa record cũ) |
| `phan_bo` | 1 dòng chia phôi: `{ clientId, maLo, ten, soBich, trangThai: DAT_TRUOC \| DA_BAN \| DA_HUY, ngayDat, ngayHenLay, ngayBan, isOverride? }` | Đặt / Bán / Hủy đặt (hủy = tạo record `isOverride: true` để frontend áp đè) |
| `cai_dat_trang_chu` | 1 object cài đặt: `{ sapNgay, banMode, banMonths, datMode, datNgay, tonMode }` | Admin lưu cài đặt (create lần đầu, replace các lần sau) |

## Quy tắc backend KHÔNG được tự ý làm

- **Không tự tính tồn kho.** Tồn kho = `tongBich − DA_BAN − DAT_TRUOC`, tính ở `src/domain/inventory.ts`. Backend chỉ lưu hộ `value`.
- **Không xóa dòng khi hủy.** Hủy lô / hủy đặt = ghi thêm record mới với `trangThai = DA_HUY` / `isOverride: true`. Lịch sử phải còn.
- **Không đổi shape của `value`.** Frontend đọc `value.maLo`, `value.trangThai`, `value.soBich`... trực tiếp. Đổi key là vỡ app.
- **Không bỏ `idempotency_key`.** Không có nó, bấm 2 lần / mạng retry sẽ nhân đôi lô và nhân đôi đặt.

## Ví dụ Apps Script (Google Sheet) — gợi ý, không bắt buộc

- Sheet `LO_GIONG` / `PHAN_BO` / `CAI_DAT` mỗi sheet 1 dòng = 1 record.
- Cột: `id | idempotency_key | value_json | createdAt | updatedAt`.
- `doPost(e)`: parse `{action, args}`, switch 3 action trên, trả `ContentService.createTextOutput(JSON.stringify({data}))`.
- Deploy Web App → lấy URL → đặt vào `VITE_API_BASE`.

## Test nhanh với backend fake

```bash
npm run server
curl -X POST http://localhost:3001/actions -H "Content-Type: application/json" -d '{"action":"records.list","args":{"collection":"lo_giong"}}'
curl -X POST http://localhost:3001/actions -H "Content-Type: application/json" -d '{"action":"ping","args":{}}'
```
