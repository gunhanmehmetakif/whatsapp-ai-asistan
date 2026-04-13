const express = require('express');
const router = express.Router();
const { body, param, validationResult } = require('express-validator');
const pool = require('../config/database');
const { verifyToken } = require('../middleware/auth');
const { requireModule } = require('../middleware/moduleAccess');
const crypto = require('crypto');

const STATUS_LABELS = { acik: 'Açık', islemde: 'İşlemde', kapali: 'Kapalı' };

function addLabel(row) {
  return { ...row, status_label: STATUS_LABELS[row.status] || row.status };
}

async function notifyCount(app, userId) {
  const fn = app.get('getNotificationCounts');
  const io = app.get('io');
  if (fn && io) {
    const counts = await fn(userId);
    io.to(`user_${userId}`).emit('notification:count', counts);
  }
}

function emitTicketChanged(app, userId, ticket, action = 'updated') {
  const io = app.get('io');
  if (io) {
    io.to(`user_${userId}`).emit('ticket:changed', { action, ticket });
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// JWT KORUMALI ENDPOINT'LER
// ═══════════════════════════════════════════════════════════════════════════

// GET /api/tickets — Tüm talepler (veya kişi bazlı gruplu)
router.get('/', verifyToken, requireModule('tickets'), async (req, res) => {
  const userId = req.user.id;
  const { status, phone, group_by } = req.query;

  try {
    let sql = `SELECT * FROM "${userId}_tickets" WHERE 1=1`;
    const params = [];

    if (status) {
      params.push(status);
      sql += ` AND status = $${params.length}`;
    }
    if (phone) {
      // Rakam bazlı esnek eşleştirme
      const digits = phone.replace(/\D/g, '');
      if (digits) {
        params.push(digits);
        sql += ` AND REGEXP_REPLACE(phone, '[^0-9]', '', 'g') LIKE '%' || $${params.length} || '%'`;
      }
    }

    sql += ' ORDER BY created_at DESC';
    const result = await pool.query(sql, params);
    const rows = result.rows.map(addLabel);

    if (group_by === 'phone') {
      const grouped = {};
      for (const row of rows) {
        const key = row.phone;
        if (!grouped[key]) {
          grouped[key] = {
            phone: key,
            tickets: [],
            open_count: 0,
            processing_count: 0,
            closed_count: 0,
            last_ticket_at: null,
          };
        }
        grouped[key].tickets.push(row);
        if (row.status === 'acik') grouped[key].open_count++;
        else if (row.status === 'islemde') grouped[key].processing_count++;
        else grouped[key].closed_count++;
        if (!grouped[key].last_ticket_at || row.created_at > grouped[key].last_ticket_at) {
          grouped[key].last_ticket_at = row.created_at;
        }
      }

      // Sırala: açık > işlemde > kapalı, sonra son talep tarihine göre
      return res.json(
        Object.values(grouped).sort((a, b) => {
          const ap = a.open_count > 0 ? 0 : a.processing_count > 0 ? 1 : 2;
          const bp = b.open_count > 0 ? 0 : b.processing_count > 0 ? 1 : 2;
          if (ap !== bp) return ap - bp;
          return new Date(b.last_ticket_at) - new Date(a.last_ticket_at);
        })
      );
    }

    res.json(rows);
  } catch (err) {
    if (err.code === '42P01') return res.json([]); // Tablo henüz yok
    console.error('[Tickets] List error:', err.message);
    res.status(500).json({ error: 'Talepler alınamadı' });
  }
});

// POST /api/tickets — Yeni talep oluştur (JWT)
router.post('/',
  verifyToken,
  requireModule('tickets'),
  [
    body('phone').trim().notEmpty().withMessage('Telefon numarası zorunlu'),
    body('description').trim().notEmpty().withMessage('Açıklama zorunlu'),
    body('phone_number_id').optional().isInt().toInt(),
    body('notes').optional().trim(),
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ error: errors.array()[0].msg });

    const userId = req.user.id;
    const { phone, description, phone_number_id, notes } = req.body;

    try {
      const result = await pool.query(
        `INSERT INTO "${userId}_tickets" (phone, description, phone_number_id, notes)
         VALUES ($1, $2, $3, $4) RETURNING *`,
        [phone.trim(), description.trim(), phone_number_id || null, notes?.trim() || null]
      );
      const created = addLabel(result.rows[0]);
      await notifyCount(req.app, userId);
      emitTicketChanged(req.app, userId, created, 'created');
      res.status(201).json(created);
    } catch (err) {
      console.error('[Tickets] Create error:', err.message);
      res.status(500).json({ error: 'Talep oluşturulamadı' });
    }
  }
);

