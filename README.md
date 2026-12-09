# Quản lý giống nấm — 1 server Node, 3 phần, dùng chung 1 tầng Service

Làm theo `t1.md`. Project cũ (SPA React + file JSON) được tách thành:

```
React SPA (web/)  ── HTTP /api + /agent/chat ──►  App Server (server/, Node + Fastify + TypeScript, 1 process)
Claude Desktop / MCP Inspector ── /mcp ───────►    ├─ REST API  ┐
                                                   ├─ MCP Server ├─► Service Layer (validate, luật nghiệp vụ, AuditLog) ─► SQLite
                                                   └─ Agent      ┘
```

MCP và Agent **không viết lại logic**: chúng gọi đúng `BatchService` mà REST đang dùng.

## Chạy

```bash
npm install
cp .env.example server/.env        # chỉnh nếu cần
npm run db:seed                    # (tuỳ chọn) 3 lô + 5 dòng chia mẫu như bản demo; in ra token của 2 user
npm run dev                        # web http://localhost:5173 • API/MCP/Agent http://localhost:3001
npm test                           # 36 test: Service, REST, MCP, Agent (5 kịch bản t1) + LLM giả lập
```

Không cần API key: để trống `LLM_API_KEY` thì Agent dùng bộ phân tích luật (port từ `voice.ts` cũ) nhưng đi qua
**đúng cùng đường ống** Router → lọc tool → validator → xác nhận → Service. Điền `LLM_BASE_URL / LLM_API_KEY / LLM_MODEL`
(mọi endpoint tương thích OpenAI) để dùng LLM thật.

Production 1 container: `docker build -t quan-ly-giong-nam . && docker run -p 3001:3001 -v qlgn:/app/server/data --env-file .env quan-ly-giong-nam`

## Đối chiếu t1.md ↔ project nấm

| t1.md | Trong project |
|---|---|
| Strain | `strains` — tên + ký hiệu (mặc định: Sò tím 30 = t30, Sò trắng 45 = p45, Sò trắng 60 = p60, Nấm rơm = nr, Nấm mèo = nm) + `shelf_days` |
| Batch | `batches` — lô giống (`quantity` = tổng bịch). Bỏ `source/substrate/storage_location` vì app nấm không có các trường này |
| `split` | Là **chia lô**: đặt trước / bán trực tiếp cho 1 người → bảng `allocations` (DAT_TRUOC / DA_BAN / DA_HUY) |
| AuditLog | `audit_logs`: ai, kênh `manual/chat/mcp`, câu lệnh gốc, thành công hay bị chặn |
| Conversation | `conversations` + `conversation_messages` (state slot lưu `state_json`) |
| Idempotency-Key | `POST /api/batches`, `POST /api/batches/:id/split`; Agent tự sinh khóa từ conversation + pending |
| Luật demo giữ nguyên | Tồn = Tổng − Đã bán − Đã đặt (tính, không lưu); hủy chỉ đổi trạng thái; hủy lô hủy luôn đặt trước; sửa lô không giảm dưới đã bán+đã đặt |

## Agent (phần 3 của t1)

