// Demo data for a LOCAL instance: a fictional shop with lines, chats, tickets and orders, mostly through the real API.
// Usage: cd backend && node scripts/demo-seed.mjs   (API running on :PORT, database from .env)
// Idempotent: deletes the demo users (100001 / 200001) with their per-user tables, then rebuilds everything.
// All people, phone numbers and orders are made up. Never run against a production database.
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BACKEND = path.resolve(HERE, "..");
const require = createRequire(path.join(BACKEND, "package.json"));
require("dotenv").config({ path: path.join(BACKEND, ".env") });
const { Pool } = require("pg");
const bcrypt = require("bcrypt");
const { generateEncryptedDEK } = require(path.join(BACKEND, "utils/encryption"));
const { generateApiKey } = require(path.join(BACKEND, "utils/generators"));

const API = `http://127.0.0.1:${process.env.PORT || 3000}/api`;
const PASS = "Demo1234!";
const ADMIN_NO = "100001";
const BIZ_NO = "200001";
const ASSETS = path.join(HERE, "demo-assets");

const pool = new Pool({
  host: process.env.DB_HOST, port: process.env.DB_PORT, user: process.env.DB_USER,
  password: process.env.DB_PASSWORD, database: process.env.DB_NAME,
});
const sql = (q, p) => pool.query(q, p);

// ---------------------------------------------------------------- http helpers
async function call(method, p, { token, key, body, expect = [200, 201] } = {}) {
  const headers = { "content-type": "application/json" };
  if (token) headers.authorization = `Bearer ${token}`;
  if (key) headers["x-api-key"] = key;
  // apiLimiter allows 200 req/min per IP and also counts webhook calls: back off on 429
  let r;
  for (let i = 0; i < 12; i++) {
    r = await fetch(API + p, { method, headers, body: body ? JSON.stringify(body) : undefined });
    if (r.status !== 429) break;
    await new Promise((res) => setTimeout(res, 10000));
  }
  const txt = await r.text();
  let json; try { json = JSON.parse(txt); } catch { json = txt; }
  if (!expect.includes(r.status)) throw new Error(`${method} ${p} -> ${r.status} ${txt.slice(0, 300)}`);
  return { status: r.status, json };
}
const login = async (userNumber) => (await call("POST", "/auth/login", { body: { userNumber, password: PASS } })).json.token;

// ---------------------------------------------------------------- demo media (scripts/demo-assets)
const asset = (f) => readFileSync(path.join(ASSETS, f));
const media = {
  stripe: { file_name: "nevresim-mavi-cizgili.jpg", file_type: "image/jpeg", buf: asset("nevresim-mavi-cizgili.jpg") },
  swatch: { file_name: "nevresim-renk-farki.jpg", file_type: "image/jpeg", buf: asset("nevresim-renk-farki.jpg") },
  pdf: { file_name: "fiyat-listesi.pdf", file_type: "application/pdf", buf: asset("fiyat-listesi.pdf") },
  voice: { file_name: "sesli-mesaj.ogg", file_type: "audio/ogg", buf: asset("sesli-mesaj.ogg") },
};

// ---------------------------------------------------------------- cleanup
async function cleanup() {
  const old = await sql("SELECT id FROM users WHERE user_number = ANY($1) OR email = ANY($2)", [[ADMIN_NO, BIZ_NO], ["admin@demo.local", "pamuk.ev@example.com"]]);
  for (const { id } of old.rows) {
    await sql("DELETE FROM users WHERE id = $1", [id]);
    for (const t of ["chat", "files", "people", "tickets", "orders"]) await sql(`DROP TABLE IF EXISTS "${id}_${t}" CASCADE`);
    await sql(`DROP FUNCTION IF EXISTS update_${id}_people_last_message() CASCADE`);
  }
  return old.rowCount;
}

// ---------------------------------------------------------------- conversations
const H = 60, D = 1440;
const at = (d = 0, h = 0, m = 0) => d * D + h * H + m; // minutes ago
const cu = (t, text, o = {}) => ({ w: "c", t, text, ...o });
const me = (t, text, o = {}) => ({ w: "s", t, text, ...o });
const ai = (t, text, o = {}) => ({ w: "a", t, text, ...o });

