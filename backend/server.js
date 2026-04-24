const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const helmet = require('helmet');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const rateLimit = require('express-rate-limit');
const jwt = require('jsonwebtoken');
require('dotenv').config();

const app = express();

// Trust proxy - Nginx reverse proxy için gerekli (rate limiter'dan ÖNCE olmalı!)
app.set('trust proxy', true);

const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: process.env.FRONTEND_URL || 'http://localhost:5173',
    methods: ['GET', 'POST'],
    credentials: true
  }
});

const PORT = process.env.PORT || 3000;

// Rate limiting - Sadece auth endpoint'leri için
const authLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  max: 50,
  message: { error: 'Çok fazla giriş denemesi. Lütfen 5 dakika sonra tekrar deneyin.' },
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  skipFailedRequests: false,
  validate: { trustProxy: false }
});

// Rate limiting - Genel API (KVKK: brute-force ve veri sızdırma koruması)
const apiLimiter = rateLimit({
  windowMs: 1 * 60 * 1000, // 1 dakika
  max: 200,                 // IP başına dakikada 200 istek
  message: { error: 'Çok fazla istek. Lütfen bir dakika bekleyin.' },
  standardHeaders: true,
  legacyHeaders: false,
  validate: { trustProxy: false }
});

// Rate limiting - Webhook endpoint'leri (n8n / WhatsApp gelen mesajlar)
// Müşteri hizmetleri: yoğun saatte dakikada 500 mesaj yeterli
const webhookLimiter = rateLimit({
  windowMs: 1 * 60 * 1000, // 1 dakika
  max: 500,                 // IP başına dakikada 500 istek
  message: { error: 'Webhook rate limit aşıldı. Dakikada maksimum 500 istek.' },
  standardHeaders: true,
  legacyHeaders: false,
  validate: { trustProxy: false }
});

// Middleware
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  crossOriginEmbedderPolicy: false,
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      imgSrc: ["'self'", 'data:', 'blob:', '*'],
      mediaSrc: ["'self'", 'blob:', '*'],
      scriptSrc: ["'self'", "'unsafe-inline'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
    },
  },
}));

// KVKK: CORS - sadece kayıtlı origin'lere izin ver
const allowedOrigins = (process.env.FRONTEND_URL || 'http://localhost:5173')
  .split(',').map(o => o.trim());
