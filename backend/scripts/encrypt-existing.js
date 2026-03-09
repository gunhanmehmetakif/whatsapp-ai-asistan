#!/usr/bin/env node

/**
 * KVKK Mevcut Veri Şifreleme Migration Scripti
 * ─────────────────────────────────────────────
 * Veritabanındaki eski düz metin verileri toplu olarak şifreler.
 * R2'deki mevcut dosyaları da şifreler.
 *
 * Kullanım:
 *   node scripts/encrypt-existing.js              # Gerçek çalıştırma
 *   node scripts/encrypt-existing.js --dry-run    # Sadece analiz (değişiklik yapmaz)
 *   node scripts/encrypt-existing.js --skip-r2    # R2 dosyalarını atla (sadece DB)
 *
 * ÖNEMLİ: Bu script çalıştırılmadan önce:
 *   1. ENCRYPTION_MASTER_KEY .env'de tanımlı olmalı
 *   2. node migrate.js çalıştırılmış olmalı (encryption_key kolonu + DEK üretimi)
 *   3. Backend durdurulmalı (çift şifreleme riski)
 */

require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const pool = require('../config/database');
const { decryptDEK, encryptText, encryptJSON, encryptFile } = require('../utils/encryption');

// R2 — opsiyonel (--skip-r2 ile atlanabilir)
let storageService;
try {
  storageService = require('../services/storageService');
} catch (e) {
  console.warn('⚠️  R2 bağlantısı kurulamadı:', e.message);
  storageService = null;
}

// ─── Argümanlar ──────────────────────────────────────────────────────────────

const args = process.argv.slice(2);
const DRY_RUN = args.includes('--dry-run');
const SKIP_R2 = args.includes('--skip-r2');
const ENC_PREFIX = 'enc:';

// ─── Yardımcılar ────────────────────────────────────────────────────────────

function isPlainText(val) {
  if (val == null || val === '') return false;
  return !String(val).startsWith(ENC_PREFIX);
}

function isPlainJSON(val) {
  if (val == null) return false;
  // Zaten obje = eski düz metin JSONB
  if (typeof val === 'object') {
    // Boş obje/dizi şifrelenmiyor
    const str = JSON.stringify(val);
    return str !== '{}' && str !== '[]' && str !== 'null';
  }
  // String ama enc: ile başlamıyor = eski düz metin
  if (typeof val === 'string' && !val.startsWith(ENC_PREFIX)) {
    try {
      const parsed = JSON.parse(val);
      const str = JSON.stringify(parsed);
      return str !== '{}' && str !== '[]' && str !== 'null';
    } catch {
      return false;
    }
  }
  return false;
}

function progress(current, total, label) {
  const pct = total > 0 ? Math.round((current / total) * 100) : 0;
  const bar = '█'.repeat(Math.floor(pct / 5)) + '░'.repeat(20 - Math.floor(pct / 5));
  process.stdout.write(`\r  [${bar}] ${pct}% (${current}/${total}) ${label}`);
}

// ─── Ana Fonksiyonlar ───────────────────────────────────────────────────────

async function encryptUserMessages(userId, dek) {
  const tableName = `${userId}_chat`;

  // Tablo var mı kontrol et
  const tableCheck = await pool.query(
    `SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = $1)`,
    [tableName]
  );
  if (!tableCheck.rows[0].exists) return { encrypted: 0, total: 0 };

  // Şifrelenmemiş mesajları bul
  const result = await pool.query(
    `SELECT id, mesaj, metadata, replied_to_snapshot, reactions FROM "${tableName}"`
  );

  let encrypted = 0;
  const total = result.rows.length;

  for (let i = 0; i < result.rows.length; i++) {
    const row = result.rows[i];
    const updates = [];
    const values = [];
    let paramIdx = 1;

    // mesaj
    if (isPlainText(row.mesaj)) {
      updates.push(`mesaj = $${paramIdx++}`);
      values.push(encryptText(row.mesaj, dek));
    }

    // metadata (JSONB)
    if (isPlainJSON(row.metadata)) {
      updates.push(`metadata = $${paramIdx++}::jsonb`);
      values.push(encryptJSON(row.metadata, dek));
    }

    // replied_to_snapshot (JSONB)
    if (isPlainJSON(row.replied_to_snapshot)) {
      updates.push(`replied_to_snapshot = $${paramIdx++}::jsonb`);
      values.push(encryptJSON(row.replied_to_snapshot, dek));
    }

    // reactions (JSONB)
    if (isPlainJSON(row.reactions)) {
      updates.push(`reactions = $${paramIdx++}::jsonb`);
      values.push(encryptJSON(row.reactions, dek));
    }

    if (updates.length > 0) {
      if (!DRY_RUN) {
        values.push(row.id);
        await pool.query(
          `UPDATE "${tableName}" SET ${updates.join(', ')} WHERE id = $${paramIdx}`,
          values
        );
      }
      encrypted++;
    }

    if ((i + 1) % 100 === 0 || i === result.rows.length - 1) {
      progress(i + 1, total, `mesajlar (user ${userId})`);
    }
  }

  if (total > 0) process.stdout.write('\n');
  return { encrypted, total };
}