// PUT /api/tickets/:id/status — Durum güncelle
router.put('/:id/status',
  verifyToken,
  requireModule('tickets'),
  [
    param('id').isInt().toInt(),
    body('status').isIn(['acik', 'islemde', 'kapali']).withMessage('Geçersiz durum'),
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ error: errors.array()[0].msg });

    const userId = req.user.id;
    const ticketId = parseInt(req.params.id);
    const { status } = req.body;
    const now = new Date();

    try {
      let sql, params;
      if (status === 'acik') {
        sql = `UPDATE "${userId}_tickets"
               SET status = $1, updated_at = NOW(), processing_at = NULL, closed_at = NULL
               WHERE id = $2 RETURNING *`;
        params = [status, ticketId];
      } else if (status === 'islemde') {
        sql = `UPDATE "${userId}_tickets"
               SET status = $1, updated_at = NOW(),
                   processing_at = COALESCE(processing_at, $3), closed_at = NULL
               WHERE id = $2 RETURNING *`;
        params = [status, ticketId, now];
      } else {
        // kapali
        sql = `UPDATE "${userId}_tickets"
               SET status = $1, updated_at = NOW(), closed_at = COALESCE(closed_at, $3)
               WHERE id = $2 RETURNING *`;
        params = [status, ticketId, now];
      }

      const result = await pool.query(sql, params);
      if (!result.rows.length) return res.status(404).json({ error: 'Talep bulunamadı' });

      const updated = addLabel(result.rows[0]);
      await notifyCount(req.app, userId);
      emitTicketChanged(req.app, userId, updated, 'updated');
      res.json(updated);
    } catch (err) {
      console.error('[Tickets] Status update error:', err.message);
      res.status(500).json({ error: 'Durum güncellenemedi' });
    }
  }
);

// PUT /api/tickets/:id/notes — Not güncelle
router.put('/:id/notes',
  verifyToken,
  requireModule('tickets'),
  [
    param('id').isInt().toInt(),
    body('notes').optional({ nullable: true }).trim(),
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ error: errors.array()[0].msg });

    const userId = req.user.id;
    const ticketId = parseInt(req.params.id);
    const { notes } = req.body;

    try {
      const result = await pool.query(
        `UPDATE "${userId}_tickets" SET notes = $1, updated_at = NOW() WHERE id = $2 RETURNING *`,
        [notes || null, ticketId]
      );
      if (!result.rows.length) return res.status(404).json({ error: 'Talep bulunamadı' });
      const updated = addLabel(result.rows[0]);
      emitTicketChanged(req.app, userId, updated, 'updated');
      res.json(updated);
    } catch (err) {
      console.error('[Tickets] Notes update error:', err.message);
      res.status(500).json({ error: 'Not güncellenemedi' });
    }
  }
);

// DELETE /api/tickets/:id — Talep sil
router.delete('/:id',
  verifyToken,
  requireModule('tickets'),
  [param('id').isInt().toInt()],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ error: errors.array()[0].msg });

    const userId = req.user.id;
    const ticketId = parseInt(req.params.id);

    try {
      const result = await pool.query(
        `DELETE FROM "${userId}_tickets" WHERE id = $1 RETURNING id`, [ticketId]
      );
      if (!result.rows.length) return res.status(404).json({ error: 'Talep bulunamadı' });
      await notifyCount(req.app, userId);
      emitTicketChanged(req.app, userId, { id: ticketId }, 'deleted');
      res.json({ success: true });
    } catch (err) {
      console.error('[Tickets] Delete error:', err.message);
      res.status(500).json({ error: 'Talep silinemedi' });
    }
  }
);

// ═══════════════════════════════════════════════════════════════════════════
// DIŞ API — phone_numbers API key ile talep oluşturma
// ═══════════════════════════════════════════════════════════════════════════

// POST /api/tickets/incoming — Dışardan talep oluştur
// Header: X-Api-Key: <api_key>
// Body: { phone, description, notes? }
router.post('/incoming',
  [
    body('phone').trim().notEmpty().withMessage('Telefon numarası zorunlu'),
    body('description').trim().notEmpty().withMessage('Açıklama zorunlu'),
    body('notes').optional().trim(),
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ error: errors.array()[0].msg });

    const apiKey = req.headers['x-api-key'];
    if (!apiKey) return res.status(401).json({ error: 'X-Api-Key header zorunlu' });

    const { phone, description, notes } = req.body;

    try {
      const keyHash = crypto.createHash('sha256').update(apiKey).digest('hex');
      let userId = null;
      let phoneNumberId = null;

      // Önce phone_numbers tablosunda ara
      const pnResult = await pool.query(
        'SELECT user_id, id FROM phone_numbers WHERE api_key_hash = $1 AND is_active = true',
        [keyHash]
      );
      if (pnResult.rows.length) {
        userId = pnResult.rows[0].user_id;
        phoneNumberId = pnResult.rows[0].id;
      } else {
        // users tablosunda ara
        const uResult = await pool.query(
          'SELECT id FROM users WHERE api_key_hash = $1 AND is_active = true',
          [keyHash]
        );
        if (!uResult.rows.length) return res.status(401).json({ error: 'Geçersiz API key' });
        userId = uResult.rows[0].id;
      }

      const result = await pool.query(
        `INSERT INTO "${userId}_tickets" (phone, description, phone_number_id, notes)
         VALUES ($1, $2, $3, $4)
         RETURNING id, phone, description, status, created_at`,
        [phone.trim(), description.trim(), phoneNumberId, notes?.trim() || null]
      );

      const incomingTicket = addLabel(result.rows[0]);
      await notifyCount(req.app, userId);
      emitTicketChanged(req.app, userId, incomingTicket, 'created');
      res.status(201).json({ success: true, ticket: result.rows[0] });
    } catch (err) {
      console.error('[Tickets] Incoming error:', err.message);
      res.status(500).json({ error: 'Talep oluşturulamadı' });
    }
  }
);

module.exports = router;
