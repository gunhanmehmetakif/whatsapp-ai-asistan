#!/bin/bash
# WhatsApp AI Asistan Deployment Script
# Sunucuda bu scripti çalıştırarak otomatik kurulum yapabilirsiniz

set -e  # Hata olursa dur

echo "🚀 WhatsApp AI Asistan Deployment Script"
echo "================================"

# Renkli output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Değişkenler
PROJECT_DIR="/var/www/ai-asistan"
BACKEND_DIR="$PROJECT_DIR/backend"
FRONTEND_DIR="$PROJECT_DIR/frontend"
FRONTEND_BUILD_DIR="/var/www/ai-asistan-frontend"

# 1. Gerekli paketleri kontrol et
echo -e "${YELLOW}📦 Gerekli paketler kontrol ediliyor...${NC}"

command -v node >/dev/null 2>&1 || { echo -e "${RED}❌ Node.js yüklü değil!${NC}"; exit 1; }
command -v npm >/dev/null 2>&1 || { echo -e "${RED}❌ npm yüklü değil!${NC}"; exit 1; }
command -v pm2 >/dev/null 2>&1 || { echo -e "${YELLOW}⚠️  PM2 yüklü değil. Yükleniyor...${NC}"; sudo npm install -g pm2; }
command -v nginx >/dev/null 2>&1 || { echo -e "${RED}❌ Nginx yüklü değil!${NC}"; exit 1; }

echo -e "${GREEN}✅ Tüm gerekli paketler mevcut${NC}"

# 2. Backend kurulum
echo -e "${YELLOW}📦 Backend dependencies yükleniyor...${NC}"
cd $BACKEND_DIR
npm install --production

# 3. Backend logs klasörü oluştur
mkdir -p $BACKEND_DIR/logs
mkdir -p $BACKEND_DIR/uploads

# 4. .env dosyası kontrolü
if [ ! -f "$BACKEND_DIR/.env" ]; then
    echo -e "${RED}❌ Backend .env dosyası bulunamadı!${NC}"
    echo -e "${YELLOW}Örnek .env dosyası oluşturuluyor...${NC}"
    cat > $BACKEND_DIR/.env << EOF
# Database Configuration
DB_HOST=localhost
DB_PORT=5432
DB_USER=sohbet_paneli
DB_PASSWORD=YOUR_PASSWORD_HERE
DB_NAME=sohbet_paneli

# JWT Secret (DEĞİŞTİR!)
JWT_SECRET=YOUR_STRONG_SECRET_HERE

# Server Configuration
PORT=3000
NODE_ENV=production
FRONTEND_URL=https://whatsapp.example.com

# Webhook Security (DEĞİŞTİR!)
WEBHOOK_API_KEY=YOUR_WEBHOOK_KEY_HERE
EOF
    echo -e "${RED}⚠️  .env dosyası oluşturuldu. Lütfen düzenleyin ve tekrar çalıştırın!${NC}"
    exit 1
fi

# 5. PM2 ile backend başlat/restart
echo -e "${YELLOW}🚀 Backend başlatılıyor...${NC}"
cd $BACKEND_DIR

# PM2 listesinde var mı kontrol et
if pm2 list | grep -q ai-asistan-backend; then
    echo -e "${YELLOW}🔄 Backend yeniden başlatılıyor...${NC}"
    pm2 restart ai-asistan-backend
else
    echo -e "${YELLOW}▶️  Backend ilk kez başlatılıyor...${NC}"
    pm2 start ecosystem.config.js
    pm2 save
fi

# 6. Frontend kurulum
echo -e "${YELLOW}📦 Frontend dependencies yükleniyor...${NC}"
cd $FRONTEND_DIR
npm install

# 7. Frontend .env.production kontrolü
if [ ! -f "$FRONTEND_DIR/.env.production" ]; then
    echo -e "${YELLOW}📝 Frontend .env.production oluşturuluyor...${NC}"
    echo "VITE_API_URL=https://whatsapp.example.com/api" > $FRONTEND_DIR/.env.production
fi

# 8. Frontend build
echo -e "${YELLOW}🏗️  Frontend build ediliyor...${NC}"
npm run build

# 9. Build klasörünü nginx dizinine kopyala
echo -e "${YELLOW}📂 Build dosyaları Nginx'e kopyalanıyor...${NC}"
sudo mkdir -p $FRONTEND_BUILD_DIR
sudo cp -r $FRONTEND_DIR/dist/* $FRONTEND_BUILD_DIR/
sudo chown -R www-data:www-data $FRONTEND_BUILD_DIR

# 10. Nginx yapılandırma kontrolü
if [ ! -f "/etc/nginx/sites-available/ai-asistan" ]; then
    echo -e "${YELLOW}⚠️  Nginx yapılandırması bulunamadı!${NC}"
    echo -e "${YELLOW}📝 Örnek nginx config oluşturuluyor...${NC}"
    
    sudo tee /etc/nginx/sites-available/ai-asistan > /dev/null << 'EOF'
server {
    listen 80;
    server_name whatsapp.example.com;
    return 301 https://$server_name$request_uri;
}

server {
    listen 443 ssl http2;
    server_name whatsapp.example.com;

    ssl_certificate /etc/letsencrypt/live/whatsapp.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/whatsapp.example.com/privkey.pem;

    root /var/www/ai-asistan-frontend;
    index index.html;

    gzip on;
    gzip_types text/plain text/css application/json application/javascript text/xml application/xml text/javascript;

    location / {
        try_files $uri $uri/ /index.html;
    }

    location /api {
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
    }

    location /socket.io {
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }

    location /uploads {
        proxy_pass http://localhost:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }

    client_max_body_size 10M;
}
EOF
    
    sudo ln -sf /etc/nginx/sites-available/ai-asistan /etc/nginx/sites-enabled/
    echo -e "${GREEN}✅ Nginx config oluşturuldu${NC}"
fi

# 11. Nginx test ve reload
echo -e "${YELLOW}🔧 Nginx yapılandırması test ediliyor...${NC}"
sudo nginx -t

if [ $? -eq 0 ]; then
    echo -e "${GREEN}✅ Nginx yapılandırması geçerli${NC}"
    sudo systemctl reload nginx
    echo -e "${GREEN}✅ Nginx yeniden yüklendi${NC}"
else
    echo -e "${RED}❌ Nginx yapılandırması hatalı!${NC}"
    exit 1
fi

# 12. Durum kontrolü
echo ""
echo -e "${GREEN}================================${NC}"
echo -e "${GREEN}✅ DEPLOYMENT TAMAMLANDI!${NC}"
echo -e "${GREEN}================================${NC}"
echo ""
echo -e "${YELLOW}📊 Backend Durumu:${NC}"
pm2 status ai-asistan-backend
echo ""
echo -e "${YELLOW}📊 Nginx Durumu:${NC}"
sudo systemctl status nginx --no-pager | head -n 5
echo ""
echo -e "${YELLOW}🌐 Site URL:${NC} https://whatsapp.example.com"
echo -e "${YELLOW}📝 Backend Logs:${NC} pm2 logs ai-asistan-backend"
echo -e "${YELLOW}📝 Nginx Logs:${NC} sudo tail -f /var/log/nginx/error.log"
echo ""
echo -e "${GREEN}✨ Deployment başarılı! Hayırlı olsun! ✨${NC}"
