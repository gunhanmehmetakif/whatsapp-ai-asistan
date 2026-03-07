-- ============================================================
-- Migration: _chat tablolarına yanıtlama (reply) desteği ekle
-- Tarih: 2026-02-28
-- Neden: WhatsApp'ta bir mesajı seçerek yanıtlama özelliği.
--        context_id ile orijinal mesaj bulunup snapshot tutulur;
--        mesaj silinse bile alıntı görünümü bozulmaz.
-- ============================================================

-- Tüm kullanıcıların _chat tablolarına iki kolon ekle
DO $$
DECLARE
    user_record RECORD;
BEGIN
    FOR user_record IN SELECT id FROM users WHERE role = 'user' LOOP

        -- replied_to_id: DB içinde orijinal mesaja self-FK (silinince NULL olur)
        BEGIN
            EXECUTE format(
                'ALTER TABLE "%s_chat"
                 ADD COLUMN IF NOT EXISTS replied_to_id INTEGER
                     REFERENCES "%s_chat"(id) ON DELETE SET NULL',
                user_record.id, user_record.id
            );
            RAISE NOTICE 'replied_to_id eklendi: %_chat', user_record.id;
        EXCEPTION WHEN OTHERS THEN
            RAISE NOTICE 'replied_to_id hata user %: %', user_record.id, SQLERRM;
        END;

        -- replied_to_snapshot: orijinal mesajın anlık görüntüsü (silinse bile göster)
        -- Format: { "direction": "in|out", "mesaj": "...", "mesaj_turu": "text|image|video|audio|file", "file_id": "..." }
        BEGIN
            EXECUTE format(
                'ALTER TABLE "%s_chat"
                 ADD COLUMN IF NOT EXISTS replied_to_snapshot JSONB DEFAULT NULL',
                user_record.id
            );
            RAISE NOTICE 'replied_to_snapshot eklendi: %_chat', user_record.id;
        EXCEPTION WHEN OTHERS THEN
            RAISE NOTICE 'replied_to_snapshot hata user %: %', user_record.id, SQLERRM;
        END;

        -- Index: replied_to_id üzerinden sorgular için
        BEGIN
            EXECUTE format(
                'CREATE INDEX IF NOT EXISTS idx_%s_chat_replied_to_id
                 ON "%s_chat"(replied_to_id)
                 WHERE replied_to_id IS NOT NULL',
                user_record.id, user_record.id
            );
        EXCEPTION WHEN OTHERS THEN
            RAISE NOTICE 'Index hata user %: %', user_record.id, SQLERRM;
        END;

    END LOOP;
END $$;

-- Kontrol sorgusu (çalıştır ve iki kolon görünmeli):
-- SELECT column_name, data_type FROM information_schema.columns
-- WHERE table_name = '6_chat'
-- AND column_name IN ('replied_to_id', 'replied_to_snapshot');
