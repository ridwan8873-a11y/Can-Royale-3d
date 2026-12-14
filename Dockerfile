FROM node:22-slim

WORKDIR /app

# Install only the minimal server dependencies needed by server.ts (no Vite/React/Capacitor/Three.js bloat)
RUN printf '{"name":"can-royale-server","private":true,"type":"module"}\n' > package.json && \
    npm install --no-audit --no-fund express@^4.21.2 ws@^8.23.2 dotenv@^17.2.3 tsx@^4.21.0

COPY server.ts ./

ENV NODE_ENV=production
ENV SERVE_CLIENT=false
ENV DATA_DIR=/app/data

RUN mkdir -p /app/data
EXPOSE 3000

CMD ["node", "node_modules/tsx/dist/cli.mjs", "server.ts"]
