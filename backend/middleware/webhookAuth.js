/**
 * Webhook Authentication Middleware
 * Webhook endpoint'lerine gelen isteklerin güvenliğini sağlar
 * Authorization header'ında gönderilen API key'i kontrol eder
 */

const verifyWebhookKey = (req, res, next) => {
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
