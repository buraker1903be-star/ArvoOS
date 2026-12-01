# Zamanlanmış işler (cron)

<!-- AGENTS.md'den taşındı: her oturumda okunması gerekmeyen ayrıntılar. Metin değiştirilmeden, olduğu gibi aktarıldı. -->

- **Zamanlanmış iş koştuğunu kaydeder; beklenen aralığı `vercel.json`
  söyler.** Her cron rotası `cronRotasi` ile sarılır
  (`lib/cron-kaydi.ts`): gövdesi `Response` değil `CronKosusu`
  döndürdüğü için sonucunu söylemeyen bir erken dönüş derlemede hata
  verir — altı çıkışı olan bir rotada bir kaydı atlamak işi "durmuş"
  göstermenin en kolay yoluydu. Beklenen aralık yoruma ya da ikinci bir
  listeye YAZILMAZ, `vercel.json`'dan türetilir (`lib/cron-isleri.ts`):
  posta eşitlemesinin rotasındaki yorum "on dakikada bir" diyordu,
  zamanlayıcı 13.10.2026'dan beri iki dakikada bir çağırıyor. Yeni bir
  cron eklerken `lib/cron-isleri.ts`'teki tanıma "durursa ne olur"
  cümlesini yazın; birim testi bunu ve zamanlamanın
  ayrıştırılabildiğini sabitliyor. Gecikme SON BAŞARILI koşmaya göre
  ölçülür — her tur düşen bir iş "son koşma"ya bakıldığında yeni koşmuş
  görünür.
