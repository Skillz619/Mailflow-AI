FROM node:20-alpine

WORKDIR /app

# Copy package files from gmail-proxy-service directory
COPY gmail-proxy-service/package*.json ./
RUN npm install

# Copy all files from gmail-proxy-service directory
COPY gmail-proxy-service/ .

EXPOSE 3001

CMD ["node", "server.js"]

