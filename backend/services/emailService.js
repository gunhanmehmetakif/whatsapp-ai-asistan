const axios = require('axios');
const pool = require('../config/database');

// E-postalar bir otomasyon webhook'u (ör. n8n) üzerinden gider; tanımlı değilse gönderim atlanır
const WEBHOOK_URL = process.env.MAIL_WEBHOOK_URL;

/**
 * Mail şablonunu veritabanından getir ve değişkenleri değiştir
 */
async function getEmailTemplate(templateKey, variables) {
  try {
    const result = await pool.query(
      'SELECT subject, html_content FROM email_templates WHERE template_key = $1',
      [templateKey]
    );

    if (result.rows.length === 0) {
      throw new Error(`Email template not found: ${templateKey}`);
    }

    let { subject, html_content } = result.rows[0];

    // Değişkenleri değiştir
    Object.keys(variables).forEach(key => {
      const regex = new RegExp(`{{${key}}}`, 'g');
      subject = subject.replace(regex, variables[key]);
      html_content = html_content.replace(regex, variables[key]);
    });

    return { subject, html: html_content };
  } catch (error) {
    console.error('Get email template error:', error.message);
    throw error;
  }
}

/**
 * N8N webhook'una mail gönder
 */
async function sendEmail(to, subject, html) {
  if (!WEBHOOK_URL) {
    console.warn('MAIL_WEBHOOK_URL tanımlı değil, e-posta atlandı:', subject);
    return { skipped: true };
  }
  try {
    const response = await axios.post(WEBHOOK_URL, {
      email: to,
      subject: subject,
      html: html
    }, {
      headers: {
        'Content-Type': 'application/json'
      },
      timeout: 10000 // 10 saniye timeout
    });

    console.log('Email gönderildi:', subject);
    return response.data;
  } catch (error) {
    console.error('Send email error:', error.message);
    throw new Error('Email gönderilemedi');
  }
}

/**
 * Şifre sıfırlama maili gönder
 */
async function sendPasswordResetEmail(userEmail, fullName, userNumber, temporaryPassword) {
  try {
    const { subject, html } = await getEmailTemplate('password_reset', {
      fullName,
      userNumber,
      temporaryPassword
    });

    await sendEmail(userEmail, subject, html);
  } catch (error) {
    console.error('Send password reset email error:', error.message);
    throw error;
  }
}

/**
 * Yeni kullanıcı oluşturma maili gönder
 */
async function sendNewUserEmail(userEmail, fullName, userNumber, temporaryPassword) {
  try {
    const { subject, html } = await getEmailTemplate('new_user_created', {
      fullName,
      userNumber,
      temporaryPassword
    });

    await sendEmail(userEmail, subject, html);
  } catch (error) {
    console.error('Send new user email error:', error.message);
    throw error;
  }
}

module.exports = {
  sendEmail,
  sendPasswordResetEmail,
  sendNewUserEmail,
  getEmailTemplate
};
