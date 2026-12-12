"use client";

import { useState } from "react";
import { Girdi, Secim, MetinAlani, TarihAlani, CokluSecim, Dugme, OnayKutusu } from "@/app/panel/components/ui";
import { CekmeceFormEylemi } from "@/app/panel/components/cekmece-form-eylemi";
import { OLAY_ADI, TUR_ADI, TUR_EKIBI, TUR_OLAYLARI, type PrimTur, OPERASYON_OLAY_KURALI, operasyonOlayi } from "@/lib/prim-motoru";
import { primKuraliKaydet } from "./prim-actions";
import "./ucret.css";

/*
  PRİM KURALI FORMU (10.12.2026). Sağ çekmecede; türe göre alanlar
  değişiyor (oran, sabit tutar, kademe satırları, hedef bağı). Sunucu
  aynı kuralları lib/prim-kurali-formu'nda yeniden denetliyor: buradaki
  gizleme yalnızca kolaylık. Tutar kutuları metin + inputMode="decimal"
  (AGENTS.md: "1.500" bin ayırıcılı).

  Kademe yönteminin varsayılanı YOK: "eşiği aşan kısma mı, toplam matraha
  mı" sorusu talimatta açıkça seçilsin denildi — yanlış varsayılan, aynı
  satışta iki kat prim farkı demek (₺150.000'lik satışta %2/%4 kademe:
  aşan kısım ₺4.000, toplam ₺6.000).
*/

export type KuralFormuDegeri = {
  id?: string; ad?: string; tur?: PrimTur; olay?: string; kapsam_personel?: string[]; kapsam_departman?: string[];
  gecerli_bas?: string; gecerli_bit?: string | null; matrah?: string; oran?: string; sabit_tutar?: string; para_birimi?: string;
  kademeler?: { esik: string; deger: string }[]; kademe_birimi?: "oran" | "tutar"; kademe_yontemi?: string | null;
  hedef_esigi?: string; hedef_idleri?: string[]; birlikte_kurallar?: string[]; oncelik?: string; aciklama?: string | null;
};
type Secenek = { deger: string; etiket: string; alt?: string };

const YUZDE: PrimTur[] = ["sozlesme_yuzde", "tahsilat_yuzde", "atama_yuzde"];
const SABIT: PrimTur[] = ["satis_sabit", "is_sabit"];
const IKISI: PrimTur[] = ["yeni_musteri", "tamamlanan_is", "satis_hedef", "operasyon_hedef"];
const KADEMELI: PrimTur[] = ["satis_kademeli", "is_kademeli"];
const HEDEF: PrimTur[] = ["satis_hedef", "operasyon_hedef"];
// KDV seçimi yalnızca sözleşme tutarından hesaplanan türlerde anlamlı.
const MATRAHLI: PrimTur[] = ["sozlesme_yuzde", "satis_kademeli", "atama_yuzde", "yeni_musteri", "tamamlanan_is", "satis_hedef", "operasyon_hedef"];

