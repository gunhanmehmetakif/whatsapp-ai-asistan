const { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } = require('@aws-sdk/client-s3');
const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');

const isR2Enabled = !!(process.env.R2_ENDPOINT && process.env.R2_ACCESS_KEY_ID && process.env.R2_SECRET_ACCESS_KEY && process.env.R2_BUCKET_NAME);

let s3Client = null;

if (isR2Enabled) {
  s3Client = new S3Client({
    region: 'auto',
    endpoint: process.env.R2_ENDPOINT,
    credentials: {
      accessKeyId: process.env.R2_ACCESS_KEY_ID,
      secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
    },
  });
  console.log('☁️  Cloudflare R2 storage aktif — Bucket:', process.env.R2_BUCKET_NAME);
} else {
  console.log('📁 Yerel disk storage aktif (R2 yapılandırılmamış)');
}

const BUCKET = process.env.R2_BUCKET_NAME;

/**
 * Dosyayı R2'ye yükle
 * @param {string} key - R2 object key (ör: "uploads/6/1234_uuid.jpg")
 * @param {Buffer} body - Dosya içeriği
 * @param {string} contentType - MIME tipi
 */
async function upload(key, body, contentType) {
  await s3Client.send(new PutObjectCommand({
    Bucket: BUCKET,
    Key: key,
    Body: body,
    ContentType: contentType || 'application/octet-stream',
  }));
}

/**
 * R2'den dosya stream'i al (proxy indirme için)
 * @param {string} key
 * @returns {import('@aws-sdk/client-s3').GetObjectCommandOutput}
 */
async function getObject(key) {
  return s3Client.send(new GetObjectCommand({
    Bucket: BUCKET,
    Key: key,
  }));
}

/**
 * R2'den dosyayı sil
 * @param {string} key
 */
async function deleteObject(key) {
  await s3Client.send(new DeleteObjectCommand({
    Bucket: BUCKET,
    Key: key,
  }));
}

/**
 * Signed URL üret (büyük dosyalar için doğrudan indirme)
 * @param {string} key
 * @param {number} expiresIn - saniye (varsayılan 1 saat)
 * @returns {string} Pre-signed URL
 */
async function createSignedUrl(key, expiresIn = 3600) {
  return getSignedUrl(s3Client, new GetObjectCommand({
    Bucket: BUCKET,
    Key: key,
  }), { expiresIn });
}

module.exports = {
  isR2Enabled,
  upload,
  getObject,
  deleteObject,
  createSignedUrl,
};
