/**
 * Webhook Authentication Middleware
 * Webhook endpoint'lerine gelen isteklerin güvenliğini sağlar
 * 1. IP whitelist kontrolü (sadece sunucu IP'si ve Docker iç ağı)
 * 2. Authorization header'ında gönderilen API key'i kontrol eder
 */

// İzin verilen IP'ler: sunucu public IP + Docker/localhost iç ağlar
const ALLOWED_IPS = (process.env.WEBHOOK_ALLOWED_IPS || '203.0.113.10')
  .split(',')
  .map(ip => ip.trim());

// IP'nin izin verilen aralıkta olup olmadığını kontrol et
const isAllowedIP = (ip) => {
  // Temiz IP al (IPv6 mapped IPv4: ::ffff:1.2.3.4 → 1.2.3.4)
  const cleanIP = ip?.replace(/^::ffff:/, '') || '';

  // Whitelist'teki IP'lerle eşleştir
  if (ALLOWED_IPS.includes(cleanIP)) return true;

  // Localhost
  if (cleanIP === '127.0.0.1' || cleanIP === '::1') return true;

  // Docker iç ağları (172.16.0.0/12 ve 10.0.0.0/8)
  if (/^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(cleanIP)) return true;
  if (/^10\./.test(cleanIP)) return true;

  return false;
};

const verifyWebhookKey = (req, res, next) => {
  // ── 1. IP Kontrolü ────────────────────────────────────────────────
  const clientIP = req.ip || req.connection?.remoteAddress || '';
  if (!isAllowedIP(clientIP)) {
    console.warn(`🚫 Webhook IP reddedildi: ${clientIP} → ${req.path}`);
    return res.status(403).json({
      error: 'Forbidden',
      message: 'Bu endpoint\'e erişim izniniz yok.'
    });
  }

  // ── 2. API Key Kontrolü ───────────────────────────────────────────
  // Authorization header'ından API key'i al
  const authHeader = req.headers.authorization;
  
  if (!authHeader) {
    console.warn('⚠️ Webhook isteği API key olmadan geldi:', req.ip);
    return res.status(401).json({ 
      error: 'Unauthorized',
      message: 'API key gerekli. Authorization header\'ı eksik.'
    });
  }

  // Bearer token formatı kontrolü
  let apiKey;
  if (authHeader.startsWith('Bearer ')) {
    apiKey = authHeader.substring(7); // "Bearer " kısmını kaldır
  } else {
    apiKey = authHeader; // Direkt key gönderilmişse
  }

  // .env'deki WEBHOOK_API_KEY ile karşılaştır
  const expectedKey = process.env.WEBHOOK_API_KEY;

  if (!expectedKey) {
    console.error('❌ WEBHOOK_API_KEY .env dosyasında tanımlı değil!');
    return res.status(500).json({ error: 'Server configuration error' });
  }

  if (apiKey !== expectedKey) {
    console.warn('⚠️ Geçersiz webhook API key:', {
      ip: req.ip,
      receivedKey: apiKey.substring(0, 10) + '...',
      path: req.path
    });
    return res.status(403).json({ 
      error: 'Forbidden',
      message: 'Geçersiz API key'
    });
  }

  // API key doğru - devam et
  console.log('✅ Webhook doğrulandı:', req.path);
  next();
};

module.exports = { verifyWebhookKey };
