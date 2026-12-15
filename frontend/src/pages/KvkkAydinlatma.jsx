const KvkkAydinlatma = () => {
  return (
    <div className="h-screen overflow-y-auto bg-[#f6f8f6] dark:bg-[#112111] py-8 px-4 sm:px-6 transition-colors duration-200">
      <div className="max-w-3xl mx-auto bg-white dark:bg-zinc-900 rounded-2xl shadow-lg border border-gray-100 dark:border-white/5 p-6 sm:p-10">
        {/* Header */}
        <div className="flex items-center gap-3 mb-8 pb-6 border-b border-gray-100 dark:border-white/10">
          <div className="w-12 h-12 bg-[#19b319]/10 rounded-full flex items-center justify-center flex-shrink-0">
            <svg className="w-6 h-6 text-[#19b319]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
            </svg>
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-zinc-900 dark:text-zinc-100">
              Kişisel Verilerin İşlenmesine İlişkin Aydınlatma Metni
            </h1>
            <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
              6698 Sayılı Kişisel Verilerin Korunması Kanunu uyarınca
            </p>
          </div>
        </div>

        <div className="prose prose-zinc dark:prose-invert max-w-none text-sm sm:text-base leading-relaxed space-y-6">
          {/* 1. Veri Sorumlusu */}
          <section>
            <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-100 mb-3">1. Veri Sorumlusu / Veri İşleyen</h2>
            <p className="text-zinc-700 dark:text-zinc-300">
              <strong>WhatsApp AI Asistan</strong> olarak, 6698 sayılı Kişisel Verilerin Korunması Kanunu ("KVKK") kapsamında, 
              sohbet panelimizi kullanan firma çalışanlarının kişisel verilerini aşağıda açıklanan amaçlarla ve 
              hukuki sebeplere dayalı olarak işlemekteyiz.
            </p>
            <p className="text-zinc-700 dark:text-zinc-300">
              WhatsApp AI Asistan, firmanızın müşterileriyle yürüttüğü WhatsApp iletişiminde <strong>veri işleyen</strong> konumundadır. 
              Panel kullanıcıları (firma çalışanları) açısından ise işlenen kişisel veriler bakımından aydınlatma 
              yükümlülüğünü yerine getirmektedir.
            </p>
          </section>

          {/* 2. İşlenen Kişisel Veriler */}
          <section>
            <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-100 mb-3">2. İşlenen Kişisel Veriler</h2>
            <div className="overflow-x-auto">
              <table className="min-w-full text-sm border border-gray-200 dark:border-white/10 rounded-lg overflow-hidden">
                <thead className="bg-gray-50 dark:bg-zinc-800">
                  <tr>
                    <th className="px-4 py-2 text-left font-semibold text-zinc-700 dark:text-zinc-300">Veri Kategorisi</th>
                    <th className="px-4 py-2 text-left font-semibold text-zinc-700 dark:text-zinc-300">Açıklama</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-white/5">
                  <tr><td className="px-4 py-2 text-zinc-700 dark:text-zinc-300">Kimlik Bilgileri</td><td className="px-4 py-2 text-zinc-600 dark:text-zinc-400">Ad-soyad, kullanıcı numarası</td></tr>
                  <tr><td className="px-4 py-2 text-zinc-700 dark:text-zinc-300">İletişim Bilgileri</td><td className="px-4 py-2 text-zinc-600 dark:text-zinc-400">E-posta adresi, telefon numarası</td></tr>
                  <tr><td className="px-4 py-2 text-zinc-700 dark:text-zinc-300">Güvenlik Bilgileri</td><td className="px-4 py-2 text-zinc-600 dark:text-zinc-400">Şifre (kriptografik hash — bcrypt), oturum bilgileri</td></tr>
                  <tr><td className="px-4 py-2 text-zinc-700 dark:text-zinc-300">Erişim/Log Bilgileri</td><td className="px-4 py-2 text-zinc-600 dark:text-zinc-400">IP adresi, tarayıcı bilgisi (user-agent), cihaz türü, giriş/çıkış zamanları</td></tr>
                  <tr><td className="px-4 py-2 text-zinc-700 dark:text-zinc-300">Tercih Bilgileri</td><td className="px-4 py-2 text-zinc-600 dark:text-zinc-400">Tema, dil, font boyutu, bildirim ayarları</td></tr>
                </tbody>
              </table>
            </div>
          </section>

          {/* 3. İşleme Amaçları */}
          <section>
            <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-100 mb-3">3. Kişisel Verilerin İşlenme Amaçları</h2>
            <ul className="list-disc pl-5 space-y-1 text-zinc-700 dark:text-zinc-300">
              <li>Sohbet paneli hizmetinin sunulması ve kullanıcı hesabının yönetilmesi</li>
              <li>Kimlik doğrulama ve oturum güvenliğinin sağlanması</li>
              <li>Yetkisiz erişimlerin tespiti ve önlenmesi</li>
              <li>Hizmet kalitesinin artırılması ve teknik sorunların çözülmesi</li>
              <li>Yasal yükümlülüklerin yerine getirilmesi (KVKK denetim kaydı)</li>
              <li>Kullanıcı tercihlerinin saklanması (tema, dil, bildirim ayarları)</li>
            </ul>
          </section>

          {/* 4. Hukuki Sebepler */}
          <section>
            <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-100 mb-3">4. İşlemenin Hukuki Sebebi</h2>
            <p className="text-zinc-700 dark:text-zinc-300">Kişisel verileriniz aşağıdaki hukuki sebeplere dayalı olarak işlenmektedir:</p>
            <ul className="list-disc pl-5 space-y-1 text-zinc-700 dark:text-zinc-300">
              <li><strong>KVKK Md. 5/2-c:</strong> Hizmet sözleşmesinin kurulması ve ifası ile doğrudan ilgili olması</li>
              <li><strong>KVKK Md. 5/2-ç:</strong> Veri sorumlusunun hukuki yükümlülüğünü yerine getirmesi (denetim kaydı, güvenlik logları)</li>
              <li><strong>KVKK Md. 5/2-f:</strong> Meşru menfaat kapsamında platform güvenliğinin sağlanması</li>
            </ul>
          </section>

          {/* 5. Veri Aktarımı */}
          <section>
            <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-100 mb-3">5. Kişisel Verilerin Aktarılması</h2>
            <p className="text-zinc-700 dark:text-zinc-300">Kişisel verileriniz aşağıdaki taraflara aktarılabilmektedir:</p>
            <div className="overflow-x-auto">
              <table className="min-w-full text-sm border border-gray-200 dark:border-white/10 rounded-lg overflow-hidden">
                <thead className="bg-gray-50 dark:bg-zinc-800">
                  <tr>
                    <th className="px-4 py-2 text-left font-semibold text-zinc-700 dark:text-zinc-300">Aktarılan Taraf</th>
                    <th className="px-4 py-2 text-left font-semibold text-zinc-700 dark:text-zinc-300">Amaç</th>
                    <th className="px-4 py-2 text-left font-semibold text-zinc-700 dark:text-zinc-300">Ülke/Bölge</th>
                    <th className="px-4 py-2 text-left font-semibold text-zinc-700 dark:text-zinc-300">Güvence</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-white/5">
                  <tr>
                    <td className="px-4 py-2 text-zinc-700 dark:text-zinc-300">Cloudflare (R2)</td>
                    <td className="px-4 py-2 text-zinc-600 dark:text-zinc-400">Şifreli dosya depolama</td>
                    <td className="px-4 py-2 text-zinc-600 dark:text-zinc-400">Avrupa Birliği</td>
                    <td className="px-4 py-2 text-zinc-600 dark:text-zinc-400">DPA + SCC imzalı</td>
                  </tr>
                  <tr>
                    <td className="px-4 py-2 text-zinc-700 dark:text-zinc-300">Google Cloud (Vertex AI)</td>
                    <td className="px-4 py-2 text-zinc-600 dark:text-zinc-400">AI chatbot hizmeti</td>
                    <td className="px-4 py-2 text-zinc-600 dark:text-zinc-400">Almanya (europe-west3)</td>
                    <td className="px-4 py-2 text-zinc-600 dark:text-zinc-400">Cloud DPA onaylı</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="text-zinc-600 dark:text-zinc-400 text-sm mt-2">
              Tüm dosyalar yurt dışına aktarılmadan önce AES-256-GCM algoritması ile şifrelenmektedir. 
              Üçüncü taraflar dahil hiçbir kuruluş dosya içeriklerini okuyamamaktadır.
            </p>
          </section>

          {/* 6. Güvenlik Tedbirleri */}
          <section>
            <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-100 mb-3">6. Veri Güvenliği Tedbirleri</h2>
            <ul className="list-disc pl-5 space-y-1 text-zinc-700 dark:text-zinc-300">
              <li>AES-256-GCM Envelope Encryption ile mesaj, dosya ve kişi bilgileri şifrelenmektedir</li>
              <li>Şifreler bcrypt algoritması ile kriptografik olarak saklanmaktadır</li>
              <li>Tüm iletişim HTTPS/TLS 1.2+ üzerinden gerçekleşmektedir</li>
              <li>Oturum güvenliği: kısa ömürlü erişim token (15 dk) + güvenli yenileme mekanizması</li>
              <li>Her firma için ayrı şifreleme anahtarı (Data Encryption Key) ile veri izolasyonu</li>
              <li>Yetkisiz erişim girişimlerini tespit eden denetim kayıt sistemi (audit log)</li>
              <li>Kaba kuvvet saldırılarına karşı hız sınırlama (rate limiting)</li>
            </ul>
          </section>

          {/* 7. Saklama Süresi */}
          <section>
            <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-100 mb-3">7. Saklama Süresi</h2>
            <p className="text-zinc-700 dark:text-zinc-300">Kişisel verileriniz aşağıdaki sürelerle saklanmaktadır:</p>
            <ul className="list-disc pl-5 space-y-1 text-zinc-700 dark:text-zinc-300">
              <li><strong>Hesap bilgileri:</strong> Hesap aktif olduğu sürece</li>
              <li><strong>Güvenlik/giriş logları:</strong> 2 yıl</li>
              <li><strong>Veri erişim logları:</strong> 1 yıl</li>
              <li><strong>Tercih değişiklik logları:</strong> 6 ay</li>
              <li><strong>Oturum verileri:</strong> Son kullanımdan itibaren 90 gün</li>
            </ul>
            <p className="text-zinc-600 dark:text-zinc-400 text-sm mt-2">
              Saklama süresi dolan veriler otomatik olarak silinmektedir.
            </p>
          </section>

          {/* 8. İlgili Kişi Hakları */}
          <section>
            <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-100 mb-3">8. KVKK Kapsamındaki Haklarınız</h2>
            <p className="text-zinc-700 dark:text-zinc-300">KVKK'nın 11. maddesi uyarınca aşağıdaki haklara sahipsiniz:</p>
            <ul className="list-disc pl-5 space-y-1 text-zinc-700 dark:text-zinc-300">
              <li>Kişisel verilerinizin işlenip işlenmediğini öğrenme</li>
              <li>İşlenmişse buna ilişkin bilgi talep etme</li>
              <li>İşlenme amacını ve bunların amacına uygun kullanılıp kullanılmadığını öğrenme</li>
              <li>Yurt içinde veya yurt dışında aktarıldığı üçüncü kişileri bilme</li>
              <li>Eksik veya yanlış işlenmiş olması hâlinde bunların düzeltilmesini isteme</li>
              <li>KVKK'nın 7. maddesi çerçevesinde silinmesini veya yok edilmesini isteme</li>
              <li>Düzeltme ve silme işlemlerinin aktarıldığı üçüncü kişilere bildirilmesini isteme</li>
              <li>İşlenen verilerin münhasıran otomatik sistemler aracılığıyla analiz edilmesi suretiyle aleyhinize bir sonucun ortaya çıkmasına itiraz etme</li>
              <li>Kanuna aykırı olarak işlenmesi sebebiyle zarara uğramanız hâlinde zararın giderilmesini talep etme</li>
            </ul>
          </section>

          {/* 9. Başvuru */}
          <section>
            <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-100 mb-3">9. Başvuru Yöntemi</h2>
            <p className="text-zinc-700 dark:text-zinc-300">
              Yukarıdaki haklarınızı kullanmak için panel içindeki <strong>Destek</strong> bölümünden 
              veya <strong>iletisim@example.com</strong> e-posta adresi aracılığıyla bizimle iletişime geçebilirsiniz.
            </p>
            <p className="text-zinc-700 dark:text-zinc-300">
              Başvurularınız en geç 30 (otuz) gün içinde sonuçlandırılacaktır. İşlemin ayrıca bir maliyeti 
              gerektirmesi hâlinde, Kişisel Verileri Koruma Kurulu tarafından belirlenen tarifedeki ücret alınacaktır.
            </p>
          </section>

          {/* Son güncelleme */}
          <div className="mt-8 pt-4 border-t border-gray-100 dark:border-white/10 text-sm text-zinc-400 dark:text-zinc-500">
            <p>Son güncelleme: 11 Mart 2026</p>
            <p className="mt-1">Bu aydınlatma metni 6698 sayılı KVKK kapsamında hazırlanmıştır.</p>
          </div>
        </div>

        {/* Geri Dön Butonu */}
        <div className="mt-8 text-center">
          <a
            href="/"
            className="inline-flex items-center gap-2 px-6 py-3 bg-[#19b319] text-white font-semibold rounded-lg hover:bg-[#19b319]/90 transition-all"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
            </svg>
            Giriş Sayfasına Dön
          </a>
        </div>
      </div>
    </div>
  );
};

export default KvkkAydinlatma;
