FROM node:22-bookworm-slim
WORKDIR /app/syndication
COPY syndication/package*.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund
COPY syndication/cargurus.mjs syndication/cargurus-sftp.mjs syndication/cargurus-images.mjs syndication/cargurus-demo.mjs ./
COPY showroom/worker/cargurus-feed.mjs /app/showroom/worker/cargurus-feed.mjs
COPY showroom/web/assets/galleries/ /app/showroom/web/assets/galleries/
USER node
CMD ["node","cargurus.mjs"]
