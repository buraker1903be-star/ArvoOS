import { sonucDurumu } from "@/lib/docentlik/on-hesap";
import { DocentlikDayanak, HesapDurumEtiketi } from "../../components/docentlik-dayanak";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { TembelBaglanti as Link } from "@/app/panel/components/tembel-baglanti";
import { createAdminClient } from "@/lib/supabase/admin";
import { DurumEtiketi, DugmeBaglanti, Girdi, MetinAlani } from "../../components/ui";
import { GonderDugmesi } from "../../components/gonder-dugmesi";
import { KopyalaDugmesi } from "../../accounts/kopyala-dugmesi";
import { docentlikBaglami, dogrulanmisKriterSeti } from "@/lib/docentlik/erisim";
import { karsilastir, type Karsilastirma } from "@/lib/docentlik/karsilastirma";
import { ADAY_TURLERI, BELGE_TURLERI, donemAdi, DIL_SINAVLARI, FAALIYET_ALANLARI, gunYazisi, INDEKSLER, PATENT_TURLERI, YAYIN_DURUMLARI, YAYIN_TURLERI, type AdayBeyani } from "@/lib/docentlik/beyan";
import { FORM_DURUMU_ADLARI, FORM_DURUMU_TONLARI, formDurumu } from "@/lib/docentlik/form-durumu";
import { puanYazisi, type OnPuan } from "@/lib/docentlik/puan";
import { istanbulDateTime } from "@/lib/istanbul-date";
import { hostFromHeaders } from "@/lib/site/host-rules";
import { kimlikMi } from "@/lib/kimlik";
import { dugmeSinifi } from "@/lib/arayuz/os5-bilesen";
import { simdi } from "../../os/genel-bakis";
import { baglantiIptal, degerlendirmeyiKapat, onayliSetlePuanla, onHesabiYenile, uzmanHesabiKaydet } from "../actions";
import "../../crm/crm.css";
import "../../crm/kayit-detay/kayit-detay.css";
import "../../components/kayit-formu.css";
import "../docentlik.css";

export const metadata: Metadata = { title: "Doçentlik ön değerlendirmesi" };

type Form = {
  id: string; organization_id: string; opportunity_id: string; aday_ad: string; aday_eposta: string | null; temel_alan: string | null; donem: string | null;
  son_gecerlilik: string; iptal_at: string | null; teslim_at: string | null; teslim: AdayBeyani | null; on_puan: OnPuan | null;
  kriter_set_id: string | null; kriter_durumu: "dogrulandi" | "demo" | "on_hesap" | "bekleniyor" | null; deneme: boolean; uzman_puan: number | string | null; uzman_notu: string | null;
  uzman_ad: string | null; uzman_at: string | null; olusturan_ad: string | null; created_at: string; taslak_at: string | null;
  uzman_maddeler: Record<string, number> | null; uzman_gerekceler: Record<string, string> | null; puanlama_at: string | null; kabul_at: string | null; kabul_ad: string | null;
  crm_opportunities: { title: string | null; customer_name: string | null } | { title: string | null; customer_name: string | null }[] | null;
};

const ad = <T extends string>(liste: readonly (readonly [T, string])[], k: string) => liste.find(([x]) => x === k)?.[1] ?? k;

