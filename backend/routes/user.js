const express = require('express');
const router = express.Router();
const bcrypt = require('bcrypt');
const { body, query, validationResult } = require('express-validator');
const pool = require('../config/database');
const { verifyToken } = require('../middleware/auth');
const { validatePassword } = require('../utils/generators');
const { logFromRequest, ACTIONS } = require('../utils/auditLogger');
const { getUserDEK, decryptText, decryptJSON } = require('../utils/encryption');

// Tüm route'lar için authentication gerekli
router.use(verifyToken);

// Kullanıcı profilini getir
router.get('/profile', async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT id, user_number, full_name, email, tel, role, created_at, last_login FROM users WHERE id = $1',
      [req.user.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Kullanıcı bulunamadı' });
    }

    res.json(result.rows[0]);
  } catch (error) {
    console.error('Profil getirme hatası:', error.message);
    res.status(500).json({ error: 'Profil bilgileri alınamadı' });
  }
});

// Kullanıcı profilini güncelle (Ad Soyad, Email, Tel)
router.put('/profile', [
  body('fullName')
    .trim()
    .notEmpty()
    .withMessage('Ad Soyad boş olamaz')
    .isLength({ min: 3, max: 100 })
    .withMessage('Ad Soyad 3-100 karakter arasında olmalıdır'),
  body('email')
    .trim()
    .isEmail()
    .withMessage('Geçerli bir email adresi girin')
    .normalizeEmail(),
  body('tel')
    .optional({ checkFalsy: true })
    .trim()
    .isLength({ min: 10, max: 20 })
    .withMessage('Telefon numarası 10-20 karakter arasında olmalıdır'),
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ error: errors.array()[0].msg });
  }

  const { fullName, email, tel } = req.body;

  try {
    // Email başka kullanıcıda var mı kontrol et
    const emailCheck = await pool.query(
      'SELECT id FROM users WHERE email = $1 AND id != $2',
      [email, req.user.id]
    );

    if (emailCheck.rows.length > 0) {
      return res.status(400).json({ error: 'Bu email adresi zaten kullanılıyor' });
    }

    // Profili güncelle
    const result = await pool.query(
      'UPDATE users SET full_name = $1, email = $2, tel = $3, updated_at = NOW() WHERE id = $4 RETURNING id, user_number, full_name, email, tel, role',
      [fullName, email, tel || null, req.user.id]
    );

    res.json({
      message: 'Profil başarıyla güncellendi',
      user: result.rows[0]
    });

    // Audit log: profil güncellendi
    await logFromRequest(req, ACTIONS.PROFILE_UPDATED, 'user', req.user.id, { updated_fields: ['fullName', 'email', 'tel'].filter(k => req.body[k] !== undefined) });

  } catch (error) {
    console.error('Profil güncelleme hatası:', error.message);
    res.status(500).json({ error: 'Profil güncellenemedi' });
  }
});

// Şifre değiştir (kullanıcının kendi şifresini değiştirmesi için)
router.put('/change-password', [
  body('currentPassword')
    .notEmpty()
    .withMessage('Mevcut şifrenizi girin'),
  body('newPassword')
    .notEmpty()
    .withMessage('Yeni şifrenizi girin'),
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ error: errors.array()[0].msg });
  }

  const { currentPassword, newPassword } = req.body;

  try {
    // Mevcut kullanıcıyı getir
    const userResult = await pool.query(
      'SELECT * FROM users WHERE id = $1',
      [req.user.id]
    );

    if (userResult.rows.length === 0) {
      return res.status(404).json({ error: 'Kullanıcı bulunamadı' });
    }

    const user = userResult.rows[0];

    // Mevcut şifreyi kontrol et
    const validPassword = await bcrypt.compare(currentPassword, user.password);
    if (!validPassword) {
      return res.status(401).json({ error: 'Mevcut şifre hatalı' });
    }

    // Yeni şifre eski şifre ile aynı mı?
    const samePassword = await bcrypt.compare(newPassword, user.password);
    if (samePassword) {
      return res.status(400).json({ error: 'Yeni şifre mevcut şifre ile aynı olamaz' });
    }

    // Yeni şifre güçlü mü?
    const validation = validatePassword(newPassword);
    if (!validation.valid) {
      return res.status(400).json({ error: validation.error });
    }

    // Yeni şifreyi hashle ve güncelle
    const hashedPassword = await bcrypt.hash(newPassword, 10);
    await pool.query(
      'UPDATE users SET password = $1, password_changed_at = NOW(), is_first_login = false WHERE id = $2',
      [hashedPassword, req.user.id]
    );

    res.json({ message: 'Şifre başarıyla değiştirildi' });

    // Audit log: şifre değiştirildi
    await logFromRequest(req, ACTIONS.PASSWORD_CHANGED, 'user', req.user.id);

  } catch (error) {
    console.error('Şifre değiştirme hatası:', error.message);
    res.status(500).json({ error: 'Şifre değiştirilemedi' });
  }
});

