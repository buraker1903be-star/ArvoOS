# Tarihsel "geri dönen müşteri" notları: inceleme ve düzeltme planı

İlgili kayıt: #349. Yeni notların düzeltmesi #346'da (`e4b12c5`).

**Durum: TASLAK.** Bu belgedeki SQL dosyalarının hiçbiri canlıda çalıştırılmadı. Her adım (sayım dahil) kurum sahibinin **ayrı ve açık onayını** bekliyor.

## Sorun

Talep girişinde müşterinin telefonu geçmiş bir kayıtla eşleşince talebe otomatik bir kurum içi not düşülüyordu (`noteReturningCustomer`). Not geçmişin özetini taşıyordu. `crm_internal_comments`'i ise **talebe erişebilen herkes** okuyor (`private.arvo_yorum_erisimi`); belirleyici olan notu kimin yazdığı değil, talebin kime atandığı. Bu yüzden:

- Yöneticinin girip kısıtlı bir satışçıya atadığı talepte, satışçı yöneticinin tam özetini okuyordu.
- Talep sonradan başka bir satışçıya devredildiğinde, yeni satışçı da okuyordu.
- #346'dan önce satışçının kendi girdiği talepte not, kurumun tüm eşleşen kayıtlarıyla yazılıyordu.

Not metninin ilk 300 karakteri ayrıca **bildirim** kaydına kopyalanıyor (`private.arvo_bildirim_metni`, kategori `internal_comment`). Bildirim, atanan satışçıya ve yöneticilere gidiyor. Kişiye özel olduğu için anlık bildirim olarak da gönderilmiş olabilir (`arvo_push_duyur`).

#346 sonrasında yeni not yalnızca **"Geri dönen müşteri"** yazıyor. Bu plan, daha önce yazılmış notları ve onlardan üretilmiş bildirimleri kapsıyor.

## Notun tarihsel biçimleri

Git geçmişinden çıkarıldı (`app/panel/crm/customer-history-query.ts` → `describeReturningCustomer`):

| Biçim | Dönem (commit) | İlk satır | Kayıt satırları |
|---|---|---|---|
| B1 | 12.09.2026 (`ec568150`) | teklifte "(toplam ₺…)" | tutar dahil |
| B2 | 12.09 → 01.10.2026 (`d471bd3b`) | teklif ve sözleşmede "(toplam ₺…)" | tutar dahil |
| B3 | 01.10 → #346 (`54f23bf9`) | yalnızca sayılar | başlık, durum, tarih, temsilci |
| yeni | #346 (`e4b12c5`) | — | yalnızca "Geri dönen müşteri" |

Üç tarihsel biçimin ortak iskeleti:

```
Geri dönen müşteri: bu telefon numarasıyla geçmişte <sayılar> bulundu.
Son temas: <tarih>.                ← isteğe bağlı
Son kayıtlar:                      ← isteğe bağlı
• <tür> · <başlık> · … · <kişi>    ← 0–5 satır
…ve <N> kayıt daha.                ← isteğe bağlı
Bu not talep girişinde otomatik eklendi.
```

## Güvenilir ayırt etme

Bir not **"otomatik"** sayılırsa düzeltilir. Bunun için iki koşul grubunun **birlikte** tutması gerekir. Yalnızca metne bakmak yetmez, çünkü personel otomatik notu kopyalayıp başka bir talebe yapıştırmış ya da üstüne eklemiş olabilir.

**Metin imzası**
- İlk satır `^Geri dönen müşteri: bu telefon numarasıyla geçmişte .+ bulundu\.$`
- Ara satırlar yalnızca iskeletteki dört türden.
- Son satır birebir `Bu not talep girişinde otomatik eklendi.`
- Gövde 3900 karakterden kısa. Kod gövdeyi 3900'de kesiyordu; kesilmiş bir notta imza satırı yoktur, bu yüzden "inceleme"ye düşer.

**Yazılış üstverisi** (notu yazan tek yol: `createOpportunity` → `noteReturningCustomer`)
- `context_type = 'request'` ve `context_id = opportunity_id`
- `created_by` = talebi oluşturan kişi
- `created_at`, talebin oluşturulmasından en geç 10 dakika sonra (aynı istekte, saniyeler içinde yazılıyor)
- `edited_at` boş, yani sonradan elle düzenlenmemiş

Sınıflar (`scripts/bakim/otomatik-not/_siniflandirma.sql`):

| Sınıf | Koşul | İşlem |
|---|---|---|
| `otomatik` | imza ve üstverinin hepsi tutuyor | düzeltilir |
| `inceleme` | ilk ya da son satır tutuyor, başka bir koşul tutmuyor | **dokunulmaz**, elle karar |
| `yeni` | gövde birebir "Geri dönen müşteri" | dokunulmaz |
| `elle` | adayların geri kalanı | dokunulmaz |

Elle yazılmış notlar korunuyor: tek bir koşul bile tutmazsa not `otomatik` sayılmıyor.

## Adımlar (her biri ayrı onay)

1. **#346'nın canlıya alınması ve yeni biçimin canlıda görülmesi.** Önce yeni notların düzeltmesi yayında olmalı; yoksa temizlik sırasında eski biçimde yeni notlar yazılmaya devam eder. `duzeltme.sql` bunu başta **kendisi denetler** ve tutmazsa hiçbir şey yazmadan hata verir:
   - canlıda en az bir yeni biçimli ("Geri dönen müşteri") not olmalı; düzeltmenin kendi çevirdikleri sayılmaz,
   - ilk yeni nottan sonra **kodun** eski biçimde yazdığı not olmamalı. Elle yapıştırılmış eski bir metin bu kontrolü engellemez.
