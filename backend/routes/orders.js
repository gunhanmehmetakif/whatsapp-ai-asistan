const express = require('express');
const router = express.Router();
const { body, param, query, validationResult } = require('express-validator');
const pool = require('../config/database');
const { verifyToken } = require('../middleware/auth');
const { verifyWebhookKey } = require('../middleware/webhookAuth');
const { requireModule } = require('../middleware/moduleAccess');
const { getUserDEK, encryptText, decryptText } = require('../utils/encryption');
const { logFromRequest, ACTIONS } = require('../utils/auditLogger');

// ─── Durum akışı tanımı ─────────────────────────────────────────────────────
const STATUS_FLOW = ['beklemede', 'onaylandi', 'odeme_alindi', 'kargoya_verildi', 'teslim_edildi'];
const STATUS_LABELS = {
  beklemede:        'Beklemede',
  onaylandi:        'Onaylandı',
  odeme_alindi:     'Ödeme Alındı',
  kargoya_verildi:  'Kargoya Verildi',
  teslim_edildi:    'Teslim Edildi',
  iptal:            'İptal Edildi'
};

function getNextStatus(current) {
  const idx = STATUS_FLOW.indexOf(current);
  if (idx === -1 || idx >= STATUS_FLOW.length - 1) return null;
  return STATUS_FLOW[idx + 1];
}

// ─── Şifreleme yardımcıları ─────────────────────────────────────────────────
function encryptOrder(order, dek) {
  return {
    customer_name:    encryptText(order.customer_name, dek),
    customer_phone:   encryptText(order.customer_phone, dek),
    delivery_address: encryptText(order.delivery_address || null, dek),
    products:         encryptText(typeof order.products === 'string' ? order.products : JSON.stringify(order.products), dek),
    note:             encryptText(order.note || null, dek),
  };
}

function decryptOrder(row, dek) {
  const decrypted = {
    ...row,
    customer_name:    decryptText(row.customer_name, dek),
    customer_phone:   decryptText(row.customer_phone, dek),
    delivery_address: decryptText(row.delivery_address, dek),
    note:             decryptText(row.note, dek),
  };
  // products: şifreli text → JSON parse
  const rawProducts = decryptText(row.products, dek);
  try {
    decrypted.products = rawProducts ? JSON.parse(rawProducts) : [];
  } catch {
    decrypted.products = rawProducts;
  }
  // Durum etiketleri ekle
  decrypted.current_status_label = STATUS_LABELS[row.status] || row.status;
  const next = getNextStatus(row.status);
  decrypted.next_status = next;
  decrypted.next_status_label = next ? STATUS_LABELS[next] : null;
  return decrypted;
}

// ═══════════════════════════════════════════════════════════════════════════
// JWT KORUMALI ENDPOINT'LER (Kullanıcı paneli)
// ═══════════════════════════════════════════════════════════════════════════

// GET /api/orders — Kendi siparişlerini listele
router.get('/', verifyToken, requireModule('orders'), async (req, res) => {
  const userId = req.user.id;
  const { status, phone } = req.query;

  try {
    const dek = await getUserDEK(pool, userId);
    let sql = `SELECT * FROM "${userId}_orders" WHERE 1=1`;
    const params = [];

    if (status) {
      params.push(status);
      sql += ` AND status = $${params.length}`;
    }

    sql += ' ORDER BY created_at DESC';

    const result = await pool.query(sql, params);

    let orders = result.rows.map(row => decryptOrder(row, dek));

    // Telefon filtresi (şifreli alanda arama — decrypt sonrası)
    if (phone) {
      const normalizedPhone = phone.replace(/\s/g, '');
      orders = orders.filter(o =>
        o.customer_phone && o.customer_phone.replace(/\s/g, '').includes(normalizedPhone)
      );
    }

    res.json(orders);
  } catch (err) {
    if (err.code === '42P01') {
      return res.json([]); // Tablo henüz yoksa boş döndür
    }
    console.error('Orders list error:', err.message);
    res.status(500).json({ error: 'Siparişler getirilemedi' });
  }
});

