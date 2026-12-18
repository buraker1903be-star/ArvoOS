// Liste bağlantıları tembel önyüklemeli: sayfa açılınca 60+ istek gitmesin (tembel-baglanti.tsx).
import type { ReactNode } from "react";
import { TembelBaglanti as Link } from "@/app/panel/components/tembel-baglanti";
import "../components/mobil-satir.css";
/* Son temas hücresinin sınıfları (.crm-last-contact*) crm.css'te:
   bileşen posta ekranında da kullanılıyor ve o rotada stil
   yüklenmiyordu (npm run check:css yakaladı). */
import "./crm.css";
import { formatPhone } from "@/lib/format-phone";
import { talepKonusu } from "@/lib/talep-konusu";
import { formatPersonName } from "@/lib/format-name";
import { initials } from "@/lib/table-format";
import { relativeTime, type LastContact } from "./last-contact";

// Talepler, Teklifler ve Sözleşmeler tabloları aynı hücreleri kullanır;
// böylece üç tabloda sütunlar aynı sırada ve aynı biçimde görünür:
// No · Müşteri · Hizmet türü · Temsilci · [Tutar] · Durum · Tarih · Son temas.
// Kayıt, ilk hücredeki bağlantıyla açılır; o bağlantı hücresini doldurur.
// Eskiden satırın tamamını kaplayan görünmez bir ::after vardı ama Safari
// <tr>'yi kapsayıcı blok yapmadığı için kaplama kartın tamamına yayılıyor,
// boş bir yere tıklamak alakasız bir kayıt açıyor ve liste hiç kaymıyordu
// (08.10.2026). Gerekçe kayit-detay.css'teki notta.

export function CustomerCell({
  name,
  phone,
  email,
  href,
  baglanti = "musteri",
}: {
  name?: string | null;
  phone?: string | null;
  email?: string | null;
  /** Verilirse müşteri adı bu sayfaya bağlanır (müşteri sayfası ya da kaydın detayı). */
  href?: string | null;
  /*
    "kayit" (02.12.2026, CRM listeleri): müşterinin adına tıklamak satırın
    kaydını açar — satıra tıklamakla aynı yer. Müşteri sayfasına detaydaki
    müşteri bağlantısından gidiliyor; eskiden ad müşteri sayfasına, satırın
    geri kalanı kayda gidiyordu ve aynı satırda iki farklı hedef vardı.
  */
  baglanti?: "musteri" | "kayit";
}) {
  const display = formatPersonName(name) || "—";
  return (
    <td data-label="Müşteri">
      {href ? (
        /*
          17.12.2026: "kayit" bağlantısı kaydın TAM SAYFASINA gider (data-tam-sayfa),
          satırın ilk hücresindeki bağlantıyla ve satır tıklamasıyla aynı yere.
          Eskiden işaret yoktu; panelin kayıt yakalayıcısı (components/kayit-gezinme.tsx)
          tıklamayı `?kayit_ac=` ile sağ çekmeceye çeviriyordu: müşterinin adı çekmece,
          satırın geri kalanı detay sayfası açıyordu. Gerçek bağlantı olduğu için klavye
          (Tab + Enter) ve "yeni sekmede aç" de aynı sayfaya gider.
        */
        <Link className="crm-table-title crm-musteri-link" href={href} data-tam-sayfa={baglanti === "kayit" ? "" : undefined} title={baglanti === "kayit" ? `${display}: kaydı aç` : `${display}: müşteri sayfası`}>{display}</Link>
      ) : (
        <span className="crm-table-title" title={display}>{display}</span>
      )}
      {/* title: dar sütunda üç noktayla kısalan numara/e-posta fareyle de okunur (klavye için satır odaklanınca açılıyor, talep-kontrolleri.css). */}
      <span className="crm-table-sub" title={formatPhone(phone) || email || undefined}>{formatPhone(phone) || email || "İletişim yok"}</span>
    </td>
  );
}

/**
 * Talepler listesinin konu sütunu: konu öne çıkıyor, hizmet türü altında
 * (kural ve tekrar ayıklaması lib/talep-konusu.ts). Uzun konu iki satırda
 * kırpılıyor, tamamı title'da.
 */
