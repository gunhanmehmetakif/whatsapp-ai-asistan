const axios = require('axios');

const BASE = () => {
  const url = process.env.EVOLUTION_API_URL;
  if (!url) throw new Error('EVOLUTION_API_URL tanımlı değil');
  return url.replace(/\/+$/, '');
};
const GKEY = () => {
  const k = process.env.EVOLUTION_API_KEY;
  if (!k) throw new Error('EVOLUTION_API_KEY tanımlı değil');
  return k;
};
const WH_URL = () => {
  // Tercih: BACKEND_URL. Yoksa FRONTEND_URL (Nginx /api → backend proxy'si yapıyor
  // olduğundan domain genellikle aynıdır).
  const base = process.env.BACKEND_URL || process.env.FRONTEND_URL;
  if (!base) throw new Error('BACKEND_URL veya FRONTEND_URL tanımlı değil — Evolution webhook URL üretilemiyor');
  return `${base.replace(/\/+$/, '')}/api/webhook/evolution`;
};

// Evolution API hata mesajını response.data ile zenginleştir.
function wrapEvoError(err, action) {
  const status = err.response?.status;
  const data   = err.response?.data;
  const detail = data ? (typeof data === 'string' ? data : JSON.stringify(data)) : err.message;
  const e = new Error(`[Evolution ${action}] ${status || ''} ${detail}`.trim());
  e.cause          = err;
  e.evolutionData  = data;
  e.evolutionStatus = status;
  return e;
}

async function createInstance(instanceName) {
  try {
    const res = await axios.post(`${BASE()}/instance/create`, {
      instanceName,
      qrcode: true,
      integration: 'WHATSAPP-BAILEYS',
      // v2: webhook'u atomik olarak set et
      // base64:false — büyük medya (video) webhook payload'ını şişirip
      // Nginx/Coolify body limit'ine takılıyordu. Webhook küçük kalsın,
      // medya için getBase64FromMediaMessage ile server-side decrypt alacağız.
      webhook: {
        url: WH_URL(),
        byEvents: false,
        base64: false,
        events: ['MESSAGES_UPSERT', 'CONNECTION_UPDATE', 'MESSAGES_UPDATE'],
        headers: { apikey: GKEY() },
      },
    }, {
      headers: { apikey: GKEY(), 'Content-Type': 'application/json' },
      timeout: 30000,
    });

    const apikey = res.data?.hash?.apikey
      || (typeof res.data?.hash === 'string' ? res.data.hash : null)
      || res.data?.instance?.apikey
      || res.data?.apikey
      || null;

    if (!apikey) {
      throw new Error(`Evolution instance oluşturuldu ama apikey yanıttan okunamadı: ${JSON.stringify(res.data).slice(0, 300)}`);
    }
    return { instanceName, apikey };
  } catch (err) {
    if (err.response) throw wrapEvoError(err, 'createInstance');
    throw err;
  }
}

async function setWebhook(instanceName) {
  try {
    await axios.post(`${BASE()}/webhook/set/${instanceName}`, {
      webhook: {
        enabled: true,
        url: WH_URL(),
        byEvents: false,
        base64: false,
        events: ['MESSAGES_UPSERT', 'CONNECTION_UPDATE', 'MESSAGES_UPDATE'],
        headers: { apikey: GKEY() },
      },
    }, {
      headers: { apikey: GKEY(), 'Content-Type': 'application/json' },
      timeout: 10000,
    });
  } catch (err) {
    if (err.response) throw wrapEvoError(err, 'setWebhook');
    throw err;
  }
}

async function getQR(instanceName) {
  try {
    const res = await axios.get(`${BASE()}/instance/connect/${instanceName}`, {
      headers: { apikey: GKEY() },
      timeout: 15000,
    });
    return res.data?.base64 || res.data?.qrcode?.base64 || res.data?.code || null;
  } catch (err) {
    if (err.response) throw wrapEvoError(err, 'getQR');
    throw err;
  }
}

async function getConnectionState(instanceName) {
  try {
    const res = await axios.get(`${BASE()}/instance/connectionState/${instanceName}`, {
      headers: { apikey: GKEY() },
      timeout: 10000,
    });
    return res.data?.instance?.state || res.data?.state || 'unknown';
  } catch (err) {
    if (err.response?.status === 404) return 'unknown';
    if (err.response) throw wrapEvoError(err, 'getConnectionState');
    throw err;
  }
}

async function deleteInstance(instanceName) {
  try {
    await axios.delete(`${BASE()}/instance/delete/${instanceName}`, {
      headers: { apikey: GKEY() },
      timeout: 10000,
    });
  } catch (err) {
    // 404 = instance zaten yok, sessizce geç
    if (err.response?.status === 404) return;
    if (err.response) throw wrapEvoError(err, 'deleteInstance');
    throw err;
  }
}

