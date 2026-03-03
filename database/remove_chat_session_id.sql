-- ============================================================
-- Migration: _chat tablosundan session_id kolonu kaldır
-- Tarih: 2026-02-28
-- Neden: person_id FK zaten mevcut; session_id _people tablosunda tutuluyor.
--        Normalizasyon, veri tutarlılığı ve performans için gereksiz kopya kaldırılıyor.
-- ============================================================

-- ADIM 1: Trigger fonksiyonlarını güncelle
-- (Bu fonksiyonlar create_user_chat_tables / create_user_chat_tables_for_id içinde dinamik üretilir)
-- Mevcut tüm kullanıcılar için trigger'ı yeniden oluştur
DO $$
DECLARE
    user_record RECORD;
BEGIN
    FOR user_record IN SELECT id FROM users WHERE role = 'user' LOOP
        -- Eski trigger'ı düşür
        BEGIN
            EXECUTE format(
                'DROP TRIGGER IF EXISTS trigger_update_last_message ON "%s_chat"',
                user_record.id
            );
        EXCEPTION WHEN OTHERS THEN
            RAISE NOTICE 'Trigger drop error user %: %', user_record.id, SQLERRM;
        END;

        -- Güncel trigger fonksiyonunu oluştur (person_id kullanır)
        BEGIN
            EXECUTE format($func$
                CREATE OR REPLACE FUNCTION update_%s_people_last_message()
                RETURNS TRIGGER AS $trigger$
                BEGIN
                    IF NEW.direction = 'in' AND NEW.person_id IS NOT NULL THEN
                        UPDATE "%s_people"
                        SET
                            last_message_at = NEW.zaman,
                            updated_at      = NOW()
                        WHERE id = NEW.person_id;
                    END IF;
                    RETURN NEW;
                END;
                $trigger$ LANGUAGE plpgsql;
            $func$, user_record.id, user_record.id);
        EXCEPTION WHEN OTHERS THEN
            RAISE NOTICE 'Function create error user %: %', user_record.id, SQLERRM;
        END;

        -- Trigger'ı yeniden oluştur
        BEGIN
            EXECUTE format(
                'CREATE TRIGGER trigger_update_last_message
                 AFTER INSERT ON "%s_chat"
                 FOR EACH ROW
                 EXECUTE FUNCTION update_%s_people_last_message()',
                user_record.id, user_record.id
            );
        EXCEPTION WHEN OTHERS THEN
            RAISE NOTICE 'Trigger create error user %: %', user_record.id, SQLERRM;
        END;
    END LOOP;
END $$;

-- ADIM 2: Tüm kullanıcıların _chat tablolarından session_id kolonu kaldır
DO $$
DECLARE
    user_record RECORD;
BEGIN
    FOR user_record IN SELECT id FROM users WHERE role = 'user' LOOP
        BEGIN
            EXECUTE format(
                'ALTER TABLE "%s_chat" DROP COLUMN IF EXISTS session_id',
                user_record.id
            );
            RAISE NOTICE 'session_id kaldırıldı: %_chat', user_record.id;
        EXCEPTION WHEN OTHERS THEN
            RAISE NOTICE 'Kolon kaldırma hatası user %: %', user_record.id, SQLERRM;
        END;
    END LOOP;
END $$;

-- ADIM 3: chat_system.sql'daki ana fonksiyonları güncelle
-- (Yeni kullanıcı eklendiğinde oluşan tablolar artık session_id içermeyecek)
CREATE OR REPLACE FUNCTION create_user_chat_tables()
RETURNS TRIGGER AS $$
BEGIN
    -- Admin kullanıcılar için tablo oluşturma
    IF NEW.role = 'admin' THEN
        RETURN NEW;
    END IF;

    -- {user_id}_people tablosu oluştur
    EXECUTE format('
        CREATE TABLE IF NOT EXISTS "%s_people" (
            id SERIAL PRIMARY KEY,
            session_id VARCHAR(255) UNIQUE,
            "@lid"     VARCHAR(255) UNIQUE,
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
                                              CHECK (mesaj_turu IN (''text'', ''image'', ''file'', ''video'', ''audio'', ''template'')),
            mesaj                TEXT,
            mesaj_durumu         VARCHAR(20)  CHECK (mesaj_durumu IN (''sent'', ''delivered'', ''read'', ''failed'')),
            whatsapp_message_id  VARCHAR(255) UNIQUE,
            zaman                TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
            file_id              VARCHAR(255),
            reactions            JSONB        NOT NULL DEFAULT ''{}'',
            metadata             JSONB        NOT NULL DEFAULT ''{}''
        )', NEW.id, NEW.id);

    -- Performans indexleri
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

    EXECUTE format('
        CREATE INDEX IF NOT EXISTS idx_%s_files_file_id
        ON "%s_files"(file_id)
    ', NEW.id, NEW.id);

    EXECUTE format('
        CREATE INDEX IF NOT EXISTS idx_%s_files_message_id
        ON "%s_files"(message_id)
    ', NEW.id, NEW.id);

    -- Trigger fonksiyonu — person_id üzerinden günceller
    EXECUTE format($func$
        CREATE OR REPLACE FUNCTION update_%s_people_last_message()
        RETURNS TRIGGER AS $trigger$
        BEGIN
            IF NEW.direction = 'in' AND NEW.person_id IS NOT NULL THEN
                UPDATE "%s_people"
                SET
                    last_message_at = NEW.zaman,
                    updated_at      = NOW()
                WHERE id = NEW.person_id;
            END IF;
            RETURN NEW;
        END;
        $trigger$ LANGUAGE plpgsql;
    $func$, NEW.id, NEW.id);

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

-- Kontrol: migration sonrası doğrulama
-- SELECT table_name FROM information_schema.columns
-- WHERE column_name = 'session_id'
-- AND table_name LIKE '%_chat';
-- (Bu sorgu boş dönmeli)
