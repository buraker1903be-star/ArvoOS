# Onaylı pano ↔ çalışan ekran

Solda onaylı tasarım panosunun ilgili bölmesi, sağda çalışan ekranın
aynı kadrajdaki karesi — **aynı genişlikte**, böylece sütun hizaları,
boşluklar ve düğme yerleri doğrudan karşılaştırılabiliyor. Ekran
kareleri gerçek veriyle (önizleme veritabanı), panodaki örnek ad ve
tutarlar kullanılmadı.

| dosya | görünüm |
| --- | --- |
| `1-musteriler-masaustu-acik` | Masaüstü – Müşteriler, açık tema |
| `2-musteriler-mobil-acik` | Mobil – Müşteri listesi, açık tema |
| `3-odeme-masaustu-koyu` | Masaüstü – Ödeme onayları, koyu tema |
| `4-odeme-mobil-koyu-uyusmazlik` | Mobil – Ödeme detayı, **tutar uyuşmazlığı**, 390×844 |
| `5-odeme-mobil-koyu-uyumlu` | Mobil – Ödeme detayı, **normal ödeme**, 390×844 |
| `6-odeme-mobil-koyu-uyumlu-667` | Mobil – Ödeme detayı, normal ödeme, 390×667 |
| `7-odeme-mobil-koyu-uyusmazlik-667` | Mobil – Ödeme detayı, tutar uyuşmazlığı, 390×667 |

Karar ekranı dört kez gösteriliyor, çünkü panonun örnek kartı kısa ve
uyarısız: üründe aynı ekranın iki hâli var (beklenen tutarla uyuşan ve
uyuşmayan bildirim) ve ikisi iki telefon boyunda ayrı ayrı duruyor.
Düğmelere erişimi belirleyen hâl, küçük telefondaki uyuşmazlıklı
bildirim.

Her iki ekranın öteki teması ve kalan kareler `docs/kanit/pano/`
altında (5–12).

**Örtüşme denetimi:** `node scripts/odeme-ortusme.mjs` — dekont,
uyarı, inceleme notu ve karar düğmeleri iki örnekte, iki boyda ve iki
temada, panelin HER kaydırma konumunda ölçülüyor (toplam 56 kontrol).
`--kor-deneme` karar çubuğunu telefonda yapışkan yapıp denetimin bunu
yakaladığını gösteriyor.

Farkların listesi ve gerekçeleri: `docs/konsol-pano.md`.