// POST /api/orders — Panelden yeni sipariş oluştur
router.post('/', verifyToken, requireModule('orders'), [
  body('customer_name').trim().notEmpty().withMessage('Müşteri adı gerekli'),
  body('customer_phone').trim().notEmpty().withMessage('Müşteri telefonu gerekli'),
  body('products').isArray({ min: 1 }).withMessage('En az bir ürün gerekli'),
  body('payment_type').optional().isIn(['cash', 'card', 'transfer', 'other']),
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }

  const userId = req.user.id;

  try {
    const dek = await getUserDEK(pool, userId);
    const enc = encryptOrder(req.body, dek);

    const result = await pool.query(
      `INSERT INTO "${userId}_orders"
        (customer_name, customer_phone, delivery_address, products, payment_type, note, status)
       VALUES ($1, $2, $3, $4, $5, $6, 'beklemede')
       RETURNING *`,
      [enc.customer_name, enc.customer_phone, enc.delivery_address, enc.products,
       req.body.payment_type || 'other', enc.note]
    );

    const order = decryptOrder(result.rows[0], dek);

    await logFromRequest(req, ACTIONS.SETTINGS_CHANGED, 'order', order.id, {
      action: 'order_created',
      customer_phone_prefix: req.body.customer_phone.substring(0, 4)
    });

    res.status(201).json(order);
  } catch (err) {
    console.error('Order create error:', err.message);
    res.status(500).json({ error: 'Sipariş oluşturulamadı' });
  }
});

// PUT /api/orders/:id/status — Durumu 1 adım ilerlet veya iptal et
router.put('/:id/status', verifyToken, requireModule('orders'), [
  param('id').isInt(),
  body('action').optional().isIn(['next', 'cancel']),
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }

  const userId = req.user.id;
  const orderId = parseInt(req.params.id);
  const action = req.body.action || 'next';

  try {
    const dek = await getUserDEK(pool, userId);

    const current = await pool.query(
      `SELECT * FROM "${userId}_orders" WHERE id = $1`,
      [orderId]
    );

    if (current.rows.length === 0) {
      return res.status(404).json({ error: 'Sipariş bulunamadı' });
    }

    const currentStatus = current.rows[0].status;

    if (currentStatus === 'teslim_edildi' || currentStatus === 'iptal') {
      return res.status(400).json({ error: 'Bu sipariş zaten tamamlanmış veya iptal edilmiş' });
    }

    let newStatus;
    if (action === 'cancel') {
      newStatus = 'iptal';
    } else {
      newStatus = getNextStatus(currentStatus);
      if (!newStatus) {
        return res.status(400).json({ error: 'Sipariş zaten son aşamada' });
      }
    }

    const result = await pool.query(
      `UPDATE "${userId}_orders" SET status = $1, updated_at = NOW() WHERE id = $2 RETURNING *`,
      [newStatus, orderId]
    );

    const order = decryptOrder(result.rows[0], dek);

    await logFromRequest(req, ACTIONS.SETTINGS_CHANGED, 'order', orderId, {
      action: 'order_status_changed',
      from: currentStatus,
      to: newStatus
    });

    res.json(order);
  } catch (err) {
    console.error('Order status update error:', err.message);
    res.status(500).json({ error: 'Sipariş durumu güncellenemedi' });
  }
});

// PUT /api/orders/:id/note — Notu güncelle
router.put('/:id/note', verifyToken, requireModule('orders'), [
  param('id').isInt(),
  body('note').isString(),
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }

  const userId = req.user.id;
  const orderId = parseInt(req.params.id);

  try {
    const dek = await getUserDEK(pool, userId);
    const encNote = encryptText(req.body.note, dek);

    const result = await pool.query(
      `UPDATE "${userId}_orders" SET note = $1, updated_at = NOW() WHERE id = $2 RETURNING *`,
      [encNote, orderId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Sipariş bulunamadı' });
    }

    const order = decryptOrder(result.rows[0], dek);

    res.json(order);
  } catch (err) {
    console.error('Order note update error:', err.message);
    res.status(500).json({ error: 'Sipariş notu güncellenemedi' });
  }
});

