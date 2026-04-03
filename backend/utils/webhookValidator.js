/**
 * Webhook URL güvenlik doğrulaması
 * SSRF saldırılarını engeller — internal IP/hostname'lere istek atılmasını önler
 */

const { URL } = require('url');
const dns = require('dns');
const { promisify } = require('util');

const dnsResolve = promisify(dns.resolve4);

// Engellenen IP aralıkları (CIDR yerine regex — basit ve hızlı)
const BLOCKED_IP_PATTERNS = [
  /^127\./,                          // Loopback
  /^10\./,                           // Private A
  /^172\.(1[6-9]|2[0-9]|3[0-1])\./, // Private B
  /^192\.168\./,                     // Private C
  /^169\.254\./,                     // Link-local
  /^0\./,                            // "This" network
  /^100\.(6[4-9]|[7-9]\d|1[0-1]\d|12[0-7])\./, // Carrier-grade NAT
  /^::1$/,                           // IPv6 loopback
  /^fc00:/,                          // IPv6 unique local
  /^fe80:/,                          // IPv6 link-local
];

const BLOCKED_HOSTNAMES = [
  'localhost',
  'localhost.localdomain',
  '0.0.0.0',
  'metadata.google.internal',       // GCP metadata
  'instance-data',                   // AWS metadata alias
];

/**
 * Webhook URL'in güvenli olup olmadığını kontrol eder
 * @param {string} webhookUrl - Kontrol edilecek URL
 * @returns {{ safe: boolean, reason?: string }}
 */
function validateWebhookUrl(webhookUrl) {
  if (!webhookUrl) return { safe: false, reason: 'URL boş' };

  let parsed;
  try {
    parsed = new URL(webhookUrl);
  } catch {
    return { safe: false, reason: 'Geçersiz URL formatı' };
  }

  // Sadece HTTPS ve HTTP izinli
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    return { safe: false, reason: `İzin verilmeyen protokol: ${parsed.protocol}` };
  }

  // Hostname kontrolü
  const hostname = parsed.hostname.toLowerCase();
  if (BLOCKED_HOSTNAMES.includes(hostname)) {
    return { safe: false, reason: `Engellenen hostname: ${hostname}` };
  }

  // IP formatında hostname kontrolü
  if (BLOCKED_IP_PATTERNS.some(pattern => pattern.test(hostname))) {
    return { safe: false, reason: `Internal IP adresi engellenmiştir: ${hostname}` };
  }

  // AWS/GCP metadata endpoint kontrolü (169.254.169.254)
  if (hostname === '169.254.169.254') {
    return { safe: false, reason: 'Cloud metadata endpoint engellenmiştir' };
  }

  return { safe: true };
}

/**
 * DNS çözümleme sonrası da IP kontrolü yapar (DNS rebinding koruması)
 * @param {string} webhookUrl
 * @returns {Promise<{ safe: boolean, reason?: string }>}
 */
async function validateWebhookUrlStrict(webhookUrl) {
  const basicCheck = validateWebhookUrl(webhookUrl);
  if (!basicCheck.safe) return basicCheck;

  try {
    const parsed = new URL(webhookUrl);
    const ips = await dnsResolve(parsed.hostname);

    for (const ip of ips) {
      if (BLOCKED_IP_PATTERNS.some(pattern => pattern.test(ip))) {
        return { safe: false, reason: `DNS çözümleme sonrası internal IP tespit edildi: ${ip}` };
      }
    }
  } catch {
    // DNS çözümlenemezse (örn. .onion) — temel kontrol yeterli
  }

  return { safe: true };
}

module.exports = { validateWebhookUrl, validateWebhookUrlStrict };
