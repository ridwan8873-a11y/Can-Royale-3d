FROM node:22-alpine

WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev --legacy-peer-deps || npm install --omit=dev --legacy-peer-deps

COPY server.ts tsconfig.json ./

ENV NODE_ENV=production
ENV PORT=3000
ENV SERVE_CLIENT=false
ENV DATA_DIR=/app/data

RUN mkdir -p /app/data
EXPOSE 3000

CMD ["node", "server.ts"]
