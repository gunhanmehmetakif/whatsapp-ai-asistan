const express = require('express');
const router = express.Router();
const bcrypt = require('bcrypt');
const { body, query, validationResult } = require('express-validator');
const pool = require('../config/database');
const { verifyToken, isAdmin } = require('../middleware/auth');
const { generateUserNumber, generateTemporaryPassword, generateApiKey } = require('../utils/generators');
const { sendNewUserEmail, sendPasswordResetEmail } = require('../services/emailService');
const { generateEncryptedDEK } = require('../utils/encryption');
const { logFromRequest, ACTIONS } = require('../utils/auditLogger');
const { deleteObject } = require('../services/storageService');
const { validateWebhookUrlStrict } = require('../utils/webhookValidator');
const evolutionService = require('../services/evolutionService');
const systemSettings = require('../services/systemSettings');

const ALLOWED_SETTING_KEYS = new Set(['evolution_debug_mirror_all']);

// Tüm kullanıcıları listele (sadece admin)
router.get('/users', verifyToken, isAdmin, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, user_number, full_name, email, tel, webhook, role, is_active,
              is_first_login, connection_type, api_key_prefix, max_evolution_lines, created_at, last_login
       FROM users
       ORDER BY created_at DESC`
    );

    // Her kullanıcıya modüllerini ekle
    const modulesResult = await pool.query(
      'SELECT user_id, module_id FROM user_modules ORDER BY user_id'
    );
    const modulesMap = {};
    for (const row of modulesResult.rows) {
      if (!modulesMap[row.user_id]) modulesMap[row.user_id] = [];
      modulesMap[row.user_id].push(row.module_id);
    }

    // Her kullanıcıya phone_numbers bilgisini ekle
    const phoneNumbersResult = await pool.query(
      'SELECT id, user_id, name, phone, connection_type, api_key_prefix, is_active, created_at FROM phone_numbers ORDER BY user_id, created_at'
    );
    const phoneNumbersMap = {};
    for (const row of phoneNumbersResult.rows) {
      if (!phoneNumbersMap[row.user_id]) phoneNumbersMap[row.user_id] = [];
      phoneNumbersMap[row.user_id].push(row);
    }

    const users = result.rows.map(user => ({
      ...user,
      modules: user.role === 'admin' ? [] : (modulesMap[user.id] || []),
      phone_numbers: user.role === 'admin' ? [] : (phoneNumbersMap[user.id] || [])
    }));

    res.json(users);
  } catch (error) {
    console.error('Get users error:', error.message);
    res.status(500).json({ error: 'Kullanıcılar getirilemedi' });
  }
});

// Yeni kullanıcı oluştur (sadece admin)
router.post('/users', verifyToken, isAdmin, [
  body('fullName').trim().notEmpty().withMessage('Ad Soyad gerekli'),
  body('email').isEmail().withMessage('Geçerli bir email adresi girin'),
  body('webhook').optional().isURL().withMessage('Geçerli bir URL girin'),
  body('role').isIn(['admin', 'user']).withMessage('Geçersiz rol'),
  body('phoneWebhook').optional().isURL().withMessage('Geçerli bir URL girin'),
  body('phoneName').optional().trim().isLength({ max: 100 }).withMessage('Hat adı en fazla 100 karakter olabilir'),
  body('phoneConnectionType').optional().isIn(['whatsapp_business', 'evolution_qr']).withMessage('Geçersiz bağlantı tipi')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { fullName, email, tel, webhook, role, connection_type, modules, phoneName, phoneWebhook, phoneConnectionType, maxEvolutionLines } = req.body;

    // Email kontrolü
    const emailCheck = await pool.query(
      'SELECT id FROM users WHERE email = $1',
      [email]
    );

    if (emailCheck.rows.length > 0) {
      return res.status(400).json({ error: 'Bu email adresi zaten kullanılıyor' });
    }

    // Otomatik kullanıcı numarası oluştur
    const userNumber = await generateUserNumber();
    
    // Otomatik tek seferlik şifre oluştur
    const tempPassword = generateTemporaryPassword();
    const hashedPassword = await bcrypt.hash(tempPassword, 10);

    // Kullanıcı oluştur
    const connType = connection_type || 'whatsapp_business';
    // Şifreleme anahtarı (DEK) üret
    const encryptionKey = generateEncryptedDEK();
    // Kullanıcıya özel API key üret
    const { apiKey, apiKeyHash, apiKeyPrefix } = generateApiKey();

    const maxEvoLines = (typeof maxEvolutionLines === 'number' && maxEvolutionLines >= 0) ? maxEvolutionLines : 1;
    const result = await pool.query(
      `INSERT INTO users (user_number, full_name, email, tel, webhook, password, role, is_first_login, connection_type, encryption_key, api_key_hash, api_key_prefix, max_evolution_lines)
       VALUES ($1, $2, $3, $4, $5, $6, $7, true, $8, $9, $10, $11, $12)
       RETURNING id, user_number, full_name, email, tel, webhook, role, connection_type, max_evolution_lines, created_at`,
      [userNumber, fullName, email, tel || null, webhook, hashedPassword, role, connType, encryptionKey, apiKeyHash, apiKeyPrefix, maxEvoLines]
    );

    // Eğer modules parametresi verilmişse, trigger'ın atadığı varsayılanlar yerine bunları kullan
    const newUserId = result.rows[0].id;
    if (Array.isArray(modules) && modules.length > 0 && role !== 'admin') {
      // Trigger varsayılanları zaten atadı, üzerine yaz
      await pool.query('DELETE FROM user_modules WHERE user_id = $1', [newUserId]);
      for (const moduleId of modules) {
        await pool.query(
          'INSERT INTO user_modules (user_id, module_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
          [newUserId, moduleId]
        );
      }
    }

    // Phone number kaydı oluştur
    let phoneApiKeyResult = null;
    const phoneConnType = phoneConnectionType || connType;
    const phoneNm       = phoneName || 'Ana Hat';

    if (role !== 'admin' && phoneConnType === 'evolution_qr') {
      // Evolution QR hat: instance oluştur, webhook URL gerekmez
      const { apiKey: phoneApiKey, apiKeyHash: phoneApiKeyHash, apiKeyPrefix: phoneApiKeyPrefix } = generateApiKey();
      const pInsert = await pool.query(
        `INSERT INTO phone_numbers (user_id, name, connection_type, api_key_hash, api_key_prefix)
         VALUES ($1, $2, 'evolution_qr', $3, $4) RETURNING id`,
        [newUserId, phoneNm, phoneApiKeyHash, phoneApiKeyPrefix]
      );
      const newPhoneId   = pInsert.rows[0].id;
      const instanceName = `user${newUserId}_hat${newPhoneId}`;
      try {
        const { apikey: instanceKey } = await evolutionService.setupInstance(instanceName);
        await pool.query(
          `UPDATE phone_numbers SET evolution_instance_name = $1, evolution_instance_key = $2 WHERE id = $3`,
          [instanceName, instanceKey, newPhoneId]
        );
        phoneApiKeyResult = { apiKey: phoneApiKey, apiKeyPrefix: phoneApiKeyPrefix };
      } catch (evoErr) {
        console.error('[Admin] Evolution instance oluşturma hatası:', evoErr.message);
        // Rollback: yarım kalan phone kaydını sil. Kullanıcı oluşmuş kalır;
        // admin kullanıcı detay sayfasından hattı manuel olarak ekleyebilir.
        await pool.query('DELETE FROM phone_numbers WHERE id = $1', [newPhoneId]);
        return res.status(502).json({
          error: 'Kullanıcı oluştu ancak Evolution hattı eklenemedi. Hatları kullanıcı detayından ekleyin: ' + evoErr.message,
          user_created:     true,
          user_id:          newUserId,
          evolution_status: evoErr.evolutionStatus || null,
          evolution_data:   evoErr.evolutionData || null,
        });
      }
    } else {
      const phoneWh = phoneWebhook || webhook;
      if (phoneWh && role !== 'admin') {
        const urlCheck = await validateWebhookUrlStrict(phoneWh);
        if (!urlCheck.safe) {
          return res.status(400).json({ error: 'Webhook URL güvenli değil: ' + urlCheck.reason });
        }
        const { apiKey: phoneApiKey, apiKeyHash: phoneApiKeyHash, apiKeyPrefix: phoneApiKeyPrefix } = generateApiKey();
        await pool.query(
          `INSERT INTO phone_numbers (user_id, name, webhook, connection_type, api_key_hash, api_key_prefix)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [newUserId, phoneNm, phoneWh, phoneConnType, phoneApiKeyHash, phoneApiKeyPrefix]
        );
        phoneApiKeyResult = { apiKey: phoneApiKey, apiKeyPrefix: phoneApiKeyPrefix };
      }
    }

    // Mail gönder (hata olsa bile kullanıcı oluşturulmuş olur)
    try {
      await sendNewUserEmail(email, fullName, userNumber, tempPassword);
      console.log('Yeni kullanıcı maili gönderildi (userId:', result.rows[0].id, ')');
    } catch (emailError) {
      console.error('Email gönderme hatası:', emailError.message);
    }

    res.status(201).json({
      message: 'Kullanıcı başarıyla oluşturuldu',
      user: result.rows[0],
      credentials: {
        userNumber: userNumber,
        temporaryPassword: tempPassword,
        apiKey: apiKey,
        apiKeyPrefix: apiKeyPrefix,
        ...(phoneApiKeyResult && { phoneApiKey: phoneApiKeyResult.apiKey, phoneApiKeyPrefix: phoneApiKeyResult.apiKeyPrefix })
      },
      warning: 'Bu şifreyi ve API key\'i güvenli bir şekilde kullanıcıya iletin. Bunlar bir daha gösterilmeyecektir.'
    });

    // Audit log: kullanıcı oluşturuldu
    await logFromRequest(req, ACTIONS.USER_CREATED, 'user', result.rows[0].id, { email, role, fullName });

  } catch (error) {
    console.error('Create user error:', error.message);
    res.status(500).json({ error: 'Kullanıcı oluşturulamadı' });
  }
});

