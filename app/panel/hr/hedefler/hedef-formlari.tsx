"use client";

import { useMemo, useState, useTransition } from "react";
import { CekmeceFormEylemi } from "../../components/cekmece-form-eylemi";
import { usePanelCekmece } from "../../components/cekmece-baglami";
import { useKendiGonderimi } from "../../components/kendi-gonderimi";
import { Dugme, DurumEtiketi, Girdi, Secim } from "../../components/ui";
import { paraYaz } from "@/lib/para";
import { liraYazisi } from "@/lib/turkish-amount";
import { topluDegisiklikler } from "@/lib/personel-hedefi";
import { hedefleriTopluGuncelle, hedefTanimla } from "../actions";
import "./hedefler.css";

/*
  HEDEF ÇEKMECELERİ VE SATIR İÇİ GİRİŞ (12.12.2026, onaylı Hedefler tasarımı).

  "Yeni hedef", satırdaki "Hedefi güncelle" ve "Toplu hedef girişi" aynı
  sağ çekmecede (PanelDrawer) ve aynı alt işlem alanıyla
  (CekmeceFormEylemi: Vazgeç + çift gönderimi kilitleyen birincil düğme).

  Mevcut hedef İSTEMCİDE biliniyor (sayfa, ay listesindeki bütün hedefleri
  `kisi|ay` anahtarıyla veriyor): kişi ve dönem seçilince kayıtlı tutar
  hemen görünür ve düğme "Hedefi güncelle" olur. Eskiden form hiçbir şey
  söylemeden üzerine yazıyordu; kullanıcı aynı aya ikinci bir hedef
  açtığını sanıyordu.

  Alanlar DENETİMLİ (state): React işlem formunu her sonuçta sıfırlıyor,
  denetimli alanın değeri state'ten geldiği için hatada yazılan kalır.
*/

export type HedefKisi = { id: string; ad: string; ekip: string | null };
export type AySecenegi = { deger: string; etiket: string };
/** `kisiId|YYYY-MM-01` → kuruş. */
export type MevcutHedefler = Record<string, number>;

const para = (kurus: number) => paraYaz({ altBirim: kurus, paraBirimi: "TRY" });
const basHarf = (ad: string) => ad.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toLocaleUpperCase("tr-TR")).join("") || "?";

/*
  Çekmece her açıldığında (acilis.sira değişince) form ilk hâline döner:
  iç bileşen açılış sırasıyla anahtarlanıyor. Önceki açılışta yazılan ya da
  kaydedilen değer yeni bir kayda taşınmasın.
*/
type HedefFormuOzellik = Parameters<typeof HedefFormuIc>[0];
export function HedefFormu(ozellik: HedefFormuOzellik) {
  const sira = usePanelCekmece()?.acilis.sira ?? 0;
  return <HedefFormuIc key={sira} {...ozellik} />;
}

function HedefFormuIc({ personel, aylar, mevcut, ay: ilkAy, kisi: ilkKisi = "", sabit = false }: {
  personel: HedefKisi[];
  aylar: AySecenegi[];
  mevcut: MevcutHedefler;
  ay: string;
  kisi?: string;
  /** Satırdan açılan güncelleme: kişi değiştirilemez. */
  sabit?: boolean;
}) {
  const ilkTutar = (k: string, a: string) => (sabit && mevcut[`${k}|${a}`] !== undefined ? liraYazisi(mevcut[`${k}|${a}`]) : "");
  const [kisi, setKisi] = useState(ilkKisi);
  const [ay, setAy] = useState(ilkAy);
  const [tutar, setTutar] = useState(() => ilkTutar(ilkKisi, ilkAy));
  const kayitli = kisi ? mevcut[`${kisi}|${ay}`] : undefined;
  const kisiAdi = personel.find((p) => p.id === kisi)?.ad;

  return (
    <form action={hedefTanimla} className="panel-form kayit-formu">
      {sabit ? <>
        <input type="hidden" name="employee_id" value={kisi} />
        <Girdi etiket="Personel" name="personel_adi" value={kisiAdi ?? ""} readOnly />
      </> : (
        <Secim etiket="Personel" name="employee_id" required value={kisi} onChange={(e) => setKisi(e.target.value)}>
          <option value="" disabled>Seçin</option>
          {personel.map((p) => <option key={p.id} value={p.id}>{p.ad}</option>)}
        </Secim>
      )}
      <Secim etiket="Dönem" name="ay" required value={ay} onChange={(e) => setAy(e.target.value)}>
        {aylar.map((a) => <option key={a.deger} value={a.deger}>{a.etiket}</option>)}
      </Secim>
      <Girdi etiket="Aylık hedef (TRY)" name="tutar" type="text" inputMode="decimal" autoComplete="off" required placeholder="0,00"
        value={tutar} onChange={(e) => setTutar(e.target.value)}
        aciklama="İmza tarihine ve imza anındaki temsilciye göre." />
      {kayitli !== undefined ? (
        <p className="hedef-mevcut wide" role="status">
          <DurumEtiketi ton="info">Kayıtlı hedef</DurumEtiketi>
          <span>{kisiAdi} · {aylar.find((a) => a.deger === ay)?.etiket}: <b>{para(kayitli)}</b>. Kaydetmek bu tutarın yerine yazar.</span>
        </p>
      ) : null}
      <CekmeceFormEylemi>{kayitli !== undefined ? "Hedefi güncelle" : "Hedefi kaydet"}</CekmeceFormEylemi>
    </form>
  );
}