export function PrimKuralFormu({ deger, kilitli, personel, departmanlar, hedefler, kurallar, bugun }: {
  deger: KuralFormuDegeri;
  /** Onaylı satırı olan kural: yalnızca ad, açıklama ve bitiş değişir. */
  kilitli: boolean;
  personel: Secenek[]; departmanlar: Secenek[]; hedefler: Secenek[]; kurallar: Secenek[];
  bugun: string;
}) {
  const [tur, setTur] = useState<PrimTur>(deger.tur ?? "atama_yuzde");
  const [hesap, setHesap] = useState<"oran" | "sabit">(deger.sabit_tutar ? "sabit" : "oran");
  const [birim, setBirim] = useState<"oran" | "tutar">(deger.kademe_birimi ?? "oran");
  const [suresiz, setSuresiz] = useState(!deger.gecerli_bit);
  const [kademeler, setKademeler] = useState(deger.kademeler?.length ? deger.kademeler : [{ esik: "", deger: "" }, { esik: "", deger: "" }]);
  const olaylar = TUR_OLAYLARI[tur];
  /* Seçili olay, türle birlikte kuralın kişi/ay metnini belirler (operasyonOlayi); tür değişince geçersiz kalan olay ilkine döner. */
  const [olaySecimi, setOlaySecimi] = useState<string>(deger.olay ?? olaylar[0]);
  const olay = (olaylar as string[]).includes(olaySecimi) ? olaySecimi : olaylar[0];
  const kisiAyKurali = operasyonOlayi(tur, olay);
  const satis = TUR_EKIBI[tur] === "satis";
  const oranGoster = YUZDE.includes(tur) || (IKISI.includes(tur) && hesap === "oran");
  const sabitGoster = SABIT.includes(tur) || (IKISI.includes(tur) && hesap === "sabit");
  const adet = tur === "is_kademeli";

  return (
    <form action={primKuraliKaydet} className="panel-form kayit-formu">
      {deger.id ? <input type="hidden" name="id" value={deger.id} /> : null}
      {kilitli ? <p className="wide ucret-uyari">Bu kuralla onaylanmış prim var. Geçmiş dönemler değişmesin diye yalnızca ad, açıklama ve geçerlilik bitişi değiştirilebilir; hesabı değiştirmek için kuralı sonlandırıp yenisini açın.</p> : null}
      <div className="wide"><Girdi etiket="Kural adı" name="ad" required minLength={2} maxLength={120} defaultValue={deger.ad ?? ""} placeholder="ör. Operasyon asıl sorumlu %5" /></div>

      {kilitli ? <KilitliHesap deger={deger} /> : (<>
      {/* Prim türü ve olay tam satır (12.12.2026): yarım sütunda en uzun adlar ("Atanan iş · sözleşme yüzdesi", "Yeni müşteri primi
          (ilk imzalı sözleşme)") seçicide kesiliyordu; 1440 px çekmecede yazıya 172 px kalıyordu, metin 189 px. */}
      <div className="wide"><Secim etiket="Prim türü" name="tur" value={tur} onChange={(e) => setTur(e.target.value as PrimTur)}>
        <optgroup label="Satış">{(Object.keys(TUR_ADI) as PrimTur[]).filter((t) => TUR_EKIBI[t] === "satis").map((t) => <option key={t} value={t}>{TUR_ADI[t]}</option>)}</optgroup>
        <optgroup label="Operasyon">{(Object.keys(TUR_ADI) as PrimTur[]).filter((t) => TUR_EKIBI[t] === "operasyon").map((t) => <option key={t} value={t}>{TUR_ADI[t]}</option>)}</optgroup>
      </Secim></div>
      {olaylar.length > 1 ? (
        <div className="wide"><Secim etiket="Tetikleyen olay" name="olay" value={olay} onChange={(e) => setOlaySecimi(e.target.value)}>
          {olaylar.map((o) => <option key={o} value={o}>{OLAY_ADI[o]}</option>)}
        </Secim></div>
      ) : (
        <div className="wide os5-alan"><span className="os5-etiket">Tetikleyen olay</span><span className="ucret-sabit-deger">{OLAY_ADI[olaylar[0]]}</span><input type="hidden" name="olay" value={olaylar[0]} /></div>
      )}

      {kisiAyKurali ? <p className="wide ucret-kural-notu" data-kural="operasyon-olay"><b>Kişi ve ay:</b> {OPERASYON_OLAY_KURALI[kisiAyKurali]}</p> : null}

      {IKISI.includes(tur) ? (
        <Secim etiket="Hesap" name="hesap" value={hesap} onChange={(e) => setHesap(e.target.value as "oran" | "sabit")}>
          <option value="oran">Oran (%)</option><option value="sabit">Sabit tutar</option>
        </Secim>
      ) : null}
      {oranGoster ? <Girdi etiket="Oran (%)" name="oran" type="text" inputMode="decimal" autoComplete="off" required defaultValue={deger.oran ?? ""} placeholder="5 ya da 2,5" /> : null}
      {sabitGoster ? <Girdi etiket="Sabit prim tutarı" name="sabit_tutar" type="text" inputMode="decimal" autoComplete="off" required defaultValue={deger.sabit_tutar ?? ""} placeholder="1.500,00" /> : null}
      <Secim etiket="Para birimi" name="para_birimi" defaultValue={deger.para_birimi ?? "TRY"} aciklama="Yüzde primleri kaynak kaydın para biriminde doğar; dövizli primler ayrı toplanır.">
        <option value="TRY">₺ Türk lirası</option><option value="USD">USD</option>
      </Secim>
      {MATRAHLI.includes(tur) || KADEMELI.includes(tur) ? (
        <Secim etiket="Hesaplama esası" name="matrah" defaultValue={deger.matrah ?? "kdv_dahil"}>
          <option value="kdv_dahil">KDV dahil sözleşme tutarı</option><option value="kdv_haric">KDV hariç sözleşme tutarı</option>
        </Secim>
      ) : null}

      {KADEMELI.includes(tur) ? (
        <fieldset className="wide os5-alan ucret-kademe">
          <legend className="os5-etiket">Kademeler</legend>
          {adet ? (
            <Secim etiket="Kademe değeri" name="kademe_birimi" value={birim} onChange={(e) => setBirim(e.target.value as "oran" | "tutar")}>
              <option value="oran">Sözleşme tutarının yüzdesi</option><option value="tutar">İş başına sabit tutar</option>
            </Secim>
          ) : null}
          <div className="ucret-kademe-satirlar">
            {kademeler.map((k, i) => (
              <div className="ucret-kademe-satir" key={i}>
                <Girdi etiket={adet ? `${i + 1}. kademe · en az iş adedi` : `${i + 1}. kademe · satış eşiği`} name="kademe_esik" type="text" inputMode={adet ? "numeric" : "decimal"} autoComplete="off"
                  value={k.esik} onChange={(e) => setKademeler((l) => l.map((x, j) => (j === i ? { ...x, esik: e.target.value } : x)))} placeholder={adet ? "0" : "0,00"} />
                <Girdi etiket={adet && birim === "tutar" ? "Tutar" : "Oran (%)"} name="kademe_deger" type="text" inputMode="decimal" autoComplete="off"
                  value={k.deger} onChange={(e) => setKademeler((l) => l.map((x, j) => (j === i ? { ...x, deger: e.target.value } : x)))} />
                {kademeler.length > 1 ? <Dugme tur="ikincil" onClick={() => setKademeler((l) => l.filter((_, j) => j !== i))} aria-label={`${i + 1}. kademeyi kaldır`}>Kaldır</Dugme> : null}
              </div>
            ))}
          </div>
          <Dugme tur="ikincil" onClick={() => setKademeler((l) => [...l, { esik: "", deger: "" }])}>Kademe ekle</Dugme>
          <div className="ucret-yontem" role="radiogroup" aria-label="Kademe uygulama yöntemi">
            <label><input type="radio" name="kademe_yontemi" value="asan_kisim" defaultChecked={deger.kademe_yontemi === "asan_kisim"} required /> Oran yalnızca eşiği <b>aşan kısma</b> uygulanır</label>
            <label><input type="radio" name="kademe_yontemi" value="toplam" defaultChecked={deger.kademe_yontemi === "toplam"} required /> Ulaşılan kademenin oranı <b>toplam matraha</b> uygulanır</label>
          </div>
        </fieldset>
      ) : null}

      {HEDEF.includes(tur) ? (
        <>
          <Girdi etiket="Hedef gerçekleşme eşiği (%)" name="hedef_esigi" type="text" inputMode="decimal" defaultValue={deger.hedef_esigi ?? "100"} aciklama="Hedefin bu yüzdesine ulaşan personele prim doğar." />
          <CokluSecim etiket="Bağlı hedefler" name="hedef_idleri" secenekler={hedefler} secili={deger.hedef_idleri} bos="Hedefler ekranında kayıtlı hedef yok" aciklama="Boş bırakılırsa kişinin o ayki hedefi kullanılır." />
        </>
      ) : null}

      </>)}
      {kilitli ? null : <>
      <CokluSecim etiket="Personel" name="kapsam_personel" secenekler={personel} secili={deger.kapsam_personel} aciklama="Kişi ya da departman seçilmezse kural ekibin tamamına uygulanır." />
      <CokluSecim etiket="Departman (ekip)" name="kapsam_departman" secenekler={departmanlar} secili={deger.kapsam_departman} bos="Departman tanımlı değil" />

      <TarihAlani etiket="Geçerlilik başlangıcı" name="gecerli_bas" required defaultValue={deger.gecerli_bas ?? `${bugun.slice(0, 7)}-01`} />
      </>}
      {/* "Süresiz" açık seçenek (12.12.2026, onaylı mockup): eskiden yalnızca boş bitiş tarihi süresiz demekti ve "Boş: süresiz" notu
          okunmadan geçiliyordu. İşaretliyken tarih alanı hiç gönderilmez; sunucu boş bitişi süresiz okuyor (kural değişmedi). */}
      <div className="ucret-suresiz">
        <label className="ucret-suresiz-etiket"><OnayKutusu checked={suresiz} onChange={(e) => setSuresiz(e.target.checked)} aria-label="Süresiz" /> Süresiz</label>
        {suresiz ? <input type="hidden" name="gecerli_bit" value="" /> : <TarihAlani etiket="Geçerlilik bitişi" name="gecerli_bit" defaultValue={deger.gecerli_bit ?? ""} />}
      </div>

      {kilitli ? null : <>
      <CokluSecim etiket="Birlikte uygulanabilen kurallar" name="birlikte_kurallar" secenekler={kurallar.filter((k) => k.deger !== deger.id)} secili={deger.birlikte_kurallar}
        bos="Başka kural yok" aciklama={`Aynı ${satis ? "satış" : "iş"} olayında seçilmeyen kurallarla çakışırsa önceliği yüksek (sayısı küçük) olan uygulanır.`} />
      <Girdi etiket="Öncelik" name="oncelik" type="text" inputMode="numeric" defaultValue={deger.oncelik ?? "100"} aciklama="1 en yüksek." />
      </>}
      <div className="wide"><MetinAlani etiket="Açıklama" name="aciklama" rows={2} maxLength={500} defaultValue={deger.aciklama ?? ""} /></div>
      <CekmeceFormEylemi>{deger.id ? "Kuralı kaydet" : "Kuralı oluştur"}</CekmeceFormEylemi>
    </form>
  );
}

