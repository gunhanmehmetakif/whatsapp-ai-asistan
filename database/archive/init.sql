-- Kullanıcılar Tablosu
CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    email VARCHAR(100) UNIQUE NOT NULL,
    password VARCHAR(255) NOT NULL,
    role VARCHAR(20) DEFAULT 'user' CHECK (role IN ('admin', 'user')),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    last_login TIMESTAMP,
    is_active BOOLEAN DEFAULT true,
    connection_type VARCHAR(20) DEFAULT 'whatsapp_business' CHECK (connection_type IN ('whatsapp_business', 'evolution_qr'))
);

-- İndeksler
CREATE INDEX idx_users_email ON users(email);
CREATE INDEX idx_users_role ON users(role);

-- Örnek kullanıcılar
-- Admin kullanıcı (şifre: admin123)
-- INSERT INTO users (username, email, password, role) 
-- VALUES ('admin', 'admin@kodbox.com', '$2b$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi', 'admin');

-- Normal kullanıcı (şifre: user123)
-- INSERT INTO users (username, email, password, role) 
-- VALUES ('user', 'user@kodbox.com', '$2b$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi', 'user');

COMMENT ON TABLE users IS 'Kullanıcı bilgilerini tutan tablo';
COMMENT ON COLUMN users.id IS 'Benzersiz kullanıcı ID';
COMMENT ON COLUMN users.username IS 'Kullanıcı adı (benzersiz)';
COMMENT ON COLUMN users.email IS 'Email adresi (benzersiz)';
COMMENT ON COLUMN users.password IS 'Hashlenmiş şifre';
COMMENT ON COLUMN users.role IS 'Kullanıcı rolü (admin veya user)';
COMMENT ON COLUMN users.is_active IS 'Kullanıcı aktif mi?';


ALTER TABLE users
  ADD COLUMN user_number VARCHAR(6) UNIQUE,
  ADD COLUMN full_name VARCHAR(100),
  ADD COLUMN is_first_login BOOLEAN DEFAULT TRUE,
  ADD COLUMN password_changed_at TIMESTAMP;