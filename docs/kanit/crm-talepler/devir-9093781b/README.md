# Devir kanıtı · 9093781b

Yeni sunucuda (01.12.2026) #346 adayı `9093781b` değiştirilmeden ayağa
kaldırılıp çekildi. Tasarım değişikliğinden ÖNCEKİ hâlin kaydı.

- Önizleme: `ARVOOS_ONIZLEME=1 ARVOOS_ONIZLEME_DB=1 ARVOOS_ONIZLEME_AKADEMIK=1
  next dev -H 127.0.0.1 -p 3126` (PGlite, örnek veri, RLS açık; canlı
  Supabase/e-posta/ödeme yok).
- Tarayıcı: Playwright 1.49.1 Chromium (headless), `app.localhost`,
  yönetici hesabı (Deniz Yılmaz). Betik: `cek.mjs.txt`.
- Telefon görüntüleri EMÜLASYONDUR (390×844, isMobile). Gerçek iOS
  Safari / Android Chrome klavye kabulü açık.
- `olcum.json`: yatay taşma, görünen tablo sütunları, tablo ve arama
  kutusu genişliği.
