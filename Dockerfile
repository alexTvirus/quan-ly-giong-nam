# 1 container: App Server + MCP + Agent + bản build của web. DB (SQLite) nằm ở volume /app/server/data.

# ---- Build ----
FROM node:22-slim AS build
WORKDIR /app
# Nền tảng deploy hay đặt NODE_ENV=production lúc build => npm bỏ qua devDependencies (typescript, vite, tailwind)
# và gây lỗi "tsc: not found". Ép NODE_ENV=development và --include=dev trong stage build.
ENV NODE_ENV=development
# Công cụ biên dịch dự phòng cho better-sqlite3 (khi không tải được binary dựng sẵn).
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ && rm -rf /var/lib/apt/lists/*
# package-lock.json* : dấu * giúp COPY không lỗi nếu thiếu file lock.
COPY package.json  ./
COPY server/package.json server/
COPY web/package.json web/
# Có lockfile thì cài đúng phiên bản (npm ci); thiếu thì tự tạo (npm install) thay vì báo lỗi.
RUN if [ -f package-lock.json ]; then npm ci --include=dev; else npm install --include=dev; fi
COPY . .
RUN npm run build -w web
# Không chạy `npm prune --omit=dev`: server chạy bằng tsx, nếu lockfile cũ đánh dấu tsx là devDependency thì prune sẽ xóa nó
# và gây lỗi ERR_MODULE_NOT_FOUND 'tsx'. Giữ nguyên node_modules cho chắc.

# ---- Runtime ----
FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production STATIC_DIR=/app/web/dist PORT=3001 DATABASE_URL=/app/server/data/app.db
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/server ./server
COPY --from=build /app/web/dist ./web/dist
RUN mkdir -p /app/server/data
VOLUME /app/server/data
EXPOSE 3001
WORKDIR /app/server
CMD ["./../node_modules/.bin/tsx", "src/index.ts"]