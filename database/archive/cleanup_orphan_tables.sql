-- ========================================
-- ORPHAN TABLO TEMİZLEME
-- ========================================
-- Tarih: 2026-02-24
-- Amaç: Silinmiş kullanıcıların geride bıraktığı tabloları temizle
-- Silinen kullanıcı ID'leri: 7, 8, 9
-- Mevcut kullanıcılar: 2 (admin), 3, 6, 10

-- Kullanıcı 7'nin tabloları
DROP TABLE IF EXISTS "7_chat" CASCADE;
DROP TABLE IF EXISTS "7_files" CASCADE;
DROP TABLE IF EXISTS "7_people" CASCADE;
DROP FUNCTION IF EXISTS update_7_people_last_message() CASCADE;

-- Kullanıcı 8'in tabloları
DROP TABLE IF EXISTS "8_chat" CASCADE;
DROP TABLE IF EXISTS "8_files" CASCADE;
DROP TABLE IF EXISTS "8_people" CASCADE;
DROP FUNCTION IF EXISTS update_8_people_last_message() CASCADE;

-- Kullanıcı 9'un tabloları
DROP TABLE IF EXISTS "9_chat" CASCADE;
DROP TABLE IF EXISTS "9_files" CASCADE;
DROP TABLE IF EXISTS "9_people" CASCADE;
DROP FUNCTION IF EXISTS update_9_people_last_message() CASCADE;

-- Doğrulama: Kalan {user_id}_ tablolarını listele
SELECT table_name 
FROM information_schema.tables 
WHERE table_schema = 'public'
  AND table_name ~ '^\d+_'
ORDER BY table_name;
