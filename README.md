# Outbox + Inbox + NATS JetStream với NestJS

**Mô phỏng:** Order Service (A) tạo order → publish event `order.created` → Notification Service (B) nhận, ghi notification, đảm bảo không xử lý trùng.

---

## Cấu trúc project

```
Outbox/
├── docker-compose.yml
├── Order-Service/          ← HTTP API, port 3000
│   ├── main.ts
│   ├── app.module.ts
│   ├── orders.module.ts
│   ├── order.entity.ts
│   ├── outbox-event.entity.ts
│   ├── orders.service.ts
│   ├── orders.controller.ts
│   ├── outbox-publisher.worker.ts
│   ├── package.json
│   └── tsconfig.json
└── Notification-Service/   ← NATS consumer, không có HTTP
    ├── main.ts
    ├── app.module.ts
    ├── notifications.module.ts
    ├── processed-event.entity.ts
    ├── notification.entity.ts
    ├── order-consumer.worker.ts
    ├── package.json
    └── tsconfig.json
```

---

## Khởi động

### Bước 1 — Cài dependencies

```powershell
cd d:\Projects\Practice\Outbox\Order-Service
npm install

cd d:\Projects\Practice\Outbox\Notification-Service
npm install
```

### Bước 2 — Chạy hạ tầng

```powershell
cd d:\Projects\Practice\Outbox
docker compose up -d
```

### Bước 3 — Mở 2 terminal, chạy 2 service

**Terminal A — Order Service:**

```powershell
cd d:\Projects\Practice\Outbox\Order-Service
npm run dev
```

```
Order Service running on http://localhost:3000
[OutboxPublisherWorker] Connected to NATS JetStream
```

**Terminal B — Notification Service:**

```powershell
cd d:\Projects\Practice\Outbox\Notification-Service
npm run dev
```

```
Notification Service running — listening to NATS...
```

---

## Lệnh tiện ích

### Tạo order bình thường

```powershell
Invoke-RestMethod -Uri http://localhost:3000/orders -Method POST `
  -ContentType "application/json" `
  -Body '{"productName":"Laptop","amount":1}'
```

### Xem trạng thái DB

```powershell
# Xem tất cả orders
docker exec outbox-postgres-1 psql -U app -d app -c "SELECT * FROM orders;"

# Xem outbox events (publishedAt = NULL là chưa publish được)
docker exec outbox-postgres-1 psql -U app -d app -c "SELECT * FROM outbox_events;"

# Xem notifications
docker exec outbox-postgres-1 psql -U app -d app -c "SELECT * FROM notifications;"

# Xem processed events (inbox)
docker exec outbox-postgres-1 psql -U app -d app -c "SELECT * FROM processed_events;"
```

### Reset DB về trạng thái trống

```powershell
docker exec outbox-postgres-1 psql -U app -d app -c `
  "TRUNCATE orders, outbox_events, notifications, processed_events RESTART IDENTITY CASCADE;"
```

---

## Test 1 — Rollback transaction

**Mục tiêu:** Xác nhận Order và OutboxEvent luôn commit/rollback cùng nhau.

**Bước 1:** Mở file `Order-Service/orders.service.ts`, bỏ comment dòng throw:

```typescript
// Trước:
// throw new Error('simulate crash after order, before commit')

// Sau (bỏ comment):
throw new Error('simulate crash after order, before commit')
```

**Bước 2:** Restart Order Service (Ctrl+C rồi `npm run dev` lại).

**Bước 3:** Reset DB rồi gọi API:

```powershell
# Reset DB
docker exec outbox-postgres-1 psql -U app -d app -c `
  "TRUNCATE orders, outbox_events, notifications, processed_events RESTART IDENTITY CASCADE;"

# Gọi API
try {
  Invoke-RestMethod -Uri http://localhost:3000/orders -Method POST `
    -ContentType "application/json" `
    -Body '{"productName":"TestRollback","amount":1}'
} catch { "HTTP $($_.Exception.Response.StatusCode.value__)" }
```

**Bước 4:** Kiểm tra DB — cả 2 bảng phải = 0:

```powershell
docker exec outbox-postgres-1 psql -U app -d app -c `
  "SELECT COUNT(*) as orders FROM orders; SELECT COUNT(*) as outbox_events FROM outbox_events;"
```

**Kết quả đúng:**

```
 orders
--------
      0

 outbox_events
---------------
              0
```

**Bước 5:** Comment lại dòng throw, restart Order Service để dùng cho test tiếp.

---

## Test 2 — NATS Outage

**Mục tiêu:** Order vẫn tạo được khi NATS chết, worker tự publish bù khi NATS sống lại.

**Bước 1:** Tắt NATS:

```powershell
docker compose stop nats
```

Log Order Service sẽ thấy: `NATS connection closed, will reconnect on next poll...`

**Bước 2:** Tạo 2 orders (API vẫn phải trả 201):

```powershell
Invoke-RestMethod -Uri http://localhost:3000/orders -Method POST `
  -ContentType "application/json" -Body '{"productName":"Laptop","amount":1}'

Invoke-RestMethod -Uri http://localhost:3000/orders -Method POST `
  -ContentType "application/json" -Body '{"productName":"Phone","amount":2}'
