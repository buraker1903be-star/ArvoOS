import Link from "next/link";
import { PanelDrawer } from "@/app/panel/components/panel-drawer";
import { Dugme } from "@/app/panel/components/ui";
import { ERTELEME_SECENEKLERI, gunEkle, kayitAdresi, takipDurumu, takipEtiketi, type KayitTuru } from "@/lib/crm-takip";
import { todayInIstanbul } from "@/lib/istanbul-date";
import { formatPersonName } from "@/lib/format-name";
import type { LastContact } from "../last-contact";
import { relativeTime } from "../last-contact";
import { HatirlaticiFormu } from "./hatirlatici-formu";
import { hatirlaticiErtele, hatirlaticiTamamla } from "./takip-actions";
import type { GenelBakisTakibi, Takip } from "./takip-sunucu";
// Ortak düğme/alan stili doğrudan: sınıf metni de burada yazılı (os5-dugme özeti), denetim bunu arıyor.
import "../../components/ui/os5-bilesenler.css";
import "./takip.css";

/*
  TAKİP BİLEŞENLERİ (02.12.2026, CRM 2. etap). Takvim CRM
  navigasyonundan çıktı; takip işi üç yerde:
    • detay: "Hatırlatıcı ekle" (talep, teklif, sözleşme) — çekmecede
      kaydın açık hatırlatıcıları ve yeni hatırlatıcı formu;
    • listeler: "Takip" sütunu — sonraki takip ve son temas;
    • Genel Bakış: "Bugün ve geciken takipler".
  "Şimdi" çağırandan geliyor (sayfa): bileşen gövdesinde saat okunmaz
  (react-hooks/purity) ve bir ekrandaki bütün etiketler aynı ana göre.
*/

/*
  Ertele (menü) ve Tamamla. Her seçenek KENDİ formu: tek formda
  `name="secenek"` taşıyan ve formAction'ı işlev olan düğmeler
  kullanılmıştı; React o düğmenin name/value'sunu kendi eylem
  kodlamasıyla eziyor ("Cannot specify a name prop…") ve sunucu
  "Erteleme süresi seçilmedi" diyordu — önizlemede ölçüldü.
*/
export function TakipEylemleri({ id }: { id: string }) {
  return (
    <div className="takip-eylem">
      <details className="takip-ertele">
        <summary className="os5-dugme os5-dugme--ikincil os5-dugme--sik">Ertele</summary>
        <div className="os-menu-list" role="menu">
          {ERTELEME_SECENEKLERI.map((s) => (
            <form key={s.anahtar} action={hatirlaticiErtele}>
              <input type="hidden" name="hatirlatici_id" value={id} />
              <input type="hidden" name="secenek" value={s.anahtar} />
              <button className="os-menu-item" role="menuitem" type="submit">{s.etiket}</button>
            </form>
          ))}
        </div>
      </details>
      <form action={hatirlaticiTamamla}>
        <input type="hidden" name="hatirlatici_id" value={id} />
        <Dugme tur="ikincil" boyut="sik" type="submit">Tamamla</Dugme>
      </form>
    </div>
  );
}

function Zaman({ an, simdi }: { an: string; simdi: Date }) {
  const tarih = new Date(an);
  return <span className="takip-zaman" data-durum={takipDurumu(tarih, simdi)}>{takipEtiketi(tarih, simdi)}</span>;
}

