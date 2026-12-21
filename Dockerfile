FROM node:22-alpine
RUN apk add --no-cache openssl

EXPOSE 3000

WORKDIR /app

COPY package.json package-lock.json* ./

RUN npm ci && npm cache clean --force

COPY . .

RUN npm run build

ENV NODE_ENV=production
ENV HOST=0.0.0.0
CMD ["npm", "run", "start"]