```

**Bước 3:** Kiểm tra outbox — phải có 2 row, `publishedAt` trống:

```powershell
docker exec outbox-postgres-1 psql -U app -d app -c "SELECT * FROM outbox_events;"
```

```
 id      | eventType     | ... | publishedAt
---------+---------------+-----+------------
 uuid-1  | order.created | ... |             ← NULL = chờ
 uuid-2  | order.created | ... |             ← NULL = chờ
```

**Bước 4:** Bật lại NATS:

```powershell
docker compose start nats
```

**Bước 5:** Đợi ~2-4 giây, kiểm tra lại — `publishedAt` phải có giá trị:

```powershell
docker exec outbox-postgres-1 psql -U app -d app -c "SELECT * FROM outbox_events;"
```

```
 id     | eventType     | ... | publishedAt
--------+---------------+-----+---------------------
 uuid-1 | order.created | ... | 2026-08-10 07:35:43  ← đã publish
 uuid-2 | order.created | ... | 2026-08-10 07:35:43  ← đã publish
```

Log Order Service: `Published order.created (uuid-1)`, `Published order.created (uuid-2)`

---

## Test 3 — Redelivery

**Mục tiêu:** Notification Service restart vẫn nhận lại event chưa xử lý.

**Bước 1:** Ctrl+C tắt Notification Service (Terminal B).

**Bước 2:** Tạo 1 order mới từ Terminal A:

```powershell
Invoke-RestMethod -Uri http://localhost:3000/orders -Method POST `
  -ContentType "application/json" -Body '{"productName":"Tablet","amount":3}'
```

Event sẽ được worker publish lên NATS nhưng không có consumer nhận.

**Bước 3:** Bật lại Notification Service:

```powershell
cd d:\Projects\Practice\Outbox\Notification-Service
npm run dev
```

**Kết quả đúng** — log ngay lập tức thấy:

```
[OrderConsumerWorker] Processed event <uuid-của-Tablet>
```

Kiểm tra DB:

```powershell
docker exec outbox-postgres-1 psql -U app -d app -c "SELECT * FROM notifications;"
```

Phải có row `Order Tablet created!`.

---

## Test 4 — Idempotency

**Mục tiêu:** Cùng 1 eventId publish 3 lần → chỉ tạo đúng 1 notification.

**Bước 1:** Chạy script publish trùng (cần Notification-Service đang chạy):

```powershell
cd d:\Projects\Practice\Outbox\Notification-Service
node test-idempotency.js
```

Hoặc tạo file `test-idempotency.js` trong thư mục `Notification-Service`:

```javascript
const { connect, JSONCodec } = require('nats')

async function main() {
  const nc = await connect({ servers: 'localhost:4222' })
  const jc = JSONCodec()
  const js = nc.jetstream()

  const payload = {
    eventId: 'test-dup-1',
    orderId: 'order-x',
    productName: 'Widget',
  }

  for (let i = 1; i <= 3; i++) {
    await js.publish('order.created', jc.encode(payload))
    console.log(`Published #${i}: eventId=${payload.eventId}`)
  }

  await nc.drain()
}

main().catch(console.error)
```

**Bước 2:** Xem log Notification Service — phải thấy:

```
LOG  [OrderConsumerWorker] Processed event test-dup-1       ← lần 1: xử lý
WARN [OrderConsumerWorker] Skip duplicate event test-dup-1  ← lần 2: bỏ qua
WARN [OrderConsumerWorker] Skip duplicate event test-dup-1  ← lần 3: bỏ qua
```

**Bước 3:** Kiểm tra DB:

```powershell
docker exec outbox-postgres-1 psql -U app -d app -c "SELECT * FROM notifications; SELECT * FROM processed_events;"
```

**Kết quả đúng:**

```
notifications   → 1 row duy nhất với orderId = 'order-x'
processed_events → 1 row với eventId = 'test-dup-1'
```

---

## Checklist

- [ ] **Test 1** — Rollback: API trả 500, `orders` và `outbox_events` đều = 0 row
- [ ] **Test 2** — Outage: NATS tắt, order vẫn 201, worker tự publish bù sau khi NATS sống lại
- [ ] **Test 3** — Redelivery: Notification Service restart, tự nhận event bỏ lỡ
- [ ] **Test 4** — Idempotency: publish 3 lần cùng eventId, chỉ có 1 notification trong DB

---

## Troubleshooting

| Lỗi                                   | Nguyên nhân                                 | Fix                                                        |
| ------------------------------------- | ------------------------------------------- | ---------------------------------------------------------- |
| `role "app" does not exist`           | Kết nối nhầm vào Postgres local (port 5432) | Kiểm tra `docker compose ps` — Postgres phải map port 5433 |
| `EADDRINUSE :::3000`                  | Order Service đang chạy ở terminal khác     | Tắt terminal cũ hoặc `Stop-Process -Name node`             |
| API trả 500 mãi                       | Dòng `throw new Error(...)` đang bỏ comment | Comment lại trong `orders.service.ts` rồi restart          |
| Notification Service không nhận event | NATS đang tắt                               | `docker compose start nats`                                |
