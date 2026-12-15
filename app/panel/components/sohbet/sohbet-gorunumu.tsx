import type { ReactNode, Ref } from "react";
import "./sohbet.css";

/*
  MÜŞTERİ YAZIŞMASININ GÖRÜNÜŞÜ (15.12.2026, ortak).

  İş detayındaki "Müşteri mesajları" çekmecesi (operations/[id]/musteri-sohbet.tsx)
  ile Müşteri Takip Portalı'nın Mesajlar çekmecesi (takip/takip-sohbet.tsx)
  AYNI konuşmayı iki taraftan gösteriyor. Eskiden iki ayrı çizim vardı:
  portalın balonları, tarih etiketi ve yazma kutusu kendi --trk-* paletiyle,
  panelinkiler --line/--surface ile yazılmıştı; aynı mesaj iki ekranda iki
  ayrı biçimde görünüyordu. Görünüş artık burada; erişim yolu (panel
  oturumu + replyCustomerFileMessage / takip kodu + sendCustomerFileMessage)
  çağıranda kalıyor.

  Bu bileşen yalnızca çizer: kaydırma, okundu işareti, gönderme ve yenileme
  çağıranın işi. `kendi` mesajın SAĞDA, vurgulu balonla çizileceğini söyler:
  panelde ekibin mesajları, portalda müşterinin kendi mesajları.
*/

export type SohbetSatiri = {
  id: string;
  kendi: boolean;
  ad: string;
  govde: string;
  /** ISO an. */
  zaman: string;
  silindi?: boolean;
  duzenlendi?: boolean;
  /** İyimser balon: sunucu yanıtı gelene kadar saat yerine "Gönderiliyor…". */
  bekliyor?: boolean;
};

const TZ = "Europe/Istanbul";
const saat = new Intl.DateTimeFormat("tr-TR", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
const gunUzun = new Intl.DateTimeFormat("tr-TR", { timeZone: TZ, day: "numeric", month: "long", year: "numeric" });
const gunAnahtari = new Intl.DateTimeFormat("en-CA", { timeZone: TZ });

/** "Bugün" / "Dün" / "12 Ekim 2026" — uzun yazışmada tarih ayracı. */
function gunEtiketi(tarih: Date, bugun: string, dun: string) {
  const anahtar = gunAnahtari.format(tarih);
  if (anahtar === bugun) return "Bugün";
  if (anahtar === dun) return "Dün";
  return gunUzun.format(tarih);
}

/** "2026-10-01" → "2026-09-30". Saf: Date.now() okumuyor. */
function oncekiGun(gun: string) {
  const d = new Date(`${gun}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

const basHarfler = (ad: string) =>
  ad.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toLocaleUpperCase("tr-TR")).join("") || "?";

export function SohbetGorunumu({
  mesajlar, bugun, ilkOkunmamis = null, etiket, bos, listeRef, yeniRef, canli = false, govdeYerine, satirSonu, children,
}: {
  mesajlar: SohbetSatiri[];
  /*
    İstanbul günü (YYYY-MM-DD). Panelde SUNUCUDAN geliyor: Date.now() render
    içinde okunamaz ve okunsaydı sunucuyla tarayıcının "bugün"ü gece
    yarısına yakın ayrışırdı (hidrasyon kayardı). Portal sonucu istemcide
    çiziyor, orada tarayıcıdan okunabilir.
  */
  bugun: string;
  /** "Yeni mesajlar" çizgisinin konacağı ilk okunmamış mesaj. */
  ilkOkunmamis?: string | null;
  /** Listenin ekran okuyucu adı. */
  etiket: string;
  bos: { baslik: string; metin: string };
  listeRef?: Ref<HTMLDivElement>;
  yeniRef?: Ref<HTMLDivElement>;
  /** Yenilenen yazışmada gelen mesaj okunsun (portal 20 sn'de bir yeniliyor). */
  canli?: boolean;
  /** Balonun yerine çizilecek şey (panel: düzenleme kutusu). null dönerse balon çizilir. */
  govdeYerine?: (m: SohbetSatiri) => ReactNode;
  /** Satırın yanındaki öğe (panel: kendi mesajının ⋯ menüsü). */
  satirSonu?: (m: SohbetSatiri) => ReactNode;
  /** Yazma alanı (altta sabit). */
  children?: ReactNode;
}) {
  const dun = oncekiGun(bugun);
  let oncekiGunAnahtari = "";
  let oncekiGonderen = "";
  return (
    <div className="opd-sohbet">
      <div className="opd-sohbet-liste" ref={listeRef} role="log" aria-live={canli ? "polite" : undefined} aria-label={etiket} tabIndex={0}>
        {mesajlar.length ? mesajlar.map((m) => {
          const tarih = new Date(m.zaman);
          const gun = gunAnahtari.format(tarih);
          const gunDegisti = gun !== oncekiGunAnahtari;
          const gonderen = m.kendi ? `kendi:${m.ad}` : m.ad;
          /* Gün değişince blok da kırılır: ayracın altında ad yeniden yazılsın. */
          const blokBasi = gunDegisti || gonderen !== oncekiGonderen;
          oncekiGunAnahtari = gun;
          oncekiGonderen = gonderen;
          const yerine = govdeYerine?.(m) ?? null;
          return (
            <div key={m.id}>
              {gunDegisti ? <div className="opd-sohbet-gun"><span>{gunEtiketi(tarih, bugun, dun)}</span></div> : null}
              {m.id === ilkOkunmamis ? <div className="opd-sohbet-yeni" ref={yeniRef}><span>Yeni mesajlar</span></div> : null}
              <div className={`opd-sohbet-satir${m.kendi ? " is-kendi" : ""}${blokBasi ? " is-bas" : ""}${m.silindi ? " is-silindi" : ""}${m.bekliyor ? " is-bekliyor" : ""}`} data-mesaj={m.id}>
                <i className="opd-sohbet-avatar" aria-hidden="true">{blokBasi ? basHarfler(m.ad) : ""}</i>
                <div className="opd-sohbet-govde">
                  {blokBasi ? <b>{m.ad}</b> : null}
                  {yerine ?? (m.silindi ? (
                    <p><em>Bu mesaj silindi</em><time dateTime={m.zaman}>{saat.format(tarih)}</time></p>
                  ) : (
                    <p>
                      {blokBasi ? null : <span className="opd-sohbet-gizli">{m.ad}: </span>}
                      {m.govde}
                      <time dateTime={m.zaman}>{m.bekliyor ? "Gönderiliyor…" : <>{m.duzenlendi ? <span className="opd-sohbet-duzenlendi">Düzenlendi · </span> : null}{saat.format(tarih)}</>}</time>
                    </p>
                  ))}
                </div>
                {satirSonu?.(m) ?? null}
              </div>
            </div>
          );
        }) : (
          <p className="opd-sohbet-bos">
            <b>{bos.baslik}</b>
            <span>{bos.metin}</span>
          </p>
        )}
      </div>
      {children}
    </div>
  );
}
