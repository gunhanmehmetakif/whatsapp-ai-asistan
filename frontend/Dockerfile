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

# Nginx config: SPA routing + /api/ proxy (backend'e ilet)
COPY nginx.conf /etc/nginx/conf.d/default.conf

COPY --from=builder /public /usr/share/nginx/html

EXPOSE 80