async function encryptUserPeople(userId, dek) {
  const tableName = `${userId}_people`;

  const tableCheck = await pool.query(
    `SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = $1)`,
    [tableName]
  );
  if (!tableCheck.rows[0].exists) return { encrypted: 0, total: 0 };

  const result = await pool.query(`SELECT id, name, bilgi FROM "${tableName}"`);

  let encrypted = 0;
  const total = result.rows.length;

  for (const row of result.rows) {
    const updates = [];
    const values = [];
    let paramIdx = 1;

    if (isPlainText(row.name)) {
      updates.push(`name = $${paramIdx++}`);
      values.push(encryptText(row.name, dek));
    }

    if (isPlainText(row.bilgi)) {
      updates.push(`bilgi = $${paramIdx++}`);
      values.push(encryptText(row.bilgi, dek));
    }

    if (updates.length > 0) {
      if (!DRY_RUN) {
        values.push(row.id);
        await pool.query(
          `UPDATE "${tableName}" SET ${updates.join(', ')} WHERE id = $${paramIdx}`,
          values
        );
      }
      encrypted++;
    }
  }

  return { encrypted, total };
}

async function encryptUserFiles(userId, dek) {
  const tableName = `${userId}_files`;

  const tableCheck = await pool.query(
    `SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = $1)`,
    [tableName]
  );
  if (!tableCheck.rows[0].exists) return { dbEncrypted: 0, r2Encrypted: 0, total: 0 };

  const result = await pool.query(
    `SELECT id, file_id, original_name, storage_path FROM "${tableName}"`
  );

  let dbEncrypted = 0;
  let r2Encrypted = 0;
  const total = result.rows.length;

  for (let i = 0; i < result.rows.length; i++) {
    const row = result.rows[i];

    // 1. original_name şifreleme
    if (isPlainText(row.original_name)) {
      if (!DRY_RUN) {
        await pool.query(
          `UPDATE "${tableName}" SET original_name = $1 WHERE id = $2`,
          [encryptText(row.original_name, dek), row.id]
        );
      }
      dbEncrypted++;
    }

    // 2. R2 dosya şifreleme
    if (!SKIP_R2 && storageService && row.storage_path) {
      try {
        const r2Object = await storageService.getObject(row.storage_path);
        const chunks = [];
        for await (const chunk of r2Object.Body) {
          chunks.push(chunk);
        }
        const fileBuffer = Buffer.concat(chunks);

        // Zaten şifreli mi kontrol et (IV_LENGTH + TAG_LENGTH minimum)
        // Basit kontrol: çözmayı dene, başarısız olursa zaten şifreli değil
        let isAlreadyEncrypted = false;
        if (fileBuffer.length > 28) { // IV(12) + TAG(16) = 28 byte minimum overhead
          try {
            const { decryptFile } = require('../utils/encryption');
            decryptFile(fileBuffer, dek);
            isAlreadyEncrypted = true;
          } catch {
            // Çözülemedi = şifresiz dosya (beklenen durum)
          }
        }

        if (!isAlreadyEncrypted) {
          if (!DRY_RUN) {
            const encryptedBuffer = encryptFile(fileBuffer, dek);
            await storageService.upload(
              row.storage_path,
              encryptedBuffer,
              'application/octet-stream'
            );
          }
          r2Encrypted++;
        }
      } catch (fileErr) {
        if (fileErr.Code === 'NoSuchKey' || fileErr.name === 'NoSuchKey') {
          // Dosya R2'de yok (eski kayıt), atla
        } else {
          console.error(`\n    ⚠️  R2 hatası (file_id: ${row.file_id}):`, fileErr.message);
        }
      }
    }

    if ((i + 1) % 50 === 0 || i === result.rows.length - 1) {
      progress(i + 1, total, `dosyalar (user ${userId})`);
    }
  }

  if (total > 0) process.stdout.write('\n');
  return { dbEncrypted, r2Encrypted, total };
}

