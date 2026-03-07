-- ============================================================
-- Refresh Token Tablosu
-- Mobil PWA ve tarayıcı oturumlarını kalıcı tutmak için
-- ============================================================

-- Refresh token tablosu
CREATE TABLE IF NOT EXISTS refresh_tokens (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash VARCHAR(255) NOT NULL,           -- SHA-256 hash (güvenlik)
    device_info TEXT DEFAULT '',                 -- User-Agent bilgisi
    ip_address VARCHAR(45) DEFAULT '',           -- IPv4/IPv6
    expires_at TIMESTAMP NOT NULL,
    revoked_at TIMESTAMP DEFAULT NULL,           -- NULL = aktif, tarih = iptal edilmiş
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Index: Kullanıcı bazlı hızlı sorgulama
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user_id ON refresh_tokens(user_id);

-- Index: Token hash ile hızlı doğrulama
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_token_hash ON refresh_tokens(token_hash);

-- Index: Süresi dolmuş tokenları temizleme
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_expires_at ON refresh_tokens(expires_at);

-- Eski / süresi dolmuş tokenları temizleyen fonksiyon (cron ile çalıştırılabilir)
-- Örnek: SELECT cleanup_expired_refresh_tokens();
CREATE OR REPLACE FUNCTION cleanup_expired_refresh_tokens() 
RETURNS INTEGER AS $$
DECLARE
    deleted_count INTEGER;
BEGIN
    DELETE FROM refresh_tokens 
    WHERE expires_at < CURRENT_TIMESTAMP 
       OR revoked_at IS NOT NULL;
    GET DIAGNOSTICS deleted_count = ROW_COUNT;
    RETURN deleted_count;
END;
$$ LANGUAGE plpgsql;
