# The server as it runs in production, see "Deployment" in README.md. Built in this folder: docker build server
FROM node:24-slim AS packages
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund

FROM node:24-slim
ENV NODE_ENV=production
WORKDIR /app
COPY --from=packages /app/node_modules ./node_modules
COPY . .
USER node
# Not through npm, which keeps the signal to stop to itself.
CMD ["node", "src/main.ts"]
