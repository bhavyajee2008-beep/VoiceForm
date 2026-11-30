FROM node:20-alpine
RUN apk add --no-cache python3 make g++ vips-dev
WORKDIR /app
COPY package*.json ./
COPY client/package*.json ./client/
RUN npm install
RUN cd client && npm install --include=dev
COPY . .
RUN npm run build
EXPOSE 3001
CMD ["node", "server/index.js"]
