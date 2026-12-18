/*
  GERİ DÖNEN MÜŞTERİ UYARISI: KISITLI SATIŞÇININ KAPSAMI (30.11.2026).

  Saf modül; testi tests/unit/musteri-gecmisi-kapsam.test.ts.

  Talep formundaki uyarı crm_customer_history'den besleniyor. İşlev
  security definer ve kısıtlı satışçıya da kurumun eşleşen BÜTÜN
  kayıtlarını döndürüyor; başkasınınkini yalnızca "açılamaz" işaretliyor
  (can_open=false). Eskiden uyarı bunları "Yalnızca özet" diye başlık,
  teklif/sözleşme TUTARI ve temsilci adıyla listeliyordu: satışçı,
  açamadığı bir kaydın tutarını uyarıdan okuyabiliyordu.

  Kurum sahibinin kararı: kısıtlı satışçı uyarıyı yalnızca ERİŞEBİLDİĞİ
  kayıtlar üzerinden görür. "Erişebildiği" kararını bu modül VERMEZ:
  çağıran, crm_opportunities'i kullanıcının kendi oturumuyla (RLS) okuyup
  dönen kimlikleri verir — kural tek yerde, veritabanında
  (private.arvo_firsat_tutar_gorebilir). Bir fırsata bağlı olmayan kayıt
  (doğrudan açılmış iş) yalnızca işlevin "açabilir" dediği hâlde kalır.
*/
export type KapsamKaydi = { opportunityId?: string | null; canOpen: boolean };

export function erisilebilirKayitlar<T extends KapsamKaydi>(kayitlar: readonly T[], erisilebilirFirsatlar: ReadonlySet<string>): T[] {
  return kayitlar.filter((kayit) => (kayit.opportunityId ? erisilebilirFirsatlar.has(kayit.opportunityId) : kayit.canOpen));
}
