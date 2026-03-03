FROM node:22-alpine AS builder

WORKDIR /app

# Bağımlılıkları yükle (devDependencies dahil — vite build için gerekli)
COPY package.json package-lock.json ./
RUN npm ci

# Kaynak dosyaları kopyala
COPY . .

# Build al (VITE_API_URL build arg olarak alınır)
ARG VITE_API_URL
ENV VITE_API_URL=$VITE_API_URL

RUN npm run build

# --- Production: sadece build çıktısını nginx ile sun ---
FROM nginx:alpine

# SPA routing için nginx config
RUN echo 'server { \
    listen 80; \
    root /usr/share/nginx/html; \
    index index.html; \
    location / { \
        try_files $uri $uri/ /index.html; \
    } \
    location ~* \.(js|css|png|jpg|jpeg|gif|ico|svg|woff|woff2|ttf|eot)$ { \
        expires 1y; \
        add_header Cache-Control "public, immutable"; \
    } \
}' > /etc/nginx/conf.d/default.conf

COPY --from=builder /app/dist /usr/share/nginx/html

EXPOSE 80
