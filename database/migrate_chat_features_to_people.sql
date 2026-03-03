-- ========================================
-- MEVCUT KULLANICILARIN TABLOLARINI GÜNCELLEME
-- ========================================
-- Tarih: 2026-02-11
-- Amaç: Yeni özellikler için mevcut kullanıcıların tablolarına kolonlar ekle
-- Özellikler: 
--   - is_archived, is_muted, is_pinned, is_blocked (people tablosu)
--   - whatsapp_message_id (chat tablosu)
--   - mesaj_durumu nullable (chat tablosu)

-- ADIM 1: Tüm user role'lü kullanıcıları al ve tabloları güncelle
DO $$
DECLARE
    user_record RECORD;
    table_name TEXT;
BEGIN
    FOR user_record IN SELECT id FROM users WHERE role = 'user' LOOP
        
        -- {user_id}_people tablosunu güncelle
        table_name := user_record.id || '_people';
        
        -- is_archived kolonu ekle
        EXECUTE format('ALTER TABLE "%s" ADD COLUMN IF NOT EXISTS is_archived BOOLEAN DEFAULT FALSE', table_name);
        
        -- is_muted kolonu ekle
        EXECUTE format('ALTER TABLE "%s" ADD COLUMN IF NOT EXISTS is_muted BOOLEAN DEFAULT FALSE', table_name);
        
        -- is_pinned kolonu ekle
        EXECUTE format('ALTER TABLE "%s" ADD COLUMN IF NOT EXISTS is_pinned BOOLEAN DEFAULT FALSE', table_name);
        
        -- is_blocked kolonu ekle
        EXECUTE format('ALTER TABLE "%s" ADD COLUMN IF NOT EXISTS is_blocked BOOLEAN DEFAULT FALSE', table_name);
        
        -- archived_at kolonu ekle
        EXECUTE format('ALTER TABLE "%s" ADD COLUMN IF NOT EXISTS archived_at TIMESTAMP NULL', table_name);
        
        -- muted_at kolonu ekle
        EXECUTE format('ALTER TABLE "%s" ADD COLUMN IF NOT EXISTS muted_at TIMESTAMP NULL', table_name);
        
        -- pinned_at kolonu ekle
        EXECUTE format('ALTER TABLE "%s" ADD COLUMN IF NOT EXISTS pinned_at TIMESTAMP NULL', table_name);
        
        -- blocked_at kolonu ekle
        EXECUTE format('ALTER TABLE "%s" ADD COLUMN IF NOT EXISTS blocked_at TIMESTAMP NULL', table_name);
        
        RAISE NOTICE 'Güncellendi: %_people tablosu', user_record.id;
        
        -- {user_id}_chat tablosunu güncelle
        table_name := user_record.id || '_chat';
        
        -- whatsapp_message_id kolonu ekle
        EXECUTE format('ALTER TABLE "%s" ADD COLUMN IF NOT EXISTS whatsapp_message_id VARCHAR(255) UNIQUE', table_name);
        
        -- whatsapp_message_id için index ekle
        EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%s_whatsapp_message_id ON "%s"(whatsapp_message_id)', user_record.id, table_name);
        
        -- mesaj_durumu kolonunu nullable yap (CHECK constraint'i kaldır ve yeniden ekle)
        BEGIN
            -- Önce constraint'i kaldır (varsa)
            EXECUTE format('ALTER TABLE "%s" DROP CONSTRAINT IF EXISTS %s_mesaj_durumu_check', table_name, table_name);
            
            -- mesaj_durumu'nu nullable yap (DEFAULT'u kaldır)
            EXECUTE format('ALTER TABLE "%s" ALTER COLUMN mesaj_durumu DROP DEFAULT', table_name);
            EXECUTE format('ALTER TABLE "%s" ALTER COLUMN mesaj_durumu DROP NOT NULL', table_name);
            
            -- Yeni CHECK constraint ekle (null'a izin veren)
            EXECUTE format('ALTER TABLE "%s" ADD CONSTRAINT %s_mesaj_durumu_check CHECK (mesaj_durumu IS NULL OR mesaj_durumu IN (''sent'', ''delivered'', ''read'', ''failed''))', table_name, table_name);
            
        EXCEPTION WHEN OTHERS THEN
            RAISE NOTICE 'mesaj_durumu güncellemesi atlandı (zaten nullable olabilir): %', table_name;
        END;
        
        RAISE NOTICE 'Güncellendi: %_chat tablosu', user_record.id;
        
    END LOOP;
    
    RAISE NOTICE '✅ Tamamlandı: Tüm kullanıcı tabloları güncellendi';
END $$;

-- ========================================
-- DOĞRULAMA SORULARI
-- ========================================
-- Bir kullanıcının people tablosunu kontrol et:
-- SELECT column_name, data_type, is_nullable 
-- FROM information_schema.columns 
-- WHERE table_name = '6_people' 
-- ORDER BY ordinal_position;

-- Bir kullanıcının chat tablosunu kontrol et:
-- SELECT column_name, data_type, is_nullable 
-- FROM information_schema.columns 
-- WHERE table_name = '6_chat' 
-- ORDER BY ordinal_position;