async function logoutInstance(instanceName) {
  try {
    await axios.delete(`${BASE()}/instance/logout/${instanceName}`, {
      headers: { apikey: GKEY() },
      timeout: 10000,
    });
  } catch (err) {
    if (err.response?.status === 404) return;
    if (err.response) throw wrapEvoError(err, 'logoutInstance');
    throw err;
  }
}

async function sendText(instanceName, instanceKey, number, text, quotedId) {
  try {
    const body = { number, text };
    if (quotedId) body.quoted = { key: { id: quotedId } };
    const res = await axios.post(`${BASE()}/message/sendText/${instanceName}`, body, {
      headers: { apikey: instanceKey, 'Content-Type': 'application/json' },
      timeout: 30000,
    });
    return res.data?.key?.id || null;
  } catch (err) {
    if (err.response) throw wrapEvoError(err, 'sendText');
    throw err;
  }
}

async function sendMedia(instanceName, instanceKey, number, mediatype, media, fileName, caption) {
  try {
    const res = await axios.post(`${BASE()}/message/sendMedia/${instanceName}`, {
      number,
      mediatype,
      media,
      fileName: fileName || '',
      caption:  caption || '',
    }, {
      headers: { apikey: instanceKey, 'Content-Type': 'application/json' },
      timeout: 60000,
      maxContentLength: 150 * 1024 * 1024,
      maxBodyLength:    150 * 1024 * 1024,
    });
    return res.data?.key?.id || null;
  } catch (err) {
    if (err.response) throw wrapEvoError(err, 'sendMedia');
    throw err;
  }
}

/**
 * Şifreli WhatsApp medyasını Evolution sunucusunda decrypt ederek base64 döner.
 * webhook payload'ında base64 gelmediği hallerde (büyük dosyalar, flag kapalı
 * sürümler) devreye girer. messagePayload = { key, message } — webhook data'sı
 * aynen forward edilir.
 */
async function getBase64FromMedia(instanceName, instanceKey, messagePayload) {
  try {
    const res = await axios.post(
      `${BASE()}/chat/getBase64FromMediaMessage/${instanceName}`,
      { message: messagePayload, convertToMp4: false },
      {
        headers: { apikey: instanceKey || GKEY(), 'Content-Type': 'application/json' },
        timeout: 60000,
        maxContentLength: 150 * 1024 * 1024,
        maxBodyLength:    150 * 1024 * 1024,
      }
    );
    return res.data?.base64
      || res.data?.mediaBase64
      || res.data?.data
      || null;
  } catch (err) {
    if (err.response) throw wrapEvoError(err, 'getBase64FromMedia');
    throw err;
  }
}

/**
 * Instance'ın mevcut webhook ayarını getirir (base64 bayrağı doğrulamak için).
 * Yanıt yapısı sürüme göre değişebildiği için ham data döner.
 */
async function findWebhook(instanceName) {
  try {
    const res = await axios.get(`${BASE()}/webhook/find/${instanceName}`, {
      headers: { apikey: GKEY() },
      timeout: 10000,
    });
    return res.data || null;
  } catch (err) {
    if (err.response?.status === 404) return null;
    if (err.response) throw wrapEvoError(err, 'findWebhook');
    throw err;
  }
}

async function sendAudio(instanceName, instanceKey, number, audioBase64) {
  try {
    const res = await axios.post(`${BASE()}/message/sendWhatsAppAudio/${instanceName}`, {
      number,
      audio: audioBase64,
      encoding: true,
    }, {
      headers: { apikey: instanceKey, 'Content-Type': 'application/json' },
      timeout: 60000,
      maxContentLength: 150 * 1024 * 1024,
      maxBodyLength:    150 * 1024 * 1024,
    });
    return res.data?.key?.id || null;
  } catch (err) {
    if (err.response) throw wrapEvoError(err, 'sendAudio');
    throw err;
  }
}

/**
 * Bir hat için Evolution instance'ı kur:
 *   1) createInstance — webhook payload'ı atomik gönderilir (v2)
 *   2) setWebhook    — eski sürümler için idempotent ek garanti
 * setWebhook fail olursa instance silinir → çağıran rollback yapabilir.
 * Dönüş: { instanceName, apikey }
 */
async function setupInstance(instanceName) {
  const created = await createInstance(instanceName);
  try {
    await setWebhook(instanceName);
  } catch (err) {
    try { await deleteInstance(instanceName); } catch {}
    throw err;
  }
  return created;
}

module.exports = {
  createInstance,
  setWebhook,
  setupInstance,
  getQR,
  getConnectionState,
  deleteInstance,
  logoutInstance,
  sendText,
  sendMedia,
  sendAudio,
  getBase64FromMedia,
  findWebhook,
};
