# WatsTheSplit — single-stage Bun image: build dist, run server.
# Pinned by digest (1.4.4, linux/amd64+arm64 index) — a tag alone silently
# re-resolves on every build.
FROM oven/bun:1.4.4@sha256:1d22548f177f4ff38e0c15baa3c2c46c6c2060ba2d1bc573bb4720b407548f1d

WORKDIR /app

COPY package.json tsconfig.json vite.config.ts index.html bun.lock ./
COPY public ./public
COPY shared ./shared
COPY client ./client
COPY server ./server

# VITE_BASE = deploy path prefix baked into the client bundle (import.meta.env.BASE_URL).
ARG VITE_BASE=/
ENV VITE_BASE=$VITE_BASE

# --frozen-lockfile fails the build on a drifted lockfile instead of silently
# reinstalling whatever the registry serves that day.
RUN bun install --frozen-lockfile
RUN bunx vite build

ENV PORT=8081
ENV DB_PATH=/data/data.db
EXPOSE 8081

# /data is bind-mounted from the host for the SQLite DB.
VOLUME /data
CMD ["bun", "server/index.ts"]