const LINE_M = "Mağaza Hattı", LINE_D = "Destek Hattı";
const CHATS = [
  { line: LINE_M, no: "90555 000 00 01", name: "Elif Yıldırım", bilgi: "Düzenli müşteri, Ankara", favorite: true, unread: 0, msgs: [
    cu(at(2, 3), "Merhaba, çift kişilik nevresim takımlarınız var mı? Açık mavi çizgili olanı görmüştüm."),
    me(at(2, 2, 55), "Merhaba Elif Hanım, evet var 😊 %100 pamuk, saten ve poplin seçenekleri mevcut. Fotoğrafını gönderiyorum."),
    me(at(2, 2, 54), "Açık mavi çizgili poplin, çift kişilik. 850 TL", { media: "stripe", type: "image" }),
    cu(at(2, 2, 40), "Çok güzelmiş! Yastık kılıfı da dahil mi?", { k: "q1" }),
    me(at(2, 2, 38), "Takımda 2 adet yastık kılıfı dahil. İsterseniz fazladan da ekleyebiliriz, tanesi 120 TL.", { reply: "q1" }),
    cu(at(2, 2, 30), "O zaman 1 takım ve 2 ekstra kılıf alıyorum. Adresimi yazayım mı?"),
    me(at(2, 2, 28), "Tabii, sipariş için adres ve telefon yeterli."),
    cu(at(2, 2, 20), "Menekşe Sk. No:5 D:3 Çankaya/Ankara. Kartla ödeyeceğim."),
    me(at(2, 2, 15), "Siparişiniz oluşturuldu, ödeme linkini gönderiyorum. Teşekkürler 🙏"),
    me(at(1, 20), "Elif Hanım siparişiniz kargoya verildi. Takip no: PAMUK-48210", { k: "kargo" }),
    cu(at(1, 8), "Elime ulaştı, çok memnun kaldım. Teşekkürler!"),
    me(at(1, 7, 55), "Rica ederiz, keyifle kullanın 🌿", { react: "❤️" }),
  ] },
  { line: LINE_M, no: "90555 000 00 02", name: "Murat Aksoy", bilgi: "Otel alımı, toptan", pinned: true, unread: 2, msgs: [
    cu(at(1, 2), "İyi günler, otelimiz için banyo havlusu alacağız. Toptan fiyatınız nedir?"),
    me(at(1, 1, 50), "İyi günler Murat Bey, adet ve ebada göre değişiyor. Kaç adet düşünüyorsunuz?"),
    cu(at(1, 1), "50x90 ve 70x140 karışık, toplam 120 adet kadar."),
    me(at(1, 0, 30), "Güncel toptan fiyat listemiz ektedir. 100 adet üzeri ilave indirim var.", { media: "pdf", type: "document", k: "liste" }),
    cu(at(0, 3), "Teşekkürler, inceleyip döneceğim."),
    cu(at(0, 1, 30), "Listede 70x140 için 280 TL yazıyor, 120 adet alırsak net fiyat ne olur?", { reply: "liste" }),
    me(at(0, 0, 55), "Murat Bey 120 adette 70x140 havlu 258 TL'ye gelir, KDV dahil.", { st: "delivered" }),
    cu(at(0, 0, 25), "Ayrıca numune gönderebilir misiniz?"),
  ] },
  { line: LINE_M, no: "90555 000 00 03", name: "Ayşe Demirtaş", bilgi: "Perde ölçüsü bekliyor", unread: 2, msgs: [
    cu(at(0, 3), "Merhaba, salon için tül perde yaptırmak istiyorum, ölçüyü nasıl vereceğim?"),
    me(at(0, 2, 55), "Merhaba Ayşe Hanım. Korniş genişliği ve tavandan yere yüksekliği yeterli. Pile sıklığı 1/2 mi 1/3 mü olsun?"),
    cu(at(0, 2, 30), "Korniş 280 cm, yükseklik 260. Pile 1/3 olsun."),
    me(at(0, 2, 25), "Anladım. 280x260, 1/3 pile için kumaş 8,4 metre. İki panel dikim dahil 1.280 TL tutuyor."),
    cu(at(0, 2), "Tamam uygun. Kumaş rengi krem olabilir mi?"),
    me(at(0, 1, 58), "Krem, ekru ve beyaz stokta var. Krem salonlara çok yakışıyor."),
    cu(at(0, 1), "Evin adresi burası, ölçü için uğrayabilir misiniz?", { loc: { lat: 39.9334, lon: 32.8597, name: "Gül Sokak No:7, Örnek Mah., Çankaya/Ankara" } }),
    me(at(0, 0, 30), "Tabii, ölçü için size uğrarız. Yarın uygun mu?", { st: "delivered" }),
    cu(at(0, 0, 8), "Yarın öğleden sonra müsaitim."),
    cu(at(0, 0, 3), "Bu arada ölçü hizmeti ücretli mi?"),
  ] },
  { line: LINE_M, no: "90555 000 00 04", name: "Hakan Çelik", bilgi: "Bornoz siparişi", favorite: true, unread: 0, msgs: [
    cu(at(1, 2), "Siparişimin kargo takip numarası var mı?"),
    ai(at(1, 2), "Merhaba Hakan Bey! Siparişiniz kargoya verildi. Takip no: PAMUK-47731. Kargo firmasının sitesinden sorgulayabilirsiniz."),
    cu(at(1, 1, 50), "Şubede bekliyor görünüyor 4 gündür, ne zaman gelir?"),
    me(at(1, 1, 40), "Hakan Bey kargo firmasıyla görüştüm, yarın dağıtıma çıkacak. Talebinizi de kaydettim."),
    cu(at(0, 5), "Kargo bugün teslim edildi, teşekkürler 👍"),
    me(at(0, 4, 55), "Sevindik, iyi kullanımlar!"),
  ] },
  { line: LINE_M, no: "90555 000 00 05", name: "Zeynep Karaca", bilgi: "İade talebi", unread: 0, msgs: [
    cu(at(1, 4), "Merhaba, aldığım nevresimin rengi sitedeki fotoğraftan farklı geldi, iade edebilir miyim?"),
    me(at(1, 3, 50), "Merhaba Zeynep Hanım, üzgünüz. 14 gün içinde iade edebilirsiniz. Bir fotoğraf atabilir misiniz?"),
    cu(at(1, 3, 30), "Işık yüzünden mi bilmiyorum ama daha gri duruyor", { media: "swatch", type: "image" }),
    me(at(1, 3), "Anladım, kumaş partisinde ton farkı olmuş olabilir. İsterseniz değişim yapalım ya da ücret iadesi.", { st: "delivered" }),
    cu(at(1, 2), "Ücret iadesi olsun lütfen."),
    me(at(1, 1, 50), "Tamam, talebinizi aldık. Kargo kodunu birazdan göndereceğim.", { react: "👍" }),
  ] },
  { line: LINE_M, no: "90555 000 00 06", name: "Burak Şahin", bilgi: "Pike takımı bekliyor", unread: 1, msgs: [
    cu(at(0, 5), "Selam, pike takımı için hangi renkler var?"),
    me(at(0, 4, 55), "Selam Burak Bey, gri, antrasit, bej, pudra ve haki mevcut."),
    cu(at(0, 4), "Sesli mesaj", { media: "voice", type: "audio", noText: true }),
    me(at(0, 3, 50), "Sesli mesajınızı dinledim, antrasit en çok tercih edilen. Stokta 6 adet kaldı."),
    cu(at(0, 3), "Tamam antrasiti ayırın, akşam ödemeyi yaparım."),
    cu(at(0, 0, 40), "Ödeme yapamadım, IBAN'ı tekrar atar mısınız?"),
  ] },
  { line: LINE_M, no: "90555 000 00 07", name: "Selin Aydın", bilgi: "", unread: 0, msgs: [
    cu(at(2, 10), "Misafir havlusu setinden 3 tane aldım, çok yumuşak! Yıkayınca küçülür mü?"),
    me(at(2, 9, 50), "Selin Hanım teşekkürler 😊 30 derecede yıkarsanız çok az çeker. Kurutma makinesini düşük ısıda kullanın."),
    cu(at(2, 9, 40), "Süper, bilgi için sağ olun."),
  ] },
  { line: LINE_M, group: "120363000000000001@g.us", name: "Pamuk Ev - Toptan Alıcılar", bilgi: "Toptan alıcı grubu", unread: 3, msgs: [
    me(at(0, 6), "Arkadaşlar yeni sezon havlu ve bornoz fiyatları güncellendi, liste yarın sabah gönderilecek."),
    cu(at(0, 5, 30), "Eline sağlık, bornozlarda renk çeşidi arttı mı?"),
    me(at(0, 5), "Evet, 4 yeni renk geldi: lila, nane, pudra, antrasit."),
    cu(at(0, 3, 20), "Yarınki sevkiyat öğleden önce olur mu?"),
    cu(at(0, 3, 10), "Bizim depo 13:00'te kapanıyor."),
    cu(at(0, 3), "👍"),
  ] },
  { line: LINE_D, no: "90555 000 00 08", name: "Mustafa Koç", bilgi: "Fatura düzeltme", unread: 0, msgs: [
    cu(at(1, 3), "Merhaba, faturamdaki adres yanlış yazılmış, düzeltilebilir mi?"),
    ai(at(1, 3), "Merhaba Mustafa Bey, yardımcı olmak isterim. Sipariş numaranızı ve doğru fatura adresini yazar mısınız? Talebinizi ekibimize iletiyorum."),
    cu(at(1, 2), "Sipariş no 1042. Adres: Zambak Cd. No:18/4 Kadıköy/İstanbul."),
    me(at(1, 1, 55), "Teşekkürler Mustafa Bey, düzeltilmiş faturayı e-posta ile göndereceğiz."),
    cu(at(0, 1), "Faturayı aldım, teşekkür ederim."),
    me(at(0, 0, 55), "Rica ederiz 🙏", { st: "delivered" }),
  ] },
  { line: LINE_D, no: "90555 000 00 09", name: "Derya Polat", bilgi: "Kargo gecikmesi", unread: 2, msgs: [
    cu(at(2, 22), "Merhaba, sipariş verdim ama kargo takip numarası gelmedi."),
    ai(at(2, 22), "Merhaba Derya Hanım! Siparişiniz hazırlanıyor, kargoya verildiğinde takip numarası iletilecek."),
    me(at(2, 6), "Derya Hanım siparişiniz bugün kargoya verildi. Takip no: PAMUK-48395"),
    cu(at(0, 0, 45), "Şubede görünüyor ama 2 gündür hareket yok 😕"),
    ai(at(0, 0, 44), "Anlıyorum Derya Hanım, kargonuzun durumunu kontrol etmesi için sizi yetkilimize aktarıyorum. En kısa sürede size dönülecek."),
    cu(at(0, 0, 10), "Teşekkürler, bekliyorum 🙏"),
  ] },
  { line: LINE_D, no: "90555 000 00 10", name: "Cem Özdemir", bilgi: "", unread: 0, msgs: [
    cu(at(1, 6), "İyi akşamlar, havlularınız %100 pamuk mu? Alerjim var."),
    me(at(1, 5, 40), "İyi akşamlar Cem Bey, evet %100 pamuk, boyalar Oeko-Tex sertifikalı. Sertifikayı e-postanıza göndereceğim."),
    cu(at(1, 5), "Lütfen gönderin."),
    cu(at(1, 4), "Tamam, teşekkürler. Beyaz havlu seti alacağım."),
  ] },
  { line: LINE_D, no: "90555 000 00 11", name: "Gamze Tekin", bilgi: "", unread: 0, msgs: [
    cu(at(2, 5), "Merhaba, dün verdiğim siparişi iptal etmek istiyorum."),
    ai(at(2, 5), "Merhaba Gamze Hanım, siparişiniz henüz kargoya verilmediği için iptal edebiliriz. Sipariş numaranızı alabilir miyim?"),
    cu(at(2, 4, 40), "1038"),
    me(at(2, 4, 30), "İptal ettim, ödeme 3-5 iş günü içinde kartınıza iade edilecek."),
    cu(at(2, 4), "Anladım, sağ olun 🙏"),
  ] },
];

