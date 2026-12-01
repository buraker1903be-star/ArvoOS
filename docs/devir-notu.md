# Devir notu — Yönetim Merkezi (PR #343)

Bu iş bulut oturumunda yapıldı; **yerelde devam edilecek**. Her şey
GitHub'daki dalda:

| | |
| --- | --- |
| Depo | `buraker1903be-star/ArvoOS` |
| Dal | `claude/yonetim-merkezi-referans` |
| Son commit | `6b1e9de7` — CI Kontrol #1897 **success** |
| Doğrulanmış sürüm | `165b040d` — CI Kontrol #1893 **success**, kabul akışları orada ölçüldü |
| PR | #343, **taslak** — birleştirilmedi, canlıya dağıtılmadı |

`165b040d` ile `6b1e9de7` arasında uygulama kodu farkı YOK
(`git diff 165b040d..6b1e9de7 -- app lib supabase scripts` boş);
aradaki iki commit kılavuzu ve kanıt dosyalarını düzeltiyor.

## Yerele alma

```bash
git fetch origin claude/yonetim-merkezi-referans
```

```bash
git checkout claude/yonetim-merkezi-referans && npm ci
```

Zaten bu dalda çalışıyorsanız:

```bash
git pull --ff-only origin claude/yonetim-merkezi-referans
```

## Ne bitti

Referans paketin altı adımı da tamam; her birinin kendi belgesi var:

1. Navigasyon ve profil bloğu — `docs/yonetim-merkezi-navigasyon.md`
2. Müşteri dizini ve detay çekmecesi — `docs/yonetim-merkezi-cekmece.md`
3. Belge zinciri ve tekilleştirme — `docs/yonetim-merkezi-belge-zinciri.md`
4. Teknik rolde finans görünürlüğü — `docs/yonetim-merkezi-finans-gorunurlugu.md`
5. Planlı bakım — `docs/yonetim-merkezi-planli-bakim.md`
6. Bütünleşik kabul — `docs/kanit/butunlesik-kabul.md` (**PASS 30 · FAIL 0 · DOĞRULANAMADI 0**)

Testler: `tests/unit` 1897/1897, `tests/db` 720/720, `tests/pg` 16/16.
Denetimler (tsc, lint, css, rakamlar, okunamayan, saat-dilimi,
satır-tavanı, migrations, db-testleri, schema) CI'da geçiyor.

## Yerelde ne yapılacak (sıradaki iş)

**Kullanıcı kabulü** — `docs/onizleme-test-oturumlari.md` adım adım
anlatıyor: izole önizlemeyi çalıştırma, iki test oturumu (finans
yetkilisi / teknik personel) ve üç akış:

1. müşteri çekmecesinde sekmeler ve listeye dönüş,
2. teknik rolde fiyatların gizlenmesi,
3. ArvoLab'a özel planlı bakım duyurusu (sahte e-posta sağlayıcısıyla).

Kabul tamamlanmadan **birleştirme ve canlıya dağıtım yok**; ikisi için
de kurum sahibinin ayrı onayı bekleniyor.

## Uygulanmamış migration'lar

Dalda iki yeni migration var ve **canlıya uygulanmadı**:

- `20261130130628_planli_bakim_duyurulari.sql` — iki tablo, özet
  görünümü, RLS ve yetkiler
- `20261130135545_bakim_yeniden_deneme_talebi.sql` —
  `public.bakim_gonderim_talebi`

Migration'lar SQL Editor'den elle uygulanıyor (AGENTS.md). Uyguladıktan
sonra anlık görüntüyü ve kataloğu yenileyin, yoksa `check:schema`
"katalog gerisinde" uyarısı vermeye devam eder. Planlı bakım ekranı bu
iki migration olmadan canlıda çalışmaz.

## Karar bekleyen başlıklar

Kurum sahibinden yanıt bekleniyor; hiçbiri bu dalda uygulanmadı:

| Konu | Şartname | Mevcut katalog |
| --- | --- | --- |
| Paket adları | Standart · Plus · Pro | ArvoOS Başlangıç/Kurumsal/Özel kurum · ArvoLab Araştırmacı/Kurum · ArvoCal Tek salon/Çok şube/Zincir |
| AI kredi paketleri | 100 · 250 · 500 · 1.000 | 500 · 2.500 · 10.000 |

Ayrıca: konsolun dil kapsamı, yıllık yenileme politikası, lisans
ücretinin müşteri listesinde teknik role tamamen kapatılıp
kapatılmayacağı.

## Bu önizlemenin kanıtlamadığı üç şey

- **Depolama:** PGlite'ta Supabase Storage yok; dekont bağlantısı
  yetkiye bakarak üretiliyor ama gerçek kova politikasının kanıtı değil.
- **ArvoLab köprüsü:** önizlemede kapalı; lisans sekmesinde kalan AI
  kredisi `—` görünür ("gerçek sıfır" ve "Sınırsız" hâlleri birim
  testlerinde).
- **Sütun düzeyinde yetkiler:** düzenek Supabase varsayılanını taklit
  ediyor; sütun yetkisi yalnızca canlıda var.
