const express = require('express');
const router = express.Router();
const webPush = require('web-push');
const pool = require('../config/database');
const { verifyToken } = require('../middleware/auth');

// VAPID konfigürasyonu — anahtarlar yoksa push devre dışı (hata fırlatma)
if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
  webPush.setVapidDetails(
    `mailto:${process.env.VAPID_EMAIL || 'admin@sohbet.example.com'}`,
    process.env.VAPID_PUBLIC_KEY,
    process.env.VAPID_PRIVATE_KEY
  );
}

/**
 * GET /api/push/vapid-public-key
 * Frontend'in abone olabilmesi için VAPID public key'i döner
 */
router.get('/vapid-public-key', (req, res) => {
  if (!process.env.VAPID_PUBLIC_KEY) {
    return res.status(503).json({ error: 'Push bildirimleri bu sunucuda aktif değil' });
  }
  res.json({ publicKey: process.env.VAPID_PUBLIC_KEY });
});

/**
 * POST /api/push/subscribe
 * Kullanıcının push aboneliğini kaydeder
 * Body: { endpoint, keys: { p256dh, auth }, userAgent? }
 */
router.post('/subscribe', verifyToken, async (req, res) => {
  const { endpoint, keys, userAgent } = req.body;
  const userId = req.user.id;

  if (!endpoint || !keys?.p256dh || !keys?.auth) {
    return res.status(400).json({ error: 'Geçersiz abonelik verisi' });
  }

  try {
    await pool.query(
      `INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (user_id, endpoint) DO UPDATE
         SET p256dh = EXCLUDED.p256dh,
             auth   = EXCLUDED.auth,
             user_agent = EXCLUDED.user_agent,
             created_at = NOW()`,
      [userId, endpoint, keys.p256dh, keys.auth, userAgent || req.headers['user-agent']]
    );
    res.json({ success: true });
  } catch (error) {
    console.error('Push subscribe error:', error.message);
    res.status(500).json({ error: 'Abonelik kaydedilemedi' });
  }
});

/**
 * DELETE /api/push/unsubscribe
 * Kullanıcının push aboneliğini siler
 * Body: { endpoint }
 */
router.delete('/unsubscribe', verifyToken, async (req, res) => {
  const { endpoint } = req.body;
  const userId = req.user.id;

  if (!endpoint) {
    return res.status(400).json({ error: 'endpoint gerekli' });
  }

  try {
    await pool.query(
      'DELETE FROM push_subscriptions WHERE user_id = $1 AND endpoint = $2',
      [userId, endpoint]
    );
    res.json({ success: true });
  } catch (error) {
    console.error('Push unsubscribe error:', error.message);
    res.status(500).json({ error: 'Abonelik silinemedi' });
  }
});

/**
 * Belirli bir kullanıcıya push bildirimi gönder
 * Dahili kullanım için export edilen yardımcı fonksiyon
 */
async function sendPushToUser(userId, payload) {
  if (!process.env.VAPID_PUBLIC_KEY || !process.env.VAPID_PRIVATE_KEY) return;

  let subscriptions;
  try {
    const result = await pool.query(
      'SELECT * FROM push_subscriptions WHERE user_id = $1',
      [userId]
    );
    subscriptions = result.rows;
  } catch (err) {
    console.error('Push fetch subscriptions error:', err);
    return;
  }

  if (!subscriptions.length) return;

  const payloadStr = JSON.stringify(payload);
  const failedEndpoints = [];

  await Promise.allSettled(
    subscriptions.map(async (sub) => {
      try {
        await webPush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          payloadStr,
          { TTL: 60 * 60 } // 1 saat TTL
        );
      } catch (err) {
        // 410 Gone / 404 → abonelik geçersiz, sil
        if (err.statusCode === 410 || err.statusCode === 404) {
          failedEndpoints.push(sub.endpoint);
        } else {
          console.error(`Push send error [user ${userId}]:`, err.message);
        }
      }
    })
  );

  // Geçersiz abonelikleri temizle
  if (failedEndpoints.length) {
    await pool.query(
      'DELETE FROM push_subscriptions WHERE user_id = $1 AND endpoint = ANY($2)',
      [userId, failedEndpoints]
    ).catch(() => {});
  }
}

/**
 * POST /api/push/send-test
 * Kendi cihazına test bildirimi gönder (login gerekli)
 */
router.post('/send-test', verifyToken, async (req, res) => {
  const { title = 'Test Bildirimi', body = 'PWA bildirimleri çalışıyor! 🎉' } = req.body;
  await sendPushToUser(req.user.id, { title, body, icon: '/icon-192.png' });
  res.json({ success: true, message: 'Bildirim gönderildi (abonelik varsa)' });
});

module.exports = router;
module.exports.sendPushToUser = sendPushToUser;