/** Onaylı kural: hesap alanları değişmesin diye kayıttaki değerler gizli alanla aynen geri gider (sunucu yine kıyaslar). */
function KilitliHesap({ deger }: { deger: KuralFormuDegeri }) {
  const tek: [string, string | null | undefined][] = [
    ["tur", deger.tur], ["olay", deger.olay], ["hesap", deger.sabit_tutar ? "sabit" : "oran"], ["oran", deger.oran], ["sabit_tutar", deger.sabit_tutar],
    ["para_birimi", deger.para_birimi], ["matrah", deger.matrah], ["kademe_birimi", deger.kademe_birimi], ["kademe_yontemi", deger.kademe_yontemi],
    ["hedef_esigi", deger.hedef_esigi], ["gecerli_bas", deger.gecerli_bas], ["oncelik", deger.oncelik],
  ];
  const cok: [string, string[] | undefined][] = [["kapsam_personel", deger.kapsam_personel], ["kapsam_departman", deger.kapsam_departman], ["hedef_idleri", deger.hedef_idleri], ["birlikte_kurallar", deger.birlikte_kurallar]];
  return (
    <>
      {tek.filter(([, v]) => v).map(([k, v]) => <input key={k} type="hidden" name={k} value={v!} />)}
      {cok.flatMap(([k, l]) => (l ?? []).map((v) => <input key={k + v} type="hidden" name={k} value={v} />))}
      {(deger.kademeler ?? []).map((x, i) => <span key={i} hidden><input type="hidden" name="kademe_esik" value={x.esik} /><input type="hidden" name="kademe_deger" value={x.deger} /></span>)}
      <div className="wide os5-alan"><span className="os5-etiket">Hesap</span><span className="ucret-sabit-deger">{deger.tur ? TUR_ADI[deger.tur] : "—"}</span></div>
    </>
  );
}