// Kullanıcı güncelle (sadece admin)
router.put('/users/:id', verifyToken, isAdmin, [
  body('full_name').optional().trim().notEmpty().withMessage('Ad Soyad boş olamaz'),
  body('email').optional().isEmail().withMessage('Geçerli bir email adresi girin'),
  body('tel').optional(),
  body('role').optional().isIn(['admin', 'user']).withMessage('Geçersiz rol'),
  body('is_active').optional().isBoolean().withMessage('is_active boolean olmalı')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { id } = req.params;
    const { full_name, email, tel, role, is_active, max_evolution_lines } = req.body;

    // Email değişikliği varsa kontrol et
    if (email) {
      const emailCheck = await pool.query(
        'SELECT id FROM users WHERE email = $1 AND id != $2',
        [email, id]
      );
      if (emailCheck.rows.length > 0) {
        return res.status(400).json({ error: 'Bu email adresi başka bir kullanıcı tarafından kullanılıyor' });
      }
    }

    // Dinamik UPDATE query oluştur
    const updateFields = [];
    const values = [];
    let paramCount = 1;

    if (full_name !== undefined) {
      updateFields.push(`full_name = $${paramCount}`);
      values.push(full_name);
      paramCount++;
    }
    if (email !== undefined) {
      updateFields.push(`email = $${paramCount}`);
      values.push(email);
      paramCount++;
    }
    if (tel !== undefined) {
      updateFields.push(`tel = $${paramCount}`);
      values.push(tel || null);
      paramCount++;
    }
    if (role !== undefined) {
      updateFields.push(`role = $${paramCount}`);
      values.push(role);
      paramCount++;
    }
    if (is_active !== undefined) {
      updateFields.push(`is_active = $${paramCount}`);
      values.push(is_active);
      paramCount++;
    }
    if (max_evolution_lines !== undefined && Number.isInteger(Number(max_evolution_lines)) && Number(max_evolution_lines) >= 0) {
      updateFields.push(`max_evolution_lines = $${paramCount}`);
      values.push(Number(max_evolution_lines));
      paramCount++;
    }

    if (updateFields.length === 0) {
      return res.status(400).json({ error: 'Güncellenecek alan bulunamadı' });
    }

    updateFields.push('updated_at = CURRENT_TIMESTAMP');
    values.push(id);

    const result = await pool.query(
      `UPDATE users SET ${updateFields.join(', ')} WHERE id = $${paramCount} 
       RETURNING id, user_number, full_name, email, tel, role, is_active`,
      values
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Kullanıcı bulunamadı' });
    }

    // Audit log: kullanıcı güncellendi
    await logFromRequest(req, ACTIONS.USER_UPDATED, 'user', id, { updated_fields: Object.keys(req.body).filter(k => req.body[k] !== undefined) });

    res.json({ message: 'Kullanıcı güncellendi', user: result.rows[0] });
  } catch (error) {
    console.error('Update user error:', error.message);
    res.status(500).json({ error: 'Kullanıcı güncellenemedi' });
  }
});

