# Long-running deployment (recommended): background jobs, scheduler and headless Chromium all work.
FROM node:22-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM deps AS build
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

FROM node:22-bookworm-slim AS run
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000
COPY --from=build /app ./
# Chromium + system libraries for Playwright-based mobile/performance analysis
RUN npx playwright-core install --with-deps chromium && rm -rf /var/lib/apt/lists/*
EXPOSE 3000
CMD ["npm", "start"]
