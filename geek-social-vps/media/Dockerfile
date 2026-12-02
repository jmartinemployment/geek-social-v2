# Geek-Social-v2's media server. Node only: no dependencies to install, nothing to build.
FROM node:24-alpine

# flock(1): the work-mode lock shared with the RAG indexer is held by a flock child process (workmode.js).
# FFmpeg: the Shorts are cut from the uploads here (slice.js).
RUN apk add --no-cache flock ffmpeg

WORKDIR /app
COPY package.json ./
COPY *.js ./

ENV NODE_ENV=production
# The process owns nothing but /srv/geek-social-media, which the host gives to uid 1000 (DEPLOY.md).
USER node
EXPOSE 8090

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8090/health >/dev/null || exit 1

CMD ["node", "server.js"]
