-- Email şablonları tablosu
CREATE TABLE IF NOT EXISTS email_templates (
    id SERIAL PRIMARY KEY,
    template_key VARCHAR(50) UNIQUE NOT NULL,
    subject VARCHAR(255) NOT NULL,
    html_content TEXT NOT NULL,
    variables JSONB,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- İndeks
CREATE INDEX idx_email_templates_key ON email_templates(template_key);

-- Şifre sıfırlama mail şablonu
INSERT INTO email_templates (template_key, subject, html_content, variables) VALUES 
('password_reset', 
 'Şifreniz Sıfırlandı - Kodbox Sohbet Paneli',
 '<div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; background-color: #f9f9f9;">
    <div style="background-color: #fff; border-radius: 10px; padding: 30px; box-shadow: 0 2px 10px rgba(0,0,0,0.1);">
      <div style="text-align: center; margin-bottom: 30px;">
        <h1 style="color: #333; margin: 0;">🔑 Şifreniz Sıfırlandı</h1>
      </div>
      
      <p style="color: #555; font-size: 16px; line-height: 1.6;">
        Merhaba <strong>{{fullName}}</strong>,
      </p>
      
      <p style="color: #555; font-size: 16px; line-height: 1.6;">
        Sistem yöneticiniz tarafından şifreniz sıfırlanmıştır. Aşağıdaki bilgiler ile giriş yapabilirsiniz:
      </p>
      
      <div style="background-color: #f0f8ff; border-left: 4px solid #007bff; padding: 15px; margin: 20px 0;">
        <p style="margin: 5px 0; color: #333;"><strong>Kullanıcı Numarası:</strong> <span style="font-size: 18px; letter-spacing: 2px;">{{userNumber}}</span></p>
        <p style="margin: 5px 0; color: #333;"><strong>Tek Seferlik Şifre:</strong> <span style="font-size: 18px; color: #d9534f; font-weight: bold;">{{temporaryPassword}}</span></p>
      </div>
      
      <div style="background-color: #fff3cd; border: 1px solid #ffc107; border-radius: 5px; padding: 15px; margin: 20px 0;">
        <p style="margin: 0; color: #856404; font-size: 14px;">
          ⚠️ <strong>Önemli:</strong> Bu şifre ile ilk giriş yaptığınızda yeni bir şifre belirlemeniz gerekecektir. Bu şifre tek kullanımlıktır.
        </p>
      </div>
      
      <div style="text-align: center; margin-top: 30px;">
        <a href="http://localhost:5173" style="display: inline-block; background-color: #007bff; color: #fff; padding: 12px 30px; text-decoration: none; border-radius: 5px; font-size: 16px;">
          Giriş Yap
        </a>
      </div>
      
      <hr style="border: none; border-top: 1px solid #e0e0e0; margin: 30px 0;">
      
      <p style="color: #999; font-size: 12px; text-align: center; margin: 0;">
        Bu mail Kodbox Sohbet Paneli tarafından otomatik olarak gönderilmiştir.
      </p>
    </div>
  </div>',
 '{"fullName": "string", "userNumber": "string", "temporaryPassword": "string"}'::jsonb
),
('new_user_created',
 'Hesabınız Oluşturuldu - Kodbox Sohbet Paneli',
 '<div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; background-color: #f9f9f9;">
    <div style="background-color: #fff; border-radius: 10px; padding: 30px; box-shadow: 0 2px 10px rgba(0,0,0,0.1);">
      <div style="text-align: center; margin-bottom: 30px;">
        <h1 style="color: #333; margin: 0;">🎉 Hoşgeldiniz!</h1>
      </div>
      
      <p style="color: #555; font-size: 16px; line-height: 1.6;">
        Merhaba <strong>{{fullName}}</strong>,
      </p>
      
      <p style="color: #555; font-size: 16px; line-height: 1.6;">
        Kodbox Sohbet Paneli hesabınız başarıyla oluşturulmuştur. Aşağıdaki bilgiler ile giriş yapabilirsiniz:
      </p>
      
      <div style="background-color: #f0f8ff; border-left: 4px solid #28a745; padding: 15px; margin: 20px 0;">
        <p style="margin: 5px 0; color: #333;"><strong>Kullanıcı Numarası:</strong> <span style="font-size: 18px; letter-spacing: 2px;">{{userNumber}}</span></p>
        <p style="margin: 5px 0; color: #333;"><strong>Tek Seferlik Şifre:</strong> <span style="font-size: 18px; color: #d9534f; font-weight: bold;">{{temporaryPassword}}</span></p>
      </div>
      
      <div style="background-color: #d1ecf1; border: 1px solid #bee5eb; border-radius: 5px; padding: 15px; margin: 20px 0;">
        <p style="margin: 0; color: #0c5460; font-size: 14px;">
          ℹ️ <strong>İlk Giriş:</strong> İlk giriş yaptığınızda güvenli bir şifre belirlemeniz istenecektir.
        </p>
      </div>
      
      <div style="text-align: center; margin-top: 30px;">
        <a href="http://localhost:5173" style="display: inline-block; background-color: #28a745; color: #fff; padding: 12px 30px; text-decoration: none; border-radius: 5px; font-size: 16px;">
          Giriş Yap
        </a>
      </div>
      
      <hr style="border: none; border-top: 1px solid #e0e0e0; margin: 30px 0;">
      
      <p style="color: #999; font-size: 12px; text-align: center; margin: 0;">
        Bu mail Kodbox Sohbet Paneli tarafından otomatik olarak gönderilmiştir.
      </p>
    </div>
  </div>',
 '{"fullName": "string", "userNumber": "string", "temporaryPassword": "string"}'::jsonb
);

COMMENT ON TABLE email_templates IS 'Email şablonları';
COMMENT ON COLUMN email_templates.template_key IS 'Şablon anahtarı (benzersiz)';
COMMENT ON COLUMN email_templates.subject IS 'Email konusu';
COMMENT ON COLUMN email_templates.html_content IS 'HTML içeriği ({{variable}} ile değişkenler)';
COMMENT ON COLUMN email_templates.variables IS 'Kullanılabilir değişkenler (JSON)';
