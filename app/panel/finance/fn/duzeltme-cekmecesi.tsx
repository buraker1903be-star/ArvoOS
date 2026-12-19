import Link from "next/link";
import { PanelDrawer } from "../../components/panel-drawer";
import { Girdi, MetinAlani, Secim, TarihAlani } from "../../components/ui";
import { getPanelContext } from "@/lib/panel-context";
import {
  DUZELTME_ALANLARI, DUZELTME_TURU_ADI, baglantiAdresi, baslangicDegeri, duzeltmeDegeri, faturadanDuzenlenebilir, faturadanKilitliMi,
  type DuzeltmeAlani, type DuzeltmeEtkisi, type DuzeltmeIslemi, type DuzeltmeTuru,
} from "@/lib/finans/duzeltme";
import { FormEylemi } from "./form-eylemi";
import { CekmeceAdresi } from "./istemci";
import { finansKaydiDuzelt, finansKaydiSil } from "./duzeltme-actions";
import "./finans.css";
import "./fn-duzeltme.css";

/*
  FİNANS KAYDI DÜZENLE / SİL ÇEKMECESİ (18.12.2026). Finans listelerinin
  dişli menüsündeki Düzenle ve Sil (Gider'de "İptal et") bu çekmeceyi
  açar: ?duzelt=<tür>:<kimlik> ya da ?sil=<tür>:<kimlik>. Liste sayfası
  yalnızca `istek`i verir; kayıt, değerleri, etkilenen bağlantılar ve
  engel veritabanından (public.finans_kayit_etkisi) okunur — ekranın
  gösterdiğiyle sunucunun uyguladığı kural aynı yerden gelsin.

  Silme / iptal onayı ayrı bir tarayıcı penceresi değil bu çekmece: işlem
  yapılacak kayıt, etkilenen bağlantılar (açılacak taksitler, ödemesi,
  faturası, PDF'i, cari ekstresi) ve zorunlu gerekçe birlikte görünür.
  Engel varsa (ör. ödemesi olan maliyet, PDF'li faturanın belge bilgisi,
  mali geçmişi olan müşteri) form çizilmez, nedeni ve gidilecek kaynak
  yazılır. Görünürlük finance.kayit.duzelt'e bağlı; çağıran sayfa
  denetler, burada da yeniden sorulur.
*/

export const DUZELTME_OLAYI = "fn-duzeltme";

