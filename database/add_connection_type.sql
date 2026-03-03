-- ========================================
-- KULLANICI BAĞLANTI TİPİ EKLEME + TEMİZLİK
-- ========================================
-- Tarih: 2026-02-24
-- Amaç: 1) connection_type kolonu ekle
--        2) Kullanılmayan username kolonunu sil

-- 1. connection_type kolonu ekle
ALTER TABLE users 
  ADD COLUMN IF NOT EXISTS connection_type VARCHAR(20) DEFAULT 'whatsapp_business'
    CHECK (connection_type IN ('whatsapp_business', 'evolution_qr'));

-- Mevcut tüm kullanıcıları varsayılan olarak 'whatsapp_business' tipine ata
UPDATE users SET connection_type = 'whatsapp_business' WHERE connection_type IS NULL;

-- 2. Kullanılmayan username kolonunu kaldır (giriş user_number ile yapılıyor)
ALTER TABLE users DROP COLUMN IF EXISTS username;

-- Doğrulama
SELECT id, user_number, full_name, connection_type FROM users ORDER BY id;