`POST /agent/chat` mỗi câu: lấy state + history → **Router** (LLM #1, chỉ thấy tên nhóm) → backend lọc `TOOL_TREE`
→ **Thực thi** (LLM #2, chỉ 2–4 tool) → LLM trả: hỏi lại / gọi tool đọc / gọi tool ghi.
Tool ghi **không chạy ngay**: `agent/validator.ts` kiểm 3 lớp bằng code (kiểu dữ liệu, tồn tại trong DB: giống tìm thấy 0/1/nhiều, luật nghiệp vụ),
hỏi phần thiếu hoặc dựng thẻ xác nhận. Chỉ khi người dùng bấm Đồng ý (hoặc gõ “đồng ý”) backend mới gọi Service và ghi AuditLog.
Trước khi ghi, validator chạy lại lần nữa (tồn kho có thể đã đổi). Đổi chủ đề giữa chừng → lọc lại từ đầu, bỏ slot dở dang.

## Tuỳ biến cách gọi LLM và log

Mọi request/response tới LLM đi qua **một hàm duy nhất**: `makeLlmFetch` trong `server/src/agent/llmLog.ts`.
Muốn đổi cách gọi (thêm header, sửa body, đổi URL, đọc response khác) thì sửa ở đó; prompt ở `agent/prompts.ts`;
cách đọc kết quả (tool call → hỏi lại / ghi) ở `AiSdkProvider` trong `agent/llm.ts`.

| Biến `.env` | Tác dụng |
|---|---|
| `LLM_MODEL=` (trống) hoặc `LLM_OMIT_MODEL=true` | Request **không có** trường `model` — endpoint/gateway tự chọn |
| `LLM_TOOL_MODE=auto\|json\|native` | `json`: không gửi `tools`, dành cho model nhỏ/local không biết tool calling (Router trả 1 từ, thực thi trả JSON). `auto` tự chuyển khi native thất bại |
| `LLM_AUTH=none` | **Không gửi** header `Authorization` (gateway tự xác thực). `header:x-api-key` = gửi key ở header khác |
| `LLM_HEADERS`, `LLM_BODY_OMIT`, `LLM_BODY_EXTRA` | Thêm header, xoá trường khỏi body, gộp thêm trường vào body |
| `LLM_LOG=off\|basic\|full` | `basic`: tool, số message, token, thời gian. `full`: toàn bộ body request/response. Không bao giờ ghi header nên không lộ API key |
| `LLM_LOG_FILE=./logs/llm.jsonl` | Ghi thêm ra file, mỗi dòng 1 JSON (có `conversation_id`, `stage` = router/execute) |
| `LLM_LOG_MAX_CHARS` | Cắt body quá dài trong chế độ `full` (mặc định 20000) |

Lưu ý: `LLM_LOG=full` ghi cả nội dung người dùng chat, chỉ bật khi debug.

## MCP

`POST /mcp` (Streamable HTTP, stateless), 7 tool: `list_strains, create_batch, list_batches, get_batch, split_batch, cancel_batch, get_stats`.
Thử: `npx @modelcontextprotocol/inspector` → URL `http://localhost:3001/mcp`. Với `AUTH_MODE=token` gửi header `Authorization: Bearer <token>`;
tool chạy dưới quyền đúng người đó (nhân viên không hủy được lô).

## Bảo mật & vận hành (giai đoạn 5)

- Auth: `AUTH_MODE=token` + token mỗi user; Agent và MCP dùng chung danh tính + quyền. Chỉ manager hủy lô / sửa cài đặt / xem nhật ký.
- Rate limit `/agent/chat` (`AGENT_RATE_LIMIT_MAX`, theo user). API key LLM chỉ ở server.
- Prompt caching: System Prompt cố định đặt đầu, phần động (ngày, slot) đặt cuối (`agent/llm.ts`) nên endpoint hỗ trợ cache tự hưởng prefix.
- Chi phí: bảng `llm_usage`, xem `GET /agent/conversations/:id/usage`.
- Test chỉ kiểm backend quyết định đúng/sai (Service, validator qua kịch bản agent); LLM được thay bằng server giả lập.

## Lưu ý trung thực

- Dùng `@modelcontextprotocol/sdk` 1.x (SDK chính thức, Streamable HTTP) thay vì `@modelcontextprotocol/server` ghi trong t1.
- Service viết theo kiểu Drizzle + better-sqlite3 (đồng bộ trong transaction). Đổi sang PostgreSQL/TiDB cần đổi `db/client.ts`, `db/schema.ts` sang dialect tương ứng và chuyển phần `db.transaction` sang async; chữ ký Service và nghiệp vụ không đổi.
- Chưa thử với LLM thật (không có API key trong môi trường dựng); adapter đã được kiểm bằng server giả lập chuẩn OpenAI.
- Dữ liệu JSON cũ nằm ở `server/legacy-data/` chỉ để tham khảo; app không còn đọc chúng. `npm run db:seed` nạp lại cùng dữ liệu mẫu.

## Cập nhật: tìm kiếm, thống kê, link lô, trợ lý dạng nút

- **Không phân biệt hoa thường**: tên/mã giống được so sánh sau khi `lowercase` + gộp khoảng trắng (cột `strains.name_key`, unique index; DB cũ tự migrate). Các giá trị enum (`mode`, `status`, `bucket`) nhận cả chữ thường.
- **Thống kê** (`GET /api/stats`, MCP/Agent tool `get_stats`): tham số `from`, `to`, `strain_id` hoặc `strain` (tên), `status` (trạng thái lô), `bucket` = `AVAILABLE` (tồn chưa đặt) | `RESERVED` (đã đặt trước) | `SOLD` (đã bán) | `ALL`, `limit`. Mỗi dòng kết quả có `link` tới lô. Ngày lọc theo: ngày cấy (AVAILABLE), ngày đặt (RESERVED), ngày bán (SOLD).
- **Link lô**: `#/kho/<mã lô>`; đặt `APP_BASE_URL=https://domain` để server trả link tuyệt đối (Agent/MCP dùng được).
- **Trợ lý** là nút nổi góc dưới phải, bấm mới mở; trong chat, link lô bấm được.
- **415 Unsupported Media Type**: server chấp nhận `application/json`, `text/plain`, `x-www-form-urlencoded`, body rỗng; `/mcp` tự bổ sung header `Content-Type`/`Accept` còn thiếu. Nếu lỗi đến từ cổng LLM, xem trường `error_body` trong log LLM (`LLM_LOG=basic`).
- **Chép nhanh mã lô**: ở tab Phòng quản lý giống, bấm vào mã lô (danh sách và chi tiết lô) để chép vào clipboard.
- **Docker**: build stage ép `NODE_ENV=development` + `npm ci --include=dev` (tránh lỗi `tsc: not found` khi nền tảng đặt `NODE_ENV=production` lúc build); runtime giữ nguyên node_modules (không prune, vì server chạy bằng tsx), chạy bằng `tsx src/index.ts`. Mount volume vào `/app/server/data` để giữ SQLite.

## Loại giống: tên + ký hiệu; ngày sẵn bán nhập tay (có thể trống)

- Mỗi giống có **tên** (`name`) và **ký hiệu** (`code`). Nói với trợ lý bằng tên, ký hiệu hoặc một phần tên đều được ("t30", "P45", "sò trắng 60", "nấm mèo"); nếu mơ hồ trợ lý hỏi lại. Danh sách chọn giống chỉ hiện "Tên (ký hiệu)".
- **Đổi ký hiệu an toàn**: lô, đặt, bán chỉ lưu `strain_id`; mọi nơi tìm giống đi qua `StrainService.search`. Danh sách mặc định chỉ ở `server/src/db/seed.ts`. Đổi bằng trang Admin hoặc `PATCH /api/strains/:id` (chỉ quản lý).
- **Ngày sẵn bán (`ready_date`) mặc định `null`**, không tự tính, không hỏi. Người cấy nhập tay sau bằng "Sửa thông tin lô giống" (hoặc `PATCH /api/batches/:code {ready_date}`; gửi `null`/`""` để xóa). Chỗ nào chưa có ngày thì không hiển thị; "Lô sắp sẵn bán" ở Trang chủ chỉ tính lô đã có ngày.
- **Lô tạo xong là sẵn bán ngay** (`READY`) khi còn hàng; chỉ còn `READY` / `SOLD_OUT` / `CANCELLED` (không còn `NOT_READY`).
- **Tạo lô có hộp xác nhận**, nút bị khóa khi đang gửi (chống bấm liên tục tạo trùng, kèm Idempotency-Key), tạo xong form được xóa trống.
- **Phòng quản lý giống**: nút "Sửa thông tin lô giống" và "Hủy lô giống" chỉ nằm ở phần chi tiết lô (phía trên Đặt phôi), không còn trong danh sách lô.
- DB cũ (ready_date NOT NULL) tự được dựng lại để cho phép null, dữ liệu cũ giữ nguyên; giống cũ ("Sò trắng 30"…) đổi tên/ký hiệu ở Admin.

## Trợ lý tìm kiếm: trả link tới kết quả

- Hỏi kiểu "Tìm các lô sò trắng p45, có ngày cấy trong tháng 11/2026" (hoặc "tháng này", "tháng trước", "từ 01/11 đến 15/11", "7 ngày qua"): trợ lý liệt kê lô và đính kèm link bấm được.
- `POST /agent/chat` trả thêm `links: [...]` (và `ui` = link đầu, tương thích cũ): `open_kho` (mở Phòng quản lý giống đã lọc sẵn theo giống, khoảng ngày cấy, trạng thái, từ khóa), `open_stats` (mở Thống kê với bộ lọc tương ứng), `open_batch` (mở chi tiết từng lô, tối đa 8 lô). Link chỉ dựng từ dữ liệu server vừa đọc, dùng chung cho chế độ LLM và chế độ rule. Mã lô trong câu trả lời cũng bấm được.

## Lọc theo ngày hẹn lấy; số lô hiển thị ở Trang chủ

- **Lọc theo ngày hẹn lấy** (ngày hẹn lấy của đơn *đặt phôi*): chỉ tính đơn **đặt trước còn chờ lấy** (`DAT_TRUOC`); đơn đã bán/đã hủy không tính.
  - Web, tab *Phòng quản lý giống*: khung "Lọc theo ngày hẹn lấy" (từ / đến) — hiện các lô có ít nhất 1 đơn hẹn lấy trong khoảng; có chip "Ngày hẹn lấy: …" để bỏ lọc.
  - REST / MCP / Agent: `GET /api/batches?pickup_from=&pickup_to=` (lọc lô) và `GET /api/stats?pickup_from=&pickup_to=` (tool `get_stats`, danh sách đơn kèm khách, số bịch, `pickup_date`, xếp theo ngày hẹn lấy). Khi có `pickup_*` thì `from`/`to` không bắt buộc, `bucket` chỉ nhận `RESERVED`/`ALL`.
  - Trợ lý: "Đơn nào hẹn lấy ngày 20/12?", "Tìm đơn đặt phôi hẹn lấy từ 18/12 đến 22/12", "đơn hẹn lấy của sò tím 30 trong 7 ngày tới" (N ngày tới = hôm nay → hôm nay + N; không nói khoảng nào = từ hôm nay trở đi). Trả danh sách + link mở Phòng quản lý giống đã lọc sẵn theo ngày hẹn lấy. Câu *lệnh đặt* có "hẹn lấy" (vd "Đặt 2 bịch lô … cho chị Hoa hẹn lấy 25/12") vẫn là lệnh ghi có xác nhận.
  - Sửa kèm: dò tên giống bỏ chữ "tìm" (trước đây "Tìm …" bị nhầm với "Sò **tím** 30" vì bỏ dấu).
- **Trang chủ — "Lô sắp sẵn bán"**: hiển thị N lô **mới nhất theo ngày tạo lô** (`created_at`, trước đây: 3 lô gần ngày sẵn bán nhất). Vẫn chỉ gồm lô chưa hủy, còn tồn, có ngày sẵn bán chưa qua. N cấu hình ở **Admin → "Danh sách Lô sắp sẵn bán → Số lô hiển thị"** (1–50, mặc định 10), lưu trong cài đặt `soLoTrangChu` (`GET/PUT /api/settings`). Cài đặt cũ chưa có trường này tự dùng 10.

## Trợ lý: không nói ngày = tất cả các ngày; "có thể đặt phôi" = tìm lô còn hàng

- Tìm / thống kê **không có ngày cụ thể** thì **không** thêm điều kiện ngày (trước đây thống kê tự lấy tháng hiện tại). `from`/`to` của `get_stats` giờ không bắt buộc; bỏ trống = mọi ngày. Link "Mở trang Thống kê" khi đó mở khoảng 2000–2099.
- "tìm tất cả sò tím 30 (t30)" liệt kê lô ở mọi ngày. "…, có thể đặt phôi (trước)", "muốn đặt", "để đặt/mua" = **tìm lô còn hàng để đặt** (`list_batches status=READY` / thống kê `AVAILABLE`), khác "đã đặt trước" (các đơn đã có, `RESERVED`) và khác lệnh đặt (có số bịch/mã lô/người nhận). Đã thêm hướng dẫn tương ứng vào prompt Router/Thực thi cho chế độ LLM và vào bộ luật cho chế độ không LLM.
