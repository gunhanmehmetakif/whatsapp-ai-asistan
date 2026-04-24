/**
 * Veritabanı Migration Scripti
 * Coolify terminalinden bir kez çalıştırın: node migrate.js
 *
 * ─────────────────────────────────────────
 * Bu dosya projenin TEK veritabanı kaynağıdır.
 * database/ klasöründeki .sql dosyaları artık kullanılmamaktadır.
 * ─────────────────────────────────────────
 */

require('dotenv').config();
const { Pool } = require('pg');

const pool = new Pool({
  host:     process.env.DB_HOST,
  port:     process.env.DB_PORT,
  user:     process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
});

const migrations = [

// ═══════════════════════════════════════════════════════════════════════════
// 1. USERS — Ana kullanıcı tablosu
// ═══════════════════════════════════════════════════════════════════════════
`
CREATE TABLE IF NOT EXISTS users (
    id              SERIAL PRIMARY KEY,
    email           VARCHAR(100) UNIQUE NOT NULL,
    password        VARCHAR(255) NOT NULL,
    role            VARCHAR(20) DEFAULT 'user' CHECK (role IN ('admin', 'user')),
    user_number     VARCHAR(6) UNIQUE,
    full_name       VARCHAR(100),
    tel             VARCHAR(20),
    about           VARCHAR(500),
    webhook         VARCHAR(500),
    connection_type VARCHAR(20) DEFAULT 'whatsapp_business'
                    CHECK (connection_type IN ('whatsapp_business', 'evolution_qr')),
    is_active       BOOLEAN DEFAULT true,
    is_first_login  BOOLEAN DEFAULT true,
    password_changed_at TIMESTAMP,
    last_login      TIMESTAMP,
    created_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_users_role  ON users(role);

-- Mevcut tabloya eksik kolonları ekle (idempotent)
ALTER TABLE users ADD COLUMN IF NOT EXISTS user_number VARCHAR(6) UNIQUE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS full_name VARCHAR(100);
ALTER TABLE users ADD COLUMN IF NOT EXISTS tel VARCHAR(20);
ALTER TABLE users ADD COLUMN IF NOT EXISTS about VARCHAR(500);
ALTER TABLE users ADD COLUMN IF NOT EXISTS webhook VARCHAR(500);
ALTER TABLE users ADD COLUMN IF NOT EXISTS connection_type VARCHAR(20) DEFAULT 'whatsapp_business';
ALTER TABLE users ADD COLUMN IF NOT EXISTS is_first_login BOOLEAN DEFAULT true;
ALTER TABLE users ADD COLUMN IF NOT EXISTS password_changed_at TIMESTAMP;
ALTER TABLE users ADD COLUMN IF NOT EXISTS encryption_key TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS failed_login_attempts INTEGER DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS locked_until TIMESTAMP;
ALTER TABLE users ADD COLUMN IF NOT EXISTS api_key_hash VARCHAR(64);
ALTER TABLE users ADD COLUMN IF NOT EXISTS api_key_prefix VARCHAR(12);

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_api_key_hash ON users(api_key_hash);
`,

// ═══════════════════════════════════════════════════════════════════════════
// 2. PHONE NUMBERS — Kullanıcı başına çoklu telefon numarası
// ═══════════════════════════════════════════════════════════════════════════
`
CREATE TABLE IF NOT EXISTS phone_numbers (
    id              SERIAL PRIMARY KEY,
    user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name            VARCHAR(100) NOT NULL,
    phone           VARCHAR(20),
    webhook         VARCHAR(500) NOT NULL,
    connection_type VARCHAR(20) DEFAULT 'whatsapp_business'
                    CHECK (connection_type IN ('whatsapp_business', 'evolution_qr')),
    api_key_hash    VARCHAR(64),
    api_key_prefix  VARCHAR(12),
    is_active       BOOLEAN DEFAULT true,
    created_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_phone_numbers_user_id ON phone_numbers(user_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_phone_numbers_api_key_hash ON phone_numbers(api_key_hash);
`,

// ═══════════════════════════════════════════════════════════════════════════
// 3. CHAT SYSTEM — Dinamik tablo trigger'ları
//    Her yeni user oluşturulduğunda {id}_people, {id}_chat, {id}_files açılır
// ═══════════════════════════════════════════════════════════════════════════
`
-- ── Trigger: Yeni kullanıcı → otomatik tablo oluşturma ──
CREATE OR REPLACE FUNCTION create_user_chat_tables()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW.role = 'admin' THEN RETURN NEW; END IF;

    -- {id}_people: Kişiler / Konuşma listesi
    EXECUTE format('
        CREATE TABLE IF NOT EXISTS "%s_people" (
            id                  SERIAL PRIMARY KEY,
            session_id          VARCHAR(255),
            phone_number_id     INTEGER,
            name                VARCHAR(255),
            bilgi               TEXT,
            rol                 VARCHAR(100),
            last_message_at     TIMESTAMP,
            is_favorite         BOOLEAN DEFAULT FALSE,
            is_archived         BOOLEAN DEFAULT FALSE,
            is_muted            BOOLEAN DEFAULT FALSE,
            is_pinned           BOOLEAN DEFAULT FALSE,
            is_blocked          BOOLEAN DEFAULT FALSE,
            is_group            BOOLEAN NOT NULL DEFAULT FALSE,
            archived_at         TIMESTAMP NULL,
            muted_at            TIMESTAMP NULL,
            pinned_at           TIMESTAMP NULL,
            blocked_at          TIMESTAMP NULL,
            unread_count        INTEGER NOT NULL DEFAULT 0,
            history_synced_at   TIMESTAMP NULL,
            history_exhausted   BOOLEAN NOT NULL DEFAULT FALSE,
            profile_pic_url     TEXT NULL,
            created_at          TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at          TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )', NEW.id);

    EXECUTE format('CREATE UNIQUE INDEX IF NOT EXISTS idx_%s_people_session_phone ON "%s_people"(session_id, phone_number_id) WHERE session_id IS NOT NULL', NEW.id, NEW.id);
    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%s_people_phone_number_id ON "%s_people"(phone_number_id)', NEW.id, NEW.id);

    -- {id}_chat: Mesajlar
    EXECUTE format('
        CREATE TABLE IF NOT EXISTS "%s_chat" (
            id                   SERIAL PRIMARY KEY,
            person_id            INTEGER NOT NULL REFERENCES "%s_people"(id) ON DELETE CASCADE,
            direction            VARCHAR(10)  NOT NULL CHECK (direction IN (''in'',''out'')),
            mesaj_turu           VARCHAR(50)  NOT NULL DEFAULT ''text''
                                 CHECK (mesaj_turu IN (''text'',''image'',''file'',''video'',''audio'',''template'',''location'',''sticker'')),
            mesaj                TEXT,
            file_id              VARCHAR(255),
            mesaj_durumu         VARCHAR(20)  CHECK (mesaj_durumu IN (''sent'',''delivered'',''read'',''failed'')),
            whatsapp_message_id  VARCHAR(255) UNIQUE,
            replied_to_id        INTEGER      REFERENCES "%s_chat"(id) ON DELETE SET NULL,
            replied_to_snapshot  JSONB        DEFAULT NULL,
            reactions            JSONB        NOT NULL DEFAULT ''{}'',
            metadata             JSONB        NOT NULL DEFAULT ''{}'',
            sender_ip            VARCHAR(45)  DEFAULT NULL,
            sender_type          VARCHAR(20)  NOT NULL DEFAULT ''agent''
                                 CHECK (sender_type IN (''customer'',''agent'',''ai'',''self'')),
            webhook_error        VARCHAR(500) DEFAULT NULL,
            zaman                TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
        )', NEW.id, NEW.id, NEW.id);

    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%s_chat_person_id            ON "%s_chat"(person_id)',            NEW.id, NEW.id);
    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%s_chat_zaman                ON "%s_chat"(zaman DESC)',            NEW.id, NEW.id);
    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%s_chat_whatsapp_message_id  ON "%s_chat"(whatsapp_message_id)',  NEW.id, NEW.id);

    -- {id}_files: Dosya/medya meta bilgileri
    EXECUTE format('
        CREATE TABLE IF NOT EXISTS "%s_files" (
            id            SERIAL PRIMARY KEY,
            file_id       VARCHAR(255) UNIQUE NOT NULL,
            message_id    INT,
            file_name     VARCHAR(255) NOT NULL,
            original_name VARCHAR(255) NOT NULL,
            file_size     BIGINT NOT NULL,
            file_type     VARCHAR(100),
            file_ext      VARCHAR(10),
            storage_path  VARCHAR(500) NOT NULL,
            uploaded_at   TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            CONSTRAINT fk_%s_files_message FOREIGN KEY (message_id)
                REFERENCES "%s_chat"(id) ON DELETE CASCADE
        )', NEW.id, NEW.id, NEW.id);

    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%s_files_file_id    ON "%s_files"(file_id)',    NEW.id, NEW.id);
    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%s_files_message_id ON "%s_files"(message_id)', NEW.id, NEW.id);

    -- Trigger: Gelen mesajda people.last_message_at güncelle
    EXECUTE format($func$
        CREATE OR REPLACE FUNCTION update_%s_people_last_message()
        RETURNS TRIGGER AS $t$
        BEGIN
            IF NEW.direction = 'in' AND NEW.person_id IS NOT NULL THEN
                UPDATE "%s_people"
                SET last_message_at = NEW.zaman, updated_at = NOW()
                WHERE id = NEW.person_id;
            END IF;
            RETURN NEW;
        END;
        $t$ LANGUAGE plpgsql;
    $func$, NEW.id, NEW.id);

    EXECUTE format('
        DROP TRIGGER IF EXISTS trigger_update_last_message ON "%s_chat";
        CREATE TRIGGER trigger_update_last_message AFTER INSERT ON "%s_chat"
        FOR EACH ROW EXECUTE FUNCTION update_%s_people_last_message();
    ', NEW.id, NEW.id, NEW.id);

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_create_user_chat_tables ON users;
CREATE TRIGGER trigger_create_user_chat_tables
    AFTER INSERT ON users FOR EACH ROW
    EXECUTE FUNCTION create_user_chat_tables();

-- ── Manuel çağrı: Mevcut kullanıcı için tablo oluşturma ──
DROP FUNCTION IF EXISTS create_user_chat_tables_for_id(integer);
CREATE OR REPLACE FUNCTION create_user_chat_tables_for_id(p_user_id INTEGER)
RETURNS void AS $$
DECLARE user_role VARCHAR(20);
BEGIN
    SELECT role INTO user_role FROM users WHERE id = p_user_id;
    IF user_role = 'admin' THEN RETURN; END IF;

    EXECUTE format('
        CREATE TABLE IF NOT EXISTS "%s_people" (
            id                  SERIAL PRIMARY KEY,
            session_id          VARCHAR(255),
            phone_number_id     INTEGER,
            name                VARCHAR(255),
            bilgi               TEXT,
            rol                 VARCHAR(100),
            last_message_at     TIMESTAMP,
            is_favorite         BOOLEAN DEFAULT FALSE,
            is_archived         BOOLEAN DEFAULT FALSE,
            is_muted            BOOLEAN DEFAULT FALSE,
            is_pinned           BOOLEAN DEFAULT FALSE,
            is_blocked          BOOLEAN DEFAULT FALSE,
            is_group            BOOLEAN NOT NULL DEFAULT FALSE,
            archived_at         TIMESTAMP NULL,
            muted_at            TIMESTAMP NULL,
            pinned_at           TIMESTAMP NULL,
            blocked_at          TIMESTAMP NULL,
            unread_count        INTEGER NOT NULL DEFAULT 0,
            history_synced_at   TIMESTAMP NULL,
            history_exhausted   BOOLEAN NOT NULL DEFAULT FALSE,
            profile_pic_url     TEXT NULL,
            created_at          TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at          TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )', p_user_id);

    EXECUTE format('CREATE UNIQUE INDEX IF NOT EXISTS idx_%s_people_session_phone ON "%s_people"(session_id, phone_number_id) WHERE session_id IS NOT NULL', p_user_id, p_user_id);
    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%s_people_phone_number_id ON "%s_people"(phone_number_id)', p_user_id, p_user_id);

    EXECUTE format('
        CREATE TABLE IF NOT EXISTS "%s_chat" (
            id                   SERIAL PRIMARY KEY,
            person_id            INTEGER NOT NULL REFERENCES "%s_people"(id) ON DELETE CASCADE,
            direction            VARCHAR(10)  NOT NULL CHECK (direction IN (''in'',''out'')),
            mesaj_turu           VARCHAR(50)  NOT NULL DEFAULT ''text''
                                 CHECK (mesaj_turu IN (''text'',''image'',''file'',''video'',''audio'',''template'',''location'',''sticker'')),
            mesaj                TEXT,
            file_id              VARCHAR(255),
            mesaj_durumu         VARCHAR(20)  CHECK (mesaj_durumu IN (''sent'',''delivered'',''read'',''failed'')),
            whatsapp_message_id  VARCHAR(255) UNIQUE,
            replied_to_id        INTEGER      REFERENCES "%s_chat"(id) ON DELETE SET NULL,
            replied_to_snapshot  JSONB        DEFAULT NULL,
            reactions            JSONB        NOT NULL DEFAULT ''{}'',
            metadata             JSONB        NOT NULL DEFAULT ''{}'',
            sender_ip            VARCHAR(45)  DEFAULT NULL,
            sender_type          VARCHAR(20)  NOT NULL DEFAULT ''agent''
                                 CHECK (sender_type IN (''customer'',''agent'',''ai'',''self'')),
            webhook_error        VARCHAR(500) DEFAULT NULL,
            zaman                TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
        )', p_user_id, p_user_id, p_user_id);

    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%s_chat_person_id            ON "%s_chat"(person_id)',           p_user_id, p_user_id);
    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%s_chat_zaman                ON "%s_chat"(zaman DESC)',           p_user_id, p_user_id);
    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%s_chat_whatsapp_message_id  ON "%s_chat"(whatsapp_message_id)', p_user_id, p_user_id);

    EXECUTE format('
        CREATE TABLE IF NOT EXISTS "%s_files" (
            id            SERIAL PRIMARY KEY,
            file_id       VARCHAR(255) UNIQUE NOT NULL,
            message_id    INT,
            file_name     VARCHAR(255) NOT NULL,
            original_name VARCHAR(255) NOT NULL,
            file_size     BIGINT NOT NULL,
            file_type     VARCHAR(100),
            file_ext      VARCHAR(10),
            storage_path  VARCHAR(500) NOT NULL,
            uploaded_at   TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            CONSTRAINT fk_%s_files_message FOREIGN KEY (message_id)
                REFERENCES "%s_chat"(id) ON DELETE CASCADE
        )', p_user_id, p_user_id, p_user_id);

    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%s_files_file_id    ON "%s_files"(file_id)',    p_user_id, p_user_id);
    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%s_files_message_id ON "%s_files"(message_id)', p_user_id, p_user_id);

    EXECUTE format($func$
        CREATE OR REPLACE FUNCTION update_%s_people_last_message()
        RETURNS TRIGGER AS $t$
        BEGIN
            IF NEW.direction = 'in' AND NEW.person_id IS NOT NULL THEN
                UPDATE "%s_people"
                SET last_message_at = NEW.zaman, updated_at = NOW()
                WHERE id = NEW.person_id;
            END IF;
            RETURN NEW;
        END;
        $t$ LANGUAGE plpgsql;
    $func$, p_user_id, p_user_id);

    EXECUTE format('
        DROP TRIGGER IF EXISTS trigger_update_last_message ON "%s_chat";
        CREATE TRIGGER trigger_update_last_message AFTER INSERT ON "%s_chat"
        FOR EACH ROW EXECUTE FUNCTION update_%s_people_last_message();
    ', p_user_id, p_user_id, p_user_id);
END;
$$ LANGUAGE plpgsql;

-- ── Toplu: Tüm mevcut user'lar için tabloları oluştur ──
CREATE OR REPLACE FUNCTION create_chat_tables_for_existing_users()
RETURNS void AS $$
DECLARE user_record RECORD;
BEGIN
    FOR user_record IN SELECT id FROM users WHERE role = 'user' LOOP
        PERFORM create_user_chat_tables_for_id(user_record.id);
    END LOOP;
END;
$$ LANGUAGE plpgsql;
`,

// ═══════════════════════════════════════════════════════════════════════════
// 3. REFRESH TOKENS — JWT refresh token saklama
// ═══════════════════════════════════════════════════════════════════════════
`
CREATE TABLE IF NOT EXISTS refresh_tokens (
    id           SERIAL PRIMARY KEY,
    user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash   VARCHAR(255) NOT NULL,
    device_info  TEXT DEFAULT '',
    device_name  VARCHAR(150) DEFAULT '',
    device_type  VARCHAR(20)  DEFAULT 'desktop',
    ip_address   VARCHAR(45)  DEFAULT '',
    expires_at   TIMESTAMP NOT NULL,
    revoked_at   TIMESTAMP DEFAULT NULL,
    last_used_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    created_at   TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user_id    ON refresh_tokens(user_id);
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_token_hash ON refresh_tokens(token_hash);
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_expires_at ON refresh_tokens(expires_at);

-- Mevcut tabloya eksik kolonları ekle (idempotent)
ALTER TABLE refresh_tokens ADD COLUMN IF NOT EXISTS device_name  VARCHAR(150) DEFAULT '';
ALTER TABLE refresh_tokens ADD COLUMN IF NOT EXISTS device_type  VARCHAR(20)  DEFAULT 'desktop';
ALTER TABLE refresh_tokens ADD COLUMN IF NOT EXISTS last_used_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP;

CREATE OR REPLACE FUNCTION cleanup_expired_refresh_tokens()
RETURNS INTEGER AS $$
DECLARE deleted_count INTEGER;
BEGIN
    -- Süresi dolmuş token'ları ve revoke edilip 1 saatten uzun sürmüş token'ları temizle
    DELETE FROM refresh_tokens
    WHERE expires_at < CURRENT_TIMESTAMP
       OR (revoked_at IS NOT NULL AND revoked_at < CURRENT_TIMESTAMP - INTERVAL '1 hour');
    GET DIAGNOSTICS deleted_count = ROW_COUNT;
    RETURN deleted_count;
END;
$$ LANGUAGE plpgsql;
`,

// ═══════════════════════════════════════════════════════════════════════════
// 4. USER PREFERENCES — Kullanıcı ayarları
// ═══════════════════════════════════════════════════════════════════════════
`
CREATE TABLE IF NOT EXISTS user_preferences (
    id                     SERIAL PRIMARY KEY,
    user_id                INTEGER UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    theme                  VARCHAR(10)  DEFAULT 'light'  CHECK (theme IN ('light', 'dark', 'system')),
    font_size              INTEGER      DEFAULT 100      CHECK (font_size >= 70 AND font_size <= 150),
    language               VARCHAR(5)   DEFAULT 'tr'     CHECK (language IN ('tr', 'en', 'de')),
    sound_enabled          BOOLEAN DEFAULT true,
    sound_volume           INTEGER DEFAULT 70             CHECK (sound_volume >= 0 AND sound_volume <= 100),
    notifications_enabled  BOOLEAN DEFAULT true,
    desktop_notifications  BOOLEAN DEFAULT true,
    email_notifications    BOOLEAN DEFAULT false,
    enter_to_send          BOOLEAN DEFAULT true,
    mute_archived_chats    BOOLEAN DEFAULT true,
    created_at             TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at             TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_user_preferences_user_id ON user_preferences(user_id);

-- Mevcut tabloya eksik kolonları ekle (idempotent)
ALTER TABLE user_preferences ADD COLUMN IF NOT EXISTS font_size INTEGER DEFAULT 100;
ALTER TABLE user_preferences ADD COLUMN IF NOT EXISTS sound_enabled BOOLEAN DEFAULT true;
ALTER TABLE user_preferences ADD COLUMN IF NOT EXISTS sound_volume INTEGER DEFAULT 70;
ALTER TABLE user_preferences ADD COLUMN IF NOT EXISTS notifications_enabled BOOLEAN DEFAULT true;
ALTER TABLE user_preferences ADD COLUMN IF NOT EXISTS email_notifications BOOLEAN DEFAULT false;
ALTER TABLE user_preferences ADD COLUMN IF NOT EXISTS enter_to_send BOOLEAN DEFAULT true;
ALTER TABLE user_preferences ADD COLUMN IF NOT EXISTS mute_archived_chats BOOLEAN DEFAULT true;

-- Trigger: Yeni kullanıcı → otomatik preferences oluştur
CREATE OR REPLACE FUNCTION create_user_preferences()
RETURNS TRIGGER AS $$
BEGIN
    INSERT INTO user_preferences (user_id) VALUES (NEW.id)
    ON CONFLICT (user_id) DO NOTHING;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Mevcut kullanıcılara eksik encryption_key ata
-- (migration script bu fonksiyonu çağırarak JS tarafında DEK üretir)
-- Aşağıdaki fonksiyon sadece eksik kalanları rapor eder
CREATE OR REPLACE FUNCTION get_users_without_encryption_key()
RETURNS TABLE(user_id INTEGER) AS $$
BEGIN
    RETURN QUERY SELECT id FROM users WHERE encryption_key IS NULL;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_create_user_preferences ON users;
CREATE TRIGGER trigger_create_user_preferences
    AFTER INSERT ON users FOR EACH ROW
    EXECUTE FUNCTION create_user_preferences();

-- Trigger: updated_at otomatik güncelleme
CREATE OR REPLACE FUNCTION update_user_preferences_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_update_user_preferences_timestamp ON user_preferences;
CREATE TRIGGER trigger_update_user_preferences_timestamp
    BEFORE UPDATE ON user_preferences FOR EACH ROW
    EXECUTE FUNCTION update_user_preferences_updated_at();

-- Mevcut kullanıcılar için eksik preferences kayıtlarını oluştur
INSERT INTO user_preferences (user_id)
SELECT id FROM users WHERE id NOT IN (SELECT user_id FROM user_preferences)
ON CONFLICT (user_id) DO NOTHING;
`,

// ═══════════════════════════════════════════════════════════════════════════
// 5. PUSH SUBSCRIPTIONS — PWA bildirim abonelikleri
// ═══════════════════════════════════════════════════════════════════════════
`
CREATE TABLE IF NOT EXISTS push_subscriptions (
    id          SERIAL PRIMARY KEY,
    user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    endpoint    TEXT NOT NULL,
    p256dh      TEXT NOT NULL,
    auth        TEXT NOT NULL,
    user_agent  TEXT,
    created_at  TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(user_id, endpoint)
);

CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user_id ON push_subscriptions(user_id);

-- Mevcut tabloya eksik kolonu ekle (idempotent)
ALTER TABLE push_subscriptions ADD COLUMN IF NOT EXISTS user_agent TEXT;
`,

// ═══════════════════════════════════════════════════════════════════════════
// 6. EMAIL TEMPLATES — Mail şablonları
// ═══════════════════════════════════════════════════════════════════════════
`
CREATE TABLE IF NOT EXISTS email_templates (
    id            SERIAL PRIMARY KEY,
    template_key  VARCHAR(50) UNIQUE NOT NULL,
    subject       VARCHAR(255) NOT NULL,
    html_content  TEXT NOT NULL,
    variables     JSONB,
    created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_email_templates_key ON email_templates(template_key);

-- Varsayılan şablonları ekle (yoksa)
INSERT INTO email_templates (template_key, subject, html_content, variables)
VALUES (
    'password_reset',
    'Şifreniz Sıfırlandı - Kodbox Sohbet Paneli',
    '<div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; background-color: #f9f9f9;">
      <div style="background-color: #fff; border-radius: 10px; padding: 30px; box-shadow: 0 2px 10px rgba(0,0,0,0.1);">
        <div style="text-align: center; margin-bottom: 30px;"><h1 style="color: #333; margin: 0;">🔑 Şifreniz Sıfırlandı</h1></div>
        <p style="color: #555; font-size: 16px; line-height: 1.6;">Merhaba <strong>{{fullName}}</strong>,</p>
        <p style="color: #555; font-size: 16px; line-height: 1.6;">Sistem yöneticiniz tarafından şifreniz sıfırlanmıştır.</p>
        <div style="background-color: #f0f8ff; border-left: 4px solid #007bff; padding: 15px; margin: 20px 0;">
          <p style="margin: 5px 0; color: #333;"><strong>Kullanıcı Numarası:</strong> {{userNumber}}</p>
          <p style="margin: 5px 0; color: #333;"><strong>Tek Seferlik Şifre:</strong> <span style="color: #d9534f; font-weight: bold;">{{temporaryPassword}}</span></p>
        </div>
        <div style="background-color: #fff3cd; border: 1px solid #ffc107; border-radius: 5px; padding: 15px; margin: 20px 0;">
          <p style="margin: 0; color: #856404; font-size: 14px;">⚠️ Bu şifre tek kullanımlıktır. İlk girişte yeni şifre belirleyeceksiniz.</p>
        </div>
      </div>
    </div>',
    '{"fullName": "string", "userNumber": "string", "temporaryPassword": "string"}'::jsonb
)
ON CONFLICT (template_key) DO NOTHING;

INSERT INTO email_templates (template_key, subject, html_content, variables)
VALUES (
    'new_user_created',
    'Hesabınız Oluşturuldu - Kodbox Sohbet Paneli',
    '<div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; background-color: #f9f9f9;">
      <div style="background-color: #fff; border-radius: 10px; padding: 30px; box-shadow: 0 2px 10px rgba(0,0,0,0.1);">
        <div style="text-align: center; margin-bottom: 30px;"><h1 style="color: #333; margin: 0;">🎉 Hoşgeldiniz!</h1></div>
        <p style="color: #555; font-size: 16px; line-height: 1.6;">Merhaba <strong>{{fullName}}</strong>,</p>
        <p style="color: #555; font-size: 16px; line-height: 1.6;">Hesabınız başarıyla oluşturulmuştur.</p>
        <div style="background-color: #f0f8ff; border-left: 4px solid #28a745; padding: 15px; margin: 20px 0;">
          <p style="margin: 5px 0; color: #333;"><strong>Kullanıcı Numarası:</strong> {{userNumber}}</p>
          <p style="margin: 5px 0; color: #333;"><strong>Tek Seferlik Şifre:</strong> <span style="color: #d9534f; font-weight: bold;">{{temporaryPassword}}</span></p>
        </div>
        <div style="background-color: #d1ecf1; border: 1px solid #bee5eb; border-radius: 5px; padding: 15px; margin: 20px 0;">
          <p style="margin: 0; color: #0c5460; font-size: 14px;">ℹ️ İlk girişte güvenli bir şifre belirlemeniz istenecektir.</p>
        </div>
      </div>
    </div>',
    '{"fullName": "string", "userNumber": "string", "temporaryPassword": "string"}'::jsonb
)
ON CONFLICT (template_key) DO NOTHING;
`,

// ═══════════════════════════════════════════════════════════════════════════
// 7. TEMİZLİK — Eski/kullanılmayan fonksiyonları kaldır
// ═══════════════════════════════════════════════════════════════════════════
`
-- Eski sistemden kalan fonksiyonlar (user_number bazlı _contacts, _chat)
DROP FUNCTION IF EXISTS create_existing_user_tables() CASCADE;
DROP FUNCTION IF EXISTS update_last_message(VARCHAR, VARCHAR, TEXT, TIMESTAMP) CASCADE;
DROP FUNCTION IF EXISTS update_unread_count(VARCHAR, VARCHAR) CASCADE;
`,

// ═══════════════════════════════════════════════════════════════════════════
// 9. MODULES — Multi-panel modül sistemi
//    Her kullanıcıya hangi modüllerin açık olduğunu yönetir
// ═══════════════════════════════════════════════════════════════════════════
`
CREATE TABLE IF NOT EXISTS modules (
    id          VARCHAR(50) PRIMARY KEY,
    label       VARCHAR(100) NOT NULL,
    icon        VARCHAR(50) DEFAULT 'MessageSquare',
    sort_order  INTEGER DEFAULT 0,
    is_default  BOOLEAN DEFAULT false,
    created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS user_modules (
    user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    module_id   VARCHAR(50) NOT NULL REFERENCES modules(id) ON DELETE CASCADE,
    granted_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, module_id)
);

CREATE INDEX IF NOT EXISTS idx_user_modules_user_id   ON user_modules(user_id);
CREATE INDEX IF NOT EXISTS idx_user_modules_module_id ON user_modules(module_id);

-- Varsayılan modülleri ekle (yoksa)
INSERT INTO modules (id, label, icon, sort_order, is_default) VALUES
    ('chat',  'Sohbet',    'MessageSquare', 1, true),
    ('queue', 'Sırapiş',   'ListOrdered',   2, false)
ON CONFLICT (id) DO NOTHING;

-- Mevcut tüm user'lara varsayılan modülleri ata (seed)
INSERT INTO user_modules (user_id, module_id)
SELECT u.id, m.id
FROM users u
CROSS JOIN modules m
WHERE m.is_default = true
  AND u.role = 'user'
ON CONFLICT (user_id, module_id) DO NOTHING;

-- Trigger: Yeni kullanıcı → varsayılan modülleri otomatik ata
CREATE OR REPLACE FUNCTION assign_default_modules()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW.role = 'admin' THEN RETURN NEW; END IF;
    INSERT INTO user_modules (user_id, module_id)
    SELECT NEW.id, m.id FROM modules m WHERE m.is_default = true
    ON CONFLICT (user_id, module_id) DO NOTHING;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_assign_default_modules ON users;
CREATE TRIGGER trigger_assign_default_modules
    AFTER INSERT ON users FOR EACH ROW
    EXECUTE FUNCTION assign_default_modules();
`,

// ═══════════════════════════════════════════════════════════════════════════
// 8. PEOPLE TABLOSU ALT-MİGRASYON — phone_number_id ekle, @lid kaldır,
//    composite UNIQUE index oluştur, mevcut verileri phone_numbers'a taşı
// ═══════════════════════════════════════════════════════════════════════════
`
DO $$ DECLARE r RECORD; BEGIN
  FOR r IN SELECT id FROM users WHERE role = 'user' LOOP
    -- phone_number_id kolonu ekle
    EXECUTE format('ALTER TABLE IF EXISTS "%s_people" ADD COLUMN IF NOT EXISTS phone_number_id INTEGER', r.id);

    -- @lid sütununu kaldır
    EXECUTE format('ALTER TABLE IF EXISTS "%s_people" DROP COLUMN IF EXISTS "@lid"', r.id);

    -- Eski UNIQUE constraint'leri kaldır
    EXECUTE format('DROP INDEX IF EXISTS idx_%s_people_session_id', r.id);
    EXECUTE format('ALTER TABLE "%s_people" DROP CONSTRAINT IF EXISTS "%s_people_session_id_key"', r.id, r.id);

    -- Yeni composite UNIQUE index (idempotent)
    EXECUTE format('CREATE UNIQUE INDEX IF NOT EXISTS idx_%s_people_session_phone ON "%s_people"(session_id, phone_number_id) WHERE session_id IS NOT NULL', r.id, r.id);
    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%s_people_phone_number_id ON "%s_people"(phone_number_id)', r.id, r.id);
  END LOOP;
END; $$;
`,

// ═══════════════════════════════════════════════════════════════════════════
// 9. AUDIT LOGS — KVKK Madde 12 Denetim Kaydı
//    Kim, ne zaman, hangi oturumdan, ne yaptı?
// ═══════════════════════════════════════════════════════════════════════════
`
CREATE TABLE IF NOT EXISTS audit_logs (
    id            BIGSERIAL PRIMARY KEY,
    user_id       INTEGER REFERENCES users(id) ON DELETE SET NULL,
    session_id    INTEGER,
    action        VARCHAR(50) NOT NULL,
    resource_type VARCHAR(30),
    resource_id   VARCHAR(100),
    details       JSONB,
    ip_address    VARCHAR(45),
    user_agent    TEXT,
    created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_user_id    ON audit_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_action     ON audit_logs(action);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_resource   ON audit_logs(resource_type, resource_id);

-- ── Mevcut kullanıcıların {id}_chat tablolarına sender_ip kolonu ekle ──
DO $$
DECLARE r RECORD;
BEGIN
    FOR r IN SELECT id FROM users WHERE role = 'user' LOOP
        EXECUTE format('ALTER TABLE IF EXISTS "%s_chat" ADD COLUMN IF NOT EXISTS sender_ip VARCHAR(45) DEFAULT NULL', r.id);
    END LOOP;
END;
$$;

-- ── Mevcut kullanıcıların {id}_chat tablolarına sender_type kolonu ekle ──
DO $$
DECLARE r RECORD;
BEGIN
    FOR r IN SELECT id FROM users WHERE role = 'user' LOOP
        EXECUTE format(
            'ALTER TABLE IF EXISTS "%s_chat" ADD COLUMN IF NOT EXISTS sender_type VARCHAR(20) NOT NULL DEFAULT ''agent'' CHECK (sender_type IN (''customer'',''agent'',''ai''))',
            r.id
        );
        -- Mevcut gelen mesajları doğru şekilde işaretle
        EXECUTE format(
            'UPDATE "%s_chat" SET sender_type = ''customer'' WHERE direction = ''in'' AND sender_type = ''agent''',
            r.id
        );
        EXECUTE format(
            'CREATE INDEX IF NOT EXISTS idx_%s_chat_sender_type ON "%s_chat"(sender_type)',
            r.id, r.id
        );
    END LOOP;
END;
$$;

-- ── Mevcut kullanıcıların {id}_chat tablolarına webhook_error kolonu ekle ──
DO $$
DECLARE r RECORD;
BEGIN
    FOR r IN SELECT id FROM users WHERE role = 'user' LOOP
        EXECUTE format(
            'ALTER TABLE IF EXISTS "%s_chat" ADD COLUMN IF NOT EXISTS webhook_error VARCHAR(500) DEFAULT NULL',
            r.id
        );
    END LOOP;
END;
$$;

-- Eski logları temizleme fonksiyonu (retention policy)
CREATE OR REPLACE FUNCTION cleanup_old_audit_logs()

RETURNS INTEGER AS $$
DECLARE
    deleted_count INTEGER := 0;
    tmp INTEGER;
BEGIN
    -- Kimlik doğrulama & admin logları: 2 yıl
    DELETE FROM audit_logs
    WHERE action IN ('LOGIN_SUCCESS','LOGIN_FAILED','LOGOUT','SESSION_REVOKED',
                     'USER_CREATED','USER_UPDATED','USER_DELETED','PASSWORD_RESET_ADMIN')
      AND created_at < CURRENT_TIMESTAMP - INTERVAL '2 years';
    GET DIAGNOSTICS tmp = ROW_COUNT;
    deleted_count := deleted_count + tmp;

    -- Veri erişim logları: 1 yıl
    DELETE FROM audit_logs
    WHERE action IN ('FILE_DOWNLOADED','DATA_EXPORTED','CHAT_DELETED')
      AND created_at < CURRENT_TIMESTAMP - INTERVAL '1 year';
    GET DIAGNOSTICS tmp = ROW_COUNT;
    deleted_count := deleted_count + tmp;

    -- Profil/ayar logları: 6 ay
    DELETE FROM audit_logs
    WHERE action IN ('PROFILE_UPDATED','SETTINGS_CHANGED','PASSWORD_CHANGED')
      AND created_at < CURRENT_TIMESTAMP - INTERVAL '6 months';
    GET DIAGNOSTICS tmp = ROW_COUNT;
    deleted_count := deleted_count + tmp;

    RETURN deleted_count;
END;
$$ LANGUAGE plpgsql;
`,

// ═══════════════════════════════════════════════════════════════════════════
// 11. TICKETS — Talep Modülü
//     Her kullanıcı için {id}_tickets tablosu oluşturulur.
//     processing_at ve closed_at durum geçiş zamanlarını kaydeder.
//     Admin panel'den kullanıcı bazında açılır (is_default: false).
// ═══════════════════════════════════════════════════════════════════════════
`
-- Modül tanımını ekle (is_default: false — admin açar)
INSERT INTO modules (id, label, icon, sort_order, is_default) VALUES
    ('tickets', 'Talepler', 'Ticket', 4, false)
ON CONFLICT (id) DO NOTHING;

-- ── Trigger: Yeni kullanıcı → otomatik tickets tablosu oluşturma ──
CREATE OR REPLACE FUNCTION create_user_tickets_table()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW.role = 'admin' THEN RETURN NEW; END IF;

    EXECUTE format('
        CREATE TABLE IF NOT EXISTS "%s_tickets" (
            id              SERIAL PRIMARY KEY,
            phone           VARCHAR(50) NOT NULL,
            description     TEXT NOT NULL,
            status          VARCHAR(20) NOT NULL DEFAULT ''acik''
                            CHECK (status IN (''acik'',''islemde'',''kapali'')),
            person_id       INTEGER,
            phone_number_id INTEGER,
            notes           TEXT,
            processing_at   TIMESTAMP,
            closed_at       TIMESTAMP,
            created_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        )', NEW.id);

    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%s_tickets_status     ON "%s_tickets"(status)',           NEW.id, NEW.id);
    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%s_tickets_phone      ON "%s_tickets"(phone)',            NEW.id, NEW.id);
    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%s_tickets_created_at ON "%s_tickets"(created_at DESC)', NEW.id, NEW.id);

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_create_user_tickets_table ON users;
CREATE TRIGGER trigger_create_user_tickets_table
    AFTER INSERT ON users FOR EACH ROW
    EXECUTE FUNCTION create_user_tickets_table();

-- Mevcut kullanıcılar için tabloları hemen oluştur
DO $$ DECLARE r RECORD; BEGIN
  FOR r IN SELECT id FROM users WHERE role = 'user' LOOP
    EXECUTE format('
        CREATE TABLE IF NOT EXISTS "%s_tickets" (
            id              SERIAL PRIMARY KEY,
            phone           VARCHAR(50) NOT NULL,
            description     TEXT NOT NULL,
            status          VARCHAR(20) NOT NULL DEFAULT ''acik''
                            CHECK (status IN (''acik'',''islemde'',''kapali'')),
            person_id       INTEGER,
            phone_number_id INTEGER,
            notes           TEXT,
            processing_at   TIMESTAMP,
            closed_at       TIMESTAMP,
            created_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        )', r.id);
    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%s_tickets_status     ON "%s_tickets"(status)',           r.id, r.id);
    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%s_tickets_phone      ON "%s_tickets"(phone)',            r.id, r.id);
    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%s_tickets_created_at ON "%s_tickets"(created_at DESC)', r.id, r.id);
  END LOOP;
END; $$;
`,

// ═══════════════════════════════════════════════════════════════════════════
// 10. ORDERS — Sipariş Modülü
//     Her kullanıcı için {id}_orders tablosu oluşturulur (chat paterniyle aynı)
//     Şifreli alanlar: customer_name, customer_phone, delivery_address, products, note
// ═══════════════════════════════════════════════════════════════════════════
`
-- Modül tanımını ekle
INSERT INTO modules (id, label, icon, sort_order, is_default) VALUES
    ('orders', 'Siparişler', 'ShoppingCart', 3, false),
    ('tickets', 'Talepler', 'Ticket', 4, false)
ON CONFLICT (id) DO NOTHING;

-- ── Trigger: Yeni kullanıcı → otomatik orders tablosu oluşturma ──
CREATE OR REPLACE FUNCTION create_user_orders_table()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW.role = 'admin' THEN RETURN NEW; END IF;

    EXECUTE format('
        CREATE TABLE IF NOT EXISTS "%s_orders" (
            id               SERIAL PRIMARY KEY,
            customer_name    TEXT,
            customer_phone   TEXT,
            delivery_address TEXT,
            products         TEXT,
            payment_type     VARCHAR(50) DEFAULT ''other''
                             CHECK (payment_type IN (''cash'',''card'',''transfer'',''other'')),
            status           VARCHAR(50) DEFAULT ''beklemede''
                             CHECK (status IN (''beklemede'',''onaylandi'',''odeme_alindi'',''kargoya_verildi'',''teslim_edildi'',''iptal'')),
            note             TEXT,
            created_at       TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at       TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )', NEW.id);

    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%s_orders_status     ON "%s_orders"(status)',           NEW.id, NEW.id);
    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%s_orders_created_at ON "%s_orders"(created_at DESC)', NEW.id, NEW.id);

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_create_user_orders_table ON users;
CREATE TRIGGER trigger_create_user_orders_table
    AFTER INSERT ON users FOR EACH ROW
    EXECUTE FUNCTION create_user_orders_table();

-- Mevcut kullanıcılar için tabloları hemen oluştur
DO $$ DECLARE r RECORD; BEGIN
  FOR r IN SELECT id FROM users WHERE role = 'user' LOOP
    EXECUTE format('
        CREATE TABLE IF NOT EXISTS "%s_orders" (
            id               SERIAL PRIMARY KEY,
            customer_name    TEXT,
            customer_phone   TEXT,
            delivery_address TEXT,
            products         TEXT,
            payment_type     VARCHAR(50) DEFAULT ''other''
                             CHECK (payment_type IN (''cash'',''card'',''transfer'',''other'')),
            status           VARCHAR(50) DEFAULT ''beklemede''
                             CHECK (status IN (''beklemede'',''onaylandi'',''odeme_alindi'',''kargoya_verildi'',''teslim_edildi'',''iptal'')),
            note             TEXT,
            created_at       TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at       TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )', r.id);
    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%s_orders_status     ON "%s_orders"(status)',           r.id, r.id);
    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%s_orders_created_at ON "%s_orders"(created_at DESC)', r.id, r.id);
  END LOOP;
END; $$;
`,

// ═══════════════════════════════════════════════════════════════════════════
// 12. EVOLUTION API BAĞLANTI DURUMU
//     phone_numbers tablosuna bağlantı durumu kolonları eklenir.
//     n8n connection.update webhook → /api/messages/connection-update
//     API key ile phone_number belirlenir, durum güncellenir.
// ═══════════════════════════════════════════════════════════════════════════
`
ALTER TABLE phone_numbers ADD COLUMN IF NOT EXISTS connection_status        VARCHAR(20) DEFAULT 'unknown'
    CHECK (connection_status IN ('open','connecting','refused','close','unknown'));
ALTER TABLE phone_numbers ADD COLUMN IF NOT EXISTS connection_status_reason  INTEGER;
ALTER TABLE phone_numbers ADD COLUMN IF NOT EXISTS connection_status_at      TIMESTAMP;
`,

// ═══════════════════════════════════════════════════════════════════════════
// 13. UNREAD COUNT KOLONU — {id}_people.unread_count
//     Kişi başına okunmamış mesaj sayısını DB'de saklar.
//     - Gelen mesajda +1, mark-read'de 0'a sıfırlar.
//     - getNotificationCounts artık SUM(unread_count) ile sorgu yapar.
// ═══════════════════════════════════════════════════════════════════════════
`
DO $$ DECLARE r RECORD; BEGIN
  FOR r IN SELECT id FROM users WHERE role = 'user' LOOP
    -- unread_count kolonu ekle
    EXECUTE format(
      'ALTER TABLE IF EXISTS %I ADD COLUMN IF NOT EXISTS unread_count INTEGER NOT NULL DEFAULT 0',
      r.id || '_people'
    );

    -- Backfill: okunmamış mesaj sayısını chat tablosundan hesapla
    EXECUTE format(
      'UPDATE %I p SET unread_count = (
         SELECT COUNT(*) FROM %I c
         WHERE c.person_id = p.id
           AND c.direction = ''in''
           AND (c.mesaj_durumu IS NULL OR c.mesaj_durumu != ''read'')
       )',
      r.id || '_people', r.id || '_chat'
    );

    -- Index: SUM(unread_count) sorgularını hızlandır
    EXECUTE format(
      'CREATE INDEX IF NOT EXISTS %I ON %I(unread_count) WHERE unread_count > 0',
      'idx_' || r.id || '_people_unread', r.id || '_people'
    );
  END LOOP;
END; $$;
`,

// ═══════════════════════════════════════════════════════════════════════════
// 14. NOTIFICATIONS — Global bildirim tablosu (Faz 4)
//     Her bildirim tipi (mesaj, talep, hat, sistem) buraya yazılır.
//     DB-kalıcı; localStorage bağımlılığı ortadan kalkar.
// ═══════════════════════════════════════════════════════════════════════════
`
CREATE TABLE IF NOT EXISTS notifications (
  id                BIGSERIAL PRIMARY KEY,
  user_id           INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type              VARCHAR(40)  NOT NULL,
  severity          VARCHAR(10)  NOT NULL DEFAULT 'info'
                    CHECK (severity IN ('info','warn','error','critical')),
  title             VARCHAR(200) NOT NULL,
  body              VARCHAR(500),
  metadata          JSONB,
  action_url        VARCHAR(300),
  read_at           TIMESTAMPTZ,
  dismissed_at      TIMESTAMPTZ,
  delivered_channels TEXT[] DEFAULT '{}',
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_unread
  ON notifications(user_id, created_at DESC)
  WHERE dismissed_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_notifications_user_created
  ON notifications(user_id, created_at DESC);
`,

// ═══════════════════════════════════════════════════════════════════════════
// 15. USER_DEVICES — Çoklu sekme/cihaz takibi (Faz 6)
//     Kullanıcının aktif socket bağlantılarını izler.
//     online/offline kararı ve cross-tab koordinasyonu için kullanılır.
// ═══════════════════════════════════════════════════════════════════════════
`
CREATE TABLE IF NOT EXISTS user_devices (
  id             BIGSERIAL PRIMARY KEY,
  user_id        INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  socket_id      VARCHAR(80) UNIQUE,
  device_label   VARCHAR(120),
  user_agent     TEXT,
  focused        BOOLEAN DEFAULT FALSE,
  viewing_session VARCHAR(120),
  last_seen_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_devices_user_id ON user_devices(user_id);
CREATE INDEX IF NOT EXISTS idx_user_devices_socket_id ON user_devices(socket_id);
`,

// ═══════════════════════════════════════════════════════════════════════════
// 16. USER_PREFERENCES — Bildirim tip tercihleri, sessiz saat, kişi mute (Faz 8)
// ═══════════════════════════════════════════════════════════════════════════
`
ALTER TABLE user_preferences
  ADD COLUMN IF NOT EXISTS notify_types JSONB DEFAULT '{
    "message":      {"in_app": true,  "desktop": true,  "sound": true,  "push": true},
    "ticket":       {"in_app": true,  "desktop": true,  "sound": true,  "push": true},
    "connection":   {"in_app": true,  "desktop": true,  "sound": false, "push": true},
    "webhook_error":{"in_app": true,  "desktop": false, "sound": false, "push": false}
  }'::jsonb,
  ADD COLUMN IF NOT EXISTS quiet_hours_start TIME,
  ADD COLUMN IF NOT EXISTS quiet_hours_end   TIME,
  ADD COLUMN IF NOT EXISTS muted_sessions    TEXT[] DEFAULT '{}';
`,

// ═══════════════════════════════════════════════════════════════════════════
// 17. UNREAD_COUNT TRIGGER DÜZELTME — Migration 13 sonrası oluşturulan
//     kullanıcıların {id}_people tablosunda unread_count eksik kalıyordu.
//     Tüm mevcut kullanıcılar için idempotent ALTER TABLE çalıştırır.
// ═══════════════════════════════════════════════════════════════════════════
`
DO $$ DECLARE r RECORD; BEGIN
  FOR r IN SELECT id FROM users WHERE role = 'user' LOOP
    EXECUTE format(
      'ALTER TABLE IF EXISTS %I ADD COLUMN IF NOT EXISTS unread_count INTEGER NOT NULL DEFAULT 0',
      r.id || '_people'
    );
    EXECUTE format(
      'CREATE INDEX IF NOT EXISTS %I ON %I(unread_count) WHERE unread_count > 0',
      'idx_' || r.id || '_people_unread', r.id || '_people'
    );
  END LOOP;
END; $$;
`,

// ═══════════════════════════════════════════════════════════════════════════
// 18. SENDER_TYPE 'self' — Evolution QR hatlarında telefondan/Telegram'dan
//     gönderilen mesajlar için yeni gönderici tipi eklendi.
//     Mevcut CHECK kısıtı DROP → yenisi eklenir (idempotent).
// ═══════════════════════════════════════════════════════════════════════════
`
DO $$ DECLARE r RECORD; BEGIN
  FOR r IN SELECT id FROM users WHERE role = 'user' LOOP
    -- Eski CHECK kısıtını kaldır (constraint adı otomatik atanmış olabilir)
    EXECUTE format(
      'ALTER TABLE IF EXISTS %I DROP CONSTRAINT IF EXISTS %I',
      r.id || '_chat',
      r.id || '_chat_sender_type_check'
    );
    -- Yeni CHECK kısıtını ekle ('self' dahil)
    EXECUTE format(
      'ALTER TABLE IF EXISTS %I ADD CONSTRAINT %I CHECK (sender_type IN (''customer'',''agent'',''ai'',''self''))',
      r.id || '_chat',
      r.id || '_chat_sender_type_check'
    );
  END LOOP;
END; $$;
`,

// ═══════════════════════════════════════════════════════════════════════════
// 19. EVOLUTION API — phone_numbers'a instance bilgileri eklenir
// ═══════════════════════════════════════════════════════════════════════════
`
ALTER TABLE phone_numbers ADD COLUMN IF NOT EXISTS evolution_instance_name VARCHAR(100);
ALTER TABLE phone_numbers ADD COLUMN IF NOT EXISTS evolution_instance_key  VARCHAR(255);
CREATE UNIQUE INDEX IF NOT EXISTS idx_phone_numbers_evolution_instance ON phone_numbers(evolution_instance_name) WHERE evolution_instance_name IS NOT NULL;
`,

// ═══════════════════════════════════════════════════════════════════════════
// 20. EVOLUTION API — users'a max_evolution_lines limiti eklenir
// ═══════════════════════════════════════════════════════════════════════════
`
ALTER TABLE users ADD COLUMN IF NOT EXISTS max_evolution_lines INTEGER DEFAULT 1;
`,

// ═══════════════════════════════════════════════════════════════════════════
// 21. phone_numbers.webhook — NOT NULL kısıtını kaldır (evolution_qr hatlarda
//     webhook URL gerekmez; NULL bırakılabilir).
// ═══════════════════════════════════════════════════════════════════════════
`
ALTER TABLE phone_numbers ALTER COLUMN webhook DROP NOT NULL;
`,

// ═══════════════════════════════════════════════════════════════════════════
// 22. Eski rollback bug'ı sebebiyle evolution_instance_name'i NULL kalan
//     yarım kalmış evolution_qr hatlarını sil. Bu hatlar Evolution tarafında
//     karşılığı olmayan ölü kayıtlardır ve max_evolution_lines limitini
//     yanlış doldururlar.
// ═══════════════════════════════════════════════════════════════════════════
`
DELETE FROM phone_numbers
 WHERE connection_type = 'evolution_qr'
   AND evolution_instance_name IS NULL;
`,

// ═══════════════════════════════════════════════════════════════════════════
// 23. system_settings — admin panel üzerinden yönetilen global key-value ayarlar.
//     İlk key: evolution_debug_mirror_all (tüm Evolution webhook'larını debug
//     URL'ine aynalar).
// ═══════════════════════════════════════════════════════════════════════════
`
CREATE TABLE IF NOT EXISTS system_settings (
  key        VARCHAR(100) PRIMARY KEY,
  value      JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL
);
INSERT INTO system_settings (key, value) VALUES ('evolution_debug_mirror_all', 'false'::jsonb)
  ON CONFLICT (key) DO NOTHING;
`,

// ═══════════════════════════════════════════════════════════════════════════
// 24. EVOLUTION HISTORY SYNC — {id}_people tablosuna geçmiş senkron kolonları
//     history_synced_at  → null ise kişi hiç senkron edilmemiş (UI: gri göster)
//     history_exhausted  → true ise Evolution'da da daha eski mesaj yok
//     profile_pic_url    → Evolution fetchProfilePictureUrl sonucu (şifreli)
//     is_group           → @g.us konuşması (grup), UI badge için
// ═══════════════════════════════════════════════════════════════════════════
`
DO $$
DECLARE r RECORD;
BEGIN
  FOR r IN SELECT id FROM users WHERE role = 'user' LOOP
    EXECUTE format(
      'ALTER TABLE IF EXISTS %I ADD COLUMN IF NOT EXISTS history_synced_at TIMESTAMP NULL',
      r.id || '_people'
    );
    EXECUTE format(
      'ALTER TABLE IF EXISTS %I ADD COLUMN IF NOT EXISTS history_exhausted BOOLEAN NOT NULL DEFAULT FALSE',
      r.id || '_people'
    );
    EXECUTE format(
      'ALTER TABLE IF EXISTS %I ADD COLUMN IF NOT EXISTS profile_pic_url TEXT NULL',
      r.id || '_people'
    );
    EXECUTE format(
      'ALTER TABLE IF EXISTS %I ADD COLUMN IF NOT EXISTS is_group BOOLEAN NOT NULL DEFAULT FALSE',
      r.id || '_people'
    );
    -- Mevcut kayıtları session_id suffix'ine göre backfill et (geçmişte
    -- @g.us skip ediliyordu, teoride hiç kayıt yok ama idempotent olsun).
    EXECUTE format(
      'UPDATE %I SET is_group = TRUE WHERE session_id LIKE ''%%@g.us'' AND is_group = FALSE',
      r.id || '_people'
    );
  END LOOP;
END $$;
`,

];