// Kullanıcı şifre sıfırlama (sadece admin)
router.post('/users/:id/reset-password', verifyToken, isAdmin, async (req, res) => {
  try {
    const { id } = req.params;

    // Kendi şifresini sıfırlayamaz
    if (req.user.id === parseInt(id)) {
      return res.status(400).json({ error: 'Kendi şifrenizi sıfırlayamazsınız' });
    }

    // Kullanıcıyı kontrol et
    const userCheck = await pool.query(
      'SELECT id, email, full_name, user_number FROM users WHERE id = $1', 
      [id]
    );
    if (userCheck.rows.length === 0) {
      return res.status(404).json({ error: 'Kullanıcı bulunamadı' });
    }

    const user = userCheck.rows[0];

    // Yeni tek seferlik şifre oluştur
    const tempPassword = generateTemporaryPassword();
    const hashedPassword = await bcrypt.hash(tempPassword, 10);

    // Şifreyi güncelle ve ilk giriş bayrağını true yap
    await pool.query(
      `UPDATE users 
       SET password = $1, 
           is_first_login = true,
           password_changed_at = NULL,
           updated_at = CURRENT_TIMESTAMP 
       WHERE id = $2`,
      [hashedPassword, id]
    );

    // Mail gönder
    try {
      await sendPasswordResetEmail(
        user.email, 
        user.full_name, 
        user.user_number, 
        tempPassword
      );
      console.log('Şifre sıfırlama maili gönderildi (userId:', id, ')');
    } catch (emailError) {
      console.error('Email gönderme hatası:', emailError.message);
      // Mail gönderilemese bile şifre sıfırlandı
    }

    res.json({
      message: 'Şifre başarıyla sıfırlandı',
      temporaryPassword: tempPassword,
      warning: 'Bu şifreyi güvenli bir şekilde kullanıcıya iletin. Bu şifre bir daha gösterilmeyecektir.'
    });

    // Audit log: admin tarafından şifre sıfırlama
    await logFromRequest(req, ACTIONS.PASSWORD_RESET_ADMIN, 'user', id, { target_email: user.email });

  } catch (error) {
    console.error('Reset password error:', error.message);
    res.status(500).json({ error: 'Şifre sıfırlanamadı' });
  }
});

