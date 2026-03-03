-- Sohbet Sistemi için Database Schema
-- users tablosuna webhook kolonu ekleme
ALTER TABLE users ADD COLUMN IF NOT EXISTS webhook VARCHAR(500);

COMMENT ON COLUMN users.webhook IS 'Kullanıcının mesaj göndereceği webhook URL';

-- Her kullanıcı için dinamik people ve chat tabloları oluşturacak fonksiyon
CREATE OR REPLACE FUNCTION create_user_chat_tables()
RETURNS TRIGGER AS $$
BEGIN
    -- Admin kullanıcılar için tablo oluşturma (admin'lerin chat'e ihtiyacı yok)
    IF NEW.role = 'admin' THEN
        RETURN NEW;
    END IF;

    -- {user_id}_people tablosu oluştur
    EXECUTE format('
        CREATE TABLE IF NOT EXISTS "%s_people" (
            id SERIAL PRIMARY KEY,
            session_id VARCHAR(255) UNIQUE NOT NULL,
            name VARCHAR(255),
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            bilgi TEXT,
            rol VARCHAR(100),
            last_message_at TIMESTAMP,
            is_favorite BOOLEAN DEFAULT FALSE,
            is_archived BOOLEAN DEFAULT FALSE,
            is_muted BOOLEAN DEFAULT FALSE,
            is_pinned BOOLEAN DEFAULT FALSE,
            is_blocked BOOLEAN DEFAULT FALSE,
            archived_at TIMESTAMP NULL,
            muted_at TIMESTAMP NULL,
            pinned_at TIMESTAMP NULL,
            blocked_at TIMESTAMP NULL
        )', NEW.id);

    -- session_id için index
    EXECUTE format('
        CREATE INDEX IF NOT EXISTS idx_%s_people_session_id 
        ON "%s_people"(session_id)
    ', NEW.id, NEW.id);

    -- {user_id}_chat tablosu oluştur (session_id YOK — person_id FK üzerinden)
    EXECUTE format('
        CREATE TABLE IF NOT EXISTS "%s_chat" (
            id                   SERIAL       PRIMARY KEY,
            person_id            INTEGER      NOT NULL REFERENCES "%s_people"(id) ON DELETE CASCADE,
            direction            VARCHAR(10)  NOT NULL CHECK (direction IN (''in'', ''out'')),
            mesaj_turu           VARCHAR(50)  NOT NULL DEFAULT ''text''
                                              CHECK (mesaj_turu IN (''text'', ''image'', ''file'', ''video'', ''audio'', ''template'', ''location'')),
            mesaj_durumu         VARCHAR(20)  CHECK (mesaj_durumu IN (''sent'', ''delivered'', ''read'', ''failed'')),
            whatsapp_message_id  VARCHAR(255) UNIQUE,
            zaman                TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
            file_id              VARCHAR(255),
            reactions            JSONB        NOT NULL DEFAULT ''{}'',
            replied_to_id        INTEGER      REFERENCES "%s_chat"(id) ON DELETE SET NULL,
            replied_to_snapshot  JSONB        DEFAULT NULL,
            metadata             JSONB        NOT NULL DEFAULT ''{}''
        )', NEW.id, NEW.id, NEW.id);

    -- Performans indexleri (session_id yerine person_id)
    EXECUTE format('
        CREATE INDEX IF NOT EXISTS idx_%s_chat_person_id 
        ON "%s_chat"(person_id)
    ', NEW.id, NEW.id);

    EXECUTE format('
        CREATE INDEX IF NOT EXISTS idx_%s_chat_zaman 
        ON "%s_chat"(zaman DESC)
    ', NEW.id, NEW.id);

    EXECUTE format('
        CREATE INDEX IF NOT EXISTS idx_%s_chat_person_zaman 
        ON "%s_chat"(person_id, zaman DESC)
    ', NEW.id, NEW.id);

    EXECUTE format('
        CREATE INDEX IF NOT EXISTS idx_%s_chat_whatsapp_message_id 
        ON "%s_chat"(whatsapp_message_id)
    ', NEW.id, NEW.id);

    -- {user_id}_files tablosu oluştur
    EXECUTE format('
        CREATE TABLE IF NOT EXISTS "%s_files" (
            id SERIAL PRIMARY KEY,
            file_id VARCHAR(255) UNIQUE NOT NULL,
            message_id INT,
            file_name VARCHAR(255) NOT NULL,
            original_name VARCHAR(255) NOT NULL,
            file_size BIGINT NOT NULL,
            file_type VARCHAR(100),
            file_ext VARCHAR(10),
            storage_path VARCHAR(500) NOT NULL,
            uploaded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            CONSTRAINT fk_%s_files_message FOREIGN KEY (message_id) 
                REFERENCES "%s_chat"(id) ON DELETE CASCADE
        )', NEW.id, NEW.id, NEW.id);

    -- Files tablosu indexleri
    EXECUTE format('
        CREATE INDEX IF NOT EXISTS idx_%s_files_file_id 
        ON "%s_files"(file_id)
    ', NEW.id, NEW.id);

    EXECUTE format('
        CREATE INDEX IF NOT EXISTS idx_%s_files_message_id 
        ON "%s_files"(message_id)
    ', NEW.id, NEW.id);
    -- Trigger fonksiyonu — person_id üzerinden günceller (session_id YOK)
    EXECUTE format('
        CREATE OR REPLACE FUNCTION update_%s_people_last_message()
        RETURNS TRIGGER AS $trigger$
        BEGIN
            IF NEW.direction = ''in'' AND NEW.person_id IS NOT NULL THEN
                UPDATE "%s_people"
                SET 
                    last_message_at = NEW.zaman,
                    updated_at = NOW()
                WHERE id = NEW.person_id;
            END IF;
            RETURN NEW;
        END;
        $trigger$ LANGUAGE plpgsql;
    ', NEW.id, NEW.id);

    EXECUTE format('
        DROP TRIGGER IF EXISTS trigger_update_last_message ON "%s_chat";
        CREATE TRIGGER trigger_update_last_message
        AFTER INSERT ON "%s_chat"
        FOR EACH ROW
        EXECUTE FUNCTION update_%s_people_last_message();
    ', NEW.id, NEW.id, NEW.id);

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Trigger: Yeni kullanıcı oluşturulduğunda otomatik tablo oluştur
DROP TRIGGER IF EXISTS trigger_create_user_chat_tables ON users;
CREATE TRIGGER trigger_create_user_chat_tables
    AFTER INSERT ON users
    FOR EACH ROW
    EXECUTE FUNCTION create_user_chat_tables();

-- Mevcut kullanıcılar için tabloları oluşturmak için helper fonksiyon
CREATE OR REPLACE FUNCTION create_chat_tables_for_existing_users()
RETURNS void AS $$
DECLARE
    user_record RECORD;
BEGIN
    -- Sadece role='user' olanlar için tablo oluştur
    FOR user_record IN SELECT id FROM users WHERE role = 'user' LOOP
        PERFORM create_user_chat_tables_for_id(user_record.id);
    END LOOP;
END;
$$ LANGUAGE plpgsql;

-- Belirli bir kullanıcı için tablo oluştur
CREATE OR REPLACE FUNCTION create_user_chat_tables_for_id(user_id INTEGER)
RETURNS void AS $$
DECLARE
    user_role VARCHAR(20);
BEGIN
    -- Kullanıcının rolünü kontrol et
    SELECT role INTO user_role FROM users WHERE id = user_id;
    
    -- Admin ise işlem yapma
    IF user_role = 'admin' THEN
        RETURN;
    END IF;

    -- {user_id}_people tablosu oluştur
    EXECUTE format('
        CREATE TABLE IF NOT EXISTS "%s_people" (
            id SERIAL PRIMARY KEY,
            session_id VARCHAR(255) UNIQUE NOT NULL,
            name VARCHAR(255),
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            bilgi TEXT,
            rol VARCHAR(100),
            last_message_at TIMESTAMP,
            is_favorite BOOLEAN DEFAULT FALSE,
            is_archived BOOLEAN DEFAULT FALSE,
            is_muted BOOLEAN DEFAULT FALSE,
            is_pinned BOOLEAN DEFAULT FALSE,
            is_blocked BOOLEAN DEFAULT FALSE,
            archived_at TIMESTAMP NULL,
            muted_at TIMESTAMP NULL,
            pinned_at TIMESTAMP NULL,
            blocked_at TIMESTAMP NULL
        )', user_id);

    EXECUTE format('
        CREATE INDEX IF NOT EXISTS idx_%s_people_session_id 
        ON "%s_people"(session_id)
    ', user_id, user_id);

    -- {user_id}_chat tablosu oluştur (session_id YOK — person_id FK üzerinden)
    EXECUTE format('
        CREATE TABLE IF NOT EXISTS "%s_chat" (
            id                   SERIAL       PRIMARY KEY,
            person_id            INTEGER      NOT NULL REFERENCES "%s_people"(id) ON DELETE CASCADE,
            direction            VARCHAR(10)  NOT NULL CHECK (direction IN (''in'', ''out'')),
            mesaj_turu           VARCHAR(50)  NOT NULL DEFAULT ''text''
                                              CHECK (mesaj_turu IN (''text'', ''image'', ''file'', ''video'', ''audio'', ''template'', ''location'')),
            mesaj_durumu         VARCHAR(20)  CHECK (mesaj_durumu IN (''sent'', ''delivered'', ''read'', ''failed'')),
            whatsapp_message_id  VARCHAR(255) UNIQUE,
            zaman                TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
            file_id              VARCHAR(255),
            reactions            JSONB        NOT NULL DEFAULT ''{}'',
            replied_to_id        INTEGER      REFERENCES "%s_chat"(id) ON DELETE SET NULL,
            replied_to_snapshot  JSONB        DEFAULT NULL,
            metadata             JSONB        NOT NULL DEFAULT ''{}''
        )', user_id, user_id, user_id);

    EXECUTE format('
        CREATE INDEX IF NOT EXISTS idx_%s_chat_person_id 
        ON "%s_chat"(person_id)
    ', user_id, user_id);

    EXECUTE format('
        CREATE INDEX IF NOT EXISTS idx_%s_chat_zaman 
        ON "%s_chat"(zaman DESC)
    ', user_id, user_id);

    EXECUTE format('
        CREATE INDEX IF NOT EXISTS idx_%s_chat_person_zaman 
        ON "%s_chat"(person_id, zaman DESC)
    ', user_id, user_id);

    EXECUTE format('
        CREATE INDEX IF NOT EXISTS idx_%s_chat_whatsapp_message_id 
        ON "%s_chat"(whatsapp_message_id)
    ', user_id, user_id);

    
    -- {user_id}_files tablosu oluştur
    EXECUTE format('
        CREATE TABLE IF NOT EXISTS "%s_files" (
            id SERIAL PRIMARY KEY,
            file_id VARCHAR(255) UNIQUE NOT NULL,
            message_id INT,
            file_name VARCHAR(255) NOT NULL,
            original_name VARCHAR(255) NOT NULL,
            file_size BIGINT NOT NULL,
            file_type VARCHAR(100),
            file_ext VARCHAR(10),
            storage_path VARCHAR(500) NOT NULL,
            uploaded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            CONSTRAINT fk_%s_files_message FOREIGN KEY (message_id) 
                REFERENCES "%s_chat"(id) ON DELETE CASCADE
        )', user_id, user_id, user_id);

    -- Files tablosu indexleri
    EXECUTE format('
        CREATE INDEX IF NOT EXISTS idx_%s_files_file_id 
        ON "%s_files"(file_id)
    ', user_id, user_id);

    EXECUTE format('
        CREATE INDEX IF NOT EXISTS idx_%s_files_message_id 
        ON "%s_files"(message_id)
    ', user_id, user_id);

    -- Trigger fonksiyonu — person_id üzerinden günceller
    EXECUTE format('
        CREATE OR REPLACE FUNCTION update_%s_people_last_message()
        RETURNS TRIGGER AS $trigger$
        BEGIN
            IF NEW.direction = ''in'' AND NEW.person_id IS NOT NULL THEN
                UPDATE "%s_people"
                SET 
                    last_message_at = NEW.zaman,
                    updated_at = NOW()
                WHERE id = NEW.person_id;
            END IF;
            RETURN NEW;
        END;
        $trigger$ LANGUAGE plpgsql;
    ', user_id, user_id);

    EXECUTE format('
        DROP TRIGGER IF EXISTS trigger_update_last_message ON "%s_chat";
        CREATE TRIGGER trigger_update_last_message
        AFTER INSERT ON "%s_chat"
        FOR EACH ROW
        EXECUTE FUNCTION update_%s_people_last_message();
    ', user_id, user_id, user_id);
END;
$$ LANGUAGE plpgsql;

-- Kullanım: Mevcut tüm kullanıcılar için chat tablolarını oluştur
-- SELECT create_chat_tables_for_existing_users();

COMMENT ON FUNCTION create_user_chat_tables IS 'Yeni kullanıcı oluşturulduğunda otomatik olarak {user_id}_people ve {user_id}_chat tablolarını oluşturur';
COMMENT ON FUNCTION create_chat_tables_for_existing_users IS 'Mevcut tüm kullanıcılar için chat tablolarını oluşturur';
COMMENT ON FUNCTION create_user_chat_tables_for_id IS 'Belirli bir kullanıcı ID için chat tablolarını oluşturur';