// ─── Ana Akış ───────────────────────────────────────────────────────────────

async function main() {
  console.log('');
  console.log('╔══════════════════════════════════════════════════╗');
  console.log('║   KVKK Mevcut Veri Şifreleme Migration Scripti  ║');
  console.log('╚══════════════════════════════════════════════════╝');
  console.log('');

  if (DRY_RUN) {
    console.log('🔍 DRY-RUN MODU — Hiçbir değişiklik yapılmayacak');
    console.log('');
  }

  if (SKIP_R2) {
    console.log('⏭️  R2 dosya şifreleme atlanacak (--skip-r2)');
    console.log('');
  }

  // Master key kontrolü
  if (!process.env.ENCRYPTION_MASTER_KEY) {
    console.error('❌ ENCRYPTION_MASTER_KEY .env dosyasında tanımlı değil!');
    process.exit(1);
  }

  // Kullanıcıları al
  const users = await pool.query(
    'SELECT id, full_name, encryption_key FROM users WHERE encryption_key IS NOT NULL ORDER BY id'
  );

  if (users.rows.length === 0) {
    console.log('⚠️  Şifreleme anahtarı olan kullanıcı bulunamadı.');
    console.log('   Önce "node migrate.js" çalıştırın.');
    process.exit(0);
  }

  console.log(`👥 ${users.rows.length} kullanıcı bulundu\n`);

  const totals = {
    messages: { encrypted: 0, total: 0 },
    people: { encrypted: 0, total: 0 },
    filesDb: { encrypted: 0, total: 0 },
    filesR2: { encrypted: 0 },
  };

  for (const user of users.rows) {
    const dek = decryptDEK(user.encryption_key);
    console.log(`\n── Kullanıcı ${user.id} (${user.full_name || 'isimsiz'}) ──`);

    // Mesajlar
    const msgResult = await encryptUserMessages(user.id, dek);
    totals.messages.encrypted += msgResult.encrypted;
    totals.messages.total += msgResult.total;
    if (msgResult.total > 0) {
      console.log(`  📨 Mesajlar: ${msgResult.encrypted}/${msgResult.total} şifrelendi`);
    }

    // Kişiler
    const pplResult = await encryptUserPeople(user.id, dek);
    totals.people.encrypted += pplResult.encrypted;
    totals.people.total += pplResult.total;
    if (pplResult.total > 0) {
      console.log(`  👤 Kişiler: ${pplResult.encrypted}/${pplResult.total} şifrelendi`);
    }

    // Dosyalar
    const fileResult = await encryptUserFiles(user.id, dek);
    totals.filesDb.encrypted += fileResult.dbEncrypted;
    totals.filesDb.total += fileResult.total;
    totals.filesR2.encrypted += fileResult.r2Encrypted;
    if (fileResult.total > 0) {
      console.log(`  📁 Dosya adları: ${fileResult.dbEncrypted}/${fileResult.total} şifrelendi`);
      if (!SKIP_R2) {
        console.log(`  ☁️  R2 dosyaları: ${fileResult.r2Encrypted}/${fileResult.total} şifrelendi`);
      }
    }
  }

  // Özet
  console.log('\n');
  console.log('╔══════════════════════════════════════════════════╗');
  console.log('║                    SONUÇ                        ║');
  console.log('╠══════════════════════════════════════════════════╣');
  console.log(`║  📨 Mesajlar:     ${String(totals.messages.encrypted).padStart(6)} / ${String(totals.messages.total).padStart(6)} şifrelendi  ║`);
  console.log(`║  👤 Kişiler:      ${String(totals.people.encrypted).padStart(6)} / ${String(totals.people.total).padStart(6)} şifrelendi  ║`);
  console.log(`║  📁 Dosya adları: ${String(totals.filesDb.encrypted).padStart(6)} / ${String(totals.filesDb.total).padStart(6)} şifrelendi  ║`);
  if (!SKIP_R2) {
    console.log(`║  ☁️  R2 dosyaları: ${String(totals.filesR2.encrypted).padStart(6)}                şifrelendi  ║`);
  }
  console.log('╚══════════════════════════════════════════════════╝');

  if (DRY_RUN) {
    console.log('\n🔍 DRY-RUN — Hiçbir değişiklik YAPILMADI.');
    console.log('   Gerçek çalıştırmak için: node scripts/encrypt-existing.js');
  } else {
    console.log('\n✅ Migration tamamlandı!');
  }

  await pool.end();
  process.exit(0);
}

main().catch(err => {
  console.error('\n❌ Migration hatası:', err.message);
  pool.end();
  process.exit(1);
});