// Kullanıcı sil (sadece admin)
router.delete('/users/:id', verifyToken, isAdmin, async (req, res) => {
  try {
    const { id } = req.params;

    // Kendi hesabını silemez
    if (req.user.id === parseInt(id)) {
      return res.status(400).json({ error: 'Kendi hesabınızı silemezsiniz' });
    }

    // Kullanıcının var olduğunu ve rolünü kontrol et
    const userCheck = await pool.query('SELECT id, email, role FROM users WHERE id = $1', [id]);
    if (userCheck.rows.length === 0) {
      return res.status(404).json({ error: 'Kullanıcı bulunamadı' });
    }

    const userRole = userCheck.rows[0].role;

    // Kullanıcıyı sil
    const result = await pool.query(
      'DELETE FROM users WHERE id = $1 RETURNING id, email',
      [id]
    );

    // Audit log: kullanıcı silindi
    await logFromRequest(req, ACTIONS.USER_DELETED, 'user', id, { role: userRole });

    // Eğer role='user' ise dinamik tablolarını ve R2 dosyalarını da sil
    if (userRole === 'user') {
      try {
        // Önce R2'deki dosyaları sil
        const filesResult = await pool.query(`SELECT storage_path FROM "${id}_files" WHERE storage_path IS NOT NULL`);
        let r2Deleted = 0;
        for (const row of filesResult.rows) {
          try {
            await deleteObject(row.storage_path);
            r2Deleted++;
          } catch (r2Err) {
            console.error(`R2 dosya silme hatası (${row.storage_path}):`, r2Err.message);
          }
        }
        if (r2Deleted > 0) console.log(`🗑️ R2'den ${r2Deleted} dosya silindi (kullanıcı ${id})`);

        await pool.query(`DROP TABLE IF EXISTS "${id}_chat" CASCADE`);
        await pool.query(`DROP TABLE IF EXISTS "${id}_files" CASCADE`);
        await pool.query(`DROP TABLE IF EXISTS "${id}_people" CASCADE`);
        // Trigger fonksiyonunu da temizle
        await pool.query(`DROP FUNCTION IF EXISTS update_${id}_people_last_message() CASCADE`);
        console.log(`🗑️ Kullanıcı ${id} tabloları silindi: ${id}_chat, ${id}_files, ${id}_people`);
      } catch (dropError) {
        console.error(`Tablo silme hatası (kullanıcı ${id}):`, dropError.message);
        // Tablolar silinemese bile kullanıcı silindi, hata döndürme
      }
    }

    res.json({ message: 'Kullanıcı ve tüm verileri silindi', user: result.rows[0] });
  } catch (error) {
    console.error('Delete user error:', error.message);
    res.status(500).json({ error: 'Kullanıcı silinemedi' });
  }
});

// İstatistikler (sadece admin)
router.get('/stats', verifyToken, isAdmin, async (req, res) => {
  try {
    const totalUsers = await pool.query('SELECT COUNT(*) FROM users');
    const activeUsers = await pool.query('SELECT COUNT(*) FROM users WHERE is_active = true');
    const adminCount = await pool.query("SELECT COUNT(*) FROM users WHERE role = 'admin'");

    res.json({
      totalUsers: parseInt(totalUsers.rows[0].count),
      activeUsers: parseInt(activeUsers.rows[0].count),
      adminCount: parseInt(adminCount.rows[0].count)
    });
  } catch (error) {
    console.error('Get stats error:', error.message);
    res.status(500).json({ error: 'İstatistikler getirilemedi' });
  }
});

// ─── Denetim Logları (Admin — KVKK Md. 15) ─────────────────────────────

// Tüm kullanıcıların audit loglarını getir (sayfalı)
router.get('/audit-logs', verifyToken, isAdmin, [
  query('user_id').optional().isInt().withMessage('Geçersiz kullanıcı ID'),
  query('start').optional().isISO8601().withMessage('Geçersiz başlangıç tarihi'),
  query('end').optional().isISO8601().withMessage('Geçersiz bitiş tarihi'),
  query('action').optional().trim(),
  query('page').optional().isInt({ min: 1 }).withMessage('Sayfa numarası geçersiz'),
  query('limit').optional().isInt({ min: 10, max: 100 }).withMessage('Limit 10-100 arası olmalı'),
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ error: errors.array()[0].msg });
  }

  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 50;
    const offset = (page - 1) * limit;

    const conditions = [];
    const params = [];
    let paramIndex = 1;

    if (req.query.user_id) {
      conditions.push(`a.user_id = $${paramIndex}`);
      params.push(parseInt(req.query.user_id));
      paramIndex++;
    }
    if (req.query.start) {
      conditions.push(`a.created_at >= $${paramIndex}`);
      params.push(req.query.start);
      paramIndex++;
    }
    if (req.query.end) {
      conditions.push(`a.created_at <= $${paramIndex}`);
      params.push(req.query.end);
      paramIndex++;
    }
    if (req.query.action) {
      conditions.push(`a.action = $${paramIndex}`);
      params.push(req.query.action);
      paramIndex++;
    }

    const whereClause = conditions.length > 0 ? 'WHERE ' + conditions.join(' AND ') : '';

    // Toplam
    const countResult = await pool.query(
      `SELECT COUNT(*) FROM audit_logs a ${whereClause}`,
      params
    );
    const total = parseInt(countResult.rows[0].count);

    // Sayfalı sonuç + kullanıcı adı join
    const logsResult = await pool.query(
      `SELECT a.id, a.user_id, u.full_name as user_name, u.user_number,
              a.action, a.resource_type, a.resource_id, a.details, 
              a.ip_address, LEFT(a.user_agent, 100) as user_agent, a.created_at
       FROM audit_logs a
       LEFT JOIN users u ON a.user_id = u.id
       ${whereClause}
       ORDER BY a.created_at DESC
       LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`,
      [...params, limit, offset]
    );

    // Filtre seçenekleri (distinct aksiyonlar)
    const actionsResult = await pool.query(
      'SELECT DISTINCT action FROM audit_logs ORDER BY action'
    );

    res.json({
      logs: logsResult.rows,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
      availableActions: actionsResult.rows.map(r => r.action),
    });

  } catch (error) {
    console.error('Admin audit log hatası:', error.message);
    res.status(500).json({ error: 'Denetim logları alınamadı' });
  }
});