export function TalepKonusuCell({ title, service }: { title?: string | null; service?: string | null }) {
  const { konu, alt, bos } = talepKonusu(title, service);
  return (
    <td data-label="Talep konusu" className="crm-col-konu">
      <span className={bos ? "crm-table-sub" : "crm-table-title crm-konu-baslik"} title={konu}>{konu}</span>
      {alt ? <span className="crm-table-sub" title={alt}>{alt}</span> : null}
    </td>
  );
}

/**
 * Yalnızca hizmet türü. Eskiden "Konu" sütunu başlığı ve altında hizmet
 * türünü yazıyordu; başlık çoğu kayıtta hizmet türünün tekrarıydı ve
 * satırı iki katına çıkarıyordu. Başlık kayıt detayında duruyor.
 */
export function ServiceCell({ service }: { service?: string | null }) {
  const ad = service?.trim();
  return (
    <td data-label="Hizmet türü">
      <span className={ad ? "crm-table-title" : "crm-table-sub"} title={ad || undefined}>{ad || "Belirtilmedi"}</span>
    </td>
  );
}

/** name: null ise atanmamış. label: kart görünümündeki etiket (operasyonda "Sorumlu") */
export function RepresentativeCell({ name, label = "Temsilci" }: { name: string | null; label?: string }) {
  if (!name) {
    return (
      <td data-label={label} className="crm-col-rep">
        <span className="crm-rep is-empty" title="Temsilci atanmamış">
          <i aria-hidden="true">—</i>
          <span>Atanmamış</span>
        </span>
      </td>
    );
  }
  const display = formatPersonName(name);
  return (
    <td data-label={label} className="crm-col-rep">
      <span className="crm-rep" title={display}>
        <i aria-hidden="true">{initials(display)}</i>
        <span>{display}</span>
      </span>
    </td>
  );
}

export function DateCell({ label, value }: { label: string; value?: string | null }) {
  return (
    // data-bos: telefonda boş tarih ("—") satırda yer kaplamasın (mobil-uygulama.css).
    <td data-label={label} className="crm-col-date" data-bos={value ? undefined : ""}>
      {value ? new Date(`${value.slice(0, 10)}T00:00:00`).toLocaleDateString("tr-TR") : "—"}
    </td>
  );
}

export function LastContactCell({ contact }: { contact?: LastContact | null }) {
  return (
    <td data-label="Son temas" className="crm-col-contact">
      {contact ? (
        <span className="crm-last-contact" title={contact.preview}>
          <span className="crm-last-contact-who">{contact.authorInitials}</span>
          <span className="crm-last-contact-when">{relativeTime(contact.at)}</span>
        </span>
      ) : (
        <span className="crm-last-contact-none">Not yok</span>
      )}
    </td>
  );
}

/*
  TELEFONDA LİSTE SATIRI (13.10.2026). Masaüstündeki sütunlar telefonda
  "etiket değer" parçaları hâlinde yan yana diziliyordu: dört beş parça
  iki üç satıra kırılıyor, hangi sözcüğün etiket hangisinin değer olduğu
  seçilmiyordu ("Sorumlu Berkcan Ağca İlerleme %5 Termin…"). Kurum
  sahibinin tarifi: sade, kompakt, kaliteden ödün vermeden.

  Bu hücre satırın telefondaki TEK görünümü: üç düzenli satır —
  başlık + durum / kim (müşteri · sorumlu) / kısa işaretler (termin,
  ilerleme, uyarılar; renk anlam taşıyor, etiket yok). Masaüstünde gizli
  (mobil-satir.css); telefonda satırın öteki hücreleri gizli — yalnızca
  DÜĞMESİ olan eylem hücresi (Tahsilat, Önizle, Sil…) altta kalır, çünkü
  çekmeceyi açan düğme orada ve ikinci kez çizilemez. Başlık gerçek
  bağlantı (href varsa): satırın geri kalanına dokunmak SatirTiklama ile
  aynı yere gider.
*/
export type MobilIsaret = { metin: string; ton?: "sessiz" | "guclu" | "uyari" | "tehlike" | "basari" | "bilgi" };

