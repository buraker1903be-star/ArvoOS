import Link from "next/link";
import { SatirTiklama } from "../../crm/satir-tiklama";
import { acikAlacaklar, alacaklariKur, bekleyenAlacaklar, finansBaglami, finansVerisi, gecikenAlacaklar, kalanToplami, tahsilatDonemde, tahsilatlariKur, tahsilatToplami, vadeUyar } from "@/lib/finans/veri";
import { ALACAK_DURUM_ADI } from "@/lib/finans/alacak";
import { odemeYontemiAdi } from "@/lib/finans/odeme-yontemi";
import { FnBaslik, FnDurum, FnKartHatasi, FnSayi, FnTumu, durumTonu, gunKisa, oku, tl, type Okuma } from "../fn/ortak";
import { alacakKaynagi, musteriAdresi, tahsilatAdresi } from "../fn/adresler";

/*
  FİNANS GENEL BAKIŞ (08.12.2026, Finans yenilemesi). Dört eşit kart ve
  üç liste. Eskiden 14 günlük grafik, kâr oranı ve dört liste vardı;
  kartlar ve listeler farklı okumalardan geliyordu.

  KART = LİSTE: her kartın sayısı açtığı Tahsilatlar sekmesinin KENDİ
  süzgecinden (lib/finans/veri.ts) hesaplanır; "açık alacak" kartı
  sekme=acik'i (bekleyen + vadesi geçen) açar, "bu hafta beklenen"
  bekleyen sekmesinde vade=bu-hafta'yı. Satırlar ve "Tümünü gör" de aynı
  süzgeçle. TRY dışı kalemler toplamlara girmez (dönüşüm kuralı yok).

  Okuma düşerse kartlar "Yüklenemedi · Tekrar dene" gösterir; boş cümle
  yalnızca başarılı ve boş okumadan sonra.
*/
export default async function FinansGenelBakis() {
  const ctx = await finansBaglami();
  const veri = await oku("finans verisi", () => finansVerisi(ctx));
  const v = veri.hata ? null : veri.veri;
  const alacaklar = v ? alacaklariKur(v) : [];
  const tahsilatlar = v ? tahsilatlariKur(v) : [];
  const bugun = v?.bugun ?? "";
  const sonuc = (n: () => number): Okuma<number> => (v ? { veri: n(), hata: false } : { veri: null, hata: true });

  const bekleyen = bekleyenAlacaklar(alacaklar);
  const geciken = gecikenAlacaklar(alacaklar);
  const buHafta = bekleyen.filter((a) => vadeUyar(a.vade, "bu-hafta", bugun));
  const buAy = tahsilatlar.filter((t) => tahsilatDonemde(t, "bu-ay", bugun));

  return (
    <main className="fn" aria-labelledby="fn-gb-baslik">
      <FnBaslik baslik="Genel Bakış" aciklama="Açık alacaklar, vadeler ve tahsilatlar" />
      <h2 id="fn-gb-baslik" className="fn-gizli">Finans özeti</h2>
      <section className="fn-ozet" aria-label="Özet">
        <FnSayi ad="Açık alacak" simge="alacak" sonuc={sonuc(() => kalanToplami(acikAlacaklar(alacaklar)))} href={tahsilatAdresi({ sekme: "acik" })} alt={v ? `${new Set(acikAlacaklar(alacaklar).map((a) => a.partyId)).size} müşteri` : undefined} />
        <FnSayi ad="Vadesi geçen" simge="uyari" ton="tehlike" sonuc={sonuc(() => kalanToplami(geciken))} href={tahsilatAdresi({ sekme: "vadesi-gecen" })} alt={v ? `${geciken.length} kalem` : undefined} />
        <FnSayi ad="Bu hafta beklenen" simge="takvim" ton="uyari" sonuc={sonuc(() => kalanToplami(buHafta))} href={tahsilatAdresi({ sekme: "bekleyen", vade: "bu-hafta" })} alt={v ? `${buHafta.length} kalem · pazara kadar` : undefined} />
        <FnSayi ad="Bu ay tahsil edilen" simge="tamam" ton="basari" sonuc={sonuc(() => tahsilatToplami(buAy))} href={tahsilatAdresi({ sekme: "tahsil-edildi", donem: "bu-ay" })} alt={v ? `${buAy.length} tahsilat` : undefined} />
      </section>

      <div className="fn-izgara">
        <section className="fn-kart" aria-labelledby="fn-gb-yaklasan">
          <div className="fn-kart-bas"><h2 id="fn-gb-yaklasan">Yaklaşan vadeler</h2><FnTumu href={tahsilatAdresi({ sekme: "bekleyen" })} /></div>
          {!v ? <FnKartHatasi ad="Yaklaşan vadeler" /> : bekleyen.length === 0 ? <p className="fn-bos">Bekleyen alacak yok.</p> : (
            <AlacakListesi satirlar={bekleyen.slice(0, 6)} />
          )}
        </section>
        <section className="fn-kart" aria-labelledby="fn-gb-geciken">
          <div className="fn-kart-bas"><h2 id="fn-gb-geciken">Geciken alacaklar</h2><FnTumu href={tahsilatAdresi({ sekme: "vadesi-gecen" })} /></div>
          {!v ? <FnKartHatasi ad="Geciken alacaklar" /> : geciken.length === 0 ? <p className="fn-bos">Vadesi geçen alacak yok.</p> : (
            <AlacakListesi satirlar={geciken.slice(0, 6)} />
          )}
        </section>
        <section className="fn-kart fn-kart--genis" aria-labelledby="fn-gb-tahsilat">
          <div className="fn-kart-bas"><h2 id="fn-gb-tahsilat">Son tahsilatlar</h2><FnTumu href={tahsilatAdresi({ sekme: "tahsil-edildi" })} /></div>
          {!v ? <FnKartHatasi ad="Son tahsilatlar" /> : tahsilatlar.length === 0 ? <p className="fn-bos">Henüz tahsilat kaydı yok.</p> : (
            <div className="fn-tablo-kap">
              <SatirTiklama />
              <table className="fn-tablo">
                <thead><tr><th>Tarih</th><th>Müşteri</th><th>Kaynak</th><th>Yöntem</th><th className="fn-sag">Tutar</th></tr></thead>
                <tbody>
                  {tahsilatlar.slice(0, 6).map((t) => (
                    <tr key={t.id}>
                      <td data-etiket="Tarih">{gunKisa(t.transaction_date)}</td>
                      <td data-etiket="Müşteri"><Link className="fn-satir-baglanti crm-row-link" href={musteriAdresi(t.party_id, "ekstre")}>{t.musteriAdi}</Link></td>
                      <td data-etiket="Kaynak">{t.contract_id ? <Link className="fn-kaynak" href={tahsilatAdresi({ sekme: "tahsil-edildi", alacak: t.contract_id })}>{t.sozlesmeNo ?? "Sözleşme"}</Link> : <span className="fn-not">Cari</span>}</td>
                      <td data-etiket="Yöntem">{odemeYontemiAdi(t.odeme_yontemi)}</td>
                      <td data-etiket="Tutar" className="fn-sag">{tl(t.amount, t.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}

function AlacakListesi({ satirlar }: { satirlar: ReturnType<typeof alacaklariKur> }) {
  return (
    <div className="fn-tablo-kap">
              <SatirTiklama />
      <table className="fn-tablo">
        <thead><tr><th>Vade</th><th>Müşteri · kalem</th><th>Durum</th><th className="fn-sag">Kalan</th></tr></thead>
        <tbody>
          {satirlar.map((a) => (
            <tr key={a.id}>
              <td data-etiket="Vade">{gunKisa(a.vade)}</td>
              <td data-etiket="Müşteri"><Link className="fn-satir-baglanti crm-row-link" href={alacakKaynagi(a)}>{a.musteriAdi}</Link><br /><span className="fn-not">{a.aciklama}</span></td>
              <td data-etiket="Durum"><FnDurum ton={durumTonu(a.durum)}>{ALACAK_DURUM_ADI[a.durum]}</FnDurum></td>
              <td data-etiket="Kalan" className="fn-sag">{tl(a.kalan, a.paraBirimi)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
