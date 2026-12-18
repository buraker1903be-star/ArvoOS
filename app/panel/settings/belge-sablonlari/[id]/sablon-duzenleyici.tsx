"use client";

import { useMemo, useState } from "react";
import { Dugme } from "@/app/panel/components/ui/dugme";
import {
  BLOK_TURLERI, SABLON_AD_SINIRI, BLOK_METIN_SINIRI, ZORUNLU_BLOKLAR, SABLON_YER_TUTUCULARI,
  blokAdi, blokEkle, blokGuncelle, blokSil, blokTanimi, blokTasi, bloklariDenetle,
  type BlokTuru, type Hizalama, type SablonBlogu, type SablonTuru,
} from "@/lib/belge-sablonu";
import { sablonOnizle, sablonYayinla, taslakKaydet } from "../../belge-sablonu-actions";
import "../../../components/ui/os5-bilesenler.css";
import "./tasarimci.css";

/*
  BLOK DÜZENLEYİCİ (13.12.2026). Sıralama yukarı/aşağı düğmeleriyle:
  sürükle-bırak klavyeyle ve telefonda kullanılamıyor, iki düğme her yerde
  çalışıyor. Değişiklik "Taslağı kaydet" ile yazılır; kaydedilmemiş
  değişiklik varken Önizle ve Yayımla kapalıdır — önizleme ve yayın
  veritabanındaki taslağa bakıyor, ekrandaki yarım düzenlemeye değil.

  Bileşen kayıttan sonra yeniden kurulur (sayfa key={taslakDegistiAt}
  veriyor): sunucunun kaydettiği hâl ekrandaki başlangıç olur.
*/
export function SablonDuzenleyici({ sablonId, tur, ad: ilkAd, bloklar: ilkBloklar, duzenler, onizlemeGuncel, yayindakiAyni, kaynakId }: {
  sablonId: string;
  tur: SablonTuru;
  ad: string;
  bloklar: SablonBlogu[];
  duzenler: boolean;
  onizlemeGuncel: boolean;
  /** Son yayımlanan sürüm taslakla aynı mı (aynıysa yayımlanacak bir şey yok). */
  yayindakiAyni: boolean;
  kaynakId: string | null;
}) {
  const [ad, setAd] = useState(ilkAd);
  const [bloklar, setBloklar] = useState(ilkBloklar);
  const [eklenecek, setEklenecek] = useState<BlokTuru | "">("");
  const degisti = ad !== ilkAd || JSON.stringify(bloklar) !== JSON.stringify(ilkBloklar);
  const sorun = useMemo(() => bloklariDenetle(tur, bloklar), [tur, bloklar]);
  const yayinSorunu = useMemo(() => bloklariDenetle(tur, bloklar, true), [tur, bloklar]);
  const zorunlu = new Set<string>(ZORUNLU_BLOKLAR[tur]);
  const eklenebilir = BLOK_TURLERI.filter((b) => !(b.tekil && bloklar.some((x) => x.tur === b.tur)));
  const yerTutucular = SABLON_YER_TUTUCULARI.filter((y) => y.turler.includes(tur));

  const yayinEngeli = degisti ? "Önce taslağı kaydedin." : yayinSorunu ? yayinSorunu : !onizlemeGuncel ? "Taslağın son hâlini önizleyin." : yayindakiAyni ? "Taslak yayımlanan sürümle aynı." : null;

  return <div className="bt-duzen">
    <form action={taslakKaydet} className="bt-form">
      <input type="hidden" name="sablon_id" value={sablonId} />
      <input type="hidden" name="bloklar" value={JSON.stringify(bloklar)} />
      <label className="bt-alan">
        <span>Şablon adı</span>
        <input className="os5-girdi" name="ad" value={ad} onChange={(e) => setAd(e.target.value)} required minLength={2} maxLength={SABLON_AD_SINIRI} disabled={!duzenler} />
      </label>

      <ol className="bt-bloklar" aria-label="Bloklar (yukarıdan aşağı A4 sırası)">
        {bloklar.map((blok, i) => {
          const tanim = blokTanimi(blok.tur)!;
          const z = zorunlu.has(blok.tur);
          // Düğme etiketinde sıra numarası: iki Metin bloğu ekran okuyucuda aynı adı almasın.
          return <li key={blok.id} className="bt-blok" data-tur={blok.tur}>
            <div className="bt-blok-bas">
              <span className="bt-blok-no">{i + 1}</span>
              <b>{tanim.ad}</b>
              {z ? <span className="bt-zorunlu">Zorunlu</span> : null}
              {duzenler ? <span className="bt-blok-eylem">
                <Dugme tur="ikincil" boyut="sik" disabled={i === 0} onClick={() => setBloklar(blokTasi(bloklar, blok.id, "yukari"))} aria-label={`${i + 1}. blok, ${tanim.ad}: yukarı taşı`}>↑</Dugme>
                <Dugme tur="ikincil" boyut="sik" disabled={i === bloklar.length - 1} onClick={() => setBloklar(blokTasi(bloklar, blok.id, "asagi"))} aria-label={`${i + 1}. blok, ${tanim.ad}: aşağı taşı`}>↓</Dugme>
                <Dugme tur="sessiz" boyut="sik" disabled={z} title={z ? "Zorunlu blok kaldırılamaz" : undefined} onClick={() => setBloklar(blokSil(bloklar, blok.id))} aria-label={`${i + 1}. blok, ${tanim.ad}: kaldır`}>Kaldır</Dugme>
              </span> : null}
            </div>
            <p className="bt-blok-aciklama">{tanim.aciklama}</p>
            {tanim.metinli ? <label className="bt-alan">
              <span className="bt-gizli">{tanim.ad} metni</span>
              {blok.tur === "baslik"
                ? <input className="os5-girdi" value={blok.metin ?? ""} maxLength={BLOK_METIN_SINIRI} disabled={!duzenler} onChange={(e) => setBloklar(blokGuncelle(bloklar, blok.id, { metin: e.target.value }))} />
                : <textarea className="os5-metin bt-metin" rows={4} value={blok.metin ?? ""} maxLength={BLOK_METIN_SINIRI} disabled={!duzenler} onChange={(e) => setBloklar(blokGuncelle(bloklar, blok.id, { metin: e.target.value }))} />}
            </label> : null}
            {tanim.hizalamali ? <label className="bt-alan bt-alan-satir">
              <span>Hizalama</span>
              <select className="os5-secim" value={blok.hizalama ?? "sol"} disabled={!duzenler} onChange={(e) => setBloklar(blokGuncelle(bloklar, blok.id, { hizalama: e.target.value as Hizalama }))}>
                <option value="sol">Sola</option><option value="orta">Ortaya</option><option value="sag">Sağa</option>
              </select>
            </label> : null}
          </li>;
        })}
      </ol>

      {duzenler && eklenebilir.length ? <div className="bt-ekle">
        <label className="bt-alan bt-alan-satir">
          <span>Blok ekle</span>
          <select className="os5-secim" value={eklenecek} onChange={(e) => setEklenecek(e.target.value as BlokTuru | "")}>
            <option value="">Blok türü seçin</option>
            {eklenebilir.map((b) => <option key={b.tur} value={b.tur}>{b.ad}</option>)}
          </select>
        </label>
        <Dugme tur="ikincil" disabled={!eklenecek} onClick={() => { if (eklenecek) { setBloklar(blokEkle(bloklar, eklenecek)); setEklenecek(""); } }}>+ Ekle</Dugme>
      </div> : null}

      {sorun ? <p className="bt-hata" role="alert">{sorun}</p> : null}
      {duzenler ? <div className="bt-kaydet">
        <span className="bt-durum" aria-live="polite">{degisti ? "Kaydedilmemiş değişiklik var" : "Taslak kayıtlı"}</span>
        <Dugme type="submit" disabled={!degisti || Boolean(sorun)}>Taslağı kaydet</Dugme>
      </div> : null}
    </form>

    {duzenler ? <div className="bt-akis" aria-label="Taslak, önizleme ve yayın">
      <ol className="bt-adimlar">
        <li data-tamam={!degisti}>1. Taslak {degisti ? "kaydedilmedi" : "kayıtlı"}</li>
        <li data-tamam={!degisti && onizlemeGuncel}>2. {onizlemeGuncel && !degisti ? "Önizlendi" : "Önizleme bekliyor"}</li>
        <li data-tamam={yayindakiAyni && !degisti}>3. {yayindakiAyni && !degisti ? "Yayında" : "Yayın bekliyor"}</li>
      </ol>
      <form action={sablonOnizle} className="bt-satir">
        <input type="hidden" name="sablon_id" value={sablonId} />
        {kaynakId ? <input type="hidden" name="kaynak" value={kaynakId} /> : null}
        <Dugme tur="ikincil" type="submit" disabled={degisti} title={degisti ? "Önce taslağı kaydedin" : undefined}>Önizle (A4)</Dugme>
      </form>
      <form action={sablonYayinla} className="bt-yayin">
        <input type="hidden" name="sablon_id" value={sablonId} />
        <label className="bt-alan">
          <span>Yayın notu <small>isteğe bağlı</small></span>
          <input className="os5-girdi" name="yayin_notu" maxLength={300} placeholder="Ör. Ödeme planı koşulların önüne alındı" disabled={Boolean(yayinEngeli)} />
        </label>
        <Dugme type="submit" disabled={Boolean(yayinEngeli)}>Yayımla</Dugme>
        {yayinEngeli ? <p className="bt-not">{yayinEngeli}</p> : <p className="bt-not">Yayın yalnızca YENİ belgeleri etkiler; gönderilmiş teklif ve imzalı sözleşme kendi sürümünde kalır.</p>}
      </form>
    </div> : null}

    <details className="bt-yardim">
      <summary>Yer tutucular ve yazım</summary>
      <p>Başlık ve metin bloklarında <code>{"{yer_tutucu}"}</code> kaynak belgeden dolar. Metinde boş satır paragraf ayırır, <code>- </code> liste, <code>## </code> ara başlık, <code>**kalın**</code> kalın yazar.</p>
      <dl>{yerTutucular.map((y) => <div key={y.ad}><dt><code>{`{${y.ad}}`}</code></dt><dd>{y.aciklama}</dd></div>)}</dl>
      <p>Zorunlu bloklar: {ZORUNLU_BLOKLAR[tur].map(blokAdi).join(", ")}. Koşullar bloğu Belge metinleri&apos;ndeki maddeleri, İmza bloğu imza ve onay kaydını çizer; şablon bunların içeriğini değiştirmez.</p>
    </details>
  </div>;
}
