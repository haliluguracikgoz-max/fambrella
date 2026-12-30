# Node alone serves the site, so there is nothing to install or build.
FROM node:24-alpine
ENV NODE_ENV=production
WORKDIR /site
COPY . .
USER node
# All pages together are small, so a small heap is enough and keeps the bill low.
CMD ["node", "--max-old-space-size=128", "src/server.js"]
