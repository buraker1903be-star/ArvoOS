# Kontroller ve denetim betikleri

<!-- AGENTS.md'den taşındı: her oturumda okunması gerekmeyen ayrıntılar. Metin değiştirilmeden, olduğu gibi aktarıldı. -->

`npx tsc --noEmit`, `npm run lint`, `npm run test:unit`, `npm run test:db`,
`npm run test:pg`, `npm run check:rakamlar` — hepsi CI'da
(`.github/workflows/ci.yml`) çalışır. Derleme CI'da yapılmaz.

**Rakam denetimi** (`npm run check:rakamlar`): ekrandaki sayıların üç
bilinen yanlış kaynağını arar. Birincisi `.limit()` ile sınırlı bir
sorgudan `.reduce()` ile toplam almak — 22.09.2026'da konsolun üç
sayfasında ayrı ayrı çıktı ("Tahsil edildi" son 50 kaydın toplamıydı) ve
sınıra ulaşılana kadar hiçbir belirti vermiyor. İkincisi adı doğru gelen
ama başka bir şey tutan tablodan okumak: `billing_invoices` kiracının
KENDİ müşterilerine kestiği faturalar, `billing_subscriptions` ne abonelik
kütüğü ne ayrı bir tahsilat kanalı — her kurum ödemesinin aktivasyon ikizi
(onaylı ödeme isteğiyle toplanınca her ödeme iki kez sayılıyordu), `ai_credits_used` hiç yazılmıyor — körelmiş bir sütun, oradan okunan her sayı sıfır çıkar. Bu, AI kredisinin ölçülmediği ya da uygulanmadığı anlamına GELMEZ: tüketim ArvoLab'dan canlı okunuyor (`lib/urun-kullanimi`) ve limiti ArvoLab kendi kredi kapısında uyguluyor. Buradaki not 14.10.2026'ya kadar yanlış okunup "limit uygulanmıyor" sanıldı. Bilerek
kullanıyorsanız satırın üstündeki yorum bloğuna `tuzak-tamam: <sebep>`
yazın — sebebi yazmak, denetimi susturmanın bedeli. Yeni bir tuzak
öğrenildiğinde betikteki listeye eklenir.