// Admin audit log export (CSV/JSON)
router.get('/audit-logs/export', verifyToken, isAdmin, [
  query('user_id').optional().isInt().withMessage('Geçersiz kullanıcı ID'),
  query('start').notEmpty().isISO8601().withMessage('Başlangıç tarihi zorunlu'),
  query('end').notEmpty().isISO8601().withMessage('Bitiş tarihi zorunlu'),
  query('action').optional().trim(),
  query('format').optional().isIn(['csv', 'json']).withMessage('Format csv veya json olmalı'),
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ error: errors.array()[0].msg });
  }

  try {
    const format = req.query.format || 'csv';

    const conditions = ['a.created_at >= $1', 'a.created_at <= $2'];
    const params = [req.query.start, req.query.end];
    let paramIndex = 3;

    if (req.query.user_id) {
      conditions.push(`a.user_id = $${paramIndex}`);
      params.push(parseInt(req.query.user_id));
      paramIndex++;
    }
    if (req.query.action) {
      conditions.push(`a.action = $${paramIndex}`);
      params.push(req.query.action);
      paramIndex++;
    }

    const whereClause = 'WHERE ' + conditions.join(' AND ');

    const logsResult = await pool.query(
      `SELECT a.user_id, u.full_name as user_name, u.user_number,
              a.action, a.resource_type, a.resource_id, a.details,
              a.ip_address, LEFT(a.user_agent, 100) as user_agent, a.created_at
       FROM audit_logs a
       LEFT JOIN users u ON a.user_id = u.id
       ${whereClause}
       ORDER BY a.created_at DESC
       LIMIT 50000`,
      params
    );

    // Audit log: admin export yaptı
    await logFromRequest(req, ACTIONS.ADMIN_AUDIT_EXPORT, 'audit_log', null, {
      row_count: logsResult.rows.length,
      filters: {
        user_id: req.query.user_id || null,
        start: req.query.start,
        end: req.query.end,
        action: req.query.action || null,
      },
      format,
    });

    if (format === 'json') {
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Content-Disposition', `attachment; filename="audit-logs-export-${Date.now()}.json"`);
      return res.json({
        export_date: new Date().toISOString(),
        filters: { user_id: req.query.user_id, start: req.query.start, end: req.query.end, action: req.query.action },
        total: logsResult.rows.length,
        logs: logsResult.rows,
      });
    }

    // CSV (varsayılan)
    const csvHeader = 'Tarih,Kullanıcı No,Kullanıcı Adı,İşlem,Kaynak Türü,Kaynak ID,Detaylar,IP Adresi,Tarayıcı\n';
    const csvRows = logsResult.rows.map(row => {
      const date = new Date(row.created_at).toLocaleString('tr-TR');
      const details = row.details ? JSON.stringify(row.details).replace(/"/g, '""') : '';
      return `"${date}","${row.user_number || ''}","${row.user_name || ''}","${row.action}","${row.resource_type || ''}","${row.resource_id || ''}","${details}","${row.ip_address || ''}","${(row.user_agent || '').replace(/"/g, '""')}"`;
    }).join('\n');

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="audit-logs-export-${Date.now()}.csv"`);
    res.send('\uFEFF' + csvHeader + csvRows);

  } catch (error) {
    console.error('Admin audit log export hatası:', error.message);
    res.status(500).json({ error: 'Denetim logları dışa aktarılamadı' });
  }
});

// ═══════════════════════════════════════════════════════════════════════════
// MODÜL YÖNETİMİ
// ═══════════════════════════════════════════════════════════════════════════

// Tüm modülleri listele (sadece admin)
router.get('/modules', verifyToken, isAdmin, async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT id, label, icon, sort_order, is_default, created_at FROM modules ORDER BY sort_order'
    );
    res.json(result.rows);
  } catch (error) {
    console.error('Get modules error:', error.message);
    res.status(500).json({ error: 'Modüller getirilemedi' });
  }
});

// Kullanıcıya modül atama / güncelleme (sadece admin)
router.put('/users/:id/modules', verifyToken, isAdmin, [
  body('modules').isArray({ min: 0 }).withMessage('modules bir dizi olmalı'),
  body('modules.*').isString().withMessage('Modül ID string olmalı'),
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }

  const userId = parseInt(req.params.id);
  const { modules } = req.body;

  try {
    // Kullanıcı var mı?
    const userCheck = await pool.query('SELECT id, role FROM users WHERE id = $1', [userId]);
    if (userCheck.rows.length === 0) {
      return res.status(404).json({ error: 'Kullanıcı bulunamadı' });
    }
    if (userCheck.rows[0].role === 'admin') {
      return res.status(400).json({ error: 'Admin kullanıcılara modül ataması yapılamaz (tüm modüllere erişimi vardır)' });
    }

    // Gönderilen modül ID'lerinin geçerli olduğunu kontrol et
    if (modules.length > 0) {
      const validModules = await pool.query(
        'SELECT id FROM modules WHERE id = ANY($1)',
        [modules]
      );
      if (validModules.rows.length !== modules.length) {
        const validIds = validModules.rows.map(r => r.id);
        const invalid = modules.filter(m => !validIds.includes(m));
        return res.status(400).json({ error: `Geçersiz modül ID: ${invalid.join(', ')}` });
      }
    }

    // Transaction ile mevcut atamaları sil, yenilerini ekle
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('DELETE FROM user_modules WHERE user_id = $1', [userId]);
      for (const moduleId of modules) {
        await client.query(
          'INSERT INTO user_modules (user_id, module_id) VALUES ($1, $2)',
          [userId, moduleId]
        );
      }
      await client.query('COMMIT');
    } catch (txErr) {
      await client.query('ROLLBACK');
      throw txErr;
    } finally {
      client.release();
    }

    // Audit log
    await logFromRequest(req, ACTIONS.USER_UPDATED, 'user', userId, { updated_fields: ['modules'], modules });

    res.json({ message: 'Modüller güncellendi', modules });
  } catch (error) {
    console.error('Update user modules error:', error.message);
    res.status(500).json({ error: 'Modüller güncellenemedi' });
  }
});

// ═══════════════════════════════════════════════════════════════════════════
// API KEY YÖNETİMİ
// ═══════════════════════════════════════════════════════════════════════════

// API key yenile (sadece admin)
router.post('/users/:id/regenerate-api-key', verifyToken, isAdmin, async (req, res) => {
  const userId = parseInt(req.params.id);

  try {
    // Kullanıcı var mı kontrol et
    const userCheck = await pool.query(
      'SELECT id, full_name, email FROM users WHERE id = $1',
      [userId]
    );
    if (userCheck.rows.length === 0) {
      return res.status(404).json({ error: 'Kullanıcı bulunamadı' });
    }

    // Yeni API key üret
    const { apiKey, apiKeyHash, apiKeyPrefix } = generateApiKey();

    await pool.query(
      'UPDATE users SET api_key_hash = $1, api_key_prefix = $2, updated_at = NOW() WHERE id = $3',
      [apiKeyHash, apiKeyPrefix, userId]
    );

    // Audit log
    await logFromRequest(req, ACTIONS.SETTINGS_CHANGED, 'user', userId, {
      action: 'api_key_regenerated',
      target_user: userCheck.rows[0].email
    });

    res.json({
      success: true,
      message: 'API key yenilendi',
      apiKey: apiKey,
      apiKeyPrefix: apiKeyPrefix,
      warning: 'Bu key sadece bir kez gösterilir. Şimdi kopyalayın!'
    });

  } catch (error) {
    console.error('Regenerate API key error:', error.message);
    res.status(500).json({ error: 'API key yenilenemedi' });
  }
});

// ═══════════════════════════════════════════════════════════════════════════
// PHONE NUMBERS CRUD — Kullanıcı başına çoklu telefon numarası yönetimi
// ═══════════════════════════════════════════════════════════════════════════

// Kullanıcının tüm numaralarını listele
router.get('/users/:id/phone-numbers', verifyToken, isAdmin, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, name, phone, webhook, connection_type, api_key_prefix, is_active, created_at
       FROM phone_numbers WHERE user_id = $1 ORDER BY created_at`,
      [req.params.id]
    );
    res.json({ success: true, data: result.rows });
  } catch (error) {
    console.error('Get phone numbers error:', error.message);
    res.status(500).json({ error: 'Numaralar getirilemedi' });
  }
});