2. **Sayım**: `scripts/bakim/otomatik-not/sayim.sql`. Salt okunur ve **içerik döndürmez**. Kurum başına `otomatik`, `otomatik_tutarli` (B1/B2), `inceleme`, `yeni`, `elle` sayılarını, ilk/son otomatik not tarihini ve bu notlardan üretilmiş bildirim sayısını (`otomatik_bildirim`) verir.
3. **İnceleme listesi** (`inceleme` > 0 ise): `inceleme-listesi.sql`. Salt okunur ama **not gövdesini döndürür**; ayrı onay ister, sonuç dışarı aktarılmaz. Her satırda hangi koşulun tutmadığı yazar. Bu notlar bu planla düzeltilmez; gerekirse her biri için ayrı karar verilir.
4. **Düzeltme**: `duzeltme.sql`. Tek işlem içinde:
   - `otomatik` notların özgün gövdesini `private.otomatik_not_yedegi`'ne yazar,
   - gövdelerini "Geri dönen müşteri" yapar (kimlik, yazar, tarih ve `edited_at` değişmez),
   - bu notlardan üretilmiş bildirimleri `private.otomatik_not_bildirim_yedegi`'ne yedekleyip aynı metne çevirir. Yalnızca **hedef bildirimler**: kategorisi `internal_comment`, `otomatik` bir nota bağlı ve metni hâlâ notun ilk 300 karakteri. Metni sonradan değişmiş bir bildirim ya da başka kategoride aynı metni taşıyan bir bildirim korunur,
   - doğrulama sayılarını gösterir.

   **İşlemi açık bırakır:** sayılar sayımla uyuşuyorsa operatör `commit;`, uyuşmuyorsa `rollback;` yazar. İkinci kez çalıştırmak zararsızdır.
5. **Geri alma** (gerekirse): `geri-alma.sql`. Yedekten özgün gövdeleri ve bildirim metinlerini döndürür; düzeltmeden sonra elle değiştirilmiş bir nota dokunmaz. Yedek tablolar bilerek silinmez.

Yedek tablolar sızan ayrıntıyı taşıyor. RLS açık ve `anon`/`authenticated`'dan bütün yetkiler alınmış durumda; hiçbir uygulama rolü okuyamaz. Ne zaman silineceği ayrıca karar ister.

## Doğrulama (test verisi)

Okunur özet: [`docs/kanit/otomatik-not/test-sonucu.md`](kanit/otomatik-not/test-sonucu.md). Not ve bildirim başına önce/sonra tablosu, geri alma sayıları ve ön koşul durumları orada.


`tests/db/otomatik-not-temizligi.test.mjs` dosyaları canlı şemayı kuran PGlite'ta koşturuyor:

- Üç tarihsel biçimden dört not (B1, B2, B3, "Son temas" satırsız B3) → `otomatik`.
- Otomatik nota benzeyen sekiz not → hiçbiri `otomatik` değil:
  - personelin kendi yazdığı "Geri dönen müşteri, geçen ay da aradı…" → `elle`
  - başkası yapıştırmış → `inceleme`
  - sonradan düzenlenmiş → `inceleme`
  - talepten üç gün sonra yazılmış → `inceleme`
  - operasyon bağlamında → `inceleme`
  - araya satır eklenmiş → `inceleme`
  - imza satırı silinmiş → `inceleme`
  - imzayı alıntılayan başka bir not → `inceleme`
- Sabit yeni not → `yeni`; ilgisiz not aday bile değil.
- Yorum eklenince gerçek tetikleyici bildirime yorumun ilk 300 karakterini kopyalıyor; testte gizli kaydın başlığı ve temsilci adları bildirimde görünüyor.
- Düzeltme yalnızca dört `otomatik` notu ve onların hedef bildirimlerini değiştiriyor (iki alıcılı hedef notun iki bildirimi dahil, toplam 4). Öteki notlar ve bildirimler birebir aynı kalıyor:
  - metni sonradan değişmiş hedef not bildirimi,
  - başka kategoride aynı metni taşıyan bildirim,
  - talep atama bildirimleri.

  Yazar, tarih ve `edited_at` değişmiyor.
- İkinci çalıştırma hiçbir şey değiştirmiyor. Geri alma notları (14/14) ve bildirimleri (30/30) birebir döndürüyor.
- Ön koşul:
  - yeni biçimli not yoksa düzeltme durur ve yedek tablo bile oluşmaz,
  - ilk yeni nottan sonra kod eski biçimde not yazmışsa durur,
  - elle yapıştırılmış eski metin engellemez.
- Yedek tabloları `authenticated` okuyamıyor.
- Sayım içerik döndürmüyor ve doğru sayıyor (4 / 2 / 7 / 1 / 1, bildirim 4).
- Veri değiştiren dosyalar `commit`/`rollback` içermiyor; salt okunur dosyalar hiçbir şey yazmıyor.
- Sınıflandırma bloğu dört dosyada birebir aynı.

## Kapsam dışı ve bilinen sınırlar

- **Giden anlık bildirimler geri alınamaz.** Cihaza ulaşmış bir bildirim metni bu planla silinemez.
- `inceleme` sınıfındaki notlar otomatik düzeltilmez.
- Kişiye özel yetki istisnaları (`member_capability_permissions`) sınıflandırmayı etkilemez; sınıflandırma okuyana değil notun kendisine bakar. Düzeltme, sızıntının kime olduğundan bağımsız olarak bütün `otomatik` notları sabit metne çevirir. Yönetici de artık ayrıntıyı nottan değil, geçmiş kartından görür.
- 10 dakikalık pencere bir varsayım. Talebin oluşturulmasıyla notun yazılması aynı sunucu işleminde ardışık; pencereyi aşan bir otomatik not `inceleme`'ye düşer, yani yanlışlıkla düzeltilmez, yalnızca elle bakılır.
