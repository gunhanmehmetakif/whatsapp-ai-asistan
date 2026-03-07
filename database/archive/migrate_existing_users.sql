-- Mevcut kullanıcıları yeni sisteme uyarla
-- Admin kullanıcısına user_number ve full_name ekle
UPDATE users 
SET user_number = '100001',
    full_name = 'Admin Kullanıcı',
    is_first_login = false,
    password_changed_at = CURRENT_TIMESTAMP
WHERE username = 'admin' AND user_number IS NULL;

-- User kullanıcısına user_number ve full_name ekle
UPDATE users 
SET user_number = '100002',
    full_name = 'Test Kullanıcı',
    is_first_login = false,
    password_changed_at = CURRENT_TIMESTAMP
WHERE username = 'user' AND user_number IS NULL;

-- Kontrol et
SELECT id, user_number, username, full_name, email, role, is_first_login 
FROM users 
ORDER BY id;