const TICKETS = [
  { no: "90555 000 00 03", t: at(0, 1, 30), status: "acik", desc: "AI asistan aktardı: perde için yerinde ölçü randevusu istiyor, yarın öğleden sonra müsait." },
  { no: "90555 000 00 04", t: at(1, 1, 45), status: "islemde", desc: "Kargo 4 gündür şubede bekliyor, takip numarası güncellenmiyor.", notes: "Kargo firmasıyla görüşüldü, yarın dağıtıma çıkacak." },
  { no: "90555 000 00 05", t: at(1, 1, 55), status: "islemde", desc: "Nevresim rengi sitedeki fotoğraftan farklı geldi, ücret iadesi talep ediyor.", notes: "İade kargo kodu gönderilecek, ürün gelince ödeme iadesi yapılacak." },
  { no: "90555 000 00 08", t: at(1, 3), status: "kapali", desc: "Fatura adresi yanlış, düzeltilmiş fatura talep ediyor.", notes: "Düzeltilmiş fatura e-posta ile gönderildi." },
  { no: "90555 000 00 09", t: at(0, 0, 40), status: "acik", desc: "AI asistan aktardı: kargo 2 gündür şubede, hareket görünmüyor. Müşteri bilgi bekliyor." },
];

const ORDERS = [
  { no: "90555 000 00 01", name: "Elif Yıldırım", t: at(2, 2, 10), to: "teslim_edildi", pay: "card", addr: "Menekşe Sk. No:5 D:3, Çankaya/Ankara", prods: [["Çift Kişilik Nevresim Takımı (Mavi Çizgili)", 1, 850], ["Yastık Kılıfı", 2, 120]] },
  { no: "90555 000 00 02", name: "Murat Aksoy", t: at(3, 4), to: "kargoya_verildi", pay: "transfer", addr: "Deniz Cd. No:21, Konyaaltı/Antalya", note: "Otel için fatura kesilecek.", prods: [["Banyo Havlusu 50x90", 60, 95], ["Banyo Havlusu 70x140", 60, 258]] },
  { no: "90555 000 00 03", name: "Ayşe Demirtaş", t: at(0, 1, 45), to: "onaylandi", pay: "cash", addr: "Gül Sokak No:7, Çankaya/Ankara", note: "Ölçü sonrası dikim, krem renk.", prods: [["Tül Perde Paneli 280x260 (Krem)", 2, 640]] },
  { no: "90555 000 00 04", name: "Hakan Çelik", t: at(4, 3), to: "teslim_edildi", pay: "card", addr: "Çınar Mah. 12. Sk. No:3, Bornova/İzmir", prods: [["Pamuk Bornoz", 2, 520]] },
  { no: "90555 000 00 05", name: "Zeynep Karaca", t: at(5, 6), to: "iptal", pay: "card", addr: "Lale Sk. No:9 D:2, Nilüfer/Bursa", note: "Renk farkı nedeniyle iade, ücret iadesi yapılacak.", prods: [["Tek Kişilik Nevresim Takımı (Gri)", 1, 620]] },
  { no: "90555 000 00 06", name: "Burak Şahin", t: at(0, 0, 50), to: "beklemede", pay: "transfer", addr: "Papatya Sk. No:14, Kadıköy/İstanbul", note: "Ödeme bekleniyor.", prods: [["Pike Takımı (Antrasit)", 1, 1450]] },
  { no: "90555 000 00 09", name: "Derya Polat", t: at(2, 6, 30), to: "kargoya_verildi", pay: "card", addr: "Orkide Cd. No:30 D:5, Karşıyaka/İzmir", prods: [["Yatak Örtüsü (Çift Kişilik)", 1, 980], ["Dekoratif Yastık Kılıfı", 4, 85]] },
  { no: "90555 000 00 08", name: "Mustafa Koç", t: at(1, 2, 30), to: "odeme_alindi", pay: "card", addr: "Zambak Cd. No:18/4, Kadıköy/İstanbul", prods: [["El Havlusu Seti (3'lü)", 2, 180], ["Banyo Havlusu 50x90", 4, 95]] },
];

