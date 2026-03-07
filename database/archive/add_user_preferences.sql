-- ============================================
-- USER PREFERENCES TABLE MIGRATION
-- Kullanıcı ayarlarını tutacak tablo
-- ============================================

-- 1. user_preferences tablosunu oluştur
CREATE TABLE IF NOT EXISTS user_preferences (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    
    -- Görünüm Ayarları
    theme VARCHAR(10) DEFAULT 'light' CHECK (theme IN ('light', 'dark', 'system')),
    font_size INTEGER DEFAULT 100 CHECK (font_size >= 80 AND font_size <= 120),
    
    -- Dil Ayarları
    language VARCHAR(5) DEFAULT 'tr' CHECK (language IN ('tr', 'en', 'de')),
    
    -- Ses ve Bildirim Ayarları
    sound_enabled BOOLEAN DEFAULT true,
    sound_volume INTEGER DEFAULT 70 CHECK (sound_volume >= 0 AND sound_volume <= 100),
    notifications_enabled BOOLEAN DEFAULT true,
    desktop_notifications BOOLEAN DEFAULT true,
    email_notifications BOOLEAN DEFAULT false,
    
    -- Mesajlaşma Ayarları
    enter_to_send BOOLEAN DEFAULT true,
    mute_archived_chats BOOLEAN DEFAULT true,
    
    -- Tarih Damgaları
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    
    -- Her kullanıcı için sadece 1 kayıt
    UNIQUE(user_id)
);

-- 2. İndeksler
CREATE INDEX idx_user_preferences_user_id ON user_preferences(user_id);

-- 3. Mevcut kullanıcılar için otomatik preferences oluştur
INSERT INTO user_preferences (
    user_id, 
    theme, 
    font_size, 
    language, 
    sound_enabled, 
    sound_volume,
    notifications_enabled,
    desktop_notifications,
    email_notifications,
    enter_to_send, 
    mute_archived_chats
)
SELECT 
    id, 
    'light',
    100,
    'tr', 
    true,
    70,
    true,
    true,
    false,
    true, 
    true
FROM users
WHERE id NOT IN (SELECT user_id FROM user_preferences);

-- 4. Yeni kullanıcı oluşturulduğunda otomatik preferences ekle
CREATE OR REPLACE FUNCTION create_user_preferences()
RETURNS TRIGGER AS $$
BEGIN
    INSERT INTO user_preferences (
        user_id, 
        theme, 
        font_size, 
        language, 
        sound_enabled, 
        sound_volume,
        notifications_enabled,
        desktop_notifications,
        email_notifications,
        enter_to_send, 
        mute_archived_chats
    )
    VALUES (
        NEW.id, 
        'light',
        100,
        'tr',
        true,
        70,
        true,
        true,
        false,
        true,
        true
    )
    ON CONFLICT (user_id) DO NOTHING;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Trigger oluştur (eğer varsa önce sil)
DROP TRIGGER IF EXISTS trigger_create_user_preferences ON users;

CREATE TRIGGER trigger_create_user_preferences
    AFTER INSERT ON users
    FOR EACH ROW
    EXECUTE FUNCTION create_user_preferences();

-- 5. updated_at otomatik güncelleme
CREATE OR REPLACE FUNCTION update_user_preferences_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_update_user_preferences_timestamp ON user_preferences;

CREATE TRIGGER trigger_update_user_preferences_timestamp
    BEFORE UPDATE ON user_preferences
    FOR EACH ROW
    EXECUTE FUNCTION update_user_preferences_updated_at();

-- 6. Başarı mesajı
DO $$
BEGIN
    RAISE NOTICE '✅ user_preferences tablosu başarıyla oluşturuldu!';
    RAISE NOTICE '✅ Mevcut kullanıcılar için varsayılan ayarlar eklendi!';
    RAISE NOTICE '✅ Otomatik trigger''lar aktif!';
END $$;

-- Kontrol sorgusu
SELECT 
    u.id,
    u.username,
    u.full_name,
    up.theme,
    up.font_size,
    up.language,
    up.sound_enabled,
    up.sound_volume,
    up.notifications_enabled,
    up.desktop_notifications,
    up.email_notifications,
    up.enter_to_send,
    up.mute_archived_chats,
    up.created_at,
    up.updated_at
FROM users u
LEFT JOIN user_preferences up ON u.id = up.user_id
ORDER BY u.id
LIMIT 5;
