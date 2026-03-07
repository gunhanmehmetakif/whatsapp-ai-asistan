-- ============================================================
-- Migration: _chat tablolarına 'sticker' mesaj türü desteği
-- Tarih: 2026-02-28
-- Neden: WhatsApp'tan gelen sticker mesajlarını kaydetmek için
--        mesaj_turu CHECK kısıtlaması güncelleniyor.
--        Sticker, image/webp formatında base64 ile gelir, dosya
--        olarak kaydedilir — tıpkı image gibi.
-- ============================================================

DO $$
DECLARE
    user_record RECORD;
    constraint_name TEXT;
BEGIN
    FOR user_record IN SELECT id FROM users WHERE role = 'user' LOOP

        constraint_name := user_record.id || '_chat_mesaj_turu_check';

        BEGIN
            -- Eski kısıtlamayı kaldır
            EXECUTE format(
                'ALTER TABLE "%s_chat" DROP CONSTRAINT IF EXISTS "%s"',
                user_record.id, constraint_name
            );
            -- Yeni kısıtlamayı ekle (sticker dahil)
            EXECUTE format(
                'ALTER TABLE "%s_chat" ADD CONSTRAINT "%s"
                 CHECK (mesaj_turu IN (''text'', ''image'', ''file'', ''video'', ''audio'', ''template'', ''location'', ''sticker''))',
                user_record.id, constraint_name
            );
            RAISE NOTICE 'CHECK güncellendi: %_chat', user_record.id;
        EXCEPTION WHEN OTHERS THEN
            RAISE NOTICE 'Hata user %: %', user_record.id, SQLERRM;
        END;

    END LOOP;
END $$;

-- Kontrol sorgusu:
-- SELECT conname, pg_get_constraintdef(oid)
-- FROM pg_constraint
-- WHERE conname = '6_chat_mesaj_turu_check';