const digits = (s) => s.replace(/\D/g, "");

// ---------------------------------------------------------------- main
const removed = await cleanup();
console.log(`cleanup: ${removed} old demo user(s) removed`);

// 1. admin (SQL: no admin-creating API exists)
const adminHash = await bcrypt.hash(PASS, 10);
const adminKey = generateApiKey();
await sql(
  `INSERT INTO users (user_number, full_name, email, password, role, is_first_login, encryption_key, api_key_hash, api_key_prefix)
   VALUES ($1,'Demo Yönetici','admin@demo.local',$2,'admin',false,$3,$4,$5)`,
  [ADMIN_NO, adminHash, generateEncryptedDEK(), adminKey.apiKeyHash, adminKey.apiKeyPrefix]
);

// 2. business user. Admin POST /users would send a mail to an external n8n webhook (emailService.js WEBHOOK_URL),
// so the user is created with the same columns directly (no network egress).
const bizKey = generateApiKey();
const bizId = (await sql(
  `INSERT INTO users (user_number, full_name, email, tel, password, role, is_first_login, connection_type, encryption_key, api_key_hash, api_key_prefix, max_evolution_lines)
   VALUES ($1,'Pamuk Ev Tekstili','pamuk.ev@example.com','+90 555 000 00 00',$2,'user',false,'evolution_qr',$3,$4,$5,2) RETURNING id`,
  [BIZ_NO, adminHash, generateEncryptedDEK(), bizKey.apiKeyHash, bizKey.apiKeyPrefix]
)).rows[0].id;
await sql("DELETE FROM user_modules WHERE user_id = $1", [bizId]);
for (const m of ["chat", "orders", "tickets"]) await sql("INSERT INTO user_modules (user_id, module_id) VALUES ($1,$2)", [bizId, m]);

