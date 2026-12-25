FROM node:24-alpine

ARG VERSION=unknown
ENV VERSION=$VERSION

WORKDIR /repo

COPY package*.json ./
COPY apps ./apps
COPY packages ./packages
RUN npm ci --workspace @vectra/api

COPY database ./database
WORKDIR /repo/apps/api
RUN mkdir -p /repo/apps/api/uploads && npm run build

EXPOSE 8080

CMD ["npm", "start"]