app.use(cors({
  origin: (origin, callback) => {
    // !origin → server-to-server (n8n gibi) istekler için Origin header yok
    // origin === 'null' → n8n veya bazı tarayıcılar string "null" gönderir
    if (!origin || origin === 'null' || allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      callback(new Error(`CORS: İzin verilmeyen origin: ${origin}`));
    }
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
}));
app.use(express.json({ limit: '150mb' })); // Dosya yüklemeleri için artırıldı
app.use(express.urlencoded({ extended: true, limit: '150mb' }));
app.use(cookieParser()); // HttpOnly cookie okuma (refresh token)

// Uploads klasörünü static olarak sun
// ⚠️  KVKK: /uploads doğrudan statik serve KAPALI — tüm dosya erişimi
//          /api/messages/file/:file_id (token zorunlu) üzerinden yapılır.
// app.use('/uploads', express.static(...));  -- kaldırıldı

const path = require('path');
const axios = require('axios');
const pool = require('./config/database');

// ─── Alert Servisi ───────────────────────────────────────────────────────────
// Kritik hatalar n8n webhook'una bildirilir
const ALERT_WEBHOOK = process.env.ALERT_WEBHOOK_URL;
let lastAlertTime = 0;
const ALERT_COOLDOWN_MS = 60 * 1000; // Aynı hata için 1 dakikada bir alert

async function sendAlert(title, message, level = 'ERROR') {
  if (!ALERT_WEBHOOK) return;

  const now = Date.now();
  if (now - lastAlertTime < ALERT_COOLDOWN_MS) return; // flood koruma
  lastAlertTime = now;

  try {
    await axios.post(ALERT_WEBHOOK, {
      alert_level: level,
      title,
      message: String(message).substring(0, 500),
      server: 'sohbet.example.com',
      timestamp: new Date().toISOString()
    }, { timeout: 5000 });
  } catch {
    // Alert gönderimi başarısız olursa sonsuz döngü riski var, sessizce geç
  }
}

// Routes
const authRoutes = require('./routes/auth');
const adminRoutes = require('./routes/admin');
const userRoutes = require('./routes/user');
const messageRoutes = require('./routes/messages');
const preferencesRoutes = require('./routes/preferences');
const supportRoutes = require('./routes/support');
const pushRoutes = require('./routes/push');
const ordersRoutes = require('./routes/orders');
const ticketsRoutes = require('./routes/tickets');
const evolutionWebhookRoutes = require('./routes/evolutionWebhook');
const { verifyToken } = require('./middleware/auth');
const NotificationService = require('./services/NotificationService');

// ─── Bildirim Sayacı Yardımcı Fonksiyon ─────────────────────────────────────
// Kullanıcının tüm modüllerindeki okunmamış bildirim sayılarını döner.
// server.js'den ve route'lardan çağrılabilir.
async function getNotificationCounts(userId) {
  const counts = { chat: 0, queue: 0 };

  let unreadMessages = 0;
  let openTickets = 0;
  let archivedUnread = 0;

  try {
    // Chat: people.unread_count kolonunu kullan (Migration 13'ten itibaren hızlı SUM)
    // Fallback: kolon yoksa chat JOIN ile hesapla
    const chatResult = await pool.query(
      `SELECT
         COALESCE(SUM(CASE WHEN (is_archived = FALSE OR is_archived IS NULL) THEN unread_count ELSE 0 END), 0)::integer AS active,
         COALESCE(SUM(CASE WHEN is_archived = TRUE THEN unread_count ELSE 0 END), 0)::integer AS archived
       FROM "${userId}_people"`
    );
    unreadMessages = chatResult.rows[0]?.active || 0;
    archivedUnread  = chatResult.rows[0]?.archived || 0;
  } catch (err) {
    if (err.code !== '42P01') {
      // Kolon henüz yoksa (migrate çalıştırılmamış) eski JOIN sorgusuna dön
      try {
        const fb = await pool.query(
          `SELECT
             COALESCE(SUM(CASE WHEN (p.is_archived = FALSE OR p.is_archived IS NULL) THEN 1 ELSE 0 END), 0)::integer AS active,
             COALESCE(SUM(CASE WHEN p.is_archived = TRUE THEN 1 ELSE 0 END), 0)::integer AS archived
           FROM "${userId}_chat" c
           JOIN "${userId}_people" p ON p.id = c.person_id
           WHERE c.direction = 'in'
             AND (c.mesaj_durumu IS NULL OR c.mesaj_durumu != 'read')`
        );
        unreadMessages = fb.rows[0]?.active || 0;
        archivedUnread  = fb.rows[0]?.archived || 0;
      } catch { /* yoksay */ }
    }
  }

  try {
    // Tickets: kapanmamış talep sayısı
    const ticketResult = await pool.query(
      `SELECT COUNT(*)::integer AS total FROM "${userId}_tickets" WHERE status != 'kapali'`
    );
    openTickets = ticketResult.rows[0]?.total || 0;
  } catch (err) {
    // Tablo yoksa (migrate çalıştırılmamış) sessizce 0 döner
    if (err.code !== '42P01') console.error('[Notification] Ticket count error:', err.message);
  }

  // Chat badge = okunmamış mesaj + açık talep (toplam)
  counts.chat = unreadMessages + openTickets;
  counts.open_tickets = openTickets;  // Sidebar için ayrı alan
  counts.archived_unread = archivedUnread; // Sidebar arşiv rozeti

  // Queue: ileride queue tabloları eklendiğinde buraya eklenir
  // counts.queue = ...

  return counts;
}

// Global erişim için export et (route dosyalarından çağrılabilir)
app.set('getNotificationCounts', getNotificationCounts);
// io'yu route'lardan erişilebilir yap (tickets socket bildirimleri için)
app.set('io', io);

// Socket bağlantı takibi — NotificationService'den önce tanımlanmalı (TDZ)
const connectedUsers = new Map(); // userId -> socketId mapping

// NotificationService singleton — io + connectedUsers enjekte edilerek başlatılır
const notifService = NotificationService.init(io, connectedUsers);
app.set('notifService', notifService);

// Health check — DB + R2 durumunu kontrol eder
// Coolify / UptimeRobot bu endpoint'i ping'ler
app.get('/api/health', async (req, res) => {
  const checks = { db: false, r2: false };
  let dbMs = null;
  let r2Ms = null;

  // DB kontrol
  try {
    const t0 = Date.now();
    await pool.query('SELECT 1');
    dbMs = Date.now() - t0;
    checks.db = true;
  } catch (e) {
    console.error('[Health] DB hatası:', e.message);
  }

  // R2 kontrol (storageService başlamadıysa atla)
  try {
    const storage = require('./services/storageService');
    const t0 = Date.now();
    const testKey = '_health/ping.txt';
    await storage.upload(testKey, Buffer.from('ok'), 'text/plain');
    await storage.deleteObject(testKey);
    r2Ms = Date.now() - t0;
    checks.r2 = true;
  } catch (e) {
    console.error('[Health] R2 hatası:', e.message);
  }

  const allOk = checks.db && checks.r2;
  res.status(allOk ? 200 : 503).json({
    status: allOk ? 'OK' : 'DEGRADED',
    checks,
    latency: { db_ms: dbMs, r2_ms: r2Ms },
    uptime_s: Math.floor(process.uptime()),
    timestamp: new Date().toISOString()
  });
});

// Auth endpoint'leri için rate limiter
app.use('/api/auth', authLimiter, authRoutes);

// Webhook endpoint'lerine özel rate limit (genel apiLimiter'den ÖNCE — yoksa 200/dk'ya takılır)
app.use('/api/messages/incoming', webhookLimiter);
app.use('/api/messages/reaction', webhookLimiter);
app.use('/api/messages/webhook', webhookLimiter);
app.use('/api/orders/incoming', webhookLimiter);
app.use('/api/orders/webhook', webhookLimiter);
app.use('/api/tickets/incoming', webhookLimiter);
app.use('/api/webhook/evolution', webhookLimiter);

// KVKK: Tüm API route'larına genel rate limit (webhook'lardan SONRA — webhook kendi limiter'ını kullanır)
app.use('/api', apiLimiter);

// Diğer endpoint'ler
app.use('/api/admin', adminRoutes);
app.use('/api/user', userRoutes);
app.use('/api/messages', messageRoutes);
app.use('/api/preferences', preferencesRoutes);
app.use('/api/support', supportRoutes);
app.use('/api/push', pushRoutes);
app.use('/api/orders', ordersRoutes);
app.use('/api/tickets', ticketsRoutes);
app.use('/api/webhook/evolution', evolutionWebhookRoutes);

// ─── Bildirim Endpoint'leri ──────────────────────────────────────────────────

// GET /api/notifications/counts
app.get('/api/notifications/counts', verifyToken, async (req, res) => {
  try {
    const counts = await getNotificationCounts(req.user.id);
    res.json(counts);
  } catch (error) {
    console.error('[Notification] Counts endpoint error:', error.message);
    res.status(500).json({ error: 'Bildirim sayıları alınamadı' });
  }
});

// GET /api/notifications — Bildirim listesi (sayfalı)
app.get('/api/notifications', verifyToken, async (req, res) => {
  try {
    const { limit = 50, cursor, only_unread } = req.query;
    const ns = req.app.get('notifService');
    const list = await ns.list(req.user.id, {
      limit: parseInt(limit),
      cursor: cursor || null,
      onlyUnread: only_unread === '1' || only_unread === 'true',
    });
    res.json(list);
  } catch (error) {
    console.error('[Notification] List error:', error.message);
    res.status(500).json({ error: 'Bildirimler alınamadı' });
  }
});

// POST /api/notifications/read — Belirli ID'leri okundu işaretle
app.post('/api/notifications/read', verifyToken, async (req, res) => {
  try {
    const { ids } = req.body;
    if (!Array.isArray(ids) || ids.length === 0 || ids.length > 100) {
      return res.status(400).json({ error: 'ids: 1-100 öğeli array gerekli' });
    }
    if (!ids.every(id => typeof id === 'string' || typeof id === 'number')) {
      return res.status(400).json({ error: 'ids: geçersiz öğe tipi' });
    }
    const ns = req.app.get('notifService');
    await ns.markRead(req.user.id, ids);
    res.json({ success: true });
  } catch (error) {
    console.error('[Notification] MarkRead error:', error.message);
    res.status(500).json({ error: 'Okundu işaretlenemedi' });
  }
});

// POST /api/notifications/read-all — Hepsini okundu işaretle
app.post('/api/notifications/read-all', verifyToken, async (req, res) => {
  try {
    const { type } = req.body;
    const ns = req.app.get('notifService');
    await ns.markAllRead(req.user.id, type || null);
    res.json({ success: true });
  } catch (error) {
    console.error('[Notification] MarkAllRead error:', error.message);
    res.status(500).json({ error: 'Okundu işaretlenemedi' });
  }
});

// POST /api/notifications/:id/dismiss — Bildirimi listeden kaldır
app.post('/api/notifications/:id/dismiss', verifyToken, async (req, res) => {
  try {
    const ns = req.app.get('notifService');
    await ns.dismiss(req.user.id, req.params.id);
    res.json({ success: true });
  } catch (error) {
    console.error('[Notification] Dismiss error:', error.message);
    res.status(500).json({ error: 'Bildirim kaldırılamadı' });
  }
});

// POST /api/notifications/dismiss-all — Tüm bildirimleri tek seferde kaldır
app.post('/api/notifications/dismiss-all', verifyToken, async (req, res) => {
  try {
    const ns = req.app.get('notifService');
    await ns.dismissAll(req.user.id);
    res.json({ success: true });
  } catch (error) {
    console.error('[Notification] DismissAll error:', error.message);
    res.status(500).json({ error: 'Bildirimler kaldırılamadı' });
  }
});

// Socket.IO bağlantı yönetimi

io.use((socket, next) => {
  try {
    const token = socket.handshake.auth.token;
    if (!token) {
      return next(new Error('Authentication error: Token not provided'));
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    socket.userId = decoded.id;
    socket.userNumber = decoded.userNumber;
    socket.role = decoded.role;
    next();
  } catch (error) {
    next(new Error('Authentication error: Invalid token'));
  }
});

io.on('connection', (socket) => {
  console.log(`✅ User connected: ${socket.userNumber} (ID: ${socket.userId})`);
  
  // Kullanıcıyı kaydet
  connectedUsers.set(socket.userId, socket.id);
  
  // Kullanıcıya kendi room'una ekle (private mesajlar için)
  socket.join(`user_${socket.userId}`);

  // Frontend yeni access token aldığında socket middleware'i güncelle
  // (proaktif yenileme sonrası socket.auth güncellenir, burada onaylanır)
  socket.on('auth:reauth', (data) => {
    try {
      const { token } = data || {};
      if (!token) return;
      const decoded = jwt.verify(token, process.env.JWT_SECRET);

      // Eski userId'yi map'den temizle (memory leak + stale ref koruması)
      if (socket.userId !== decoded.id) {
        connectedUsers.delete(socket.userId);
        socket.leave(`user_${socket.userId}`);
      }

      socket.userId = decoded.id;
      socket.userNumber = decoded.userNumber;
      socket.role = decoded.role;

      connectedUsers.set(socket.userId, socket.id);
      socket.join(`user_${socket.userId}`);
    } catch {
      // Geçersiz token → sessizce yok say (disconnect etme, eski token hala geçerli olabilir)
    }
  });

  // Faz 6: İstemci odak/bulanık bildirimini kaydet (cross-tab ses/masaüstü koordinasyonu)
  socket.on('device:focus', ({ focused, viewingSession } = {}) => {
    pool.query(
      `INSERT INTO user_devices (user_id, socket_id, focused, viewing_session, last_seen_at)
       VALUES ($1, $2, $3, $4, NOW())
       ON CONFLICT (socket_id) DO UPDATE
         SET focused = EXCLUDED.focused,
             viewing_session = EXCLUDED.viewing_session,
             last_seen_at = NOW()`,
      [socket.userId, socket.id, !!focused, viewingSession || null]
    ).catch(() => {}); // Tablo yoksa (migrate çalıştırılmamış) sessizce geç
  });

  socket.on('disconnect', () => {
    console.log(`❌ User disconnected: ${socket.userNumber} (ID: ${socket.userId})`);
    // Sadece BU socket hala kayıtlı olan ise sil (çoklu bağlantı durumunda stale silme koruması)
    if (connectedUsers.get(socket.userId) === socket.id) {
      connectedUsers.delete(socket.userId);
    }
    // Cihaz kaydını temizle
    pool.query('DELETE FROM user_devices WHERE socket_id = $1', [socket.id]).catch(() => {});
  });

  socket.on('error', (error) => {
    console.error('Socket error:', error.message);
  });
});

// Socket.IO instance'ını global olarak kullanılabilir yap
app.set('io', io);

// 404 handler
app.use((req, res) => {
  res.status(404).json({ error: 'Endpoint bulunamadı' });
});

// Error handler
app.use((err, req, res, next) => {
  console.error('Server error:', err.message);
  sendAlert(
    '❌ 500 Sunucu Hatası',
    `${req.method} ${req.path} → ${err.message}`
  );
  res.status(500).json({ error: 'Sunucu hatası' });
});

// Yakalanmayan hatalar = kritik alert
process.on('uncaughtException', (err) => {
  console.error('💥 uncaughtException:', err.message);
  sendAlert('💥 Kritik Hata: uncaughtException', err.message);
});

process.on('unhandledRejection', (reason) => {
  console.error('💥 unhandledRejection:', reason instanceof Error ? reason.message : 'Unknown');
  sendAlert('⚠️ Kritik Hata: unhandledRejection', reason instanceof Error ? reason.message : 'Unknown');
});

// Server'ı başlat (app.listen yerine server.listen - Socket.IO için gerekli)
server.listen(PORT, () => {
  console.log(`🚀 Server ${PORT} portunda çalışıyor`);
  console.log(`📡 Socket.IO hazır`);

  // ─── KVKK: Periyodik Temizlik Görevleri ──────────────────────────────
  // Her 24 saatte bir çalışır (sunucu ayakta kaldığı sürece)
  const CLEANUP_INTERVAL = 24 * 60 * 60 * 1000; // 24 saat

  async function runCleanupTasks() {
    try {
      // 1. Süresi dolmuş refresh token'ları temizle
      const tokenResult = await pool.query('SELECT cleanup_expired_refresh_tokens()');
      const tokenCount = tokenResult.rows[0]?.cleanup_expired_refresh_tokens || 0;
      if (tokenCount > 0) console.log(`🧹 ${tokenCount} süresi dolmuş refresh token temizlendi`);

      // 2. Eski audit logları temizle (retention policy)
      const auditResult = await pool.query('SELECT cleanup_old_audit_logs()');
      const auditCount = auditResult.rows[0]?.cleanup_old_audit_logs || 0;
      if (auditCount > 0) console.log(`🧹 ${auditCount} eski audit log temizlendi`);
    } catch (err) {
      console.error('Temizlik görevi hatası:', err.message);
    }
  }

  // İlk çalıştırma: 5 dakika sonra (sunucu başlangıcında DB yükünü azalt)
  setTimeout(runCleanupTasks, 5 * 60 * 1000);
  // Sonra her 24 saatte bir
  setInterval(runCleanupTasks, CLEANUP_INTERVAL);

  // ─── Evolution webhook re-sync ───────────────────────────────────────
  // Mevcut hatların webhook config'ini (base64:false vb.) senkronize eder.
  // Deploy sonrası base64 davranışı değiştiğinde her hattı manuel
  // re-bind etmeye gerek kalmasın diye idempotent çağrılır.
  setTimeout(async () => {
    if (!process.env.EVOLUTION_API_URL || !process.env.EVOLUTION_API_KEY) return;
    try {
      const evolutionService = require('./services/evolutionService');
      const historySync      = require('./services/evolutionHistorySync');
      const r = await pool.query(
        `SELECT id, user_id, name, evolution_instance_name, evolution_instance_key, connection_status
           FROM phone_numbers
           WHERE connection_type = 'evolution_qr'
             AND is_active = TRUE
             AND evolution_instance_name IS NOT NULL`
      );
      if (r.rows.length === 0) return;
      console.log(`🔄 ${r.rows.length} Evolution hattında webhook re-sync başlıyor…`);
      let ok = 0, fail = 0;
      for (const row of r.rows) {
        try {
          await evolutionService.setWebhook(row.evolution_instance_name);
          ok++;
        } catch (e) {
          fail++;
          console.warn(`  ✗ hat #${row.id} (${row.evolution_instance_name}): ${e.message}`);
        }
      }
      console.log(`✅ Webhook re-sync bitti: ${ok} ok, ${fail} hata`);

      // Open olan hatlar için kişi listesini arka planda senkronize et.
      // Yeni eklenen / restart sonrası hatlar "connection.update" event'i
      // tetiklenmeden çalışsın diye burada bir kere yapılır.
      const openLines = r.rows.filter(row => row.connection_status === 'open');
      for (const row of openLines) {
        historySync.syncChatList(pool, row.user_id, row)
          .then(res => console.log(`[startupSync] hat=${row.id} added=${res.added} updated=${res.updated}`))
          .catch(e => console.warn(`[startupSync] hat=${row.id} başarısız: ${e.message}`));
      }
    } catch (e) {
      console.error('Evolution webhook re-sync başarısız:', e.message);
    }
  }, 10 * 1000);
});