const adminToken = await login(ADMIN_NO);

// 3. lines. Evolution has no server here, so admin POST would roll back with 502 (admin.js phone-numbers, evolution branch).
const evoKey = generateApiKey();
const evoId = (await sql(
  `INSERT INTO phone_numbers (user_id, name, phone, connection_type, api_key_hash, api_key_prefix, evolution_instance_name, evolution_instance_key)
   VALUES ($1,$2,'905550000100','evolution_qr',$3,$4,$5,'demo-instance-key') RETURNING id`,
  [bizId, LINE_M, evoKey.apiKeyHash, evoKey.apiKeyPrefix, `user${bizId}_demo_magaza`]
)).rows[0].id;
let wbKey, wbId;
{
  const r = await call("POST", `/admin/users/${bizId}/phone-numbers`, {
    token: adminToken, expect: [201],
    body: { name: LINE_D, phone: "905550000101", webhook: "https://webhook.invalid/demo", connection_type: "whatsapp_business" },
  });
  wbKey = r.json.apiKey; wbId = r.json.phoneNumber.id;
}
const lines = { [LINE_M]: { id: evoId, key: evoKey.apiKey }, [LINE_D]: { id: wbId, key: wbKey } };
const hook = (p, key, body, expect = [200, 201]) => call("POST", p, { token: key, body, expect });
// connection state: panel shows the lines as connected
for (const l of Object.values(lines)) await hook("/messages/connection-update", l.key, { state: "open", statusReason: 200 }, [200]);


