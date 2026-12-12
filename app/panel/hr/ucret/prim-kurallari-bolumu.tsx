import { notFound } from "next/navigation";
import { getPanelContext } from "@/lib/panel-context";
import { modulGerek } from "@/lib/modul-kapisi";
import { todayInIstanbul } from "@/lib/istanbul-date";
import { tumSatirlar } from "@/lib/rapor-okuma";
import { liraYazisi } from "@/lib/turkish-amount";
import { ayEtiketi } from "@/lib/personel-hedefi";
import { OLAY_ADI, OPERASYON_OLAY_KISA, OPERASYON_OLAY_KURALI, operasyonOlayi, TUR_ADI, type PrimKurali } from "@/lib/prim-motoru";
import { tl } from "@/app/panel/finance/fn/ortak";
import { DurumEtiketi } from "@/app/panel/components/ui";
import { PanelDrawer } from "../../components/panel-drawer";
import { ListeSuzgeci } from "../../crm/liste-suzgeci";
import { KURAL_SUTUNLARI, kuralCoz } from "./prim-kaynaklari";
import { PrimKuralFormu, type KuralFormuDegeri } from "./prim-kural-formu";
import { primKuraliKaldir } from "./prim-actions";
import { HrIcon } from "../hr-icons";
import { BosSatir } from "./ucret-ortak";
import "../hr.css";
import "../../components/kayit-formu.css";
import "../../crm/crm.css";
import "../../crm/kayit-detay/kayit-detay.css";
import "../maaslar/maaslar.css";
import "./ucret.css";

/*
  PRİM KURALLARI (10.12.2026). Satış ve operasyon primlerinin kuralları:
  tür, tetikleyen olay, kapsam (kişi/departman), geçerlilik, hesap esası,
  kademe ve birlikte uygulanabilirlik. Kural oluşturma ve düzenleme sağ
  çekmecede (panelin ortak işlem çekmecesi). Onaylanmış primi olan kural
  "kilitli": geçmiş dönemi yeniden yazmasın diye hesabı değişmez,
  sonlandırılıp yenisi açılır.

  Görme: hr.prim.gor ya da hr.prim.kural.yonet; düzenleme yalnızca
  hr.prim.kural.yonet (RLS aynı anahtarlarla).

  ESKİ ORAN TABANLI PRİM (personel kartındaki satış/operasyon oranı,
  hr_sales_commissions / hr_operation_commissions) DOKUNULMADAN duruyor:
  mevcut bakiyeler ve ödemeler onunla. İki sistem aynı işe aynı anda prim
  doğurmasın diye, oranı sıfırdan büyük personel varsa burada uyarı
  gösteriliyor; geçişi kurum yapar.
*/

type Satir = Record<string, unknown>;

const hesapYazisi = (k: PrimKurali) => {
  if (k.kademeler.length) {
    const adet = k.tur === "is_kademeli";
    const parca = k.kademeler.filter((x) => (x.oran ?? x.tutar ?? 0) > 0).map((x) => `${adet ? `${x.esik}+ iş` : `${tl(x.esik, k.paraBirimi)}+`} → ${x.oran != null ? `%${x.oran.toLocaleString("tr-TR")}` : tl(x.tutar ?? 0, k.paraBirimi)}`);
    return `${parca.join(" · ")} (${k.kademeYontemi === "asan_kisim" ? "aşan kısma" : "toplama"})`;
  }
  if (k.oran != null) return `%${k.oran.toLocaleString("tr-TR")}${k.matrah === "kdv_haric" ? " · KDV hariç" : ""}`;
  if (k.sabitTutar != null) return tl(k.sabitTutar, k.paraBirimi);
  return "—";
};
const gun = (g: string) => `${g.slice(8, 10)}.${g.slice(5, 7)}.${g.slice(0, 4)}`;

function formDegeri(k: PrimKurali, aciklama: string | null): KuralFormuDegeri {
  const adet = k.tur === "is_kademeli";
  const yuzde = (n: number | null | undefined) => (n == null ? "" : String(n).replace(".", ","));
  return {
    id: k.id, ad: k.ad, tur: k.tur, olay: k.olay, kapsam_personel: k.kapsamPersonel, kapsam_departman: k.kapsamDepartman,
    gecerli_bas: k.gecerliBas, gecerli_bit: k.gecerliBit, matrah: k.matrah, oran: yuzde(k.oran), sabit_tutar: k.sabitTutar != null ? liraYazisi(k.sabitTutar) : "",
    para_birimi: k.paraBirimi,
    kademeler: k.kademeler.filter((x, i) => i > 0 || (x.oran ?? x.tutar ?? 0) > 0).map((x) => ({ esik: adet ? String(x.esik) : liraYazisi(x.esik), deger: x.oran != null ? yuzde(x.oran) : liraYazisi(x.tutar ?? 0) })),
    kademe_birimi: k.kademeler.some((x) => x.tutar != null) ? "tutar" : "oran", kademe_yontemi: k.kademeYontemi,
    hedef_esigi: String(k.hedefEsigi).replace(".", ","), hedef_idleri: k.hedefIdleri, birlikte_kurallar: k.birlikte, oncelik: String(k.oncelik), aciklama,
  };
}