async function runMigrations() {
  const client = await pool.connect();
  try {
    console.log('🔌 Veritabanına bağlanıldı');
    for (let i = 0; i < migrations.length; i++) {
      try {
        await client.query(migrations[i]);
        console.log(`✅ Migration ${i + 1}/${migrations.length} tamamlandı`);
      } catch (err) {
        if (err.code === '42P07' || err.code === '42710' || err.code === '23505') {
          console.log(`⚠️  Migration ${i + 1} zaten mevcut, atlandı`);
        } else {
          console.error(`❌ Migration ${i + 1} hatası:`, err.message);
          throw err;
        }
      }
    }
    console.log('\n🎉 Tüm migration\'lar başarıyla tamamlandı!');

    // ── Mevcut kullanıcılara eksik DEK ata ──
    if (process.env.ENCRYPTION_MASTER_KEY) {
      const { generateEncryptedDEK } = require('./utils/encryption');
      const noKey = await client.query(
        'SELECT id FROM users WHERE encryption_key IS NULL'
      );
      if (noKey.rows.length > 0) {
        console.log(`\n🔑 ${noKey.rows.length} kullanıcıya şifreleme anahtarı atanıyor...`);
        for (const row of noKey.rows) {
          const encDek = generateEncryptedDEK();
          await client.query(
            'UPDATE users SET encryption_key = $1 WHERE id = $2',
            [encDek, row.id]
          );
          console.log(`  ✅ User ${row.id} → DEK atandı`);
        }
        console.log('🔑 Tüm kullanıcılara şifreleme anahtarı atandı!');
      } else {
        console.log('\n🔑 Tüm kullanıcıların şifreleme anahtarı mevcut.');
      }
    } else {
      console.log('\n⚠️  ENCRYPTION_MASTER_KEY tanımlanmamış — DEK ataması atlanıyor.');
    }

    // ── Mevcut kullanıcıların webhook bilgilerini phone_numbers'a taşı ──
    console.log('\n📞 Mevcut kullanıcıların webhook bilgileri phone_numbers tablosuna taşınıyor...');
    const usersWithWebhook = await client.query(
      `SELECT id, webhook, connection_type, api_key_hash, api_key_prefix
       FROM users WHERE webhook IS NOT NULL AND webhook != '' AND role = 'user'`
    );

    let migratedCount = 0;
    for (const user of usersWithWebhook.rows) {
      // Zaten taşınmış mı kontrol et
      const existing = await client.query(
        'SELECT id FROM phone_numbers WHERE user_id = $1',
        [user.id]
      );

      if (existing.rows.length === 0) {
        const result = await client.query(
          `INSERT INTO phone_numbers (user_id, name, webhook, connection_type, api_key_hash, api_key_prefix)
           VALUES ($1, 'Ana Hat', $2, $3, $4, $5)
           RETURNING id`,
          [user.id, user.webhook, user.connection_type || 'whatsapp_business', user.api_key_hash, user.api_key_prefix]
        );
        const phoneNumberId = result.rows[0].id;

        // Mevcut people kayıtlarını bu phone_number'a bağla
        await client.query(
          `UPDATE "${user.id}_people" SET phone_number_id = $1 WHERE phone_number_id IS NULL`,
          [phoneNumberId]
        );

        console.log(`  ✅ User ${user.id} → phone_number ${phoneNumberId} ("Ana Hat") oluşturuldu`);
        migratedCount++;
      }
    }
    if (migratedCount > 0) {
      console.log(`📞 ${migratedCount} kullanıcının webhook bilgisi taşındı.`);
    } else {
      console.log('📞 Tüm kullanıcıların phone_numbers kaydı zaten mevcut.');
    }
  } finally {
    client.release();
    await pool.end();
  }
}

runMigrations().catch(err => {
  console.error('Migration başarısız:', err);
  process.exit(1);
});