// Yeni numara ekle
router.post('/users/:id/phone-numbers', verifyToken, isAdmin, [
  body('name').trim().notEmpty().withMessage('Hat adı gerekli').isLength({ max: 100 }),
  body('phone').optional().isString().isLength({ max: 20 }),
  body('webhook').optional({ values: 'falsy' }).isURL().withMessage('Geçerli bir URL girin'),
  body('connection_type').optional().isIn(['whatsapp_business', 'evolution_qr']),
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const userId = req.params.id;
    const { name, phone, webhook, connection_type } = req.body;
    const connType = connection_type || 'whatsapp_business';

    // Kullanıcının var olup olmadığını kontrol et
    const userCheck = await pool.query('SELECT id, role FROM users WHERE id = $1', [userId]);
    if (userCheck.rows.length === 0) {
      return res.status(404).json({ error: 'Kullanıcı bulunamadı' });
    }
    if (userCheck.rows[0].role === 'admin') {
      return res.status(400).json({ error: 'Admin kullanıcıya numara eklenemez' });
    }

    // API key üret
    const { apiKey, apiKeyHash, apiKeyPrefix } = generateApiKey();

    if (connType === 'evolution_qr') {
      // Evolution QR: webhook URL gerekmez, instance oluştur
      const pInsert = await pool.query(
        `INSERT INTO phone_numbers (user_id, name, phone, connection_type, api_key_hash, api_key_prefix)
         VALUES ($1, $2, $3, 'evolution_qr', $4, $5) RETURNING id, name, phone, connection_type, api_key_prefix, is_active, created_at`,
        [userId, name, phone || null, apiKeyHash, apiKeyPrefix]
      );
      const newPhone     = pInsert.rows[0];
      const instanceName = `user${userId}_hat${newPhone.id}`;

      try {
        const { apikey: instanceKey } = await evolutionService.setupInstance(instanceName);
        await pool.query(
          `UPDATE phone_numbers SET evolution_instance_name = $1, evolution_instance_key = $2 WHERE id = $3`,
          [instanceName, instanceKey, newPhone.id]
        );
        newPhone.evolution_instance_name = instanceName;
      } catch (evoErr) {
        console.error('[Admin] Evolution instance oluşturma hatası:', evoErr.message);
        await pool.query('DELETE FROM phone_numbers WHERE id = $1', [newPhone.id]);
        return res.status(502).json({
          error: 'Evolution API hattı oluşturulamadı: ' + evoErr.message,
          evolution_status: evoErr.evolutionStatus || null,
          evolution_data:   evoErr.evolutionData || null,
        });
      }

      res.status(201).json({
        success: true,
        message: 'Evolution QR hattı eklendi',
        phoneNumber: newPhone,
        apiKey,
        apiKeyPrefix,
        warning: 'Bu API key\'i güvenli bir şekilde saklayın. Bir daha gösterilmeyecektir.'
      });

      await logFromRequest(req, ACTIONS.USER_UPDATED, 'phone_number', String(newPhone.id), {
        action: 'phone_number_added', user_id: userId, name, connection_type: 'evolution_qr'
      });
      return;
    }

    // WhatsApp Business: webhook URL zorunlu
    if (!webhook) {
      return res.status(400).json({ error: 'WhatsApp Business hattı için Webhook URL gerekli' });
    }
    const urlCheck = await validateWebhookUrlStrict(webhook);
    if (!urlCheck.safe) {
      return res.status(400).json({ error: 'Webhook URL güvenli değil: ' + urlCheck.reason });
    }

    const result = await pool.query(
      `INSERT INTO phone_numbers (user_id, name, phone, webhook, connection_type, api_key_hash, api_key_prefix)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, name, phone, webhook, connection_type, api_key_prefix, is_active, created_at`,
      [userId, name, phone || null, webhook, connType, apiKeyHash, apiKeyPrefix]
    );

    res.status(201).json({
      success: true,
      message: 'Numara eklendi',
      phoneNumber: result.rows[0],
      apiKey,
      apiKeyPrefix,
      warning: 'Bu API key\'i güvenli bir şekilde saklayın. Bir daha gösterilmeyecektir.'
    });

    await logFromRequest(req, ACTIONS.USER_UPDATED, 'phone_number', String(result.rows[0].id), {
      action: 'phone_number_added', user_id: userId, name
    });

  } catch (error) {
    console.error('Add phone number error:', error.message);
    res.status(500).json({ error: 'Numara eklenemedi' });
  }
});

