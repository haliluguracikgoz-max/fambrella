# syntax=docker/dockerfile:1

FROM node:24-alpine AS build
WORKDIR /app
RUN apk add --no-cache curl git
COPY package.json package-lock.json tsconfig.json ./
RUN npm ci --ignore-scripts
COPY scripts scripts
COPY assets assets
RUN sh scripts/assets.sh
COPY src src
COPY test test
# What fails its tests on this version of Node never goes live.
RUN npm run check && npm test && npm prune --omit=dev

# The official tool for cutting pieces out of the planet file.
FROM alpine:3 AS pmtiles
ADD --checksum=sha256:3ed7dbf4ec2e6dfe5e25b6f70d1ffc932729f93c86db353bf514dd71010a312f \
  https://github.com/protomaps/go-pmtiles/releases/download/v1.31.2/go-pmtiles_1.31.2_Linux_x86_64.tar.gz /tmp/pmtiles.tar.gz
RUN tar -xzf /tmp/pmtiles.tar.gz -C /usr/local/bin pmtiles

FROM node:24-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY --from=pmtiles /usr/local/bin/pmtiles /usr/local/bin/
COPY --from=build /app/node_modules node_modules
COPY --from=build /app/assets assets
COPY package.json NOTICE ./
COPY src src
# Tiles are small and short-lived, so a small heap is enough and keeps the bill low.
CMD ["node", "--max-old-space-size=160", "--max-semi-space-size=8", "src/main.ts"]
