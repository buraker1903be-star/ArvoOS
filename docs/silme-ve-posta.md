# Silme engelleri ve giden posta

<!-- AGENTS.md'den taşındı: her oturumda okunması gerekmeyen ayrıntılar. Metin değiştirilmeden, olduğu gibi aktarıldı. -->

- **Silme engeli, kaskat yüzeyi kadar geniş olmalı.** Bir kaydı silmeden
  önce "bağlı kayıt var mı" diye bakan kontrol, veritabanının o silmeyle
  BİRLİKTE götürdüğü her şeyi kapsamalı. Sözleşmede engel yalnızca işe ve
  ödeme planına bakıyordu; oysa kaskat maliyet kalemlerini, ek sözleşmeyi
  ve müşteri yazışmasını da siliyordu (10.10.2026). Yeni bir yabancı
  anahtar eklerken silme engelini de gözden geçirin;
  `tests/db/sozlesme-silme-bagimliliklari.test.mjs` kaskatın hâlâ var
  olduğunu sabitliyor.
- **Engelin sorgusu hata yutmaz.** `if (bagli?.length)` kalıbında sorgu
  düştüğünde `data` undefined kalıyor ve koşul yanlış çıkıyor: engel AÇIK
  GEÇİYOR. Bir engelin okunamaması "engel yok" demek değil; hatayı okuyup
  fırlatın. Teklif ve sözleşme silmede iki kez böyleydi.
- **Müşteri yazışması olan sözleşme silinmez.** Kurum sahibinin kararı
  (10.10.2026): yazışma kurumun müşteriyle arasındaki kayıt, bir sözleşme
  kaydından daha kalıcı. Panelde mesaj silme olmadığı için engel bir
  çıkmaz değil, yönlendirme: yanlış açılan sözleşme silinmek yerine
  "İptal" durumuna alınıyor.
- **Giden postanın HTML'i varsa düz metni de olmalı.** Mesaj
  `multipart/alternative` ile iki biçimde birden gidiyor
  (`lib/posta-gonderim.ts`): HTML'i göstermeyen kutuda (kurumsal Outlook
  kuralları, otomatik işleyen sistemler) yalnızca HTML göndermek boş
  mesaj demek. HTML'e giren her metin `htmlKacis`'tan geçer — gövdeyi
  personel yazıyor ve kaçırılmayan bir "<" cümlenin kalanını yutuyor.
  İki biçimin sırası da aynı olmalı: yanıt → imza → alıntı.
