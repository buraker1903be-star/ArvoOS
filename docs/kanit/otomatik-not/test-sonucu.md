# Tarihsel notlar: test sonucu

Kaynak: `tests/db/otomatik-not-temizligi.test.mjs` (canlı şema, PGlite, gerçek tetikleyiciler). **11/11 geçti.** Canlıda çalıştırılmadı.

## Düzeltme yalnızca hedef nota bağlı bildirimleri değiştiriyor

"Hedef bildirim": kategorisi `internal_comment`, `otomatik` sınıfındaki bir nota bağlı ve metni düzeltme anında hâlâ notun ilk 300 karakteri. Yalnızca bunlar değişiyor.

| Not | Ne | Sınıf | Bildirim kategorisi | Alıcı | Hedef | Düzeltmeden sonra | Not |
|---|---|---|---|---|---|---|---|
| fb01 | B1 otomatik | otomatik | `internal_comment` | satışçı | hayır | aynı | bildirim metni sonradan değişmiş → korunur |
| fb02 | B2 otomatik | otomatik | `internal_comment` | satışçı | evet | **değişti** |  |
| fb02 | B2 otomatik | otomatik | `test_baska_kategori` | satışçı | hayır | aynı | başka kategori, aynı metin → korunur |
| fb03 | B3 otomatik | otomatik | `internal_comment` | yönetici | evet | **değişti** | iki alıcılı hedef notun ikinci bildirimi |
| fb03 | B3 otomatik | otomatik | `internal_comment` | satışçı | evet | **değişti** |  |
| fb04 | B3 otomatik (Son temas yok) | otomatik | `internal_comment` | satışçı | evet | **değişti** |  |
| fb11 | elle yazılmış | elle | `internal_comment` | satışçı | hayır | aynı |  |
| fb12 | başkası yapıştırmış | inceleme | `internal_comment` | yönetici | hayır | aynı |  |
| fb13 | sonradan düzenlenmiş | inceleme | `internal_comment` | satışçı | hayır | aynı |  |
| fb14 | talepten 3 gün sonra | inceleme | `internal_comment` | satışçı | hayır | aynı |  |
| fb15 | operasyon bağlamı | inceleme | `internal_comment` | satışçı | hayır | aynı |  |
| fb16 | ara satır eklenmiş | inceleme | `internal_comment` | satışçı | hayır | aynı |  |
| fb17 | imza satırı silinmiş | inceleme | `internal_comment` | satışçı | hayır | aynı |  |
| fb18 | imzayı alıntılayan not | inceleme | `internal_comment` | satışçı | hayır | aynı |  |
| fb19 | yeni sabit not | yeni | `internal_comment` | satışçı | hayır | aynı |  |
| fb20 | ilgisiz not | — | `internal_comment` | satışçı | hayır | aynı |  |

Notlar: 14 notun yalnızca 4 `otomatik` notu değişiyor; 8 elle yazılmış ya da sonradan değiştirilmiş not, 1 yeni not ve 1 ilgisiz not birebir aynı kalıyor. Talep atama bildirimleri (`sales_assignment`, 14 adet) de değişmiyor; tabloya alınmadı.

## Geri alma ikisini de birebir döndürüyor

| | Özgün hâline dönen |
|---|---|
| Notlar | 14/14 |
| Bildirimler (tüm kategoriler) | 30/30 |

## Ön koşul: #346 canlıda yeni biçimi kullanıyor olmalı

| Durum | Sonuç |
|---|---|
| Hiç yeni biçimli ("Geri dönen müşteri") not yok | durur, hiçbir şey yazmaz (yedek tablo bile oluşmaz) |
| İlk yeni nottan sonra **kod** eski biçimde not yazmış | durur |
| İlk yeni nottan sonra eski metin **elle** yapıştırılmış | engellemez |
| Düzeltmenin ikinci çalıştırması | kendi sabit metne çevirdiği notlara takılmaz, hiçbir şey değiştirmez |

## Sınanan öteki kurallar

- Sayım içerik döndürmüyor ve doğru sayıyor (otomatik 4, tutarlı 2, inceleme 7, yeni 1, elle 1, otomatik bildirim 4).
- Tetikleyici bildirime yorumun ilk 300 karakterini kopyalıyor (tarihsel sızıntının ikinci yeri).
- Veri değiştiren dosyalar `commit`/`rollback` içermiyor; salt okunur dosyalar hiçbir şey yazmıyor.
- Sınıflandırma bloğu dört dosyada birebir aynı.
- Yedek tabloları `authenticated` okuyamıyor.

**Cihazlara gönderilmiş anlık bildirimler bu planla geri alınamaz** (bkz. `docs/otomatik-not-temizligi.md`).