// Numara güncelle
router.put('/phone-numbers/:phoneId', verifyToken, isAdmin, [
  body('name').optional().trim().notEmpty().isLength({ max: 100 }),
  body('phone').optional({ values: 'falsy' }).isString().isLength({ max: 20 }),
  body('webhook').optional({ values: 'falsy' }).isURL().withMessage('Geçerli bir URL girin'),
  body('connection_type').optional().isIn(['whatsapp_business', 'evolution_qr']),
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { phoneId } = req.params;
    const { name, phone, webhook, connection_type } = req.body;

    // Numara var mı kontrol et
    const phoneCheck = await pool.query('SELECT id, user_id FROM phone_numbers WHERE id = $1', [phoneId]);
    if (phoneCheck.rows.length === 0) {
      return res.status(404).json({ error: 'Numara bulunamadı' });
    }

    // Webhook URL değişiyorsa SSRF kontrolü
    if (webhook) {
      const urlCheck = await validateWebhookUrlStrict(webhook);
      if (!urlCheck.safe) {
        return res.status(400).json({ error: 'Webhook URL güvenli değil: ' + urlCheck.reason });
      }
    }

    const updateFields = [];
    const values = [];
    let paramCount = 1;

    if (name !== undefined) { updateFields.push(`name = $${paramCount}`); values.push(name); paramCount++; }
    if (phone !== undefined) { updateFields.push(`phone = $${paramCount}`); values.push(phone || null); paramCount++; }
    if (webhook !== undefined) { updateFields.push(`webhook = $${paramCount}`); values.push(webhook); paramCount++; }
    if (connection_type !== undefined) { updateFields.push(`connection_type = $${paramCount}`); values.push(connection_type); paramCount++; }

    if (updateFields.length === 0) {
      return res.status(400).json({ error: 'Güncellenecek alan bulunamadı' });
    }

    updateFields.push('updated_at = CURRENT_TIMESTAMP');
    values.push(phoneId);

    const result = await pool.query(
      `UPDATE phone_numbers SET ${updateFields.join(', ')} WHERE id = $${paramCount}
       RETURNING id, name, phone, webhook, connection_type, api_key_prefix, is_active, created_at`,
      values
    );

    res.json({ success: true, message: 'Numara güncellendi', phoneNumber: result.rows[0] });

  } catch (error) {
    console.error('Update phone number error:', error.message);
    res.status(500).json({ error: 'Numara güncellenemedi' });
  }
});

