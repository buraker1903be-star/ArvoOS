# Yetki ve güvenlik değişmezleri

<!-- AGENTS.md'den taşındı: her oturumda okunması gerekmeyen ayrıntılar. Metin değiştirilmeden, olduğu gibi aktarıldı. -->

- **Yetki üç yerdedir, üçü de gerekir.** RLS + sunucu (`assertModuleAccess` /
  `assertModuleKeyAccess` / `assertYetki`) + menüde gizleme. Yeni bir server
  action yazarken yetki kontrolünü çağırmayı unutmayın: yalnızca sayfada
  kontrol etmek işlemi açıkta bırakır.
- **Yetki kararı rol listesiyle verilmez.** `["owner","admin"].includes(role)`
  yazmak kararı koda gömer ve kiracı onu değiştiremez; seksen kadar yerde
  böyleydi. Karar `lib/yetkiler.ts`teki yetenek anahtarlarında: sayfada
  `izin("crm.teklif.sil")`, sunucu işleminde `assertYetki(yetkiler, "…")`.
  Kurum bunları Ayarlar → Yetkilendirme'de rol ve kişi düzeyinde değiştirir.
  Birim testi (`yetkiler.test.ts`) eski kalıba dönüşü yakalar.
- **RLS de uyguluyorsa yetki gevşetilemez.** Katalogdaki `rlsBagli` işareti
  "yalnızca kısıtlanabilir" demek. Silme politikası owner/admin'e açık olan
  bir işlemi panelden manager'a açmak düğmeyi gösterir, RLS satırı sessizce
  eler, kullanıcı "sildim ama silinmedi" ile kalır — bu bir kez yaşandı.
  RLS'i de gevşetmek gerekiyorsa politikayı migration'la değiştirin.
- **Kurum Sahibi (`owner`) hiçbir zaman kısıtlanamaz.** Kendi panelinden
  kilitlenip dışarıda kalmasını önlemek için.

- **RLS "kim yazabilir"i söyler, "neyi"yi söylemez.** Oturum jetonu
  tarayıcıda; bir tabloya UPDATE yetkisi olan kullanıcı her sütunu API'den
  doğrudan yazabilir. Durum ve kanıt sütunları tetikleyiciyle korunur:
  sözleşmenin `status = 'signed'` ve `signed_*` alanları yalnızca imza
  fonksiyonlarıyla yazılır, imzalı sözleşme geri alınamaz
  (`private.arvo_guard_contract_signature`). Bu koruma çağıranın rolüne
  (`current_user`) baktığı için security **invoker**'dır.
- **`service_role` istemcisi RLS'i atlar.** `createAdminClient` kullanan her
  yol yetkiyi kendisi doğrulamalıdır.
- **Sırlar `NEXT_PUBLIC_` ile başlamaz.** Eksik ortam değişkeni uygulamayı
  düşürmez, ilgili özelliği kapalı gösterir ve nedenini kullanıcıya yazar.
  Supabase anahtarları bu kuralı 15.10.2026'ya kadar çiğniyordu: ara katman
  onları `process.env.…!` ile okuyup `createServerClient`'a veriyor, eksik
  olduklarında istemci fırlatıyor ve ara katman eşleştiği HER yolda 500
  dönüyordu — pazarlama sayfaları, SEO dosyaları ve /login dahil. Tek bir
  eksik değişken bütün siteyi kapatıyordu; üretimde değişkenler dolu olduğu
  için yalnızca yeni bir makinede `npm run dev` çalıştırınca görünüyordu.
  Anahtarın varlığı artık tek yerde sorulur (`lib/supabase/yapilandirma.ts`):
  dört çağıran aynı cevabı almalı, yoksa biri "ayarlı" deyip istemci kurmaya
  kalkarken öteki atlar. Oturum çözülemediğinde doğru davranış "oturum
  yok"tur — korumalı yollar /login'e iner, geri kalan her şey açılır.

- **Sunucunun indireceği adres kullanıcıdan geliyorsa genel olmalı.**
  İmza logosu kurum ayarlarından gelen bir adresten iniyor ve postaya
  gömülüyor; `logoAdresiUygunMu` yalnızca https ve genel alan adlarına
  izin veriyor (IP, localhost, iç alan adları ve yönlendirmeler kapalı).
  Yoksa kurumu yöneten biri sunucunun ağındaki bir şeyi kendi postasına
  çektirebilir.

## Sunucu işlemleri

Panel işlemleri `runPanelAction` ile sarılır (`lib/panel-action.ts`): üretimde
Next hata mesajlarını gizlediği için Türkçe açıklamalar çereze yazılıp bildirim
olarak gösterilir. Mesajlar URL'ye yazılmaz — dışarıdan sahte mesaj
enjekte edilemesin diye.