// 4. chats
const bizToken = await login(BIZ_NO);
const backdate = []; // [whatsapp_message_id, minutesAgo]
let sentCount = 0;
for (const [ci, chat] of CHATS.entries()) {
  const line = lines[chat.line];
  const sessionId = chat.group || (chat.line === LINE_M ? `${digits(chat.no)}@s.whatsapp.net` : digits(chat.no));
  chat.session = sessionId; chat.phoneId = line.id;
  const ids = {};
  for (const [mi, m] of chat.msgs.entries()) {
    const mesaj_id = `3EB0DEMO${String(ci + 1).padStart(2, "0")}${String(mi + 1).padStart(2, "0")}`;
    if (m.k) ids[m.k] = mesaj_id;
    const body = {
      session_id: sessionId, mesaj_id,
      message_type: m.type || (m.loc ? "location" : "text"),
      message_content: m.noText ? undefined : m.text,
    };
    if (m.w === "s") body.sender_type = "self";
    if (m.w === "a") body.sender_type = "ai";
    if (m.reply) body.context_id = ids[m.reply];
    if (m.media) { const f = media[m.media]; body.file_base64 = f.buf.toString("base64"); body.file_name = f.file_name; body.file_type = f.file_type; }
    if (m.loc) { body.latitude = m.loc.lat; body.longitude = m.loc.lon; body.location_name = m.loc.name; } // name given: no Nominatim call
    await hook("/messages/incoming", line.key, body, [201]);
    sentCount++;
    backdate.push([mesaj_id, m.t]);
    if (m.w !== "c") {
      const st = m.st || "read";
      if (st !== "sent") await hook("/messages/webhook/status", line.key, { whatsapp_message_id: mesaj_id, status: st }, [200]);
    }
    if (m.react) await hook("/messages/reaction", line.key, { whatsapp_message_id: mesaj_id, from: sessionId, emoji: m.react }, [200]);
  }
  await call("PUT", `/messages/people/${encodeURIComponent(sessionId)}`, { token: bizToken, body: { name: chat.name, bilgi: chat.bilgi || "", phone_number_id: line.id }, expect: [200] });
  await call("POST", `/messages/mark-read/${encodeURIComponent(sessionId)}`, { token: bizToken, body: { phone_number_id: line.id }, expect: [200] });
  if (chat.pinned) await call("POST", `/messages/pin/${encodeURIComponent(sessionId)}`, { token: bizToken, body: { phone_number_id: line.id, is_pinned: true }, expect: [200] });
  if (chat.favorite) await call("POST", `/messages/favorite/${encodeURIComponent(sessionId)}`, { token: bizToken, body: { phone_number_id: line.id, is_favorite: true }, expect: [200] });
}

