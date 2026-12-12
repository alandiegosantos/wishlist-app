FROM debian:bookworm-slim AS web
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl git unzip xz-utils
RUN curl -fsSL --retry 3 https://storage.googleapis.com/flutter_infra_release/releases/stable/linux/flutter_linux_3.50.2-stable.tar.xz -o /tmp/flutter.tar.xz \
    && echo '7a625ddf6a3370342e36e9a8b81092150f02455457ba81a17286e1ad0fd71462  /tmp/flutter.tar.xz' | sha256sum -c \
    && tar -xJf /tmp/flutter.tar.xz -C /opt \
    && git config --global --add safe.directory /opt/flutter \
    && rm /tmp/flutter.tar.xz
ENV PATH="/opt/flutter/bin:${PATH}" FLUTTER_SUPPRESS_ANALYTICS=true
WORKDIR /app
COPY pubspec.yaml pubspec.lock ./
RUN flutter pub get
COPY lib ./lib
COPY web ./web
COPY sw.js ./
RUN flutter build web --no-pub --no-web-resources-cdn && cp sw.js build/web/

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY api.ts shop.ts server.ts ./
COPY --from=web /app/build/web ./build/web
USER node
CMD ["node", "server.ts"]