export function MobilSatir({ href, baslik, durum, alt = [], isaretler = [], ok = false, uyarilar, yerinde = false, tamSayfa = false }: {
  href?: string | null;
  /** Kaydın tam sayfasına gider, panel içi çekmeceye girmez (Talepler, Teklifler, Sözleşmeler, İşler; ../crm/liste-donusu.ts). */
  tamSayfa?: boolean;
  /*
    Bağlantı aynı sayfanın çekmecesini açıyorsa (Finans, ?musteri=…)
    sayfa üste kaymasın: kişi kapattığında kaldığı satırı arıyordu.
    Masaüstündeki satır tıklaması bunu zaten yapıyor (satir-tiklama.tsx).
  */
  yerinde?: boolean;
  /*
    CANLI UYARILAR (08.12.2026, İşler: okunmamış mesaj/yorum). `isaretler`
    sunucuda sabit yazılıyor; okundu bilgisi tarayıcıda değişen bir
    uyarı ise istemci bileşeni olarak buraya verilir ve işaret sırasının
    BAŞINA girer (yeni bir satır açmaz).
  */
  uyarilar?: ReactNode;
  baslik: string;
  durum?: { etiket: string; ton: string } | null;
  alt?: (string | null | undefined | false)[];
  isaretler?: (MobilIsaret | null | undefined | false)[];
  /**
   * Satırın sağında yön oku (›): dokununca kaydın açılacağını söyler.
   *
   * SEÇMELİ, çünkü her liste satırı bir yere GÖTÜRMÜYOR. Masaüstünde
   * ok zaten ayrı bir hücrede (`crm-table-actions`) ama telefonda o
   * hücre gizleniyor — satırın tamamı dokunulabilir olduğu için orada
   * bir şey eksik görünmüyordu, yine de kaydın açılabildiğini söyleyen
   * tek işaret yoktu. Onaylı panoda telefon satırının sağında ok var.
   */
  ok?: boolean;
}) {
  const altMetin = alt.filter(Boolean).join(" · ");
  const isaretListesi = isaretler.filter((i): i is MobilIsaret => Boolean(i && i.metin));
  return (
    <td className="mobil-satir">
      <div className="ms-ust">
        {/*
          Başlık metni İÇ bir kapsayıcıda: üç nokta kırpması onda, bağlantı
          serbest kalıyor. Bağlantının kendisinde overflow:hidden olduğu
          sürece satıra yayılan dokunma katmanı (mobil-satir.css) başlığın
          kutusuna kırpılıyordu.
        */}
        {href
          ? <Link className="ms-baslik" href={href} scroll={yerinde ? false : undefined} data-tam-sayfa={tamSayfa ? "" : undefined}><span className="ms-baslik-metin">{baslik}</span></Link>
          : <span className="ms-baslik"><span className="ms-baslik-metin">{baslik}</span></span>}
        {durum ? <span className="status-pill" data-tone={durum.ton}>{durum.etiket}</span> : null}
      </div>
      {altMetin ? <div className="ms-alt">{altMetin}</div> : null}
      {isaretListesi.length || uyarilar ? (
        <div className="ms-isaretler">
          {uyarilar}
          {isaretListesi.map((i, sira) => <span key={sira} data-ton={i.ton}>{i.metin}</span>)}
        </div>
      ) : null}
      {/* Ok SÜSLEME: satırın dokunma katmanı zaten bağlantının kendisi,
          ekran okuyucuya ikinci bir "›" okutmanın anlamı yok. */}
      {ok ? <span className="ms-ok" aria-hidden="true">›</span> : null}
    </td>
  );
}

/** "2026-10-28" → "28 Eki". Yalnızca gün: saat dilimi kaydırmasın diye öğlen UTC. */
export function kisaTarih(deger?: string | null) {
  if (!deger) return null;
  return new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${deger.slice(0, 10)}T12:00:00Z`));
}
