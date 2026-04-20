const axios = require('axios');

const BASE   = () => process.env.EVOLUTION_API_URL;
const GKEY   = () => process.env.EVOLUTION_API_KEY;
const WH_URL = () => process.env.BACKEND_URL
  ? `${process.env.BACKEND_URL}/api/webhook/evolution`
  : `${(process.env.FRONTEND_URL || 'http://localhost:3000').replace(':5173', ':3000')}/api/webhook/evolution`;

async function createInstance(instanceName) {
  const res = await axios.post(`${BASE()}/instance/create`, {
    instanceName,
    qrcode: true,
    integration: 'WHATSAPP-BAILEYS',
  }, {
    headers: { apikey: GKEY() },
    timeout: 30000,
  });
  // { instance: { instanceName, apikey } }
  const apikey = res.data?.hash?.apikey
    || res.data?.instance?.apikey
    || res.data?.apikey
    || null;
  return { instanceName, apikey };
}

async function setWebhook(instanceName) {
  await axios.post(`${BASE()}/webhook/set/${instanceName}`, {
    enabled: true,
    url: WH_URL(),
    events: ['MESSAGES_UPSERT', 'CONNECTION_UPDATE', 'MESSAGES_UPDATE'],
    webhookByEvents: false,
    webhookBase64: false,
  }, {
    headers: { apikey: GKEY() },
    timeout: 10000,
  });
}

async function getQR(instanceName) {
  const res = await axios.get(`${BASE()}/instance/connect/${instanceName}`, {
    headers: { apikey: GKEY() },
    timeout: 15000,
  });
  return res.data?.base64 || res.data?.qrcode?.base64 || null;
}

async function getConnectionState(instanceName) {
  const res = await axios.get(`${BASE()}/instance/connectionState/${instanceName}`, {
    headers: { apikey: GKEY() },
    timeout: 10000,
  });
  return res.data?.instance?.state || res.data?.state || 'unknown';
}

async function deleteInstance(instanceName) {
  try {
    await axios.delete(`${BASE()}/instance/delete/${instanceName}`, {
      headers: { apikey: GKEY() },
      timeout: 10000,
    });
  } catch (err) {
    // 404 = instance zaten yok, sessizce geç
    if (!err.response || err.response.status !== 404) throw err;
  }
}

async function sendText(instanceName, instanceKey, number, text, quotedId) {
  const body = { number, text };
  if (quotedId) body.quoted = { key: { id: quotedId } };
  const res = await axios.post(`${BASE()}/message/sendText/${instanceName}`, body, {
    headers: { apikey: instanceKey },
    timeout: 30000,
  });
  return res.data?.key?.id || null;
}

async function sendMedia(instanceName, instanceKey, number, mediatype, media, fileName, caption) {
  const res = await axios.post(`${BASE()}/message/sendMedia/${instanceName}`, {
    number,
    mediatype,
    media,
    fileName: fileName || '',
    caption: caption || '',
  }, {
    headers: { apikey: instanceKey },
    timeout: 60000,
    maxContentLength: 150 * 1024 * 1024,
    maxBodyLength: 150 * 1024 * 1024,
  });
  return res.data?.key?.id || null;
}

async function sendAudio(instanceName, instanceKey, number, audioBase64) {
  const res = await axios.post(`${BASE()}/message/sendWhatsAppAudio/${instanceName}`, {
    number,
    audio: audioBase64,
    encoding: true,
  }, {
    headers: { apikey: instanceKey },
    timeout: 60000,
    maxContentLength: 150 * 1024 * 1024,
    maxBodyLength: 150 * 1024 * 1024,
  });
  return res.data?.key?.id || null;
}

module.exports = { createInstance, setWebhook, getQR, getConnectionState, deleteInstance, sendText, sendMedia, sendAudio };
