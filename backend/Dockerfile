FROM node:22-alpine
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY src ./src
RUN mkdir -p /app/uploads/instructions /app/uploads/best-conversations

EXPOSE 4000

HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:4000/health').then(r=>{ if(!r.ok) process.exit(1); }).catch(()=>process.exit(1))"

CMD ["node", "node_modules/.bin/tsx", "src/server.ts"]