/*
  TOPLU GİRİŞ: mevcut ve yeni tutar yan yana; YALNIZCA değişen satırlar
  kaydedilir. Sayaç sunucu işlemiyle AYNI işlevden (topluDegisiklikler):
  boş kutu mevcut hedefi korur, mevcutla aynı tutar sayılmaz. Eskiden boş
  kutu hedefi siliyordu ve form, ekip süzgecinde görünmeyen kişileri de
  "boşaltılmış" sayıyordu.
*/
type TopluFormOzellik = Parameters<typeof TopluHedefFormuIc>[0];
export function TopluHedefFormu(ozellik: TopluFormOzellik) {
  const sira = usePanelCekmece()?.acilis.sira ?? 0;
  return <TopluHedefFormuIc key={sira} {...ozellik} />;
}

function TopluHedefFormuIc({ personel, ekipler, aylar, mevcut, ay: ilkAy, ekip: ilkEkip }: {
  personel: HedefKisi[];
  ekipler: { id: string; ad: string }[];
  aylar: AySecenegi[];
  mevcut: MevcutHedefler;
  ay: string;
  ekip: string;
}) {
  const [ay, setAy] = useState(ilkAy);
  const [ekip, setEkip] = useState(ilkEkip);
  const [degerler, setDegerler] = useState<Record<string, string>>({});

  const gorunen = useMemo(() => personel.filter((p) => !ekip || p.ekip === ekip), [personel, ekip]);
  const ayMevcut = useMemo(() => new Map(personel.flatMap((p) => (mevcut[`${p.id}|${ay}`] === undefined ? [] : [[p.id, mevcut[`${p.id}|${ay}`]] as [string, number]]))), [personel, mevcut, ay]);
  const { degisen, gecersiz } = topluDegisiklikler(ayMevcut, gorunen.map((p) => [p.id, degerler[p.id] ?? ""] as const));
  const degisenler = new Set(degisen.map((d) => d.employeeId));
  const gecersizler = new Set(gecersiz);

  return (
    <form action={hedefleriTopluGuncelle} className="panel-form kayit-formu">
      <input type="hidden" name="ay" value={ay} />
      <div className="hedef-toplu-ust wide">
        {/* Dönem değişince yazılanlar sıfırlanır: başka ayın "mevcut" sütununa göre yazılmış tutarlar yanlış aya gitmesin. */}
        <Secim etiket="Dönem" name="donem_secimi" required value={ay} onChange={(e) => { setAy(e.target.value); setDegerler({}); }}>
          {aylar.map((a) => <option key={a.deger} value={a.deger}>{a.etiket}</option>)}
        </Secim>
        <Secim etiket="Ekip" name="ekip_secimi" value={ekip} onChange={(e) => setEkip(e.target.value)}>
          <option value="">Tüm ekipler</option>
          {ekipler.map((d) => <option key={d.id} value={d.id}>{d.ad}</option>)}
        </Secim>
        <span className="hedef-toplu-sayac" aria-live="polite">
          {gecersiz.length
            ? <DurumEtiketi ton="danger">{gecersiz.length} tutar okunamadı</DurumEtiketi>
            : degisen.length
              ? <DurumEtiketi ton="success">✓ {degisen.length} değişiklik</DurumEtiketi>
              : <DurumEtiketi ton="neutral">Değişiklik yok</DurumEtiketi>}
        </span>
      </div>
      <div className="hedef-toplu-tablo wide">
        <table className="crm-data-table">
          <thead><tr><th scope="col">Personel</th><th scope="col">Mevcut hedef</th><th scope="col">Yeni hedef</th></tr></thead>
          <tbody>
            {gorunen.length ? gorunen.map((p) => {
              const m = ayMevcut.get(p.id);
              return (
                <tr key={p.id} data-degisti={degisenler.has(p.id) || undefined} data-gecersiz={gecersizler.has(p.id) || undefined}>
                  <td><span className="crm-rep hedefler-kisi"><i aria-hidden="true">{basHarf(p.ad)}</i><span>{p.ad}</span></span></td>
                  <td className="hedef-toplu-mevcut">{m === undefined ? "—" : para(m)}</td>
                  <td>
                    <Girdi etiket={`${p.ad} yeni hedef`} etiketGizli name={`hedef_${p.id}`} type="text" inputMode="decimal" autoComplete="off" maxLength={18}
                      placeholder={m === undefined ? "Hedef yok" : "Boş: değişmez"} value={degerler[p.id] ?? ""}
                      onChange={(e) => { const v = e.target.value; setDegerler((d) => ({ ...d, [p.id]: v })); }}
                      aria-invalid={gecersizler.has(p.id) || undefined} />
                  </td>
                </tr>
              );
            }) : <tr><td colSpan={3} className="hedef-toplu-bos">Bu ekipte çalışan personel yok.</td></tr>}
          </tbody>
        </table>
      </div>
      {/* Not alt işlem alanında değil formun içinde: orada Vazgeç ile kaydet düğmesini iki satıra bölüyordu. */}
      <p className="hedef-toplu-not wide">Boş bırakılan alan mevcut hedefi korur. Hedefi kaldırmak için listedeki satırın ⋯ menüsünden “Hedefi kaldır”ı kullanın.</p>
      <CekmeceFormEylemi>Değişiklikleri kaydet</CekmeceFormEylemi>
    </form>
  );
}