/*
  10.12.2026 (İK mockup'ı): Satış ve Operasyon kuralları görsel olarak
  ayrışıyor — ekip sütunu renkli durum etiketi (Satış bilgi mavisi,
  Operasyon altın) ve tablonun üstünde sayılı Tümü / Satış / Operasyon
  sekmeleri (?ekip=). Eskiden ekip düz metindi ve sayılar üstteki özet
  şeridindeydi; geçerli kural sayısı başlığın altına indi.
*/
const EKIP_TONU = { satis: "info", operasyon: "gold" } as const;

export async function PrimKurallariBolumu({ sekmeler, ekip: istenenEkip }: { sekmeler: React.ReactNode; ekip?: string }) {
  const { supabase, membership, modules, izin } = await getPanelContext();
  modulGerek(modules, "hr");
  const yonetir = izin("hr.prim.kural.yonet");
  if (!yonetir && !izin("hr.prim.gor")) notFound();
  const org = membership.organization_id;
  const bugun = todayInIstanbul();

  const [kurallarHam, kisiS, depS, hedefS, sayilar] = await Promise.all([
    tumSatirlar<Satir>("prim kuralları", (b, s) => supabase.from("hr_prim_kurallari").select(KURAL_SUTUNLARI).eq("organization_id", org).order("ekip").order("oncelik").order("olusturuldu").range(b, s)),
    supabase.from("hr_employees").select("id,full_name,job_title,employment_status,commission_rate,operation_commission_rate").eq("organization_id", org).order("full_name"),
    supabase.from("hr_departments").select("id,name").eq("organization_id", org).order("name"),
    supabase.from("hr_personel_hedefleri").select("id,employee_id,donem,tutar").eq("organization_id", org).gte("donem", `${Number(bugun.slice(0, 4)) - 1}${bugun.slice(4, 7)}-01`).order("donem", { ascending: false }),
    // Onaylı satır sayısı kural başına: kilit kararı ve "Sil / Sonlandır" etiketi buna bakıyor.
    tumSatirlar<{ kural_id: string | null }>("onaylı prim satırları", (b, s) => supabase.from("hr_prim_satirlari").select("kural_id").eq("organization_id", org).not("kural_id", "is", null).order("id").range(b, s)),
  ]);
  for (const [ad, r] of [["Personel", kisiS], ["Departmanlar", depS], ["Hedefler", hedefS]] as const) if (r.error) throw new Error(`${ad} okunamadı: ${r.error.message}`);

  const kurallar = kurallarHam.map((r) => ({ k: kuralCoz(r), aciklama: (r.aciklama as string | null) ?? null }));
  const onayli = new Map<string, number>();
  for (const s of sayilar) onayli.set(s.kural_id!, (onayli.get(s.kural_id!) ?? 0) + 1);
  const kisiler = (kisiS.data ?? []) as { id: string; full_name: string; job_title: string | null; employment_status: string; commission_rate: number; operation_commission_rate: number }[];
  const kisiAdi = new Map(kisiler.map((k) => [k.id, k.full_name]));
  const depler = (depS.data ?? []) as { id: string; name: string }[];
  const depAdi = new Map(depler.map((d) => [d.id, d.name]));
  const eskiOranli = kisiler.filter((k) => k.employment_status !== "terminated" && (Number(k.commission_rate) > 0 || Number(k.operation_commission_rate) > 0));

  const secenek = {
    personel: kisiler.filter((k) => k.employment_status !== "terminated").map((k) => ({ deger: k.id, etiket: k.full_name, alt: k.job_title ?? undefined })),
    departmanlar: depler.map((d) => ({ deger: d.id, etiket: d.name })),
    hedefler: ((hedefS.data ?? []) as { id: string; employee_id: string; donem: string; tutar: number }[]).map((h) => ({ deger: h.id, etiket: `${kisiAdi.get(h.employee_id) ?? "—"} · ${ayEtiketi(h.donem)}`, alt: tl(h.tutar) })),
    kurallar: kurallar.map(({ k }) => ({ deger: k.id, etiket: k.ad, alt: TUR_ADI[k.tur] })),
  };
  const kapsamYazisi = (k: PrimKurali) => {
    const p = k.kapsamPersonel.map((id) => kisiAdi.get(id) ?? "—");
    const d = k.kapsamDepartman.map((id) => depAdi.get(id) ?? "—");
    return [...p, ...d].join(", ") || (k.ekip === "satis" ? "Tüm satış ekibi" : "Tüm operasyon ekibi");
  };
  const durum = (k: PrimKurali) => (k.gecerliBit && k.gecerliBit < bugun ? { ton: "neutral", ad: "Sona erdi" } : k.gecerliBas > bugun ? { ton: "info", ad: "Başlamadı" } : { ton: "success", ad: "Geçerli" });

  const ekip = istenenEkip === "satis" || istenenEkip === "operasyon" ? istenenEkip : "";
  const gorunen = ekip ? kurallar.filter(({ k }) => k.ekip === ekip) : kurallar;
  const ekipSekmesi = (kod: "" | "satis" | "operasyon", etiket: string) => ({
    etiket, aktif: ekip === kod, href: kod ? `/panel/hr/ucret?sekme=prim-kurallari&ekip=${kod}` : "/panel/hr/ucret?sekme=prim-kurallari",
    sayi: kod ? kurallar.filter(({ k }) => k.ekip === kod).length : kurallar.length,
  });

  const gecerliSayi = kurallar.filter(({ k }) => durum(k).ad === "Geçerli").length;
  const sutun = yonetir ? 8 : 7;

  /* 12.12.2026 (onaylı mockup): liste-sayfa kalktı (sayfa akışta uzuyor, Hedefler gibi); operasyon kişi/ay notu kartın içinde,
     tablonun hemen üstünde; satırın Düzenle / Sil'i satır menüsünde. Eskiden iki küçük düğme her satırda yan yana duruyor,
     tabloyu tablette yatay kaydırmaya zorluyordu. */
  return <main className="talep cari ekip talepler teklifler hedefler-sayfa ik-sayfa">
    <header className="talep-bas">
      <div className="talep-bas-metin">
        <h1>Ücret ve Hakediş</h1>
        <p className="ek-alt">{gecerliSayi} geçerli kural · prim kaynak kayıttan (imzalı sözleşme, tahsilat, iş ataması) bu kurallarla hesaplanır, Prim Hesaplama&apos;da onaylanınca Hakedişler&apos;e aktarılır.</p>
      </div>
      <div className="talep-bas-eylem">
        {yonetir ? (
          <PanelDrawer triggerLabel="Yeni prim kuralı" yerlesim="sag" kicker="PRİM KURALI" title="Yeni prim kuralı" description="Prim türünü seçin; yalnızca o türe uyan alanlar görünür. Varsayılan: operasyon asıl sorumlusu, atanan işin sözleşme tutarının %5'i.">
            <PrimKuralFormu deger={{ tur: "atama_yuzde", oran: "5", ad: "Operasyon asıl sorumlu %5" }} kilitli={false} {...secenek} bugun={bugun} />
          </PanelDrawer>
        ) : null}
      </div>
    </header>

    {sekmeler}

    {eskiOranli.length ? (
      <p className="ucret-uyari">
        {eskiOranli.length} personelin kartında eski oran tabanlı prim tanımlı ({eskiOranli.slice(0, 3).map((k) => k.full_name).join(", ")}{eskiOranli.length > 3 ? "…" : ""}).
        O primler personel kartındaki prim bakiyesinde ayrıca birikir; aynı işe iki kez prim doğmaması için kural tabanlı prime geçtiğiniz kişilerin kart oranını sıfırlayın.
      </p>
    ) : null}

    <section className="panel-card talep-bilgi hedef-kart" aria-label="Prim kuralları">
      <ListeSuzgeci eylem="/panel/hr/ucret" sekmeler={[ekipSekmesi("", "Tümü"), ekipSekmesi("satis", "Satış"), ekipSekmesi("operasyon", "Operasyon")]} gizli={[]} />
      {/* Operasyon priminin kişi/ay kuralı açıkça (motorla aynı metin, lib/prim-motoru.ts → OPERASYON_OLAY_KURALI). */}
      {ekip !== "satis" && kurallar.some(({ k }) => operasyonOlayi(k.tur, k.olay)) ? (
        <p className="ucret-kural-notu" data-kural="operasyon-olay">
          <b>Operasyon primi kime ve hangi aya:</b> {OPERASYON_OLAY_KURALI.atama} {OPERASYON_OLAY_KURALI.tamamlanma}
        </p>
      ) : null}
      <div className="talep-tablo">
        <table className="crm-data-table ucret-tablo kural-liste">
          <thead>
            <tr><th>Kural</th><th>Ekip</th><th>Olay</th><th>Hesap</th><th>Kapsam</th><th>Geçerlilik</th><th>Durum</th>{yonetir ? <th className="crm-table-actions"><span className="sr-only">İşlemler</span></th> : null}</tr>
          </thead>
          <tbody>
            {kurallar.length === 0 ? (
              <BosSatir sutun={sutun}>{yonetir ? "Prim kuralı yok. “Yeni prim kuralı” ile başlayın; varsayılan operasyon kuralı hazır gelir." : "Prim kuralı yok. Prim kurallarını yöneticiniz tanımlar."}</BosSatir>
            ) : gorunen.length === 0 ? (
              <BosSatir sutun={sutun}>Bu ekipte kural yok. “Tümü” sekmesinden bütün kuralları görebilirsiniz.</BosSatir>
            ) : gorunen.map(({ k, aciklama }) => {
              const d = durum(k);
              const kilitli = (onayli.get(k.id) ?? 0) > 0;
              const o = operasyonOlayi(k.tur, k.olay);
              return (
                <tr key={k.id} data-ekip={k.ekip}>
                  <td data-label="Kural"><span className="maaslar-deger"><b>{k.ad}</b><small>{TUR_ADI[k.tur]}{aciklama ? ` · ${aciklama}` : ""}</small></span></td>
                  <td data-label="Ekip"><DurumEtiketi ton={EKIP_TONU[k.ekip]}>{k.ekip === "satis" ? "Satış" : "Operasyon"}</DurumEtiketi></td>
                  <td data-label="Olay">{o ? <span className="maaslar-deger">{OLAY_ADI[k.olay]}<small title={OPERASYON_OLAY_KURALI[o]}>{OPERASYON_OLAY_KISA[o]}</small></span> : OLAY_ADI[k.olay]}</td>
                  <td data-label="Hesap"><span className="maaslar-deger">{hesapYazisi(k)}<small>Öncelik {k.oncelik}{k.birlikte.length ? ` · ${k.birlikte.length} kuralla birlikte` : ""}{k.paraBirimi !== "TRY" ? ` · ${k.paraBirimi}` : ""}</small></span></td>
                  <td data-label="Kapsam">{kapsamYazisi(k)}</td>
                  <td data-label="Geçerlilik">{gun(k.gecerliBas)} – {k.gecerliBit ? gun(k.gecerliBit) : "süresiz"}</td>
                  <td data-label="Durum"><span className="maaslar-deger"><DurumEtiketi ton={d.ton}>{d.ad}</DurumEtiketi>{kilitli ? <small>{onayli.get(k.id)} onaylı prim satırı</small> : null}</span></td>
                  {yonetir ? (
                    <td className="crm-table-actions">
                      <details className="os-menu talep-menu">
                        <summary className="panel-secondary" aria-label={`${k.ad} kuralı için işlemler`}><HrIcon name="more" size={16} /></summary>
                        <div className="os-menu-list" role="menu">
                          <PanelDrawer triggerLabel="Düzenle" triggerClassName="os-menu-item" yerlesim="sag" kicker="PRİM KURALI" title={k.ad}
                            description={kilitli ? "Bu kuralla onaylanmış prim var: hesap alanları kilitli, yalnızca ad, açıklama ve bitiş değişir." : undefined}>
                            <PrimKuralFormu deger={formDegeri(k, aciklama)} kilitli={kilitli} {...secenek} bugun={bugun} />
                          </PanelDrawer>
                          {!(k.gecerliBit && k.gecerliBit <= bugun && kilitli) ? (
                            <form action={primKuraliKaldir}>
                              <input type="hidden" name="id" value={k.id} />
                              <button type="submit" className="os-menu-item os-menu-item-tehlike" role="menuitem" title={kilitli ? "Onaylı primi olduğu için silinmez; bugünden sonra prim doğurmaz" : "Kuralı siler"}>{kilitli ? "Sonlandır" : "Sil"}</button>
                            </form>
                          ) : null}
                        </div>
                      </details>
                    </td>
                  ) : null}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  </main>;
}
