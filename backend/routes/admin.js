const express = require('express');
const router = express.Router();
const bcrypt = require('bcrypt');
const { body, validationResult } = require('express-validator');
const pool = require('../config/database');
const { verifyToken, isAdmin } = require('../middleware/auth');
const { generateUserNumber, generateTemporaryPassword } = require('../utils/generators');
const { sendNewUserEmail, sendPasswordResetEmail } = require('../services/emailService');
const { generateEncryptedDEK } = require('../utils/encryption');
const { logFromRequest, ACTIONS } = require('../utils/auditLogger');
const { deleteObject } = require('../services/storageService');

// Tüm kullanıcıları listele (sadece admin)
router.get('/users', verifyToken, isAdmin, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, user_number, full_name, email, tel, webhook, role, is_active, 
              is_first_login, connection_type, created_at, last_login 
       FROM users 
       ORDER BY created_at DESC`
    );

    res.json(result.rows);
  } catch (error) {
    console.error('Get users error:', error.message);
    res.status(500).json({ error: 'Kullanıcılar getirilemedi' });
  }
});

// Yeni kullanıcı oluştur (sadece admin)
router.post('/users', verifyToken, isAdmin, [
  body('fullName').trim().notEmpty().withMessage('Ad Soyad gerekli'),
  body('email').isEmail().withMessage('Geçerli bir email adresi girin'),  body('webhook').notEmpty().withMessage('Webhook URL gerekli').isURL().withMessage('Geçerli bir URL girin'),  body('role').isIn(['admin', 'user']).withMessage('Geçersiz rol')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { fullName, email, tel, webhook, role, connection_type } = req.body;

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

    const result = await pool.query(
      `INSERT INTO users (user_number, full_name, email, tel, webhook, password, role, is_first_login, connection_type, encryption_key) 
       VALUES ($1, $2, $3, $4, $5, $6, $7, true, $8, $9) 
       RETURNING id, user_number, full_name, email, tel, webhook, role, connection_type, created_at`,
      [userNumber, fullName, email, tel || null, webhook, hashedPassword, role, connType, encryptionKey]
    );

    // Mail gönder (hata olsa bile kullanıcı oluşturulmuş olur)
    try {
      await sendNewUserEmail(email, fullName, userNumber, tempPassword);
      console.log('Yeni kullanıcı maili gönderildi (userId:', result.rows[0].id, ')');
    } catch (emailError) {
      console.error('Email gönderme hatası:', emailError.message);
      // Mail gönderilemese bile devam et
    }

    res.status(201).json({
      message: 'Kullanıcı başarıyla oluşturuldu',
      user: result.rows[0],
      credentials: {
        userNumber: userNumber,
        temporaryPassword: tempPassword
      },
      warning: 'Bu şifreyi güvenli bir şekilde kullanıcıya iletin. Bu şifre bir daha gösterilmeyecektir.'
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
  body('webhook').optional().isURL().withMessage('Geçerli bir URL girin'),
  body('role').optional().isIn(['admin', 'user']).withMessage('Geçersiz rol'),
  body('is_active').optional().isBoolean().withMessage('is_active boolean olmalı')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { id } = req.params;
    const { full_name, email, tel, webhook, role, is_active, connection_type } = req.body;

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
    if (webhook !== undefined) {
      updateFields.push(`webhook = $${paramCount}`);
      values.push(webhook);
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
    if (connection_type !== undefined) {
      updateFields.push(`connection_type = $${paramCount}`);
      values.push(connection_type);
      paramCount++;
    }

    if (updateFields.length === 0) {
      return res.status(400).json({ error: 'Güncellenecek alan bulunamadı' });
    }

    updateFields.push('updated_at = CURRENT_TIMESTAMP');
    values.push(id);

    const result = await pool.query(
      `UPDATE users SET ${updateFields.join(', ')} WHERE id = $${paramCount} 
       RETURNING id, user_number, full_name, email, tel, webhook, role, is_active, connection_type`,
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

module.exports = router;