// ─── Veri Dışa Aktarma (KVKK Md. 11 — İlgili Kişi Hakları) ─────────────

// Kullanıcının kendi verilerini export et (ZIP veya JSON)
router.get('/data-export', async (req, res) => {
  try {
    const userId = req.user.id;
    const format = req.query.format || 'zip'; // zip (default) veya json

    // DEK al
    let dek = null;
    try { dek = await getUserDEK(pool, userId); } catch (e) { /* DEK yoksa şifresiz devam */ }

    // 1. Profil bilgileri
    const profileResult = await pool.query(
      'SELECT id, user_number, full_name, email, tel, role, created_at, last_login FROM users WHERE id = $1',
      [userId]
    );
    const profile = profileResult.rows[0] || {};

    // 2. Kişiler
    const peopleResult = await pool.query(
      `SELECT id, session_id, name, bilgi, rol, is_favorite, is_archived, is_muted, is_pinned, is_blocked, created_at 
       FROM "${userId}_people" ORDER BY created_at DESC`
    );
    const people = peopleResult.rows.map(p => ({
      ...p,
      name: dek ? decryptText(p.name, dek) : p.name,
      bilgi: dek ? decryptText(p.bilgi, dek) : p.bilgi,
    }));

    // 3. Mesajlar (son 10.000 — büyük export'lar için sınır)
    const chatResult = await pool.query(
      `SELECT c.id, c.person_id, c.direction, c.mesaj_turu, c.mesaj, c.mesaj_durumu, c.sender_ip, c.zaman
       FROM "${userId}_chat" c
       ORDER BY c.zaman DESC LIMIT 10000`
    );
    const messages = chatResult.rows.map(m => ({
      ...m,
      mesaj: dek ? decryptText(m.mesaj, dek) : m.mesaj,
    }));

    // 4. Dosya listesi (meta bilgi — dosya içeriği değil)
    const filesResult = await pool.query(
      `SELECT id, file_id, message_id, original_name, file_size, file_type, uploaded_at
       FROM "${userId}_files" ORDER BY uploaded_at DESC`
    );
    const files = filesResult.rows.map(f => ({
      ...f,
      original_name: dek ? decryptText(f.original_name, dek) : f.original_name,
    }));

    // 5. Tercihler
    const prefsResult = await pool.query(
      'SELECT theme, font_size, language, sound_enabled, notifications_enabled FROM user_preferences WHERE user_id = $1',
      [userId]
    );

    // Audit log
    await logFromRequest(req, ACTIONS.DATA_EXPORTED, 'user', userId, {
      type: 'full_export',
      format,
      contacts_count: people.length,
      messages_count: messages.length,
      files_count: files.length,
    });

    // ── JSON format ──
    if (format === 'json') {
      const exportData = {
        export_date: new Date().toISOString(),
        export_type: 'full',
        profile,
        preferences: prefsResult.rows[0] || {},
        contacts: people,
        contacts_count: people.length,
        messages,
        messages_count: messages.length,
        files,
        files_count: files.length,
      };
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Content-Disposition', `attachment; filename="ai-asistan-verilerim-${Date.now()}.json"`);
      return res.json(exportData);
    }

    // ── ZIP format (CSV dosyaları) ──
    const archiver = require('archiver');
    const BOM = '\uFEFF';
    const escCsv = (v) => {
      if (v == null) return '';
      const s = String(v);
      return s.includes(',') || s.includes('"') || s.includes('\n') ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    const formatDate = (d) => d ? new Date(d).toLocaleString('tr-TR') : '';

    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="ai-asistan-verilerim-${Date.now()}.zip"`);

    const archive = archiver('zip', { zlib: { level: 6 } });
    archive.on('error', (err) => { throw err; });
    archive.pipe(res);

    // profil.csv
    let profilCsv = BOM + 'Kullanıcı No,Ad Soyad,E-posta,Telefon,Rol,Kayıt Tarihi,Son Giriş\n';
    profilCsv += [profile.user_number, escCsv(profile.full_name), escCsv(profile.email), escCsv(profile.tel), profile.role, formatDate(profile.created_at), formatDate(profile.last_login)].join(',') + '\n';
    archive.append(profilCsv, { name: 'profil.csv' });

    // tercihler.csv
    const prefs = prefsResult.rows[0] || {};
    let tercihCsv = BOM + 'Tema,Yazı Boyutu,Dil,Ses Bildirimi,Bildirimler\n';
    tercihCsv += [prefs.theme || '', prefs.font_size || '', prefs.language || '', prefs.sound_enabled ? 'Evet' : 'Hayır', prefs.notifications_enabled ? 'Evet' : 'Hayır'].join(',') + '\n';
    archive.append(tercihCsv, { name: 'tercihler.csv' });

    // kisiler.csv
    let kisilerCsv = BOM + 'ID,Numara,Ad,Bilgi,Rol,Favori,Arşiv,Sessiz,Sabit,Engelli,Oluşturma\n';
    for (const p of people) {
      kisilerCsv += [p.id, escCsv(p.session_id), escCsv(p.name), escCsv(p.bilgi), escCsv(p.rol), p.is_favorite ? 'Evet' : 'Hayır', p.is_archived ? 'Evet' : 'Hayır', p.is_muted ? 'Evet' : 'Hayır', p.is_pinned ? 'Evet' : 'Hayır', p.is_blocked ? 'Evet' : 'Hayır', formatDate(p.created_at)].join(',') + '\n';
    }
    archive.append(kisilerCsv, { name: 'kisiler.csv' });

    // mesajlar.csv
    let mesajlarCsv = BOM + 'ID,Kişi ID,Yön,Tür,Mesaj,Durum,Tarih\n';
    for (const m of messages) {
      mesajlarCsv += [m.id, m.person_id, m.direction === 'in' ? 'Gelen' : 'Giden', m.mesaj_turu, escCsv(m.mesaj), m.mesaj_durumu || '', formatDate(m.zaman)].join(',') + '\n';
    }
    archive.append(mesajlarCsv, { name: 'mesajlar.csv' });

    // dosyalar.csv
    let dosyalarCsv = BOM + 'ID,Dosya ID,Mesaj ID,Dosya Adı,Boyut (byte),Tür,Yükleme Tarihi\n';
    for (const f of files) {
      dosyalarCsv += [f.id, escCsv(f.file_id), f.message_id || '', escCsv(f.original_name), f.file_size, escCsv(f.file_type), formatDate(f.uploaded_at)].join(',') + '\n';
    }
    archive.append(dosyalarCsv, { name: 'dosyalar.csv' });

    // export_bilgi.txt
    const bilgi = `WhatsApp AI Asistan Veri Dışa Aktarma Raporu
================================
Tarih: ${new Date().toLocaleString('tr-TR')}
Kullanıcı: ${profile.full_name || ''} (${profile.user_number || ''})

İçerik Özeti:
- Kişi sayısı: ${people.length}
- Mesaj sayısı: ${messages.length}${messages.length >= 10000 ? ' (son 10.000)' : ''}
- Dosya sayısı: ${files.length}

Not: Bu dosya KVKK Madde 11 kapsamında ilgili kişi hakkı olarak oluşturulmuştur.
Dosya içerikleri (medya) dahil değildir, yalnızca meta bilgiler yer almaktadır.
`;
    archive.append(bilgi, { name: 'export_bilgi.txt' });

    await archive.finalize();

  } catch (error) {
    console.error('Veri export hatası:', error.message);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Veriler dışa aktarılamadı' });
    }
  }
});

// ─── İşlem Geçmişi (Audit Log — Kullanıcının kendi logları) ────────────

router.get('/audit-logs', [
  query('start').optional().isISO8601().withMessage('Geçersiz başlangıç tarihi'),
  query('end').optional().isISO8601().withMessage('Geçersiz bitiş tarihi'),
  query('action').optional().trim(),
  query('page').optional().isInt({ min: 1 }).withMessage('Sayfa numarası geçersiz'),
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ error: errors.array()[0].msg });
  }

  try {
    const userId = req.user.id;
    const page = parseInt(req.query.page) || 1;
    const limit = 20;
    const offset = (page - 1) * limit;

    // Filtre koşulları
    const conditions = ['user_id = $1'];
    const params = [userId];
    let paramIndex = 2;

    if (req.query.start) {
      conditions.push(`created_at >= $${paramIndex}`);
      params.push(req.query.start);
      paramIndex++;
    }
    if (req.query.end) {
      conditions.push(`created_at <= $${paramIndex}`);
      params.push(req.query.end);
      paramIndex++;
    }
    if (req.query.action) {
      conditions.push(`action = $${paramIndex}`);
      params.push(req.query.action);
      paramIndex++;
    }

    const whereClause = conditions.join(' AND ');

    // Toplam sayıyı al
    const countResult = await pool.query(
      `SELECT COUNT(*) FROM audit_logs WHERE ${whereClause}`,
      params
    );
    const total = parseInt(countResult.rows[0].count);

    // Sayfalı sonuç
    const logsResult = await pool.query(
      `SELECT id, action, resource_type, resource_id, details, ip_address, 
              LEFT(user_agent, 100) as user_agent, created_at
       FROM audit_logs 
       WHERE ${whereClause}
       ORDER BY created_at DESC
       LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`,
      [...params, limit, offset]
    );

    res.json({
      logs: logsResult.rows,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      }
    });

  } catch (error) {
    console.error('Audit log getirme hatası:', error.message);
    res.status(500).json({ error: 'İşlem geçmişi alınamadı' });
  }
});

// Kullanıcının kendi loglarını CSV olarak export et
router.get('/audit-logs/export', [
  query('start').optional().isISO8601().withMessage('Geçersiz başlangıç tarihi'),
  query('end').optional().isISO8601().withMessage('Geçersiz bitiş tarihi'),
], async (req, res) => {
  try {
    const userId = req.user.id;

    const conditions = ['user_id = $1'];
    const params = [userId];
    let paramIndex = 2;

    if (req.query.start) {
      conditions.push(`created_at >= $${paramIndex}`);
      params.push(req.query.start);
      paramIndex++;
    }
    if (req.query.end) {
      conditions.push(`created_at <= $${paramIndex}`);
      params.push(req.query.end);
      paramIndex++;
    }

    const whereClause = conditions.join(' AND ');

    const logsResult = await pool.query(
      `SELECT action, resource_type, resource_id, ip_address, 
              LEFT(user_agent, 100) as user_agent, created_at
       FROM audit_logs 
       WHERE ${whereClause}
       ORDER BY created_at DESC
       LIMIT 50000`,
      params
    );

    // CSV oluştur
    const csvHeader = 'Tarih,İşlem,Kaynak Türü,Kaynak ID,IP Adresi,Tarayıcı\n';
    const csvRows = logsResult.rows.map(row => {
      const date = new Date(row.created_at).toLocaleString('tr-TR');
      return `"${date}","${row.action}","${row.resource_type || ''}","${row.resource_id || ''}","${row.ip_address || ''}","${(row.user_agent || '').replace(/"/g, '""')}"`;
    }).join('\n');

    // Audit log: export yapıldı
    await logFromRequest(req, ACTIONS.AUDIT_LOG_EXPORTED, 'audit_log', userId, {
      row_count: logsResult.rows.length,
      filters: { start: req.query.start, end: req.query.end },
    });

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="islem-gecmisi-${userId}-${Date.now()}.csv"`);
    // UTF-8 BOM for Excel compatibility
    res.send('\uFEFF' + csvHeader + csvRows);

  } catch (error) {
    console.error('Audit log export hatası:', error.message);
    res.status(500).json({ error: 'İşlem geçmişi dışa aktarılamadı' });
  }
});

module.exports = router;