// Numara sil (hard delete + cascade)
router.delete('/phone-numbers/:phoneId', verifyToken, isAdmin, async (req, res) => {
  try {
    const { phoneId } = req.params;

    // Numara var mı kontrol et
    const phoneCheck = await pool.query(
      'SELECT id, user_id, connection_type, evolution_instance_name FROM phone_numbers WHERE id = $1',
      [phoneId]
    );
    if (phoneCheck.rows.length === 0) {
      return res.status(404).json({ error: 'Numara bulunamadı' });
    }

    const userId = phoneCheck.rows[0].user_id;

    // Evolution instance'ı sil
    if (phoneCheck.rows[0].connection_type === 'evolution_qr' && phoneCheck.rows[0].evolution_instance_name) {
      try {
        await evolutionService.deleteInstance(phoneCheck.rows[0].evolution_instance_name);
      } catch (evoErr) {
        console.error('[Admin] Evolution instance silme hatası:', evoErr.message);
      }
    }

    // Kullanıcıya ait tablolar var mı kontrol et (admin kullanıcılarda yoktur)
    const tableCheck = await pool.query(
      `SELECT to_regclass('"${userId}_people"') as tbl`
    );

    let deletedPeople = 0;
    let deletedMessages = 0;
    let deletedFiles = 0;

    if (tableCheck.rows[0].tbl) {
      // Bu hatta ait kişileri bul
      const peopleResult = await pool.query(
        `SELECT id FROM "${userId}_people" WHERE phone_number_id = $1`,
        [phoneId]
      );
      const personIds = peopleResult.rows.map(r => r.id);
      deletedPeople = personIds.length;

      if (personIds.length > 0) {
        // R2 dosyalarını bul ve sil
        const filesResult = await pool.query(
          `SELECT f.file_id, f.storage_path
           FROM "${userId}_files" f
           JOIN "${userId}_chat" c ON c.file_id = f.file_id
           WHERE c.person_id = ANY($1)`,
          [personIds]
        );
        for (const file of filesResult.rows) {
          try {
            await deleteObject(file.storage_path.replace(/\\/g, '/'));
            deletedFiles++;
          } catch (e) {
            console.warn('Dosya silinemedi (devam ediliyor):', file.storage_path, e.message);
          }
        }

        // Files tablosundan sil
        await pool.query(
          `DELETE FROM "${userId}_files"
           WHERE file_id IN (
             SELECT f.file_id FROM "${userId}_files" f
             JOIN "${userId}_chat" c ON c.file_id = f.file_id
             WHERE c.person_id = ANY($1)
           )`,
          [personIds]
        );

        // Mesajları sil
        const deletedMsgResult = await pool.query(
          `DELETE FROM "${userId}_chat" WHERE person_id = ANY($1)`,
          [personIds]
        );
        deletedMessages = deletedMsgResult.rowCount;

        // Kişileri sil
        await pool.query(
          `DELETE FROM "${userId}_people" WHERE phone_number_id = $1`,
          [phoneId]
        );
      }
    }

    // Hard delete
    await pool.query('DELETE FROM phone_numbers WHERE id = $1', [phoneId]);

    res.json({
      success: true,
      message: 'Hat ve ilgili tüm veriler silindi',
      deleted_people: deletedPeople,
      deleted_messages: deletedMessages,
      deleted_files: deletedFiles
    });

    await logFromRequest(req, ACTIONS.USER_UPDATED, 'phone_number', String(phoneId), {
      action: 'phone_number_deleted', user_id: userId,
      deleted_people: deletedPeople, deleted_messages: deletedMessages
    });

  } catch (error) {
    console.error('Delete phone number error:', error.message);
    res.status(500).json({ error: 'Numara silinemedi' });
  }
});

// API key yenile
router.post('/phone-numbers/:phoneId/regenerate-api-key', verifyToken, isAdmin, async (req, res) => {
  try {
    const { phoneId } = req.params;

    // Numara var mı kontrol et
    const phoneCheck = await pool.query(
      'SELECT id, user_id FROM phone_numbers WHERE id = $1 AND is_active = TRUE',
      [phoneId]
    );
    if (phoneCheck.rows.length === 0) {
      return res.status(404).json({ error: 'Aktif numara bulunamadı' });
    }

    // Yeni API key üret
    const { apiKey, apiKeyHash, apiKeyPrefix } = generateApiKey();

    await pool.query(
      'UPDATE phone_numbers SET api_key_hash = $1, api_key_prefix = $2, updated_at = CURRENT_TIMESTAMP WHERE id = $3',
      [apiKeyHash, apiKeyPrefix, phoneId]
    );

    res.json({
      success: true,
      message: 'API key yenilendi',
      apiKey: apiKey,
      apiKeyPrefix: apiKeyPrefix,
      warning: 'Bu API key\'i güvenli bir şekilde saklayın. Bir daha gösterilmeyecektir.'
    });

    await logFromRequest(req, ACTIONS.USER_UPDATED, 'phone_number', String(phoneId), {
      action: 'api_key_regenerated', user_id: phoneCheck.rows[0].user_id
    });

  } catch (error) {
    console.error('Regenerate phone API key error:', error.message);
    res.status(500).json({ error: 'API key yenilenemedi' });
  }
});

// ── Sistem Ayarları (key-value) ──────────────────────────────────────────

router.get('/system-settings', verifyToken, isAdmin, async (req, res) => {
  try {
    const rows = await systemSettings.getAll();
    res.json(rows);
  } catch (err) {
    console.error('system-settings get error:', err.message);
    res.status(500).json({ error: 'Ayarlar alınamadı' });
  }
});

router.patch('/system-settings/:key', verifyToken, isAdmin, async (req, res) => {
  const { key } = req.params;
  if (!ALLOWED_SETTING_KEYS.has(key)) {
    return res.status(400).json({ error: 'Bilinmeyen ayar anahtarı' });
  }
  if (!Object.prototype.hasOwnProperty.call(req.body || {}, 'value')) {
    return res.status(400).json({ error: '`value` alanı zorunlu' });
  }
  try {
    await systemSettings.set(key, req.body.value, req.user.id);
    await logFromRequest(req, ACTIONS.SETTINGS_CHANGED, 'system_setting', key, { value: req.body.value });
    res.json({ success: true, key, value: req.body.value });
  } catch (err) {
    console.error('system-settings patch error:', err.message);
    res.status(500).json({ error: 'Ayar güncellenemedi' });
  }
});

module.exports = router;
