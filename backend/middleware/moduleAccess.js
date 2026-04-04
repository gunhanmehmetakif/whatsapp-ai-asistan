const pool = require('../config/database');

/**
 * Kullanıcının belirtilen modüle erişimi olup olmadığını kontrol eden middleware.
 * Admin kullanıcılar tüm modüllere erişebilir.
 *
 * Kullanım: router.get('/queue', verifyToken, requireModule('queue'), handler)
 */
function requireModule(moduleId) {
  return async (req, res, next) => {
    // Admin her modüle erişebilir
    if (req.user.role === 'admin') return next();

    try {
      const result = await pool.query(
        'SELECT 1 FROM user_modules WHERE user_id = $1 AND module_id = $2',
        [req.user.id, moduleId]
      );

      if (result.rows.length === 0) {
        return res.status(403).json({ error: 'Bu modüle erişim yetkiniz yok' });
      }

      next();
    } catch (error) {
      console.error('Module access check error:', error.message);
      res.status(500).json({ error: 'Modül erişim kontrolü sırasında hata oluştu' });
    }
  };
}

module.exports = { requireModule };
