/**
 * Veritabanı Migration Scripti
 * Coolify terminalinden bir kez çalıştırın: node migrate.js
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

// ─── 1. INIT ────────────────────────────────────────────────────────────────
`
CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    email VARCHAR(100) UNIQUE NOT NULL,
    password VARCHAR(255) NOT NULL,
    role VARCHAR(20) DEFAULT 'user' CHECK (role IN ('admin', 'user')),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    last_login TIMESTAMP,
    is_active BOOLEAN DEFAULT true,
    connection_type VARCHAR(20) DEFAULT 'whatsapp_business'
        CHECK (connection_type IN ('whatsapp_business', 'evolution_qr'))
);
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_users_role  ON users(role);

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS user_number VARCHAR(6) UNIQUE,
  ADD COLUMN IF NOT EXISTS full_name VARCHAR(100),
  ADD COLUMN IF NOT EXISTS is_first_login BOOLEAN DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS password_changed_at TIMESTAMP;
`,

// ─── 2. CHAT SYSTEM ─────────────────────────────────────────────────────────
`
ALTER TABLE users ADD COLUMN IF NOT EXISTS webhook VARCHAR(500);

CREATE OR REPLACE FUNCTION create_user_chat_tables()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW.role = 'admin' THEN RETURN NEW; END IF;

    EXECUTE format('
        CREATE TABLE IF NOT EXISTS "%s_people" (
            id SERIAL PRIMARY KEY,
            session_id VARCHAR(255) UNIQUE NOT NULL,
            name VARCHAR(255),
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            bilgi TEXT, rol VARCHAR(100),
            last_message_at TIMESTAMP,
            is_favorite BOOLEAN DEFAULT FALSE,
            is_archived BOOLEAN DEFAULT FALSE,
            is_muted BOOLEAN DEFAULT FALSE,
            is_pinned BOOLEAN DEFAULT FALSE,
            is_blocked BOOLEAN DEFAULT FALSE,
            archived_at TIMESTAMP NULL, muted_at TIMESTAMP NULL,
            pinned_at TIMESTAMP NULL,   blocked_at TIMESTAMP NULL
        )', NEW.id);

    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%s_people_session_id ON "%s_people"(session_id)', NEW.id, NEW.id);

    EXECUTE format('
        CREATE TABLE IF NOT EXISTS "%s_chat" (
            id                   SERIAL PRIMARY KEY,
            person_id            INTEGER NOT NULL REFERENCES "%s_people"(id) ON DELETE CASCADE,
            direction            VARCHAR(10) NOT NULL CHECK (direction IN (''in'',''out'')),
            mesaj_turu           VARCHAR(50) NOT NULL DEFAULT ''text''
                                 CHECK (mesaj_turu IN (''text'',''image'',''file'',''video'',''audio'',''template'',''location'',''sticker'')),
            mesaj                TEXT,
            mesaj_durumu         VARCHAR(20) CHECK (mesaj_durumu IN (''sent'',''delivered'',''read'',''failed'')),
            whatsapp_message_id  VARCHAR(255) UNIQUE,
            zaman                TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            file_id              VARCHAR(255),
            reactions            JSONB NOT NULL DEFAULT ''{}'',
            replied_to_id        INTEGER REFERENCES "%s_chat"(id) ON DELETE SET NULL,
            replied_to_snapshot  JSONB DEFAULT NULL,
            metadata             JSONB NOT NULL DEFAULT ''{}''
        )', NEW.id, NEW.id, NEW.id);

    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%s_chat_person_id ON "%s_chat"(person_id)', NEW.id, NEW.id);
    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%s_chat_zaman ON "%s_chat"(zaman DESC)', NEW.id, NEW.id);
    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%s_chat_whatsapp_message_id ON "%s_chat"(whatsapp_message_id)', NEW.id, NEW.id);

    EXECUTE format('
        CREATE TABLE IF NOT EXISTS "%s_files" (
            id SERIAL PRIMARY KEY,
            file_id VARCHAR(255) UNIQUE NOT NULL,
            message_id INT,
            file_name VARCHAR(255) NOT NULL,
            original_name VARCHAR(255) NOT NULL,
            file_size BIGINT NOT NULL,
            file_type VARCHAR(100), file_ext VARCHAR(10),
            storage_path VARCHAR(500) NOT NULL,
            uploaded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            CONSTRAINT fk_%s_files_message FOREIGN KEY (message_id) REFERENCES "%s_chat"(id) ON DELETE CASCADE
        )', NEW.id, NEW.id, NEW.id);

    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%s_files_file_id ON "%s_files"(file_id)', NEW.id, NEW.id);

    EXECUTE format('
        CREATE OR REPLACE FUNCTION update_%s_people_last_message()
        RETURNS TRIGGER AS $t$
        BEGIN
            IF NEW.direction = ''in'' AND NEW.person_id IS NOT NULL THEN
                UPDATE "%s_people" SET last_message_at = NEW.zaman, updated_at = NOW() WHERE id = NEW.person_id;
            END IF;
            RETURN NEW;
        END;
        $t$ LANGUAGE plpgsql;
    ', NEW.id, NEW.id);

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

CREATE OR REPLACE FUNCTION create_user_chat_tables_for_id(user_id INTEGER)
RETURNS void AS $$
DECLARE user_role VARCHAR(20);
BEGIN
    SELECT role INTO user_role FROM users WHERE id = user_id;
    IF user_role = 'admin' THEN RETURN; END IF;

    EXECUTE format('
        CREATE TABLE IF NOT EXISTS "%s_people" (
            id SERIAL PRIMARY KEY,
            session_id VARCHAR(255) UNIQUE NOT NULL,
            name VARCHAR(255),
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            bilgi TEXT, rol VARCHAR(100),
            last_message_at TIMESTAMP,
            is_favorite BOOLEAN DEFAULT FALSE, is_archived BOOLEAN DEFAULT FALSE,
            is_muted BOOLEAN DEFAULT FALSE,    is_pinned BOOLEAN DEFAULT FALSE,
            is_blocked BOOLEAN DEFAULT FALSE,
            archived_at TIMESTAMP NULL, muted_at TIMESTAMP NULL,
            pinned_at TIMESTAMP NULL,   blocked_at TIMESTAMP NULL
        )', user_id);

    EXECUTE format('
        CREATE TABLE IF NOT EXISTS "%s_chat" (
            id                   SERIAL PRIMARY KEY,
            person_id            INTEGER NOT NULL REFERENCES "%s_people"(id) ON DELETE CASCADE,
            direction            VARCHAR(10) NOT NULL CHECK (direction IN (''in'',''out'')),
            mesaj_turu           VARCHAR(50) NOT NULL DEFAULT ''text''
                                 CHECK (mesaj_turu IN (''text'',''image'',''file'',''video'',''audio'',''template'',''location'',''sticker'')),
            mesaj                TEXT,
            mesaj_durumu         VARCHAR(20) CHECK (mesaj_durumu IN (''sent'',''delivered'',''read'',''failed'')),
            whatsapp_message_id  VARCHAR(255) UNIQUE,
            zaman                TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            file_id              VARCHAR(255),
            reactions            JSONB NOT NULL DEFAULT ''{}'',
            replied_to_id        INTEGER REFERENCES "%s_chat"(id) ON DELETE SET NULL,
            replied_to_snapshot  JSONB DEFAULT NULL,
            metadata             JSONB NOT NULL DEFAULT ''{}''
        )', user_id, user_id, user_id);

    EXECUTE format('
        CREATE TABLE IF NOT EXISTS "%s_files" (
            id SERIAL PRIMARY KEY,
            file_id VARCHAR(255) UNIQUE NOT NULL,
            message_id INT,
            file_name VARCHAR(255) NOT NULL,
            original_name VARCHAR(255) NOT NULL,
            file_size BIGINT NOT NULL,
            file_type VARCHAR(100), file_ext VARCHAR(10),
            storage_path VARCHAR(500) NOT NULL,
            uploaded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            CONSTRAINT fk_%s_files_message FOREIGN KEY (message_id) REFERENCES "%s_chat"(id) ON DELETE CASCADE
        )', user_id, user_id, user_id);

    EXECUTE format('
        CREATE OR REPLACE FUNCTION update_%s_people_last_message()
        RETURNS TRIGGER AS $t$
        BEGIN
            IF NEW.direction = ''in'' AND NEW.person_id IS NOT NULL THEN
                UPDATE "%s_people" SET last_message_at = NEW.zaman, updated_at = NOW() WHERE id = NEW.person_id;
            END IF;
            RETURN NEW;
        END;
        $t$ LANGUAGE plpgsql;
    ', user_id, user_id);

    EXECUTE format('
        DROP TRIGGER IF EXISTS trigger_update_last_message ON "%s_chat";
        CREATE TRIGGER trigger_update_last_message AFTER INSERT ON "%s_chat"
        FOR EACH ROW EXECUTE FUNCTION update_%s_people_last_message();
    ', user_id, user_id, user_id);
END;
$$ LANGUAGE plpgsql;
`,

// ─── 3. REFRESH TOKENS ──────────────────────────────────────────────────────
`
CREATE TABLE IF NOT EXISTS refresh_tokens (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash VARCHAR(255) NOT NULL,
    device_info TEXT DEFAULT '',
    ip_address VARCHAR(45) DEFAULT '',
    expires_at TIMESTAMP NOT NULL,
    revoked_at TIMESTAMP DEFAULT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user_id    ON refresh_tokens(user_id);
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_token_hash ON refresh_tokens(token_hash);
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_expires_at ON refresh_tokens(expires_at);

CREATE OR REPLACE FUNCTION cleanup_expired_refresh_tokens()
RETURNS INTEGER AS $$
DECLARE deleted_count INTEGER;
BEGIN
    DELETE FROM refresh_tokens WHERE expires_at < CURRENT_TIMESTAMP OR revoked_at IS NOT NULL;
    GET DIAGNOSTICS deleted_count = ROW_COUNT;
    RETURN deleted_count;
END;
$$ LANGUAGE plpgsql;
`,

// ─── 4. USER PREFERENCES ────────────────────────────────────────────────────
`
CREATE TABLE IF NOT EXISTS user_preferences (
    id SERIAL PRIMARY KEY,
    user_id INTEGER UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    theme VARCHAR(20) DEFAULT 'light',
    language VARCHAR(10) DEFAULT 'tr',
    notification_sound BOOLEAN DEFAULT true,
    desktop_notifications BOOLEAN DEFAULT true,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_user_preferences_user_id ON user_preferences(user_id);
`,

// ─── 5. PUSH SUBSCRIPTIONS ──────────────────────────────────────────────────
`
CREATE TABLE IF NOT EXISTS push_subscriptions (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    endpoint TEXT NOT NULL,
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, endpoint)
);
CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user_id ON push_subscriptions(user_id);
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
        // Mevcut constraint/index hataları normal — devam et
        if (err.code === '42P07' || err.code === '42710' || err.code === '23505') {
          console.log(`⚠️  Migration ${i + 1} zaten mevcut, atlandı`);
        } else {
          console.error(`❌ Migration ${i + 1} hatası:`, err.message);
          throw err;
        }
      }
    }
    console.log('\n🎉 Tüm migration\'lar başarıyla tamamlandı!');
  } finally {
    client.release();
    await pool.end();
  }
}

runMigrations().catch(err => {
  console.error('Migration başarısız:', err);
  process.exit(1);
});