// timestamps (the incoming API stamps NOW(); rewrite to the planned timeline), read state, unread counts
for (const [id, mins] of backdate)
  await sql(`UPDATE "${bizId}_chat" SET zaman = NOW() - make_interval(secs => $2) WHERE whatsapp_message_id = $1`, [id, mins * 60]);
await sql(`UPDATE "${bizId}_files" f SET uploaded_at = c.zaman FROM "${bizId}_chat" c WHERE c.file_id = f.file_id`);
await sql(`UPDATE "${bizId}_people" p SET last_message_at = (SELECT MAX(zaman) FROM "${bizId}_chat" c WHERE c.person_id = p.id AND c.direction = 'in'),
           created_at = (SELECT MIN(zaman) FROM "${bizId}_chat" c WHERE c.person_id = p.id), updated_at = NOW()`);
for (const chat of CHATS) {
  if (!chat.unread) continue;
  const pid = (await sql(`SELECT id FROM "${bizId}_people" WHERE session_id=$1 AND phone_number_id=$2`, [chat.session, chat.phoneId])).rows[0].id;
  await sql(`UPDATE "${bizId}_chat" SET mesaj_durumu='delivered' WHERE id IN
             (SELECT id FROM "${bizId}_chat" WHERE person_id=$1 AND direction='in' ORDER BY zaman DESC LIMIT $2)`, [pid, chat.unread]);
  await sql(`UPDATE "${bizId}_people" SET unread_count=$2 WHERE id=$1`, [pid, chat.unread]);
}

// 5. tickets (incoming API, then status/notes through the panel API)
const ticketIds = [];
for (const t of TICKETS) {
  const line = lines[CHATS.find((c) => c.no === t.no).line];
  const r = await call("POST", "/tickets/incoming", { key: line.key, body: { phone: digits(t.no), description: t.desc }, expect: [201] });
  const id = r.json.ticket.id; ticketIds.push([id, t]);
  if (t.status !== "acik") await call("PUT", `/tickets/${id}/status`, { token: bizToken, body: { status: t.status }, expect: [200] });
  if (t.notes) await call("PUT", `/tickets/${id}/notes`, { token: bizToken, body: { notes: t.notes }, expect: [200] });
}
for (const [id, t] of ticketIds) {
  await sql(
    `UPDATE "${bizId}_tickets" SET created_at = NOW() - make_interval(secs => $2),
       updated_at = NOW() - make_interval(secs => $2::float8 - $3::float8),
       processing_at = CASE WHEN status IN ('islemde','kapali') THEN NOW() - make_interval(secs => $2::float8 - 1800) END,
       closed_at = CASE WHEN status = 'kapali' THEN NOW() - make_interval(secs => $2::float8 - 5400) END WHERE id = $1`,
    [id, t.t * 60, t.status === "acik" ? 0 : 1800]
  );
}