export async function FinansDuzeltmeCekmecesi({ istek }: { istek: { islem: DuzeltmeIslemi; tur: DuzeltmeTuru; id: string } }) {
  const c = await getPanelContext();
  if (!c.izin("finance.kayit.duzelt")) return null;
  const { data, error } = await c.supabase.rpc("finans_kayit_etkisi", { p_tur: istek.tur, p_id: istek.id });
  const etki = !error && data && (data as DuzeltmeEtkisi).organization_id === c.membership.organization_id ? (data as DuzeltmeEtkisi) : null;
  const sil = istek.islem === "sil";
  const silEtiketi = etki?.sil_etiketi ?? "Sil";
  const baslik = sil ? (silEtiketi === "İptal et" ? "Gideri iptal et" : `${DUZELTME_TURU_ADI[istek.tur]} silinsin mi?`) : `${DUZELTME_TURU_ADI[istek.tur]} düzenle`;
  const engel = etki ? (sil ? etki.silme_engeli : etki.duzenleme_engeli) : null;
  const pdfVar = istek.tur === "fatura" && Boolean(etki?.degerler.pdf);
  const kilitliAlanlar = pdfVar ? DUZELTME_ALANLARI.fatura.filter((a) => a.pdfdeKilitli) : [];
  return (
    <PanelDrawer triggerLabel="" tetikleyicisiz yerlesim="sag" genis acmaOlayi={DUZELTME_OLAYI} baslangicAcik
      kicker={sil ? "SİLME ONAYI" : "KAYDI DÜZENLE"} title={baslik}>
      <CekmeceAdresi olay={DUZELTME_OLAYI} degiskenler={["duzelt", "sil"]} />
      {!etki ? (
        <div className="fn-hata" role="alert"><p><b>Kayıt açılamadı.</b> {error?.message ?? "Kayıt bulunamadı ya da bu kuruma ait değil."}</p></div>
      ) : (
        <div className="fn-cekmece fn-dz">
          <section className="fn-bolum" aria-label="İşlem yapılacak kayıt">
            <h3>İşlem yapılacak kayıt</h3>
            <p className="fn-dz-kayit">{etki.baslik}</p>
          </section>
          <section className="fn-bolum" aria-label="Etkilenen bağlantılar">
            <h3>Etkilenen bağlantılar</h3>
            {etki.baglantilar.length ? (
              <ul className="fn-dz-baglantilar">
                {etki.baglantilar.map((b, i) => {
                  const href = baglantiAdresi(b);
                  return (
                    <li key={`${b.tur}-${b.kimlik ?? i}`}>
                      {href ? <Link href={href}>{b.etiket}</Link> : <b>{b.etiket}</b>}
                      <span>{b.etki}</span>
                    </li>
                  );
                })}
              </ul>
            ) : <p className="fn-not">Bağlı kayıt yok.</p>}
          </section>
          {engel ? (
            <div className="fn-hata" role="alert"><p><b>{sil ? `${silEtiketi} yapılamaz.` : "Düzenlenemez."}</b> {engel}</p></div>
          ) : (
            <form action={sil ? finansKaydiSil : finansKaydiDuzelt} className="panel-form kayit-formu fn-dz-form">
              <input type="hidden" name="kayit" value={duzeltmeDegeri(istek.tur, istek.id)} />
              {pdfVar ? <input type="hidden" name="pdf" value="1" /> : null}
              {!sil ? (
                <div className="fn-dz-alanlar">
                  {faturadanDuzenlenebilir(istek.tur, etki.degerler, pdfVar).map((a) => <Alan key={a.ad} alan={a} deger={etki.degerler[a.ad]} />)}
                </div>
              ) : null}
              {faturadanKilitliMi(istek.tur, etki.degerler) && !sil ? (
                <p className="fn-not">Bu gider alış faturasından açıldı: tutarı ve vadesi faturadan gelir. Değiştirmek için faturayı düzenleyin (Giderler → Alış faturaları → Düzenle); gider aynı işlemde güncellenir.</p>
              ) : null}
              {kilitliAlanlar.length && !sil ? (
                <p className="fn-not">PDF’li faturada {kilitliAlanlar.map((a) => a.etiket.replace(/ \(.*\)$/, "").toLocaleLowerCase("tr-TR")).join(", ")} değiştirilemez (e-belge). Yanlışsa faturayı silip yeniden ekleyin.</p>
              ) : null}
              <div className="fn-dz-genis">
                <MetinAlani etiket={sil ? `${silEtiketi === "İptal et" ? "İptal" : "Silme"} gerekçesi` : "Düzeltme gerekçesi"} name="gerekce" required minLength={5} maxLength={500} rows={2}
                  aciklama="Önceki ve sonraki değerlerle birlikte denetim kaydına yazılır." />
              </div>
              <FormEylemi tehlike={sil} bekleyen={sil ? "İşleniyor…" : "Kaydediliyor…"}>{sil ? silEtiketi : "Düzeltmeyi kaydet"}</FormEylemi>
            </form>
          )}
        </div>
      )}
    </PanelDrawer>
  );
}

function Alan({ alan, deger }: { alan: DuzeltmeAlani; deger: unknown }) {
  const ilk = baslangicDegeri(alan, deger);
  if (alan.tip === "tarih") return <TarihAlani etiket={alan.etiket} name={alan.ad} required={alan.zorunlu} defaultValue={ilk || undefined} />;
  if (alan.tip === "secim") {
    return (
      <Secim etiket={alan.etiket} name={alan.ad} defaultValue={ilk} required={alan.zorunlu}>
        {!alan.zorunlu ? <option value="">Seçilmedi</option> : null}
        {alan.secenekler?.map((s) => <option key={s.deger} value={s.deger}>{s.etiket}</option>)}
      </Secim>
    );
  }
  if (alan.tip === "uzun") return <div className="fn-dz-genis"><MetinAlani etiket={alan.etiket} name={alan.ad} defaultValue={ilk} rows={2} maxLength={500} required={alan.zorunlu} /></div>;
  const para = alan.tip === "tutar" || alan.tip === "oran";
  return <Girdi etiket={alan.etiket} name={alan.ad} defaultValue={ilk} required={alan.zorunlu} inputMode={para ? "decimal" : undefined} autoComplete="off" maxLength={alan.tip === "metin" ? 480 : 24} />;
}