// ═══════════════════════════════════════════════════════════════════════════
// API KEY KORUMALI ENDPOINT'LER (Dışardan — webhook)
// ═══════════════════════════════════════════════════════════════════════════

// POST /api/orders/incoming — Dışardan sipariş oluştur
router.post('/incoming', verifyWebhookKey, [
  body('customer_name').trim().notEmpty().withMessage('Müşteri adı gerekli'),
  body('customer_phone').trim().notEmpty().withMessage('Müşteri telefonu gerekli'),
  body('products').isArray({ min: 1 }).withMessage('En az bir ürün gerekli'),
  body('delivery_address').optional().isString(),
  body('payment_type').optional().isIn(['cash', 'card', 'transfer', 'other']),
  body('note').optional().isString(),
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }

  const userId = req.webhookUser.id;

  try {
    const dek = await getUserDEK(pool, userId);
    const enc = encryptOrder(req.body, dek);

    const result = await pool.query(
      `INSERT INTO "${userId}_orders"
        (customer_name, customer_phone, delivery_address, products, payment_type, note, status)
       VALUES ($1, $2, $3, $4, $5, $6, 'beklemede')
       RETURNING *`,
      [enc.customer_name, enc.customer_phone, enc.delivery_address, enc.products,
       req.body.payment_type || 'other', enc.note]
    );

    const order = decryptOrder(result.rows[0], dek);

    res.status(201).json({
      success: true,
      message: 'Sipariş başarıyla oluşturuldu',
      order_id: order.id,
      status: order.status,
      status_label: order.current_status_label,
    });
  } catch (err) {
    if (err.code === '42P01') {
      return res.status(500).json({ error: 'Sipariş tablosu henüz oluşturulmamış. Lütfen yöneticiyle iletişime geçin.' });
    }
    console.error('Order incoming error:', err.message);
    res.status(500).json({ error: 'Sipariş oluşturulamadı' });
  }
});

// GET /api/orders/webhook — Dışardan siparişleri çek
// ?phone=05XXXXXXXXX → o telefona ait tüm siparişler
// ?id=42 → tek sipariş
router.get('/webhook', verifyWebhookKey, async (req, res) => {
  const userId = req.webhookUser.id;
  const { phone, id } = req.query;

  try {
    const dek = await getUserDEK(pool, userId);

    // Tek sipariş
    if (id) {
      const idVal = parseInt(id);
      if (isNaN(idVal)) return res.status(400).json({ error: 'Geçersiz sipariş ID' });

      const result = await pool.query(
        `SELECT * FROM "${userId}_orders" WHERE id = $1`,
        [idVal]
      );
      if (result.rows.length === 0) {
        return res.status(404).json({ error: 'Sipariş bulunamadı' });
      }
      return res.json(decryptOrder(result.rows[0], dek));
    }

    // Tüm siparişler (opsiyonel telefon filtresi)
    const result = await pool.query(
      `SELECT * FROM "${userId}_orders" ORDER BY created_at DESC`
    );

    let orders = result.rows.map(row => decryptOrder(row, dek));

    if (phone) {
      const normalizedPhone = phone.replace(/\s/g, '');
      orders = orders.filter(o =>
        o.customer_phone && o.customer_phone.replace(/\s/g, '').includes(normalizedPhone)
      );
    }

    res.json(orders);
  } catch (err) {
    if (err.code === '42P01') {
      return res.json([]);
    }
    console.error('Order webhook query error:', err.message);
    res.status(500).json({ error: 'Siparişler getirilemedi' });
  }
});

module.exports = router;