export function HatirlaticiEylemi({ tur, kayitId, baslik, takipler, simdi }: { tur: KayitTuru; kayitId: string; baslik: string; takipler: Takip[]; simdi: Date }) {
  const etiket = takipler.length ? `Hatırlatıcı ekle · ${takipler.length}` : "Hatırlatıcı ekle";
  return (
    <PanelDrawer triggerLabel={etiket} triggerClassName="panel-secondary hatirlatici-tetik" yerlesim="sag" kicker="HATIRLATICI" title="Hatırlatıcı ekle" description={`${baslik} için bir takip zamanı belirleyin. Bugün ve gecikenler Genel Bakış'ta görünür.`}>
      <div className="takip-cekmece">
        {takipler.length ? (
          <section aria-label="Açık hatırlatıcılar">
            <h3 className="takip-cekmece-baslik">Açık hatırlatıcılar</h3>
            <ul className="takip-liste">
              {takipler.map((t) => (
                <li key={t.id} className="takip-satir">
                  <span className="takip-satir-metin">
                    <b>{t.title}</b>
                    <Zaman an={t.starts_at} simdi={simdi} />
                    {t.note ? <small>{t.note}</small> : null}
                  </span>
                  <TakipEylemleri id={t.id} />
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        <HatirlaticiFormu tur={tur} kayitId={kayitId} varsayilanBaslik={`Takip: ${baslik}`.slice(0, 160)} varsayilanTarih={gunEkle(todayInIstanbul(simdi), 1)} />
      </div>
    </PanelDrawer>
  );
}

/** Listelerin "Takip" sütunu: üstte sonraki takip, altta son temas. */
export function TakipHucresi({ takip, temas, simdi }: { takip?: Takip | null; temas?: LastContact | null; simdi: Date }) {
  return (
    <td data-label="Takip" className="crm-col-contact crm-col-takip">
      {takip ? <span className="crm-takip" title={takip.title}><Zaman an={takip.starts_at} simdi={simdi} /></span> : temas ? <span className="crm-takip-bos">—</span> : null}
      {temas ? (
        <span className="crm-last-contact" title={temas.preview}>
          <span className="crm-last-contact-who">{temas.authorInitials}</span>
          <span className="crm-last-contact-when">{relativeTime(temas.at)}</span>
        </span>
      ) : takip ? null : (
        <span className="crm-last-contact-none">Takip yok</span>
      )}
    </td>
  );
}

/** Telefondaki liste satırının işareti (MobilSatir). */
export function takipIsareti(takip: Takip | null | undefined, simdi: Date) {
  if (!takip) return null;
  const an = new Date(takip.starts_at);
  const durum = takipDurumu(an, simdi);
  return { metin: `Takip ${takipEtiketi(an, simdi)}`, ton: durum === "gecikti" ? ("tehlike" as const) : durum === "bugun" ? ("uyari" as const) : ("bilgi" as const) };
}

const TUR_ADI: Record<KayitTuru, string> = { talep: "Talep", teklif: "Teklif", sozlesme: "Sözleşme" };

/*
  GENEL BAKIŞ'IN ÜSTÜ: BUGÜN VE GECİKEN TAKİPLER. Sayfa kaymıyor
  (dash-sabit): bölüm kendi içinde kayıyor ve boşken tek satıra iniyor —
  boş bir kart, altındaki listelerden yer çalmasın.
*/
export function BugunTakipBolumu({ takipler, toplam, gecikmis, simdi, hata = false }: { takipler: GenelBakisTakibi[]; toplam: number; gecikmis: number; simdi: Date; hata?: boolean }) {
  const ozet = hata ? "Takipler okunamadı; sayfayı yenileyin." : toplam ? `${toplam} takip${gecikmis ? ` · ${gecikmis} gecikmiş` : ""}` : "Bugün için açık takip yok.";
  return (
    <section className="panel-card takip-bolumu" aria-labelledby="takip-bolumu-baslik" data-bos={!takipler.length || undefined}>
      <header className="takip-bolumu-bas">
        <h2 id="takip-bolumu-baslik">Bugün ve geciken takipler</h2>
        <small data-tone={hata ? "danger" : gecikmis ? "danger" : undefined}>{ozet}</small>
      </header>
      {takipler.length ? (
        <ul className="takip-liste takip-bolumu-liste">
          {takipler.map((t) => (
            <li key={t.id} className="takip-satir">
              <span className="takip-satir-metin">
                {t.kayit_turu && t.kayit_id ? (
                  <Link className="takip-satir-baglanti" href={kayitAdresi(t.kayit_turu, t.kayit_id)}><b>{formatPersonName(t.musteri) || t.title}</b></Link>
                ) : <b>{formatPersonName(t.musteri) || t.title}</b>}
                <small>{[t.kayit_turu ? TUR_ADI[t.kayit_turu] : "Randevu", t.title].join(" · ")}</small>
              </span>
              <Zaman an={t.starts_at} simdi={simdi} />
              <TakipEylemleri id={t.id} />
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
