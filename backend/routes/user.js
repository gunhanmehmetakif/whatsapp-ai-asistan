const express = require('express');
const router = express.Router();
const bcrypt = require('bcrypt');
const { body, validationResult } = require('express-validator');
const pool = require('../config/database');
const { verifyToken } = require('../middleware/auth');
const { validatePassword } = require('../utils/generators');
const { logFromRequest, ACTIONS } = require('../utils/auditLogger');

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

module.exports = router;
