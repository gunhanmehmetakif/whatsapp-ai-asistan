-- ============================================================
-- Migration: _chat tablolarına metadata kolonu ekle
-- Tarih: 2026-02-28
-- Neden: Konum mesajları (lat/lng) ve geleceke genişlemeler için
--        JSONB metadata kolonu ekleniyor.
-- ============================================================

DO $$
DECLARE
    user_record RECORD;
BEGIN
    FOR user_record IN SELECT id FROM users WHERE role = 'user' LOOP

        -- metadata kolonu ekle (zaten varsa IF NOT EXISTS ile atla)
        BEGIN
            EXECUTE format(
                'ALTER TABLE "%s_chat" ADD COLUMN IF NOT EXISTS metadata JSONB NOT NULL DEFAULT ''{}''',
                user_record.id
            );
            RAISE NOTICE 'metadata kolonu eklendi: %_chat', user_record.id;
        EXCEPTION WHEN OTHERS THEN
            RAISE NOTICE 'metadata hata user %: %', user_record.id, SQLERRM;
        END;

    END LOOP;
END $$;

-- Kontrol:
-- SELECT column_name, data_type FROM information_schema.columns
-- WHERE table_name = '6_chat' AND column_name = 'metadata';