// 6. orders (incoming API, then advance one step at a time through the panel API)
const FLOW = ["beklemede", "onaylandi", "odeme_alindi", "kargoya_verildi", "teslim_edildi"];
const orderIds = [];
for (const o of ORDERS) {
  const line = lines[CHATS.find((c) => c.no === o.no).line];
  const r = await hook("/orders/incoming", line.key, {
    customer_name: o.name, customer_phone: "+" + o.no.replace(/^90555/, "90 555"), delivery_address: o.addr, payment_type: o.pay, note: o.note,
    products: o.prods.map(([name, qty, price]) => ({ name, qty, price })),
  }, [201]);
  const id = r.json.order_id; orderIds.push([id, o]);
  if (o.to === "iptal") await call("PUT", `/orders/${id}/status`, { token: bizToken, body: { action: "cancel" }, expect: [200] });
  else for (let i = 0; i < FLOW.indexOf(o.to); i++) await call("PUT", `/orders/${id}/status`, { token: bizToken, body: { action: "next" }, expect: [200] });
}
for (const [id, o] of orderIds)
  await sql(`UPDATE "${bizId}_orders" SET created_at = NOW() - make_interval(secs => $2), updated_at = NOW() - make_interval(secs => $2::float8 * 0.6) WHERE id = $1`, [id, o.t * 60]);

// 7. notifications: message ones (made by the incoming flow) follow the message time; read unless the chat is unread
await sql(`UPDATE notifications n SET created_at = c.zaman::timestamptz
           FROM "${bizId}_chat" c WHERE n.user_id = $1 AND n.type = 'message' AND (n.metadata->>'message_id')::int = c.id`, [bizId]);
await sql(`UPDATE notifications n SET read_at = NOW() WHERE n.user_id = $1 AND n.type = 'message' AND NOT EXISTS
           (SELECT 1 FROM "${bizId}_chat" c WHERE c.id = (n.metadata->>'message_id')::int AND c.direction = 'in' AND c.mesaj_durumu <> 'read')`, [bizId]);
await sql(`UPDATE notifications SET dismissed_at = NOW() WHERE user_id = $1 AND type = 'message' AND read_at IS NOT NULL`, [bizId]); // keep the bell short: only unread message ones stay
await sql(`UPDATE notifications SET created_at = NOW() - interval '3 days', read_at = NOW() - interval '3 days' WHERE user_id = $1 AND type = 'connection_restored'`, [bizId]);
const extra = [
  ["ticket", "info", "Yeni talep", "90555 000 00 09: Kargo 2 gündür şubede, hareket görünmüyor.", "/tickets", at(0, 0, 40), false],
  ["order", "info", "Yeni sipariş", "Burak Şahin: Pike Takımı (Antrasit) x1", "/orders", at(0, 0, 50), false],
  ["order", "info", "Sipariş onaylandı", "Ayşe Demirtaş siparişi onaylandı.", "/orders", at(0, 1, 40), false],
  ["ticket", "info", "Talep kapatıldı", "Mustafa Koç: Fatura adresi düzeltildi.", "/tickets", at(1, 0, 30), true],
];
for (const [type, sev, title, body, url, ago, read] of extra)
  await sql(`INSERT INTO notifications (user_id,type,severity,title,body,action_url,delivered_channels,created_at,read_at)
             VALUES ($1,$2,$3,$4,$5,$6,'{in_app}', NOW() - make_interval(secs => $7), CASE WHEN $8 THEN NOW() END)`, [bizId, type, sev, title, body, url, ago * 60, read]);

// No Evolution server locally: mark history as synced so the panel doesn't try lazy sync
await sql(`UPDATE "${bizId}_people" SET history_synced_at = NOW(), history_exhausted = true`);

// ---------------------------------------------------------------- summary
const count = async (t) => (await sql(`SELECT COUNT(*)::int AS n FROM "${bizId}_${t}"`)).rows[0].n;
console.log(JSON.stringify({
  admin: { userNumber: ADMIN_NO, password: PASS },
  business: { userNumber: BIZ_NO, password: PASS, id: bizId },
  lines: { [LINE_M]: evoId, [LINE_D]: wbId },
  people: await count("people"), messages: await count("chat"), files: await count("files"),
  tickets: await count("tickets"), orders: await count("orders"),
  notifications: (await sql("SELECT COUNT(*)::int AS n FROM notifications WHERE user_id=$1", [bizId])).rows[0].n,
}, null, 1));
await pool.end();
process.exit(0);