**Sütun düzeyinde yetki sessizce kapalı gelir.** `user_presence`'ta
SELECT sütun düzeyinde kısıtlı (sayfa ve cihaz bilgisi herkese kapalı):
sonradan eklenen her sütun varsayılan olarak okunamaz geliyor ve hata
"permission denied for table …" diye çıkıyor — upsert'in ON CONFLICT
dalı excluded değerini okuduğu için UPDATE yetkisi olsa bile. Böyle bir
tabloya sütun eklerken `grant select (<sütun>) on … to authenticated`
yazın. Akış testleri 01.12.2026'dan beri bunu YAKALIYOR: döküm sütun
yetkilerini de taşıyor, yani eksik grant düzenekte de eksik kalıyor.
Eskiden yakalamıyordu — düzenek Supabase varsayılanını taklit edip her
tabloya tam yetki veriyor, sütun düzeyinde yetki yalnızca canlıda vardı
(10.10.2026'da görünürlük anahtarı bu yüzden canlıda düştü). Bu,
migration'ı yazmaktan kurtarmıyor: döküm canlıyı KOPYALIYOR, canlıda
yoksa dökümde de yok.

**Okunamayan sorgu denetimi** (`npm run check:okunamayan`): Supabase
istemcisi hata **fırlatmıyor**, `error` alanına yazıyor. `const { data } =
await supabase…` yazan bir sayfa, sorgu düştüğünde `data` null alıyor ve
onu "kayıt yok" diye çiziyor — yani yanlış değil, EMİN EMİN yanlış.
15.10.2026'da beş özet ekranında on iki okuma böyleydi: Sistem Sağlığı
"Açık sorun 0 · Her şey yolunda" dedi (kiracı listesi okunamadığı için
kota, limit sapması ve bayat kopya bölümlerinin üçü birden boşalmıştı),
konsolun ana ekranı "Müşteri kurum 0/0 · Beklenen aylık ₺0,00" dedi,
Tahsilat rakamı ŞİŞTİ (`musteriMi(undefined)` "müşteri" döndüğü için
Arvo'nun kendi ödemeleri gelire karıştı), finans genel bakışta kâr oranı
yükseldi, İK genel bakışında herkes "gizlilik sözleşmesi imzalamamış"
göründü. Denetim DAR tutuldu: depoda bu kalıptan seksen küsur yer var ve
çoğu zararsız (ad eşlemesi düşerse ekranda "—" yazar), her yeri
işaretleyen bir denetim herkesin susturmayı öğrendiği bir denetim olur.
Bu yüzden yalnızca betiğin başındaki listede yazan **özet ekranları**
taranıyor — orada ekrandaki her şey bir sonuç. Liste de 15.10'da
konsolun on sekiz ekranından kiracı panelinin liste sayfalarını da
kapsayacak biçimde otuza çıkarıldı (talepler, teklifler, sözleşmeler,
işler, pano, arşiv, finans, İK, cari, posta): onların şerit sayıları da
birer sonuç. Yeni bir özet ekranı
açarken listeye ekleyin. Hata bilerek yutuluyorsa satırın üstüne gerekçe
yazılır: `// hata-tamam: <sebep>`. Denetim yakalanan hatanın
KULLANILDIĞINI da arıyor; alınıp bir kenara konan `error` gösteriştir.

**Saat dilimi denetimi** (`npm run check:saat-dilimi`): sunucu UTC'de
çalışıyor, kullanıcı Türkiye'de. `new Date(damga).toLocaleString("tr-TR")`
dilim verilmeden çağrıldığında sunucunun yerel saatini yazıyor, yani
**üç saat geriyi**. 15.10.2026'da iş detayında ölçüldü: aynı aşama
tamamlama olayı "Son hareketler" listesinde 18:09, hemen altındaki
"Alan değişiklikleri" listesinde 15:09 görünüyordu — aynı ekran, aynı
olay, iki saat. Aynı kalıp kurum içi notlarda, teklif revizyonlarında,
destek yazışmalarında, ödeme bildirimlerinde ve gizlilik sözleşmesinin
imza saatinde de vardı. Yalnızca saat değil GÜN de kayıyor: Türkiye'de
gece 00:00–03:00 arasında olan her şey bir önceki güne düşüyor, yani
"müşteri teklifi en son ne zaman açtı" yanlış günü gösteriyordu.
Gösterim için `lib/istanbul-date.ts` içindeki `istanbulDateTime()`
kullanılır; seçenek verilmezse yerel ayarın kendi biçimi korunur, o
yardımcı yalnızca dilimi düzeltir. Denetim `new Date(...).toLocale*`
VE `new Intl.DateTimeFormat(...)` çağrılarına bakar — ikisi aynı şeyi
yapıyor ve denetim önce yalnızca ilkini arıyordu, ikincisi cari hesap
ekranında gözden kaçtı ("Kayıt zamanı" ve sözleşmenin imza günü para
kütüğünde bir önceki güne düşebiliyordu). Formatlayıcı çağrıdan ayrı bir
satırda kurulabildiği için KURULUŞ yeri işaretlenir. Saati sabitlenmiş
kurgular (`T00:00:00`, `T12:00:00`) bir AN değil bir GÜN taşıdığı için
muaftır. Müşteri takip ekranı da Türkiye saatine sabittir: oradaki
biçimlendiriciler ziyaretçinin TARAYICISINDA çalışıyor ve dilimsizken
yurt dışındaki müşteri aynı mesajı personelden farklı bir saatle
görüyordu. Hazır bir Date değişkeni
üzerinden yapılan çağrılar taranmaz — değişkenin ne taşıdığı metinden
okunamıyor. **Gün anahtarı da aynı denetimde:** argümansız
`new Date().toISOString().slice(0,10)` saati UTC'ye çevirip gün aldığı
için gece 00:00–03:00 arasında DÜNÜ veriyor. 16.10.2026 gecesi canlıda
ölçüldü — iş maliyeti formunun tarih kutusu 15 Ekim ile açılıyordu;
varsayılanı kabul eden kullanıcı kalemi yanlış güne, ayın 1'inde önceki
AYA kaydediyordu ve kârlılık raporu o aya göre hesaplanıyor. Doğrusu
`todayInIstanbul()`. Bir gün anahtarından türetilen hesaplar
(`new Date(\`${gun}T00:00:00Z\`)`) zaten UTC'ye sabitli, taranmıyor.
Bilerek dilimsizse: `// dilim-tamam: <sebep>`.

**Canlı duman testi** (`npm run duman`, CI'DA DEĞİL): hangi sayfanın
AÇILDIĞINI sınar. tsc, lint, testler ve derleme sayfanın derlendiğini
söylüyor, çalıştığını değil: 16.10.2026'da başlangıç paketindeki bir
kurumda `/panel/finance/raporlar` "Bir sorun oluştu · Hata kodu:
3223241041" veriyordu ve hiçbir denetim bunu göremiyordu. Sayfanın
HTML'ini çekip hata metni aramak da yetmiyor — o ekran React'in hata
sınırında, yani İSTEMCİDE çiziliyor; ilk taramam bu yüzden "41 rota
temiz" deyip yanılmıştı. Çalışan yöntem sayfayı `RSC: 1` başlığıyla
istemek: dönen akışta hatalar `digest` ile işaretli ve üçü ayırt
edilebiliyor — `NEXT_HTTP_ERROR_FALLBACK;404` ile `NEXT_REDIRECT;…`
KASITLI, sayısal bir digest ise gerçek çökme (o sayı sunucu
günlüğündeki kaydın anahtarı). Rota listesi `app/` ağacından
türetiliyor. Dinamik rotaların örnek kimliği ELLE YAZILMIYOR: gezilen
sayfaların gövdesinde geçen `/panel/<üst>/<uuid>` çiftleri bir havuza
giriyor, durgun rotalar önce taranıp havuzu dolduruyor, sonra dinamikler
oradan örnekleniyor. İki tur koşuyor, çünkü bazı bağlantılar başka bir
dinamik sayfanın içinde (gizlilik sözleşmesine yalnızca personel
detayından gidiliyor). Örneği bulunamayan rota temiz SAYILMAZ, adıyla
"atlandı" diye yazılır — 16.10.2026'da 17 dinamik rotanın 13'ü
çözüldü, kalan dördü sorgu değişkeniyle açılıyor. **Sekmeler de
taranıyor:** panelin yarısı sekmeyi sorgu değişkeniyle açıyor (Ayarlar'ın
yedi bölümü, liste durum süzgeçleri, finansın maliyet görünümü) ve
betik bir süre yalnızca VARSAYILAN hâli görüyordu — adresler arayüzün
kendi bağlantılarından toplanıyor, yol başına bir tavanla (takvim tek
başına 74 adres üretiyor ve hepsi aynı kodu çalıştırıyor). **Bir de
bayat adres sınaması var:** toplanan her adres geçerli olduğu için
elle yazılan/yer imine kaydedilen adresi kimse sınamıyordu; her liste
`?sayfa=99999` ile de isteniyor. Bu sınama 16.10.2026'da sekiz listede
çökme buldu (aralık dışı sayfa, `lib/liste-sayfalama` → `aralikDisiMi`). Oturum çerezi ve gerçek veri gerektirdiği için CI'da
koşmuyor: dağıtımdan sonra elle çalıştırılır, çerez hangi ÇALIŞMA
ALANININ taranacağını da belirler (kurumun paketine göre sonuç değişir;
kapalı modül artık çökme değil yönlendirme üretir). Çerez eskiyip
sayfalar girişe düşerse betik "temiz" demez, uyarıp 2 ile çıkar.

**Şema sözleşmesi** (`npm run check:schema`): koddaki tablo, sütun ve RPC
adları canlı şemanın kataloğuyla (`supabase/schema/katalog.json`)
karşılaştırılır. **Sütun doğru ama DEĞER imkânsız** olabiliyor: kısıtı
`check (x = any (array[…]))` ile sabitlenmiş bir sütunu listede olmayan
bir değerle süzmek hata vermez, sessizce sıfır satır döndürür. Konsolun
"Kurulum hataları" kartı `result = 'error'` arıyordu; kısıt yalnızca
`started/success/failed`'e izin veriyor, yani kart hiçbir koşulda
dolamazdı (14.10.2026). Denetim izinli değerleri dökümden okuyup
`.eq/.neq/.in` süzgeçlerini karşılaştırıyor. **Zincirdeki yorumlar
boşaltılıyor:** zincir ilk noktalı virgülde kesiliyor ve bu deponun
üslubu sorgu zincirinin ortasına uzun gerekçe yazmak — gerekçedeki bir
noktalı virgül, select'ten sonraki bütün süzgeçleri denetimin görüş
alanından çıkarıyordu. Denetim KATALOG GECİKMESİNİ hatadan ayırır
(14.10.2026): adı yerel bir migration yaratıyorsa uyarı yazılır ve çıkış
kodu 0 kalır (kod kataloğun ilerisinde, olağan akış); hiçbir migration
yaratmıyorsa hata verir. Eşleşme tabloya bağlıdır ve migration
YORUMLARI ayıklanır — gevşek bir eşleşme yazım hatasını "gecikme" diye
örterse denetim denetlediği hatadan farksız olur. Supabase istemcisi tipsiz olduğu için yanlış sütun adı
derlemede görünmez; üretimde sorgu hata verir ve çoğu yerde hata yakalanıp
boş veri gösterilir (Platform → Ödemeler bu yüzden iki gün "sorun yok"
gösterdi). Yeni sütun/fonksiyon kullanan kodu, migration canlıya uygulanıp
katalog yenilendikten sonra birleştirin.
