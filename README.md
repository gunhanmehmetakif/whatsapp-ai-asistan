# WhatsApp AI Asistan

İşletmenin WhatsApp hattına gelen mesajları bir yapay zekâ asistanı karşılar. Soruyu cevaplar, siparişi ve destek talebini alır, kendi çözemeyeceği konuyu yetkiliye aktarır. Bu repo asistanın çalıştığı merkezdir. Her konuşma buraya kaydedilir; sipariş ve talep buraya yazılır. Yetkili de aynı panelden her konuşmayı izler ve gerektiğinde araya girip konuşmayı sürdürür. Bir işletme birden çok hat bağlayabilir. Mesajlar, kişi adları, dosyalar ve siparişler işletmeye özel bir anahtarla şifreli saklanır.

![Node.js](https://img.shields.io/badge/Node.js-Express_4-339933) ![Socket.IO 4](https://img.shields.io/badge/Socket.IO-4-010101) ![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1) ![React 19](https://img.shields.io/badge/React-19-61DAFB) ![n8n](https://img.shields.io/badge/AI_ak%C4%B1%C5%9F%C4%B1-n8n-EA4B71) ![Evolution API](https://img.shields.io/badge/WhatsApp-Evolution_%2B_Business_API-25D366) ![PWA](https://img.shields.io/badge/PWA-Web_Push-5A0FC8) ![Lisans MIT](https://img.shields.io/badge/Lisans-MIT-green)

![AI müşteriyi karşılar, siparişi alır, iade isteğini yetkiliye aktarır, yetkili konuşmayı devralır](docs/vitrin/baslik.svg)

## Ne işe yarar

Küçük bir işletmede WhatsApp bir telefondadır. Gece gelen "fiyatı ne?" sorusu sabaha kalır, sipariş deftere yazılır, iade isteği unutulur. AI Asistan bu ilk karşılamayı bir yapay zekâya bırakır:

- **Cevaplar:** Fiyat, stok, kargo gibi sık soruları anında yanıtlar. Mesajı panelde mor **AI** rozetiyle görünür.
- **Sipariş alır:** Ürünü, adedi ve adresi konuşmadan çıkarır, siparişi panele yazar.
- **Talep açar, yetkiliye aktarır:** İade, şikâyet ya da randevu gibi insan gerektiren konularda talep açar ve müşteriye yetkiliye aktarıldığını söyler. Açık talep panelde anında sohbet rozetine eklenir.
- **Yetkili devralır:** Panel bir WhatsApp ekranı gibidir. Yetkili her konuşmayı canlı izler, istediği an yazmaya başlar; cevabı aynı hattan müşteriye gider.

## Canlı akış

<table>
<tr>
<td width="72%"><img src="docs/vitrin/canli.gif" alt="Masaüstünde canlı akış: müşteri yazar, AI cevap verir, yeni müşteri listeye düşer"></td>
<td width="28%"><img src="docs/vitrin/telefon.gif" alt="Telefonda canlı akış"></td>
</tr>
<tr>
<td>Masaüstü</td>
<td>Telefon (PWA)</td>
</tr>
</table>

Bu kayıtlar uygulamanın kendisinden alındı, canlandırma değil. Mesajlar gerçek webhook ucundan (`POST /api/messages/incoming`) gönderildi. Müşteri yazıyor, AI asistanın cevabı mor rozetle düşüyor, müşteri dönüyor. Ardından kayıtlı olmayan bir numara yazıyor ve listenin en üstüne okunmamış rozetiyle çıkıyor. Sayfa hiç yenilenmiyor; her şey Socket.IO ile geliyor. Panel telefonda da aynı çalışır ve ana ekrana uygulama olarak eklenebilir.

## Nasıl çalışır

![Mesaj hattan gelir, AI karar verir, API kaydeder, yetkili panelde devralır](docs/vitrin/akis.svg)

**Hat.** Bir hat iki yoldan bağlanır:

- **QR hattı (Evolution API):** Yönetici hattı ekler, kullanıcı panelde QR kodu okutur. Backend Evolution API'ye doğrudan bağlıdır. Hattın webhook'unu kendisi kurar; gelen mesajları, okundu bilgisini ve bağlantı durumunu kendisi alır. Sohbet listesi ve geçmiş mesajlar telefondan çekilir, grup sohbetleri de gelir.
- **WhatsApp Business API hattı:** Meta tarafı bir n8n köprüsüyle bağlanır. Köprü gelen mesajı hatta özel API anahtarıyla `/api/messages/incoming` ucuna yollar; giden mesajlar hattın webhook adresine gider. Bu hatta şablon mesaj gönderilir ve 24 saat kuralı uygulanır.

**AI asistan.** Asistanın kendisi bir n8n akışıdır: mesajı okur, bir dil modeline sorar ve sonucu üç uçtan birine yazar:

| Ne yapar | Uç | Panelde |
|---|---|---|
| Cevap verir | `POST /api/messages/incoming` (`sender_type: "ai"`) | Mor AI rozetli mesaj |
| Sipariş açar | `POST /api/orders/incoming` | Siparişler ekranı, "beklemede" |
| Yetkiliye aktarır | `POST /api/tickets/incoming` | Açık talep, anlık sohbet rozeti |

Üçü de hattın API anahtarıyla (`x-api-key`) korunur. Dil modeli ve akış dışarıda durduğu için model istenildiği gibi değiştirilebilir; backend hangi modelin kullanıldığını bilmez. Akışın kendisi bu repoda değildir (bkz. [Yol haritası](#yol-haritası)).

## Özellikler

- **AI asistan ve yetkili aynı ekranda:** AI mesajları rozetle ayrışır. Yetkili her konuşmayı canlı görür, istediği an yazar. Talep ve sipariş sohbetin yanında açılır.
- **Çok hat:** Bir işletmeye birden çok hat bağlanır. Her hattın kendi API anahtarı, rengi ve canlı bağlantı durumu vardır. Sohbet listesi hatta göre süzülebilir.
- **Anlık sohbet:** Socket.IO ile gelen mesaj, iletildi/okundu durumu, emoji tepkisi ve hat bağlantı olayları sayfa yenilemeden gelir.
- **Zengin mesaj:** Fotoğraf, video, ses, belge, konum ve sticker alınır. Fotoğraf, video, ses ve belge gönderilir. Alıntılı yanıt, grup sohbetleri, telefondan yazılan mesajların panele düşmesi de var.
- **Sohbet yönetimi:** Sabitleme, favori, arşiv, sessize alma, engelleme, okunmadı işaretleme, sohbet içinde arama, kişi notu.
- **Talepler:** Konuşmadan destek talebi açılır (açık → işlemde → kapalı), not eklenir. Dış sistemler de API anahtarıyla talep açabilir.
- **Siparişler:** Beklemede → onaylandı → ödeme alındı → kargoya verildi → teslim edildi akışı, telefona göre arama, not. Sipariş dışarıdan API ile de gelebilir.
- **Yönetici paneli:** Hesap açma (kayıt ekranı yoktur), modül atama, hat ekleme ve API anahtarı yenileme, denetim kayıtları, sistem ayarları.
- **Bildirim:** Web push (PWA), masaüstü bildirimi ve ses, sekme başlığında okunmamış sayısı. Birden çok sekme açıksa bildirim tek sekmeden çalar.
- **Güvenlik ve KVKK:** İşletme başına anahtarla AES-256-GCM şifreleme, IP'ye bağlı oturumlar, hesap kilidi, istek sınırı, SSRF koruması, denetim kaydı, kullanıcının kendi verisini indirebilmesi.

## Ekran görüntüleri

Aşağıdaki kayıtlar ve ekranlar uygulamanın kendisinden, uydurma veriyle alındı. İşletme, kişiler, telefon numaraları ve siparişler gerçek değildir; ürün fotoğrafları yapay zekâ ile üretildi.

### AI ve yetkili aynı sohbette

| | |
|---|---|
| ![AI yetkiliye aktarıyor](docs/vitrin/sohbet-devir.png) | ![AI kargo sorusunu cevaplıyor](docs/vitrin/sohbet-ai.png) |
| **Yetkiliye aktarma.** Kargo şikâyetinde AI müşteriye yetkiliye aktarıldığını söyler, talep açılır. | **AI cevabı.** Takip numarası sorusunu AI cevaplar; yetkili sonra konuşmayı sürdürür. |
| ![Belge ve alıntılı yanıt](docs/vitrin/sohbet-belge.png) | ![Müşteri fotoğrafı](docs/vitrin/sohbet-foto.png) |
| **Belge ve alıntılı yanıt.** Toptan fiyat listesi PDF olarak gider, müşteri ona alıntıyla döner. | **Fotoğraf.** Müşteri gelen ürünün rengini fotoğrafla gösterir; konuşma iade talebine döner. |

Sesli mesaj, video, konum, sticker ve WhatsApp grupları da gelir (bkz. "Diğer ekranlar").

### Konuşmadan işe: talep ve sipariş

<table>
<tr>
<td width="72%"><img src="docs/screenshots/32-siparisler.png" alt="Siparişler"></td>
<td width="28%" rowspan="2"><img src="docs/screenshots/53-mobil-siparis.png" alt="Telefonda siparişler"></td>
</tr>
<tr>
<td><img src="docs/screenshots/30-talepler.png" alt="Talepler"></td>
</tr>
</table>

AI'ın açtığı sipariş ve talepler buraya düşer. Sipariş her adımda tek düğmeyle ilerler (beklemede → onaylandı → ödeme alındı → kargoda → teslim). Talepler kişiye göre gruplanır, açık talep sayısı sohbet rozetine eklenir. İkisi de dışarıdan API anahtarıyla açılabilir; bir n8n akışı WhatsApp'tan gelen siparişi doğrudan buraya yazabilir.

### Güvenlik

![Zarf şifreleme: mesaj diskte enc:... olarak durur, panelde okunur](docs/vitrin/sifreleme.svg)

Her işletmenin ayrı bir veri anahtarı vardır. Bu anahtar sunucudaki ana anahtarla şifrelenip veritabanında tutulur (zarf şifreleme). Mesaj metni, kişi adı, dosya içeriği ve sipariş ayrıntısı bu anahtarla AES-256-GCM ile şifrelenir. Veritabanının bir kopyası tek başına okunamaz. Ama şifreleme sunucu tarafındadır, uçtan uca şifreleme değildir: ana anahtara erişen sunucu yöneticisi veriyi çözebilir.

Her kullanıcının sohbet, kişi, dosya, talep ve sipariş tabloları hesap açılınca ayrı ayrı oluşturulur (`{id}_chat`, `{id}_people` ...). İşletmelerin verileri aynı tabloda karışmaz.

Oturumlar da sıkı: token oturum kimliğini ve IP'yi taşır, IP değişirse oturum düşer; aktif cihazlar listelenir, hepsinden tek tuşla çıkılır. Beş hatalı girişte hesap on dakika kilitlenir. Webhook'lar hat başına API anahtarı ve IP izin listesiyle korunur, giden webhook adresleri SSRF'ye karşı denetlenir. Kullanıcı kendi verisini ZIP olarak indirebilir, yönetici işlemleri denetim kaydına düşer.

<details>
<summary>Diğer ekranlar</summary>

| | |
|---|---|
| ![Giriş](docs/screenshots/01-giris.png) | ![Sohbet listesi](docs/screenshots/03-sohbet-liste.png) |
| Giriş: 6 haneli kullanıcı numarası | Sohbet listesi: hat etiketi, sabit, favori, okunmamış |
| ![Ürün fotoğrafı](docs/screenshots/15-sohbet-urun.png) | ![Şablon](docs/screenshots/17-sohbet-sablon.png) |
| Ürün fotoğrafı ve alıntılı yanıt | Business API hattında 24 saat dolunca şablon mesaj |
| ![Sesli mesaj](docs/vitrin/sohbet-ses.png) | ![Grup](docs/vitrin/sohbet-grup.png) |
| Sesli mesaj; okundu tikleri anlık değişir | QR hattında WhatsApp grupları da gelir |
| ![Yönetici](docs/screenshots/40-admin.png) | ![Kullanıcı detayı](docs/screenshots/41-admin-kullanici.png) |
| Yönetici paneli | Hesap detayı: modüller, hatlar, API anahtarları |
| ![Hatlar](docs/screenshots/31-hatlar.png) | ![Profil](docs/screenshots/33-profil.png) |
| WhatsApp hatları ve bağlantı durumu | Profil, oturumlar, veri indirme |

Telefonda:

| | | |
|---|---|---|
| ![](docs/screenshots/51-mobil-liste.png) | ![](docs/screenshots/52-mobil-sohbet.png) | ![](docs/screenshots/53-mobil-siparis.png) |

</details>

## Teknolojiler

- **Backend:** Node.js, Express 4, Socket.IO 4, PostgreSQL (`pg`), JWT, bcrypt, helmet, express-rate-limit, web-push, AWS SDK (R2/S3), PM2
- **Frontend:** React 19, Vite 7, Tailwind CSS 3, React Router 7, socket.io-client, vite-plugin-pwa, lucide-react
- **Entegrasyon:** Evolution API (QR hattı), WhatsApp Business API (n8n gibi bir köprüyle), Cloudflare R2 ya da S3 uyumlu depolama

## Kurulum

Gereksinimler: Node.js 20-22, Docker.

```bash
docker compose up -d          # PostgreSQL :5432 + MinIO (S3) :9000, "asistan" bucket'ı
cd backend && npm install
cp .env.example .env
```

`backend/.env` içinde yerel değerler:

```ini
DB_HOST=127.0.0.1
DB_PORT=5432
DB_USER=asistan
DB_PASSWORD=asistan
DB_NAME=asistan
JWT_SECRET=<openssl rand -hex 32>
ENCRYPTION_MASTER_KEY=<openssl rand -hex 32>
FRONTEND_URL=http://localhost:5173
R2_ENDPOINT=http://127.0.0.1:9000
R2_ACCESS_KEY_ID=asistan
R2_SECRET_ACCESS_KEY=asistan123
R2_BUCKET_NAME=asistan
```

`ENCRYPTION_MASTER_KEY` bütün şifrelemenin kökü: kaybolursa veri okunamaz. Dosya deposu zorunludur; yerelde MinIO, yayında Cloudflare R2 ya da başka bir S3 uyumlu depo kullanılır.

```bash
node migrate.js                                                  # şema ve kullanıcı tablosu tetikleyicileri
node scripts/create-admin.js 100001 admin@example.com 'Guclu-Sifre-123'
npm run dev                                                      # API :3000

cd ../frontend && npm install && npm run dev                     # panel :5173
```

`100001` numarası ve şifreyle girip yönetici panelinden ilk işletme hesabını açın. Geçici şifre ekranda bir kez gösterilir. Sonra hesaba hat ekleyin.

Hat bağlamak için:

- **QR hattı:** `EVOLUTION_API_URL`, `EVOLUTION_API_KEY` ve Evolution'ın webhook göndereceği dış adres `BACKEND_URL`.
- **Business API hattı:** Hatta köprünün (ör. n8n) giden mesaj webhook adresini yazın. Köprü gelen mesajları hattın API anahtarıyla `POST /api/messages/incoming` ucuna göndersin (`x-api-key` başlığı; gövde: `session_id`, `message_type`, `message_content`, isteğe bağlı `push_name`, `sender_type`, `file_base64` ...). Köprü başka bir makinedeyse adresini `WEBHOOK_ALLOWED_IPS`'e ekleyin.

İsteğe bağlı: Web push için `VAPID_*`, hesap ve şifre e-postaları için `MAIL_WEBHOOK_URL`, destek talepleri için `SUPPORT_WEBHOOK_URL`, kritik hata uyarıları için `ALERT_WEBHOOK_URL`. Boş bırakılanlar ilgili özelliği kapatır.

## Komutlar

| Komut | Ne yapar |
|---|---|
| `backend: npm run dev` | API'yi nodemon ile başlatır |
| `backend: node migrate.js` | Şemayı kurar ya da günceller (idempotent) |
| `backend: node scripts/create-admin.js` | İlk yöneticiyi oluşturur |
| `frontend: npm run dev` | Paneli başlatır |
| `frontend: npm run build` | Üretim derlemesi (PWA dahil) |
| `frontend: npm run lint` | ESLint |

## Proje yapısı

```
backend/
  server.js             Express + Socket.IO, zamanlanmış temizlikler
  migrate.js            Tek veritabanı kaynağı: tablolar, kullanıcı başına tablo tetikleyicileri
  routes/               auth, messages, tickets, orders, admin, user, push, webhook (Evolution)
  services/             Evolution entegrasyonu, gelen mesaj işleme, geçmiş senkronu, depolama, bildirim
  middleware/           JWT, webhook anahtarı ve IP kontrolü
  utils/                şifreleme (AES-256-GCM, zarf), SSRF kontrolü, denetim kaydı
frontend/src/
  pages/user/           sohbet ekranı ve panelleri (talepler, hatlar, ayarlar)
  pages/orders/         siparişler
  pages/admin/          yönetici paneli
  context/ hooks/       oturum, socket, bildirim, tema
database/archive/       eski SQL dosyaları (kullanılmıyor, migrate.js esas)
```

## Yayına alma

Uygulama tek sunucuda çalışacak şekilde yazıldı: backend PM2 ile, frontend derlenip Nginx ile sunulur; `deploy.sh` bu kurulumu adım adım yapar. Frontend için `frontend/Dockerfile` ve `nixpacks.toml` da var. Yayında `FRONTEND_URL` CORS için, `VITE_API_URL` frontend derlemesi için verilmelidir.

## Yol haritası

Proje geliştirmeye açık. Sıradaki adımlar:

- **Örnek n8n akışı:** Cevap, sipariş ve yetkili devri yapan hazır bir akış dosyası (`n8n/`).
- **AI'ı durdur / devral anahtarı:** Yetkili yazmaya başlayınca o sohbette AI'ın susması, sohbet başına açılıp kapanabilmesi.
- **Doğrudan Meta Cloud API:** Business API hattının köprüsüz bağlanması.
- **Yerleşik AI ayarı:** Model, sistem talimatı ve ürün listesinin panelden girilmesi.

Katkı ve öneri için issue açabilirsiniz.

## Geçmiş

Bu proje, Mart-Nisan 2026'da geliştirdiğim Kodbox ailesinin ilk ürün denemesi (iç adı "Kodbox Sohbet"). Aynı fikir daha sonra modüler platform [Çarşı](https://github.com/gunhanmehmetakif/carsi) içinde bir "gelen kutusu" modülü olarak yeniden planlandı.

## Lisans

[MIT](LICENSE)
