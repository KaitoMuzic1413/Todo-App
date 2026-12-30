# Kaito Todo App

Ứng dụng quản lý công việc (Todo, Calendar, Pomodoro/Focus, Gamification, Premium, thông báo email/push) viết bằng **MERN** (MongoDB, Express, React/Vite, Node.js), kèm bản desktop/mobile (Tauri) và triển khai web production trên **Cloudflare Workers + Render**.

> **Tài liệu này ghi lại kiến trúc deploy hiện tại và toàn bộ các lỗi build/deploy đã gặp kèm cách sửa.** Khi gặp lỗi, bấm `Ctrl + F` tìm chuỗi lỗi (ví dụ `containers/me`, `vitest`, `EPERM`, `bcrypt.node`, `Authentication error`) trong file này trước khi sửa.

---

## Mục lục

1. [Kiến trúc production hiện tại](#1-kiến-trúc-production-hiện-tại)
2. [Cách deploy chuẩn (khuyên dùng)](#2-cách-deploy-chuẩn-khuyên-dùng)
3. [Chạy và kiểm thử ở máy local](#3-chạy-và-kiểm-thử-ở-máy-local)
4. [Sổ tay xử lý lỗi đã gặp (Tra cứu nhanh)](#4-sổ-tay-xử-lý-lỗi-đã-gặp-tra-cứu-nhanh)
   - [4.1 Lỗi `Cannot find package 'vitest'` khi `vite build` trên Render / production](#41-lỗi-cannot-find-package-vitest-khi-vite-build-trên-render--production)
   - [4.2 Cloudflare rớt ở pha `Deploying`: API `/containers/me` báo `401`/`403` (`Authentication error`)](#42-cloudflare-rớt-ở-pha-deploying-api-containersme-báo-401403-authentication-error)
   - [4.3 Windows local: `EPERM: operation not permitted, unlink ...bcrypt.node` (`-4048`)](#43-windows-local-eperm-operation-not-permitted-unlink-bcryptnode--4048)
   - [4.4 `wrangler deploy --dry-run` báo lỗi thiếu Docker CLI](#44-wrangler-deploy---dry-run-báo-lỗi-thiếu-docker-cli)
   - [4.5 `wrangler login` bị timeout hoặc đòi `CLOUDFLARE_API_TOKEN`](#45-wrangler-login-bị-timeout-hoặc-đòi-cloudflare_api_token)
   - [4.6 API trả `403`: `This request must come from the application` / `Request origin is not allowed` / lỗi CORS](#46-api-trả-403-this-request-must-come-from-the-application--request-origin-is-not-allowed--lỗi-cors)
   - [4.7 Cron nhắc việc không chạy hoặc `/api/internal/jobs/...` trả `401 Unauthorized`](#47-cron-nhắc-việc-không-chạy-hoặc-apiinternaljobs-trả-401-unauthorized)
   - [4.8 Backend crash `SyntaxError: Unexpected token '<<'` sau khi merge](#48-backend-crash-syntaxerror-unexpected-token--sau-khi-merge)
   - [4.9 Mẹo lấy đúng log lỗi trên Cloudflare (không lấy thiếu đoạn)](#49-mẹo-lấy-đúng-log-lỗi-trên-cloudflare-không-lấy-thiếu-đoạn)
5. [Quy tắc an toàn khi sửa repo / Git](#5-quy-tắc-an-toàn-khi-sửa-repo--git)
6. [Vị trí các file cấu hình quan trọng](#6-vị-trí-các-file-cấu-hình-quan-trọng)

---

## 1. Kiến trúc production hiện tại

```text
Trình duyệt
   │  https://todo-app.kaitomuzicvn.workers.dev
   ▼
Cloudflare Worker (`worker/index.js`)  ─── gói Free, KHÔNG dùng Containers/Docker
   ├── Request không phải `/api`  ──►  Assets tĩnh (`./frontend/dist`, SPA fallback)
   └── Request `/api` hoặc `/api/*` ──► Proxy sang Render (`API_ORIGIN`)
                                        https://todo-app-itr6.onrender.com
                                                │
                                                ▼
                                     Express + MongoDB Atlas (GridFS)
```

- **Frontend trên Cloudflare:** Cloudflare Workers Builds chạy `npm run build` ở root (chỉ cài & build `frontend` với `--include=dev`), sau đó tự chạy `npx wrangler deploy`.
- **Backend trên Render:** Express chạy liên tục (`npm start` hoặc Docker tùy cấu hình service trên Render). Frontend **không** gọi thẳng URL Render từ trình duyệt; nó gọi `/api` cùng origin rồi Worker chuyển tiếp sang Render (`frontend/src/lib/apiConfig.js` tự chọn `/api` khi hostname kết thúc bằng `.workers.dev` hoặc `.pages.dev`).
- **Tại sao không dùng Cloudflare Containers?** Containers là tính năng của gói trả phí (**Workers Paid**). Tài khoản đang dùng gói **Free**, nên mọi cấu hình `containers` trong `wrangler.jsonc` đều fail ở bước deploy. `Dockerfile` ở root chỉ giữ lại để chạy backend bằng Docker ở nơi khác (Render/VPS); Wrangler **bỏ qua** `Dockerfile` khi `wrangler.jsonc` không có mục `containers`.
- Chi tiết về Cloudflare xem thêm: [`CLOUDFLARE_DEPLOYMENT.md`](./CLOUDFLARE_DEPLOYMENT.md).

## 2. Cách deploy chuẩn (khuyên dùng)

**Không cần cài Docker, không cần `wrangler login` trên máy local.** Chỉ cần push code lên nhánh `main`:

```powershell
# Chạy từ thư mục gốc repo (Kaito-todo-app)
git add .
git commit -m "mô tả thay đổi"
git push origin main
```

Sau khi push:
1. **Cloudflare Workers Builds** tự bắt đầu build commit mới (Workers & Pages → `todo-app` → Builds/Deployments).
2. **Render** tự deploy lại backend nếu thay đổi thuộc phần backend / cấu hình Render (nếu Render đang bật Auto-Deploy).
3. Nếu muốn chạy lại ngay mà không push code mới: vào Cloudflare Dashboard bấm **Retry build**.

## 3. Chạy và kiểm thử ở máy local

Yêu cầu: **Node.js 24** (`engines` trong `package.json` yêu cầu `>=24.0.0 <25`).

> Mẹo PowerShell: luôn dùng `npm --prefix <thư_mục> ...` từ thư mục gốc repo để tránh lỗi đang đứng sẵn trong `frontend`/`backend` rồi gõ `cd frontend` bị lỗi đường dẫn.

```powershell
# Cài dependencies (lần đầu hoặc sau khi đổi package.json)
npm --prefix backend ci
npm --prefix frontend ci --include=dev

# Chạy backend local (cổng mặc định 5001, tự reload bằng nodemon)
npm --prefix backend run dev

# Chạy frontend local (Vite proxy `/api` sang backend local)
npm --prefix frontend run dev

# Build frontend production (kiểm tra lỗi build trước khi push)
npm --prefix frontend run build

# Chạy toàn bộ test
npm --prefix backend test
npm --prefix frontend test
node --test worker/test/*.test.js

# Lint
npm --prefix backend run lint
npm --prefix frontend run lint
```

Kiểm tra bản Cloudflare sắp deploy mà **không cần deploy thật** và **không cần Docker**:

```powershell
npx --yes wrangler@4.136.0 deploy --dry-run
```

---

## 4. Sổ tay xử lý lỗi đã gặp (Tra cứu nhanh)

### 4.1 Lỗi `Cannot find package 'vitest'` khi `vite build` trên Render / production

**Triệu chứng:**
- Build frontend trên Render (hoặc chạy `vite build` với `NODE_ENV=production` khi `node_modules/vitest` không tồn tại) thất bại với `Cannot find package 'vitest' imported from .../frontend/vite.config.js`.

**Nguyên nhân:**
- Trước đây `frontend/vite.config.js` import từ `vitest/config` (hoặc chứa block `test` import `vitest`). Khi build với `NODE_ENV=production`, `npm` bỏ qua `devDependencies` (nơi chứa `vitest`), nên chỉ cần import `vitest` là build gãy ngay trước cả khi chạy `vite build`.

**Cách đã sửa — tuyệt đối giữ nguyên quy ước này:**
- `frontend/vite.config.js` **chỉ** import `defineConfig` từ `'vite'`, **KHÔNG** có block `test`, **KHÔNG** import bất cứ gì từ `vitest`.
- Toàn bộ cấu hình test nằm trong file riêng **`frontend/vitest.config.js`** (dùng `mergeConfig` với `vite.config.js`). Vitest tự động ưu tiên đọc `vitest.config.js` khi chạy `vitest run`.
- `vite`, `@vitejs/plugin-react`, `@tailwindcss/vite` cần lúc build phải nằm trong `dependencies` (hoặc bắt buộc cài kèm devDeps).
- Script `build` ở root `package.json` luôn dùng `npm --prefix frontend ci --include=dev` để kể cả khi môi trường đặt `NODE_ENV=production`, `npm ci` vẫn cài devDependencies cho bước build frontend.

**Cách kiểm chứng local (mô phỏng server production thiếu `vitest`):**
- Chạy `npm --prefix frontend run build` bình thường; không được sửa `vite.config.js` thêm lại `test` hay `vitest/config`.

---

### 4.2 Cloudflare rớt ở pha `Deploying`: API `/containers/me` báo `401`/`403` (`Authentication error`)

**Triệu chứng:**
- Log báo `npm run build` / `vite build` **thành công** (build xong trong vài giây).
- Pha `Deploying` chạy `npx wrangler deploy`, build Docker image `todo-app-apicontainer-base` xong, rồi rớt với:
  - `A request to the Cloudflare API (/accounts/<account_id>/containers/me) failed`
  - `status: 403`, `body: { error: 'Authentication error' }` hoặc `401`
  - Kết thúc bằng `Failed: error occurred while running deploy command`.

**Nguyên nhân thật:**
- `wrangler.jsonc` có mục **`containers`** (kèm Durable Object `API_CONTAINER`/`ApiContainer`).
- Trước khi deploy container, Wrangler gọi `/containers/me` để kiểm tra quyền dùng Containers của tài khoản. **Tài khoản đang ở gói Free** (chưa đủ điều kiện Workers Paid + bật Containers) nên API này từ chối.
- Đây là lỗi **gói/quyền Containers của tài khoản**, **KHÔNG phải lỗi code, không phải lỗi `Dockerfile`, cũng không phải thiếu quyền Build token**. Việc tạo lại API token hay cấp thêm quyền token đều **vô ích**. (Tham khảo: issue `cloudflare/developer-platform#26`, `cloudflare/workers-sdk#13904`.)

**Cách xử lý:**
- **Nếu dùng gói Free (hiện tại đang áp dụng):**
  - Giữ `wrangler.jsonc` **không có** `containers`, `durable_objects` (cho container), `exports`.
  - Worker chỉ phục vụ `frontend/dist` + proxy `/api` sang Render qua biến `API_ORIGIN`.
  - Sau khi sửa `wrangler.jsonc`, push lên `main` (hoặc bấm **Retry build** nếu build đang chạy commit mới nhất).
- **Nếu bắt buộc muốn chạy Containers:** phải nâng cấp **Workers Paid** (từ $5/tháng, phí Containers tính thêm), mở trang **Compute (Workers) → Containers** trên đúng account để kích hoạt, rồi mới thêm lại cấu hình `containers`.
- **Ngoại lệ duy nhất nên bấm Retry ngay:** nếu log `/containers/me` trả mã **`500`/`502`/`503`** (lỗi tạm thời phía Cloudflare, đã từng có trường hợp lần đầu 500 rồi Retry pass). Mã `401`/`403` thì bấm Retry bao nhiêu lần cũng rớt.

---

### 4.3 Windows local: `EPERM: operation not permitted, unlink ...bcrypt.node` (`-4048`)

**Triệu chứng:**
- Chạy `npm run build` ở root hoặc `npm --prefix backend ci` trên Windows báo:
  ```text
  npm error code EPERM
  npm error syscall unlink
  npm error path ...\backend\node_modules\bcrypt\prebuilds\win32-x64\bcrypt.node
  npm error errno -4048
  ```
- Sau lỗi này, chạy backend local báo thiếu package (`Cannot find package 'cors'`, `express`...) vì `npm ci` đã **xóa một phần `node_modules` trước khi bị chặn**.

**Nguyên nhân:**
- Tiến trình backend local (`nodemon ... src/server.js` hoặc `node src/server.js`) **đang chạy** và Windows khóa file native `bcrypt.node` đang nạp vào bộ nhớ.
- **Lỗi này chỉ xảy ra trên Windows local đang mở server**, không xảy ra trên Cloudflare/Linux/Render.

**Cách sửa an toàn (không mất code, không đụng git):**

```powershell
# 1. Tìm và dừng đúng tiến trình đang chạy backend src/server.js (không kill nhầm tiến trình khác)
$procs = Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" | Where-Object {
  $_.CommandLine -like '*src/server.js*' -and $_.CommandLine -notlike '*node:internal*'
}
$procs | Select-Object ProcessId, CommandLine   # xem lại danh sách trước khi tắt
$procs | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }

# 2. Chờ 2 giây rồi cài lại đầy đủ backend/node_modules
Start-Sleep -Seconds 2
npm --prefix backend ci

# 3. Kiểm tra backend chạy lại bình thường
npm --prefix backend run dev
```

- Lưu ý: không chạy `npm run build` ở root trên Windows khi đang mở `npm run dev` của backend (root `build` hiện tại chỉ build `frontend`, nhưng nếu bạn tự thêm `backend ci` vào thì nhớ tắt backend trước).

---

### 4.4 `wrangler deploy --dry-run` báo lỗi thiếu Docker CLI

**Triệu chứng:**
```text
[ERROR] The Docker CLI is needed to build the configured image before deploying (even in dry-run mode) but could not be launched.
```

**Nguyên nhân:**
- Wrangler bắt buộc phải gọi Docker để build image khai báo trong `containers` **ngay cả khi chỉ chạy `--dry-run`**.

**Cách xử lý:**
- Với kiến trúc hiện tại (`wrangler.jsonc` không có `containers`), `npx wrangler@4.136.0 deploy --dry-run` **không cần Docker** và chạy pass bình thường.
- Nếu lỡ gặp lỗi này: kiểm tra ngay `wrangler.jsonc` xem có ai thêm lại mục `containers` hay không.

---

### 4.5 `wrangler login` bị timeout hoặc đòi `CLOUDFLARE_API_TOKEN`

**Triệu chứng:**
- `Timed out waiting for authorization code, please try again.` (sau vài phút không xong).
- Hoặc chạy `wrangler whoami` / `wrangler secret list` báo `You are not authenticated` / `In a non-interactive environment, it's necessary to set a CLOUDFLARE_API_TOKEN`.

**Nguyên nhân & cách xử lý:**
- Lệnh `wrangler login` cần mở trình duyệt và lắng nghe callback trên `localhost:8976`. Nếu chạy từ tiến trình ngầm/script non-interactive, trình duyệt không bật hoặc phiên hết hạn (~5 phút) trước khi bạn bấm Allow.
- **Cách đúng:** bạn tự mở **một cửa sổ PowerShell mới trực tiếp** và gõ:
  ```powershell
  npx --yes wrangler@4.136.0 login
  ```
  Bấm **Allow** trên trình duyệt (chọn đúng tài khoản chứa Worker `todo-app`), đợi PowerShell in `Successfully logged in` rồi chạy lệnh tiếp theo **trong chính cửa sổ PowerShell đó**.
- Nhắc lại: **deploy hằng ngày chỉ cần `git push origin main`** trên Cloudflare Workers Builds, không cần login Wrangler local.

---

### 4.6 API trả `403`: `This request must come from the application` / `Request origin is not allowed` / lỗi CORS

**Nguyên nhân (backend kiểm tra ở `backend/src/middleware/requestGuards.js` và `server.js`):**
1. Mọi route `/api` và `/api/auth` đều yêu cầu header **`X-Requested-With: XMLHttpRequest`** — thiếu header này bị `403 This request must come from the application.` Frontend axios (`frontend/src/lib/api.js`) đã tự gắn header này.
2. Nếu request có header `Origin`, `Origin` đó phải nằm trong `allowedOrigins` của backend (`backend/src/config/env.js`), được tạo từ:
   - Biến môi trường **`FRONTEND_URL`** trên Render
   - Danh sách **`CORS_ORIGINS`** trên Render (phân tách dấu phẩy; hỗ trợ wildcard khi khai báo rõ)
   - Các origin desktop Tauri cố định (`tauri://localhost`, `https://localhost`...)

**Cách kiểm tra nhanh từ PowerShell (thay Origin cần test):**
```powershell
Invoke-WebRequest -Uri "https://todo-app-itr6.onrender.com/api/health" `
  -Headers @{ Origin = "https://todo-app.kaitomuzicvn.workers.dev" } -UseBasicParsing |
  Select-Object StatusCode, @{n='ACAO';e={$_.Headers['Access-Control-Allow-Origin']}}, Content
```
- Kết quả đúng: `StatusCode = 200`, header `Access-Control-Allow-Origin` trả đúng origin vừa gửi.

**Khi Worker proxy `/api` sang Render:**
- `worker/proxyHeaders.js` cố ý **giữ nguyên `Origin`** (để backend kiểm tra trusted origin) và `X-Requested-With`, chỉ loại `host`, `referer`, các header `X-Forwarded-*` do client tự giả mạo, rồi gắn lại `X-Forwarded-Host`/`Proto`/`For` đúng giá trị thật. **Đừng đổi lại thành xóa `Origin` nếu không cần thiết.**
- Cookie refresh token (`todo_refresh`, `httpOnly`, `sameSite: 'none'`, `secure`, `path: '/api/auth'`, không set `Domain`) sẽ thuộc về domain Cloudflare của trình duyệt vì đi qua proxy cùng origin.

**Nếu bạn gắn thêm custom domain mới (ví dụ `app.tenmien.com`):**
- Phải thêm `https://app.tenmien.com` vào **`CORS_ORIGINS`** trong Environment Variables trên **Render** rồi redeploy Render, nếu không API sẽ chặn Origin mới.

---

### 4.7 Cron nhắc việc không chạy hoặc `/api/internal/jobs/...` trả `401 Unauthorized`

**Cơ chế chạy job nền của hệ thống:**
1. **Bên trong tiến trình Node (`backend/src/server.js`):** khi server chạy bằng `app.listen` (Render chạy `npm start` thông thường) và biến `RUN_MAINTENANCE_JOBS` **không phải `'false'`**, backend tự chạy `setInterval`:
   - Nhắc việc quá hạn (email + notification): mỗi **60 giây**.
   - Dọn tài khoản không hoạt động / thùng rác hết hạn: theo `INACTIVE_ACCOUNT_CHECK_INTERVAL`.
   - Lưu ý: `Dockerfile` ở root set sẵn `ENV RUN_MAINTENANCE_JOBS=false` (vì thiết kế cũ giao việc lịch chạy cho Cloudflare Cron). Nếu Render chạy bằng Dockerfile này mà không override env `RUN_MAINTENANCE_JOBS`, Render **sẽ không tự chạy** nhắc việc.
2. **Cloudflare Cron Triggers (`triggers.crons` trong `wrangler.jsonc`):**
   - `* * * * *` → gọi `POST <API_ORIGIN>/api/internal/jobs/reminders`
   - `0 * * * *` → gọi `POST <API_ORIGIN>/api/internal/jobs/maintenance`
   - Worker đính kèm header `X-Internal-Job-Secret` lấy từ Worker secret `INTERNAL_JOB_SECRET`.

**Nguyên nhân lỗi `401 Unauthorized` hoặc log Worker báo `INTERNAL_JOB_SECRET is missing or shorter than 32 characters`:**
- Secret chưa được đặt trên Worker, hoặc giá trị ở Worker **khác** giá trị `INTERNAL_JOB_SECRET` trên Render, hoặc độ dài **< 32 ký tự** (backend kiểm tra `>= 32` và so sánh bằng `timingSafeEqual`).

**Cách sửa:**
1. Chọn (hoặc tạo mới) một chuỗi ngẫu nhiên bí mật **ít nhất 32 ký tự**.
2. Đặt giá trị đó vào biến môi trường **`INTERNAL_JOB_SECRET`** trên **Render** (rồi redeploy Render nếu cần).
3. Đặt **cùng giá trị đó** lên **Cloudflare Worker** (chạy trong cửa sổ PowerShell đã `wrangler login`, gõ giá trị khi được hỏi — không gõ thẳng vào lịch sử lệnh nếu không muốn lộ):
   ```powershell
   npx --yes wrangler@4.136.0 secret put INTERNAL_JOB_SECRET
   ```
- **An tâm về việc chạy trùng:** các job nhắc việc (`dueTaskReminders.js`, `dueTaskNotifications.js`) dùng `findOneAndUpdate` để "claim" task nguyên tử trong MongoDB trước khi gửi, nên dù cả Render interval lẫn Cloudflare Cron cùng chạy cũng **không gửi trùng email/thông báo** cho cùng một mốc nhắc.

---

### 4.8 Backend crash `SyntaxError: Unexpected token '<<'` sau khi merge

**Triệu chứng:**
- `nodemon` crash ngay khi start với `SyntaxError: Unexpected token '<<'` tại một file `.js` (đã từng gặp ở `backend/src/routes/authRoutes.js` sau khi merge conflict bị commit nhầm vào `main`).

**Nguyên nhân:**
- Conflict git (`<<<<<<<`, `=======`, `>>>>>>>`) chưa được giải quyết sạch đã bị `git add` + commit + push.

**Cách kiểm tra trước khi push sau mỗi lần merge:**
```powershell
# Tìm marker conflict còn sót trong toàn repo (không tính thư mục node_modules)
git grep -n -E "^(<<<<<<<|=======|>>>>>>>)"

# Kiểm tra cú pháp các file JS/Worker chính
node --check worker/index.js
node --check backend/src/server.js
node --check backend/src/routes/authRoutes.js

# Chạy lint + test trước khi push
npm --prefix backend run lint
npm --prefix backend test
npm --prefix frontend run lint
npm --prefix frontend test
npm --prefix frontend run build
```

---

### 4.9 Mẹo lấy đúng log lỗi trên Cloudflare (không lấy thiếu đoạn)

Đã từng mất nhiều thời gian vì đoạn log copy bị cắt **đúng trước dòng báo lỗi**:

1. Nhìn thanh tiến trình phía trên log có các pha: `Cloning` → `Installing` → **`Building`** → **`Deploying`**.
   - Lỗi `npm ci`, `vite build`, `vitest` nằm trong pha **`Building`**.
   - Lỗi `wrangler deploy`, Docker image, `/containers/me`, quyền deploy nằm trong pha **`Deploying`**.
2. Nếu log dừng ngay sau dòng `Executing user build command: npm run build` → **bạn mới copy được phần đầu, chưa tới chỗ lỗi**.
3. Cách lấy nhanh:
   - Bấm vào pha màu đỏ (hoặc `Deploying`) trên thanh tiến trình để nhảy tới log pha đó.
   - Kéo xuống cuối cùng của khung log (chỗ banner đỏ báo fail), copy **40–50 dòng cuối**.
4. Gửi log cho AI/người hỗ trợ bằng **văn bản copy-paste (text)**, không gửi ảnh chụp màn hình (AI không đọc được nội dung ảnh). Đừng quên che mật khẩu/token nếu log lộ secret.

---

## 5. Quy tắc an toàn khi sửa repo / Git

- **Tuyệt đối không xóa stash không rõ mục đích.** Repo đang có các stash quan trọng (`git stash list`). Không chạy `git stash clear`, `git stash drop`, `git reset --hard` hay `git checkout -- .` khi chưa kiểm tra `git status` và `git diff`.
- **Đừng chạy `npm ci` khi local server còn đang chạy** (xem mục 4.3).
- **Không commit secret** (`.env`, token Cloudflare, `MONGODB_CONNECTIONSTRING`, `JWT_SECRET`, `OTP_SECRET`) lên git. Chỉ đặt secret qua Environment Variables của Render và `wrangler secret put` / Settings của Cloudflare.
- Trước khi push sửa lỗi deploy: luôn kiểm tra `git log --oneline -3` và `git status` để chắc chắn mình đang push đúng commit lên đúng nhánh `main`.

## 6. Vị trí các file cấu hình quan trọng

| File | Vai trò / điều cần nhớ |
| --- | --- |
| `package.json` (root) | Script `build` chỉ chạy `npm --prefix frontend ci --include=dev && npm --prefix frontend run build` (Cloudflare dùng lệnh này). |
| `wrangler.jsonc` | Cấu hình Worker `todo-app`: `main: worker/index.js`, `assets` → `./frontend/dist` với `run_worker_first` cho `/api`, `vars.API_ORIGIN` trỏ Render, `triggers.crons`. **Không thêm `containers` nếu đang ở gói Free.** |
| `worker/index.js` | Entrypoint Worker: `/api` gọi `proxyApiRequest`, còn lại gọi `env.ASSETS.fetch`, `scheduled` gọi `runScheduledJob`. Không export Durable Object khi không dùng Containers. |
| `worker/apiProxy.js` | Logic proxy `/api` sang `API_ORIGIN` (mặc định `https://todo-app-itr6.onrender.com`), xử lý lỗi `502`, gọi internal jobs cho cron. |
| `worker/proxyHeaders.js` | Lọc header khi proxy: giữ `Origin`/`Cookie`/`Authorization`, chặn giả mạo `X-Forwarded-*` từ client, gắn IP thật từ `CF-Connecting-IP`. |
| `worker/test/*.test.js` | Test Worker chạy bằng `node --test worker/test/*.test.js`. |
| `frontend/vite.config.js` | Chỉ config build Vite (`defineConfig` từ `'vite'`). **Tuyệt đối không import `vitest` ở đây.** |
| `frontend/vitest.config.js` | Chứa riêng config test Vitest (merge từ `vite.config.js`). |
| `frontend/src/lib/apiConfig.js` | Quyết định base URL API của frontend: trên `.workers.dev`/`.pages.dev` dùng `/api` để đi qua Worker proxy. |
| `backend/src/server.js` | Express app, CORS, `requireTrustedOrigin`, route `/api/internal/jobs/:job`, lịch chạy job nền nội bộ. |
| `backend/src/config/env.js` | Đọc env, tạo `allowedOrigins` từ `FRONTEND_URL` + `CORS_ORIGINS`. |
| `Dockerfile` | Build backend bằng Docker cho host ngoài (Render/VPS). Cloudflare Workers Free **không dùng** file này. |
| `.github/workflows/ci.yml` | CI chạy test backend, lint/test/build frontend và kiểm tra Worker (`node --test`, `wrangler deploy --dry-run`). |