/*
  HEDEFİ OLMAYAN PERSONELİN SATIRINDAN DOĞRUDAN HEDEF (12.12.2026).

  Tablo satırı bir form taşıyamadığı için form hücrenin içinde. Çekmece
  dışında olduğu için çekmece kilidi burada yok: kendi gönderimini yapıp
  useKendiGonderimi ile ikinci gönderimi AYNI karede reddeder (çift
  tıklama, Enter + tıklama). Başarıda sayfa yeniden doğrulanır ve kişi
  "Hedefi olan" görünümüne geçer; hatada yazılan tutar kutuda kalır.
*/
export function SatirHedefFormu({ kisi, ad, ay, ayEtiketi }: { kisi: string; ad: string; ay: string; ayEtiketi: string }) {
  const [tutar, setTutar] = useState("");
  const [isleniyor, gecis] = useTransition();
  const { gonder } = useKendiGonderimi();
  return (
    <form className="hedef-satir-formu" onSubmit={(e) => {
      e.preventDefault();
      const veri = new FormData(e.currentTarget);
      gecis(async () => { await gonder(() => hedefTanimla(veri)); });
    }}>
      <input type="hidden" name="employee_id" value={kisi} />
      <input type="hidden" name="ay" value={ay} />
      <Girdi etiket={`${ad} için ${ayEtiketi} hedefi`} etiketGizli name="tutar" type="text" inputMode="decimal" autoComplete="off" required maxLength={18}
        placeholder="Aylık hedef (TRY)" value={tutar} onChange={(e) => setTutar(e.target.value)} />
      <Dugme type="submit" tur="ikincil" boyut="sik" yukleniyor={isleniyor} disabled={isleniyor}>{isleniyor ? "Kaydediliyor…" : "Hedef koy"}</Dugme>
    </form>
  );
}
