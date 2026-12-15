const express = require('express');
const router = express.Router();
const { verifyToken } = require('../middleware/auth');
const fetch = require('node-fetch');
const pool = require('../config/database');

// Support request endpoint
router.post('/request', verifyToken, async (req, res) => {
  try {
    const { problem, isUrgent } = req.body;

    if (!problem || !problem.trim()) {
      return res.status(400).json({ error: 'Problem açıklaması gerekli' });
    }

    // Get user details from database
    const userResult = await pool.query(
      'SELECT full_name, email, tel, user_number FROM users WHERE id = $1',
      [req.user.id]
    );

    if (userResult.rows.length === 0) {
      return res.status(404).json({ error: 'Kullanıcı bulunamadı' });
    }

    const userData = userResult.rows[0];

    // KVKK: Webhook'a minimum gerekli veri gönder — userId ve tel kaldırıldı
    const payload = {
      name: userData.full_name || 'Bilinmeyen',
      email: userData.email || 'Belirtilmemiş',
      userNumber: userData.user_number || 'N/A',
      problem: problem.trim(),
      isUrgent: isUrgent || false,
      timestamp: new Date().toLocaleString('tr-TR', {
        timeZone: 'Europe/Istanbul',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
      }),
    };

    // Send to n8n webhook
    const supportWebhookUrl = process.env.SUPPORT_WEBHOOK_URL;
    if (!supportWebhookUrl) {
      return res.status(503).json({ error: 'Destek talebi alımı yapılandırılmamış (SUPPORT_WEBHOOK_URL).' });
    }
    const webhookResponse = await fetch(supportWebhookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    if (!webhookResponse.ok) {
      throw new Error(`Webhook yanıt vermedi: ${webhookResponse.status}`);
    }

    res.json({ 
      success: true, 
      message: 'Talep başarıyla gönderildi' 
    });

  } catch (error) {
    console.error('Support request error:', error.message);
    res.status(500).json({ 
      error: 'Talep gönderilemedi',
      details: error.message 
    });
  }
});

module.exports = router;
