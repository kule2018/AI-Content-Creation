# syntax=docker/dockerfile:1
#
# 生产镜像（多目标）：
#   docker build --target api -t ai-matrix-api .    # NestJS API（含 ffmpeg / sharp）
#   docker build --target web -t ai-matrix-web .    # Nginx + 前端静态资源
#   docker compose up -d --build                    # 完整一套（MySQL + Redis + API + Worker + Web）
#
# 关键点：sharp 的平台原生二进制必须「在 linux 容器里装」，所以依赖安装在镜像内完成；
# ffmpeg 装进运行镜像，视频转码 / 封面抽帧才不会走 supported:false 降级。

############################
# 1) 依赖安装（共享层，利用缓存）
############################
FROM node:20-bookworm-slim AS deps
WORKDIR /app
ENV npm_config_update_notifier=false \
    npm_config_fund=false \
    npm_config_audit=false
COPY package.json package-lock.json ./
COPY server/package.json ./server/package.json
COPY web/package.json ./web/package.json
# 在 linux/amd64 或 linux/arm64 下安装，npm 会自动带上对应的 @img/sharp-* 预编译包
RUN npm ci

############################
# 2) 构建后端与前端
############################
FROM deps AS build
WORKDIR /app
COPY . .
# 生产构建默认关掉 Mock，直接走真实接口
ENV VITE_USE_MOCK=false
RUN npm -w server run build \
 && npm -w web run build
# 去掉 devDependencies，运行镜像只带必要依赖（sharp 为 optionalDependencies，会保留）
RUN npm prune --omit=dev

############################
# 3) 运行镜像：API / Worker
############################
FROM node:20-bookworm-slim AS api
ENV NODE_ENV=production \
    PORT=3000 \
    STORAGE_LOCAL_DIR=/app/uploads
# 可选：apt 源镜像（默认官方源）。国内网络可加
#   --build-arg APT_MIRROR=mirrors.tuna.tsinghua.edu.cn
# ffmpeg 依赖约 136MB 归档，官方源在国内常见 20KB/s 级，换镜像源后可快数十倍
ARG APT_MIRROR=""
# ffmpeg: 视频转码 + 封面抽帧；tini: 正确转发信号（worker 优雅退出）
RUN if [ -n "$APT_MIRROR" ]; then \
      for f in /etc/apt/sources.list /etc/apt/sources.list.d/debian.sources; do \
        [ -f "$f" ] && sed -i -E "s#https?://(deb|security)\.debian\.org#http://$APT_MIRROR#g" "$f"; \
      done; \
      echo "APT_MIRROR=$APT_MIRROR"; grep -h '^URIs' /etc/apt/sources.list.d/debian.sources 2>/dev/null || true; \
    fi \
 && apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg ca-certificates tini \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/server/package.json ./server/package.json
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/server/dist ./server/dist
RUN mkdir -p /app/uploads && chown -R node:node /app
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "server/dist/main"]

############################
# 4) 前端静态站点（Nginx 反代 /api 与 /socket.io）
############################
FROM nginx:1.27-alpine AS web
COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/web/dist /usr/share/nginx/html
EXPOSE 80
