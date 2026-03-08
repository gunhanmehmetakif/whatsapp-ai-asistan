const jwt = require('jsonwebtoken');
const pool = require('../config/database');

// Token doğrulama middleware (header veya query string'den)
const verifyToken = async (req, res, next) => {
  // Önce header'dan token al
  let token = req.headers['authorization']?.replace('Bearer ', '');
  
  // Header'da yoksa query string'den al (img, video, audio etiketleri için)
  if (!token && req.query.token) {
    token = req.query.token;
  }

  if (!token) {
    return res.status(401).json({ error: 'Token bulunamadı' });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    // Kullanıcının DB'de gerçekten var olup olmadığını doğrula
    // (stale/sahte token'ları yakalar — 87, 92 gibi olmayan ID'ler)
    const result = await pool.query(
      'SELECT id FROM users WHERE id = $1 AND is_active = TRUE',
      [decoded.id]
    );
    if (result.rows.length === 0) {
      return res.status(401).json({ error: 'Kullanıcı bulunamadı' });
    }

    req.user = decoded;
    next();
  } catch (error) {
    return res.status(401).json({ error: 'Geçersiz token' });
  }
};

// Admin kontrolü
const isAdmin = (req, res, next) => {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Yetkiniz yok' });
  }
  next();
};

// User kontrolü
const isUser = (req, res, next) => {
  if (req.user.role !== 'user' && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Yetkiniz yok' });
  }
  next();
};

module.exports = { verifyToken, isAdmin, isUser };
