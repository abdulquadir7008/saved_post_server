FROM node:20-alpine

WORKDIR /app

COPY package.json package-lock.json tsconfig.json drizzle.config.ts ./
COPY src ./src
COPY drizzle ./drizzle

RUN npm ci
RUN mkdir -p /app/data

EXPOSE 4000

CMD ["sh", "-c", "npm run db:migrate && npm run db:seed && npm run dev"]