/*
  DOÇENTLİK ÖN DEĞERLENDİRME · SONUÇ EKRANI (13.12.2026). Satışçı ön puanı,
  madde dökümünü ve eksikleri görür; uzman onaylı puan AYRI bir kartta ve
  ön puanı değiştirmez. Aday bağlantısı yalnızca form açıkken gösterilir;
  anahtar istemciye kapalı bir tablodan, kişi formu RLS'te gördükten SONRA
  yönetici istemcisiyle okunur.
*/
export default async function DocentlikSonucu({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!kimlikMi(id)) notFound();
  const { supabase, membership, izin } = await docentlikBaglami("crm.docentlik.kullan");
  const { data, error } = await supabase.from("docentlik_formlari")
    .select("id,organization_id,opportunity_id,aday_ad,aday_eposta,temel_alan,donem,son_gecerlilik,iptal_at,teslim_at,teslim,on_puan,kriter_set_id,kriter_durumu,uzman_puan,uzman_notu,uzman_ad,uzman_at,olusturan_ad,created_at,taslak_at,deneme,uzman_maddeler,uzman_gerekceler,puanlama_at,kabul_at,kabul_ad,crm_opportunities(title,customer_name)")
    .eq("id", id).eq("organization_id", membership.organization_id).maybeSingle();
  if (error) throw new Error("Form okunamadı: " + error.message);
  if (!data) notFound();
  const f = data as Form;
  const durum = formDurumu(f, simdi());
  const talep = Array.isArray(f.crm_opportunities) ? f.crm_opportunities[0] : f.crm_opportunities;

  // Belgeler (RLS) ve imzalı kısa ömürlü bağlantılar (kova özel; yalnızca service_role).
  const { data: belgeVerisi, error: belgeHatasi } = await supabase.from("docentlik_form_belgeleri").select("id,tur,ad,yol,boyut,created_at").eq("form_id", f.id).order("created_at");
  if (belgeHatasi) throw new Error("Belgeler okunamadı: " + belgeHatasi.message);
  const belgeler = (belgeVerisi ?? []) as { id: string; tur: string; ad: string; yol: string; boyut: number; created_at: string }[];
  const admin = createAdminClient();
  // Sunucu anahtarı yoksa bağlantı ve indirme adresi üretilemez; ekran yine açılır, sebep günlükte.
  if (!admin) console.error("[docentlik] SUPABASE_SERVICE_ROLE_KEY tanımlı değil; bağlantı ve belge adresleri gösterilemiyor.");
  const imzali = new Map<string, string>();
  if (admin && belgeler.length) {
    const { data: adresler, error: imzaHatasi } = await admin.storage.from("docentlik-belgeleri").createSignedUrls(belgeler.map((b) => b.yol), 300);
    // Bağlantı üretilemezse liste yine görünür, indirme bağlantısı olmadan; sebep günlükte.
    if (imzaHatasi) console.error("[docentlik] belge bağlantısı üretilemedi:", imzaHatasi.message);
    for (const a of (adresler ?? []) as { path: string | null; signedUrl: string | null }[]) if (a.path && a.signedUrl) imzali.set(a.path, a.signedUrl);
  }

  let baglanti: string | null = null;
  if (durum === "acik" && admin) {
    const { data: anahtar, error: anahtarHatasi } = await admin.from("docentlik_form_baglantilari").select("anahtar").eq("form_id", f.id).maybeSingle();
    if (anahtarHatasi) throw new Error("Form bağlantısı okunamadı: " + anahtarHatasi.message);
    /* Adres paneli açan alan adından: aday bağlantıyı satışçının çalıştığı (kurumun kendi ya da ArvoOS) alan adında açar. */
    const basliklar = await headers();
    const host = hostFromHeaders(basliklar);
    const yerel = host.startsWith("localhost") || host.endsWith(".localhost") || host.startsWith("127.");
    // Yerelde port korunur: hostFromHeaders portu atıyor ve "http://app.localhost/…" yerelde açılmıyordu.
    const yerelHost = (basliklar.get("x-forwarded-host") || basliklar.get("host") || host).split(",")[0].trim();
    if (anahtar) baglanti = `${yerel ? "http" : "https"}://${yerel ? yerelHost : host}/docentlik-formu/${(anahtar as { anahtar: string }).anahtar}`;
  }

  // Demo sonuç (yalnızca deneme formu) aynı tabloyla gösterilir, üstünde ayrı şeritle.
  const demo = f.kriter_durumu === "demo";
  /* 15.12.2026: otomatik ön hesaplama ('on_hesap') da gösterilir; durumu ve her puanın dayanağı ayrı kartta. */
  const onHesap = f.kriter_durumu === "on_hesap";
  const p = f.kriter_durumu === "dogrulandi" || demo || onHesap ? f.on_puan : null;
  const hesapDurumu = sonucDurumu(f.kriter_durumu, p);
  const b = f.teslim;
  const uzmanGirer = izin("crm.docentlik.uzman");
  // Bekleyen teslim için onaylı set çıktıysa uzman "Onaylı setle puanla" der (puan sunucuda hesaplanır).
  const onayliSet = durum === "teslim" && (f.kriter_durumu === "bekleniyor" || onHesap) && f.temel_alan && f.donem
    ? await dogrulanmisKriterSeti(supabase, membership.organization_id, f.temel_alan, f.donem) : null;
  // Uzman hesabı yalnızca onaylı setle puanlanmış sonuçta (veritabanı da ister); ön hesaplama önce doğrulanır.
  /*
    Yeniden hesapla (15.12.2026): teslim edilmiş beyan, alanın güncel ön
    hesaplama setiyle sunucuda yeniden hesaplanır; adaydan form istenmez.
    Onaylı set varsa gösterilmez — o durumda yol "Onaylı setle puanla".
  */
  const yenilenir = durum === "teslim" && (f.kriter_durumu === "bekleniyor" || onHesap) && !onayliSet;
  const yenileFormu = yenilenir ? (
    <form action={onHesabiYenile}>
      <input type="hidden" name="form_id" value={f.id} />
      <GonderDugmesi className={dugmeSinifi({ tur: p ? "ikincil" : "birincil", boyut: "sik" })} bekleyenEtiket="Hesaplanıyor…">{p ? "Yeniden hesapla" : "Şimdi hesapla"}</GonderDugmesi>
    </form>
  ) : null;
  const kars = p && !onHesap ? karsilastir(p, f.uzman_maddeler ? { maddeler: f.uzman_maddeler, gerekceler: f.uzman_gerekceler ?? {} } : null) : null;

  return (
    <main className="talep dct dct-sonuc">
      <header className="talep-bas">
        <div className="talep-bas-metin">
          <small className="panel-kicker"><Link href="/panel/docentlik">DOÇENTLİK PUAN HESAPLAYICISI</Link></small>
          <h1>{f.aday_ad}</h1>
          <p className="dct-alt">
            <DurumEtiketi ton={FORM_DURUMU_TONLARI[durum]}>{FORM_DURUMU_ADLARI[durum]}</DurumEtiketi>
            {f.deneme ? <DurumEtiketi ton="neutral">Deneme · test verisi</DurumEtiketi> : null}
            <span>Talep: <Link href={`/panel/crm/requests/${f.opportunity_id}`}>{talep?.title ?? "Talep"}{talep?.customer_name ? ` · ${talep.customer_name}` : ""}</Link></span>
            <span>{f.temel_alan ?? "Temel alan adayda"} · {donemAdi(f.donem)}</span>
          </p>
        </div>
        {f.teslim_at ? (
          <div className="talep-bas-eylem">
            <DugmeBaglanti href={`/panel/docentlik/${f.id}/rapor`} boyut="sik">Raporu aç</DugmeBaglanti>
            <DugmeBaglanti href={`/panel/docentlik/${f.id}/rapor/pdf`} tur="ikincil" boyut="sik" download>PDF indir</DugmeBaglanti>
          </div>
        ) : null}
      </header>

      {durum === "acik" ? (
        <section className="panel-card dct-kart" aria-label="Aday bağlantısı">
          <h2>Aday bağlantısı</h2>
          <p className="dct-not" data-ton="bilgi">Bağlantı yalnızca bu adayın formunu açar; puan, uzman ekranı ve CRM kaydına erişim vermez. Son gün: {istanbulDateTime(f.son_gecerlilik, { dateStyle: "long", timeStyle: "short" })}.</p>
          {baglanti ? (
            <div className="dct-baglanti">
              <code>{baglanti}</code>
              <div className="dct-baglanti-eylem">
                <KopyalaDugmesi metin={baglanti} etiket="Bağlantıyı kopyala" sinif={dugmeSinifi({ tur: "ikincil", boyut: "sik" })} />
                <a className={dugmeSinifi({ tur: "ikincil", boyut: "sik" })} target="_blank" rel="noreferrer"
                  href={`https://wa.me/?text=${encodeURIComponent(`Merhaba ${f.aday_ad}, doçentlik ön değerlendirme formunuzu bu bağlantıdan doldurabilirsiniz: ${baglanti}`)}`}>WhatsApp ile gönder</a>
                <form action={baglantiIptal}>
                  <input type="hidden" name="form_id" value={f.id} />
                  <GonderDugmesi className={dugmeSinifi({ tur: "tehlike", boyut: "sik" })} bekleyenEtiket="İptal ediliyor…">Bağlantıyı iptal et</GonderDugmesi>
                </form>
              </div>
            </div>
          ) : <p className="dct-not" data-ton="bekliyor">Bağlantı anahtarı bulunamadı; yeni bağlantı oluşturun.</p>}
          {f.taslak_at ? <p className="dct-alt">Aday taslak kaydetti: {istanbulDateTime(f.taslak_at, { dateStyle: "medium", timeStyle: "short" })}</p> : <p className="dct-alt">Aday henüz formu kaydetmedi.</p>}
        </section>
      ) : null}

      {durum === "iptal" || durum === "suresi_doldu" ? (
        <section className="panel-card dct-kart" aria-label="Bağlantı kapandı">
          <h2>{durum === "iptal" ? "Bağlantı iptal edildi" : "Bağlantının süresi doldu"}</h2>
          <p className="dct-not" data-ton="bekliyor">Aday bu bağlantıyla formu açamaz ve teslim edemez. Gerekirse aynı talep için yeni bir bağlantı oluşturun.</p>
          <DugmeBaglanti href={`/panel/docentlik?talep=${f.opportunity_id}`} tur="ikincil" boyut="sik">Yeni bağlantı oluştur</DugmeBaglanti>
        </section>
      ) : null}

      {durum === "teslim" ? (
        <>
          {demo ? (
            <p className="dct-demo-serit" role="note"><b>Demo · Resmî doğrulama bekliyor.</b> Bu deneme formu örnek kriter setiyle puanlandı; sonuç test verisidir, resmî ÜAK kriteri yerine geçmez ve adaya iletilmez.</p>
          ) : null}
          <section className="dct-serit" aria-label="Puan özeti">
            <div className="dct-serit-kutu" data-tur="on">
              <small>{demo ? "Demo puan" : onHesap ? "Ön hesaplama" : "Beyana dayalı ön puan"}</small>
              {p ? <b>{puanYazisi(p.toplam)}</b> : <b className="dct-bekleniyor">Kriter doğrulaması bekleniyor</b>}
              {hesapDurumu ? <HesapDurumEtiketi durum={hesapDurumu} /> : null}
              <span>{p ? `Ham ${puanYazisi(p.hamToplam)} · tavanlar uygulandı` : "Bu alan ve dönem için uzman onaylı resmî kriter seti yok"}</span>
            </div>
            {p ? <div className="dct-serit-kutu"><small>Doktora sonrası</small><b>{puanYazisi(p.doktoraSonrasi)}</b><span>Tezden üretilen yayınlar hariç</span></div> : null}
            <div className="dct-serit-kutu" data-tur="uzman">
              <small>Uzman onaylı puan</small>
              {f.uzman_puan != null ? <b>{puanYazisi(Number(f.uzman_puan))}</b> : <b className="dct-bos">Henüz yok</b>}
              <span>{f.kabul_at ? `Kabul edildi · ${f.kabul_ad ?? "Uzman"}` : f.uzman_at ? `${f.uzman_ad ?? "Uzman"} · ${istanbulDateTime(f.uzman_at, { dateStyle: "medium" })}` : "Ön puandan ayrı tutulur"}</span>
            </div>
            <div className="dct-serit-kutu">
              <small>Teslim</small>
              <b className="dct-kucuk">{istanbulDateTime(f.teslim_at!, { dateStyle: "medium", timeStyle: "short" })}</b>
              <span>{p ? `${p.kriter.ad} · sürüm ${p.kriter.surum}` : "Kriter seti bekleniyor"}</span>
            </div>
          </section>

          {p && hesapDurumu && p.hesap ? (
            <section className="panel-card dct-kart" aria-label="Sonucun dayanağı">
              <h2>{onHesap ? "Ön hesaplama ve dayanakları" : "Sonucun dayanağı"}</h2>
              <DocentlikDayanak p={p} durum={hesapDurumu} acik />
              {onHesap && onayliSet ? (
                <div className="dct-on-onay">
                  <p className="dct-not" data-ton="bilgi">{f.temel_alan} · {donemAdi(f.donem)} için onaylı set artık var: <b>{onayliSet.ad} · sürüm {onayliSet.surum}</b>. Onaylı setle yeniden hesaplanınca sonuç Doğrulandı olur.</p>
                  {uzmanGirer ? (
                    <form action={onayliSetlePuanla}>
                      <input type="hidden" name="form_id" value={f.id} />
                      <GonderDugmesi className={dugmeSinifi({ boyut: "sik" })} bekleyenEtiket="Hesaplanıyor…">Onaylı setle puanla</GonderDugmesi>
                    </form>
                  ) : null}
                </div>
              ) : onHesap ? (
                <div className="dct-on-onay">
                  <p className="dct-alt">Kriter seti yeni sürüm aldıysa ön hesaplamayı adaydan form istemeden yenileyin. Uzman bu alan ve dönemin kriter setini onaylayınca sonuç onaylı setle yeniden hesaplanır ve Doğrulandı olur; uzman hesabı ondan sonra girilir.</p>
                  {yenileFormu}
                </div>
              ) : null}
            </section>
          ) : null}

          {!p ? (
            <section className="panel-card dct-kart">
              <h2>Kriter doğrulaması bekleniyor</h2>
              {onayliSet ? (
                <>
                  <p className="dct-not" data-ton="bilgi">{f.temel_alan} · {donemAdi(f.donem)} için atanmış kriter onay uzmanının onayladığı set artık var: <b>{onayliSet.ad} · sürüm {onayliSet.surum}</b>. Ön puan bu setle sunucuda hesaplanır; aday ya da satışçı puanı değiştiremez.</p>
                  {uzmanGirer ? (
                    <form action={onayliSetlePuanla}>
                      <input type="hidden" name="form_id" value={f.id} />
                      <GonderDugmesi className={dugmeSinifi({ boyut: "sik" })} bekleyenEtiket="Hesaplanıyor…">Onaylı setle puanla</GonderDugmesi>
                    </form>
                  ) : <p className="dct-alt">Puanlamayı yetkili uzman başlatır.</p>}
                </>
              ) : (
                <>
                  <p className="dct-not" data-ton="bekliyor">{f.temel_alan} · {donemAdi(f.donem)} için AkademikMerkez&apos;in yetkili uzmanının onayladığı resmî kriter seti yok; ön puan hesaplanmadı. Beyan aşağıda eksiksiz duruyor. Resmî set ÜAK belgesiyle karşılaştırılıp onaylandıktan sonra uzman değerlendirmesi yapılabilir.</p>
                  <p className="dct-alt">Alanın ÜAK PDF&apos;i Kriter setleri sekmesinden yüklendiyse puanı adaydan yeni form istemeden hesaplayın.</p>
                  <div className="dct-baglanti-eylem">
                    {yenileFormu}
                    <DugmeBaglanti href="/panel/docentlik?sekme=kriterler" tur="ikincil" boyut="sik">Kriter setlerine git</DugmeBaglanti>
                  </div>
                </>
              )}
            </section>
          ) : (
            <>
              <section className="panel-card dct-kart" aria-label="Koşullar ve eksikler">
                <h2>Koşullar ve eksikler</h2>
                <div className="dct-tablo">
                  <table className="crm-data-table">
                    <thead><tr><th>Koşul</th><th>Ölçüt</th><th>Mevcut</th><th>Durum</th><th>Eksik</th></tr></thead>
                    <tbody>
                      {p.kosullar.map((k) => (
                        <tr key={k.kod} data-durum={k.karsilaniyor ? "tamam" : "eksik"}>
                          <td data-label="Koşul"><span className="crm-table-title">{k.ad}</span></td>
                          <td data-label="Ölçüt">{k.aciklama}</td>
                          <td data-label="Mevcut">{k.mevcut}</td>
                          <td data-label="Durum"><DurumEtiketi ton={k.karsilaniyor ? "success" : "danger"}>{k.karsilaniyor ? "Karşılanıyor" : "Karşılanmıyor"}</DurumEtiketi></td>
                          <td data-label="Eksik">{k.eksik ?? "—"}{k.eylem ? <small>{k.eylem}</small> : null}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {p.uyarilar.length ? <ul className="dct-uyarilar">{p.uyarilar.map((u) => <li key={u}>{u}</li>)}</ul> : null}
                {p.bekleyenPuan > 0 ? <p className="dct-alt">Kabul edilmiş / hakemdeki yayınların olası katkısı: {puanYazisi(p.bekleyenPuan)} puan (toplama katılmadı).</p> : null}
              </section>

              <section className="panel-card dct-kart" aria-label="Madde bazlı döküm">
                <h2>Madde bazlı döküm</h2>
                <div className="dct-tablo">
                  <table className="crm-data-table">
                    <thead><tr><th>Madde</th><th>Ham</th><th>Tavan</th><th>Sayılan</th><th>Doktora sonrası</th></tr></thead>
                    <tbody>
                      {p.maddeler.map((m) => (
                        <tr key={m.kod}>
                          <td data-label="Madde"><span className="crm-table-title">{m.ad}</span></td>
                          <td data-label="Ham">{puanYazisi(m.ham)}</td>
                          <td data-label="Tavan">{m.tavan ?? "—"}</td>
                          <td data-label="Sayılan">{m.disarida ? <><DurumEtiketi ton="warning" title={m.disarida}>Dışarıda</DurumEtiketi><small>olası {puanYazisi(m.olasi ?? 0)}</small></> : <b>{puanYazisi(m.sayilan)}</b>}</td>
                          <td data-label="Doktora sonrası">{puanYazisi(m.sayilanSonra)}</td>
                        </tr>
                      ))}
                      {/* Toplam gövde satırı: tfoot'ta hücreler liste stilini almıyor, sütunlarla hizasız kalıyordu. */}
                      <tr className="dct-toplam">
                        <td data-label="Madde"><span className="crm-table-title">Toplam</span></td>
                        <td data-label="Ham">{puanYazisi(p.hamToplam)}</td>
                        <td data-label="Tavan">—</td>
                        <td data-label="Sayılan"><b>{puanYazisi(p.toplam)}</b></td>
                        <td data-label="Doktora sonrası"><b>{puanYazisi(p.doktoraSonrasi)}</b></td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </section>

              <section className="panel-card dct-kart" aria-label="Yayın dökümü">
                <h2>Yayınlar ({p.yayinlar.length})</h2>
                {p.yayinlar.length ? (
                  <div className="dct-tablo">
                    <table className="crm-data-table">
                      <thead><tr><th>Yayın</th><th>Sınıf</th><th>Birim × pay</th><th>Puan</th><th>Dönem</th></tr></thead>
                      <tbody>
                        {p.yayinlar.map((y) => (
                          <tr key={y.sira} data-durum={y.sayildi ? "tamam" : "eksik"}>
                            <td data-label="Yayın"><span className="crm-table-title">{y.baslik}</span>{y.not ? <small>{y.not}</small> : null}</td>
                            <td data-label="Sınıf">{y.sinif}{y.madde ? <small>{p.maddeler.find((m) => m.kod === y.madde)?.ad}</small> : null}</td>
                            <td data-label="Birim × pay">{puanYazisi(y.birim)} × {puanYazisi(y.katsayi)}</td>
                            <td data-label="Puan"><b>{y.sayildi ? puanYazisi(y.puan) : "—"}</b></td>
                            <td data-label="Dönem">{y.doktoraSonrasi === null ? "Bilinmiyor" : y.doktoraSonrasi ? "Doktora sonrası" : "Doktora öncesi"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : <p className="dct-alt">Aday yayın beyan etmedi.</p>}
              </section>
            </>
          )}

          {p && kars ? (
            <UzmanKarsilastirmasi f={f} p={p} kars={kars} uzmanGirer={uzmanGirer} demo={demo} />
          ) : f.uzman_puan != null ? (
            <section className="panel-card dct-kart" aria-label="Uzman onaylı puan">
              <h2>Uzman onaylı puan</h2>
              <p className="dct-uzman"><b>{puanYazisi(Number(f.uzman_puan))}</b> · {f.uzman_ad ?? "Uzman"}{f.uzman_notu ? <span>{f.uzman_notu}</span> : null}</p>
            </section>
          ) : null}

          {b ? <BeyanOzeti b={b} /> : null}
        </>
      ) : null}

      <section className="panel-card dct-kart" aria-label="Belgeler">
        <h2>Belgeler ({belgeler.length})</h2>
        {belgeler.length ? (
          <ul className="dct-belgeler">
            {belgeler.map((g) => (
              <li key={g.id}>
                <span className="dct-belge-tur">{ad(BELGE_TURLERI, g.tur)}</span>
                {imzali.get(g.yol) ? <a href={imzali.get(g.yol)} target="_blank" rel="noreferrer">{g.ad}</a> : <span>{g.ad}</span>}
                <small>{Math.max(1, Math.round(g.boyut / 1024))} KB · {istanbulDateTime(g.created_at, { dateStyle: "medium" })}</small>
              </li>
            ))}
          </ul>
        ) : <p className="dct-alt">Aday henüz belge yüklemedi.</p>}
      </section>
      <p className="dct-alt">Bağlantıyı oluşturan: {f.olusturan_ad ?? "—"} · {istanbulDateTime(f.created_at, { dateStyle: "medium", timeStyle: "short" })}</p>
    </main>
  );
}

function BeyanOzeti({ b }: { b: AdayBeyani }) {
  const k = b.kisisel;
  const satir = (etiket: string, deger: string | number | null | undefined) => (deger === "" || deger == null ? null : <div key={etiket}><dt>{etiket}</dt><dd>{deger}</dd></div>);
  return (
    <section className="panel-card dct-kart" aria-label="Adayın beyanı">
      <h2>Adayın beyanı</h2>
      <dl className="dct-beyan">
        {satir("Ad soyad", k.ad)}{satir("Unvan", k.unvan)}{satir("E-posta", k.eposta)}{satir("Telefon", k.telefon)}
        {satir("Kurum", [k.kurum, k.fakulte, k.bolum].filter(Boolean).join(" · "))}{satir("ORCID", k.orcid)}{satir("Profil", k.profil_url)}
        {satir("Doktora / uzmanlık", [k.doktora_turu, k.doktora_kurum].filter(Boolean).join(" · "))}{satir("Doktora bitiş", gunYazisi(k.doktora_tarihi))}{satir("Tez", k.tez_basligi)}
        {satir("Bilim alanı", b.basvuru.bilim_alani)}
        {satir("Aday türü", b.basvuru.aday_turu ? ad(ADAY_TURLERI, b.basvuru.aday_turu) : "")}
        {satir("Önceki başvuru", b.basvuru.onceki === "e" ? `Evet · ${b.basvuru.onceki_donem} · ${b.basvuru.onceki_sonuc}` : b.basvuru.onceki === "h" ? "Hayır, ilk başvuru" : "")}
        {satir("Atıf (doktora sonrası)", `WoS ${b.atif.wos} · Scopus ${b.atif.scopus} · BKCI ${b.atif.bkci} · TR Dizin ${b.atif.trd} · diğer ${b.atif.diger}`)}
        {satir("Atıf teyidi", b.atif.teyit === true ? "Kendine atıf hariç, aynı yayında tek atıf sayıldı" : b.atif.teyit === false ? "Teyit edilmedi" : "")}
        {satir("Ders (doktora sonrası)", [`${b.ders.yariyil} yarıyıl`, b.ders.yillik_yil ? `${b.ders.yillik_yil} yıllık ders yılı` : "", b.ders.kadro_yil ? `${b.ders.kadro_yil} yıl öğretim elemanı kadrosu` : ""].filter(Boolean).join(" · "))}
        {satir("Patentler", (b.patentler ?? []).map((x) => `${ad(PATENT_TURLERI, x.tur)} · ${x.kisi} buluşçu`).join(" · "))}
        {satir("Yabancı dil", b.dil.tur ? `${ad(DIL_SINAVLARI, b.dil.tur)} · ${puanYazisi(b.dil.puan)}${b.dil.tarih ? ` · ${gunYazisi(b.dil.tarih)}` : ""}` : "Beyan edilmedi")}
        {satir("Diğer faaliyetler", [...FAALIYET_ALANLARI.filter(([x]) => b.faaliyet[x] > 0).map(([x, e]) => `${e}: ${b.faaliyet[x]}`), b.faaliyet.h5 ? "h-indeksi ≥ 5" : "", b.faaliyet.yurtdisi ? "Yurt dışında ≥ 6 ay araştırma" : ""].filter(Boolean).join(" · ") || "Beyan edilmedi")}
        {satir("Notlar", b.notlar)}
      </dl>
      {b.yayinlar.length ? (
        <details className="dct-set-ayrinti">
          <summary>Beyan edilen {b.yayinlar.length} yayın</summary>
          <ul>
            {b.yayinlar.map((y, i) => (
              <li key={i}>{y.baslik} — {ad(YAYIN_TURLERI, y.tur)} · {ad(INDEKSLER, y.indeks)}{y.q ? ` Q${y.q}` : ""} · {ad(YAYIN_DURUMLARI, y.durum)} · {y.yazar_sayisi} yazar, {y.sira}. sıra{y.sorumlu ? " (sorumlu)" : ""}{y.tezden ? " · tezden" : ""}{y.tarih ? ` · ${gunYazisi(y.tarih)}` : ""}{y.kitap ? ` · kitap: ${y.kitap}` : ""}{y.ders_kitabi ? " · ders kitabı" : ""}{y.toplanti ? ` · toplantı: ${y.toplanti}` : ""}{y.editor_yoksis ? " · editör YÖKSİS'te" : ""}{y.komite_temsilci ? " · komitede temsilci" : ""}</li>
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}

/* "Gerekçeli fark" da kabulü kapatır (14.12.2026): gerekçe kayıtta, fark yine açık. */
const DURUM_ETIKETI = { esit: "Eşleşti", gerekceli: "Fark · gerekçe kayıtlı", acik: "Fark açık", girilmedi: "Girilmedi" } as const;
const DURUM_TONU = { esit: "success", gerekceli: "danger", acik: "danger", girilmedi: "warning" } as const;
const farkYazisi = (n: number | null) => (n === null ? "—" : n === 0 ? "0" : `${n > 0 ? "+" : "−"}${puanYazisi(Math.abs(n))}`);

/*
  UZMAN HESABI · SİSTEMLE KARŞILAŞTIRMA (14.12.2026, 20261214095849).
  Eskiden uzman tek bir toplam yazıyordu ve sistemin hesabıyla nerede
  ayrıştığı görünmüyordu. Artık uzman her maddeyi kendisi puanlar; ekran
  sistemin (onaylı setle sunucuda hesaplanan) puanıyla madde madde ve
  toplamda karşılaştırır. Kabul için her madde ve toplam BİREBİR eşleşmeli
  (ekranda düğme, veritabanında docentlik_degerlendirmeyi_kapat). Gerekçe
  farkı kayda alır, kabulü açmaz; eskiden 10 karakterlik bir gerekçe farkı
  "kapalı" sayıp kabulü açıyordu. Kabulden sonra uzman hesabı
  değiştirilemez.
*/
function UzmanKarsilastirmasi({ f, p, kars, uzmanGirer, demo }: { f: Form; p: OnPuan; kars: Karsilastirma; uzmanGirer: boolean; demo: boolean }) {
  const duzenlenir = uzmanGirer && !f.kabul_at;
  const kabulEngeli = f.kabul_at ? null : demo || f.deneme ? "Deneme formunun değerlendirmesi kabul edilmez; yalnızca gerçek adayın onaylı setle hesaplanan puanı kabul edilir." : kars.engel;
  const tablo = (
    <div className="dct-tablo">
      <table className="crm-data-table dct-karsilastirma">
        <thead><tr><th>Madde</th><th>Sistem</th><th>Uzman</th><th>Fark</th><th>Gerekçe</th><th>Durum</th></tr></thead>
        <tbody>
          {kars.satirlar.map((r) => (
            <tr key={r.kod} data-durum={r.durum === "esit" ? "tamam" : "eksik"}>
              <td data-label="Madde"><span className="crm-table-title">{r.ad}</span></td>
              <td data-label="Sistem">{puanYazisi(r.sistem)}</td>
              <td data-label="Uzman">
                {duzenlenir
                  ? <Girdi etiket={`${r.ad} · uzman puanı`} etiketGizli name={`madde_${r.kod}`} inputMode="decimal" required className="dct-sayi-girdi"
                      defaultValue={r.uzman !== null ? String(r.uzman).replace(".", ",") : ""} />
                  : r.uzman !== null ? puanYazisi(r.uzman) : "—"}
              </td>
              <td data-label="Fark" className="dct-puan">{farkYazisi(r.fark)}</td>
              <td data-label="Gerekçe">
                {duzenlenir
                  ? <Girdi etiket={`${r.ad} · fark gerekçesi`} etiketGizli name={`gerekce_${r.kod}`} maxLength={1000} defaultValue={r.gerekce ?? ""} placeholder="Fark varsa nedeni (kayda alınır)" />
                  : r.gerekce ?? "—"}
              </td>
              <td data-label="Durum"><DurumEtiketi ton={DURUM_TONU[r.durum]}>{DURUM_ETIKETI[r.durum]}</DurumEtiketi></td>
            </tr>
          ))}
          <tr className="dct-toplam">
            <td data-label="Madde"><span className="crm-table-title">Toplam</span></td>
            <td data-label="Sistem">{puanYazisi(kars.sistemToplam)}</td>
            <td data-label="Uzman">{kars.uzmanToplam !== null ? puanYazisi(kars.uzmanToplam) : "—"}</td>
            <td data-label="Fark" className="dct-puan">{farkYazisi(kars.toplamFark)}</td>
            <td data-label="Gerekçe">{kars.acik ? `${kars.acik} madde eşleşmiyor` : "—"}</td>
            <td data-label="Durum"><DurumEtiketi ton={kars.engel ? "warning" : "success"}>{kars.engel ? "Kabul kapalı" : "Kabule hazır"}</DurumEtiketi></td>
          </tr>
        </tbody>
      </table>
    </div>
  );
  return (
    <section className="panel-card dct-kart" aria-label="Uzman hesabı ve karşılaştırma">
      <h2>Uzman hesabı · sistemle karşılaştırma</h2>
      <p className="dct-not" data-ton="bilgi">Sistem puanı, {p.kriter.ad} · sürüm {p.kriter.surum} ile sunucuda hesaplandı. Uzman her maddeyi belgelere bakarak puanlar. Kabul için her madde ve toplam birebir eşleşmeli; farkın gerekçesi kayda alınır ama kabulü açmaz. Fark, sistem hesabı (beyan ya da kriter seti) düzeltilip yeniden puanlanarak ya da uzman hesabı düzeltilerek kapanır.</p>
      {duzenlenir ? (
        <form action={uzmanHesabiKaydet} className="panel-form kayit-formu dct-uzman-form">
          <input type="hidden" name="form_id" value={f.id} />
          {tablo}
          <MetinAlani etiket="Uzman notu" name="uzman_notu" rows={3} maxLength={2000} defaultValue={f.uzman_notu ?? ""} />
          <div className="kayit-formu-eylem"><GonderDugmesi className={dugmeSinifi({ tur: "ikincil" })} bekleyenEtiket="Kaydediliyor…">{f.uzman_maddeler ? "Uzman hesabını güncelle" : "Uzman hesabını kaydet"}</GonderDugmesi></div>
        </form>
      ) : (
        <>
          {tablo}
          {f.uzman_notu ? <p className="dct-uzman"><span>{f.uzman_notu}</span></p> : null}
        </>
      )}
      {f.kabul_at ? (
        <p className="dct-not" data-ton="tamam">Değerlendirme kabul edildi · {f.kabul_ad ?? "Uzman"} · {istanbulDateTime(f.kabul_at, { dateStyle: "medium", timeStyle: "short" })}. Uzman hesabı artık değiştirilemez.</p>
      ) : uzmanGirer ? (
        <div className="dct-kabul">
          {kabulEngeli ? <p className="dct-not" data-ton="bekliyor">Kabul kapalı: {kabulEngeli}</p> : <p className="dct-not" data-ton="tamam">Her madde ve toplam birebir eşleşti; değerlendirme kabul edilebilir.</p>}
          <form action={degerlendirmeyiKapat}>
            <input type="hidden" name="form_id" value={f.id} />
            <GonderDugmesi className={dugmeSinifi({})} bekleyenEtiket="Kabul ediliyor…" kapali={Boolean(kabulEngeli)}>Değerlendirmeyi kabul et</GonderDugmesi>
          </form>
        </div>
      ) : kars.engel ? <p className="dct-alt">Uzman değerlendirmesi sürüyor.</p> : null}
    </section>
  );
}
