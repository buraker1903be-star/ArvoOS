import Form from "next/form";
import { SekmeBaglantilari } from "../components/ui/sekme-baglantilari";
import { AramaKutusu, DugmeBaglanti, Secici, type SeciciSecenek } from "../components/ui";
import "../components/ui/os5-bilesenler.css";
import "./crm-liste.css";

/*
  LİSTE SÜZGEÇ SATIRI (müşteri paneli, 02.12.2026): Talepler, Teklifler ve
  Sözleşmeler AYNI bileşeni kullanıyor. Solda sekmeler (Aktif / Kapanan /
  Tümü), sağda aynı hizada temsilci seçicisi ve arama.

  Eskiden üç sayfa satırı kendi içinde yazıyordu ve ayrışmıştı: Talepler'de
  işletim sisteminin seçimi (OtomatikSecim) ve düz bir arama kutusu,
  Teklifler ile Sözleşmeler'de os5 Secim + Girdi vardı — kontrol
  yükseklikleri, boşluklar ve koyu temadaki zemin sayfadan sayfaya
  değişiyordu. Referans Teklifler ile Sözleşmeler'in yerleşimi.

  Davranış aynı: sekmeler adres taşıyan bağlantılar (arama ve temsilci
  korunuyor), temsilci seçilince form kendiliğinden gönderiliyor, arama
  Enter ile. Durum ve sıralama gizli alanlarla korunuyor. Adres
  parametrelerinin adları sayfadan geliyor (Talepler "arama"/"durum",
  ötekiler "search"/"status"): kayıtlı yer imleri bozulmasın.

  Form next/form (16.12.2026, performans turu 2): arama Enter'ı ve
  seçicilerin otomatik gönderimi (requestSubmit) istemci tarafında
  gezinir. Eskiden düz <form> GET'i bütün sayfayı yeniden indiriyordu
  (kabuk, üst çubuk, sayaçlar, varlık kaydı): Talepler'de arama 17 istek
  / 33 sorgu, Personel'de durum seçimi 33 istek. Adres ve parametre
  adları aynı; JavaScript yokken form yine düz GET olarak çalışır.

  Kurucu konsolu bunu KULLANMIYOR: orada önceki satır olduğu gibi kalıyor
  (os5 sınıfları yalnızca müşteri panelinde tanımlı).
*/
export type ListeSekmesi = { etiket: string; sayi: number; href: string; aktif: boolean };

export function ListeSuzgeci({
  eylem,
  sekmeler,
  durumEtiketi,
  gizli,
  temsilci,
  ekSecimler = [],
  arama,
  temizle,
}: {
  /** Formun gönderildiği liste adresi. */
  eylem: string;
  sekmeler: ListeSekmesi[];
  /** Aşama şeridinden seçilmiş bir süzgeç varsa adı (sekmelerin yanında). */
  durumEtiketi?: string | null;
  /** Form gönderilirken korunan süzgeçler (durum, sıralama). */
  gizli: [string, string][];
  /** Kişi süzgeci; ad/etiket verilmezse CRM'deki temsilci süzgeci (İşler: name="sorumlu", "Sorumlu"). */
  temsilci?: { deger: string; secenekler: SeciciSecenek[]; ad?: string; etiket?: string };
  /*
    Ek seçiciler (09.12.2026, Finans: Tahsilatlar'da Müşteri + Vade/Dönem,
    Faturalar'da yön sekmesinin yanında ikinci süzgeç yok). Temsilci
    seçicisiyle aynı bileşen ve boy, aynı satırda; seçilince form gönderilir.
  */
  ekSecimler?: { ad: string; etiket: string; deger: string; secenekler: SeciciSecenek[] }[];
  /* İsteğe bağlı (10.12.2026, İK Hedefler ve Prim Hesaplama): aranacak metni olmayan listelerde arama kutusu çizilmez. */
  arama?: { ad: string; deger: string; ipucu: string; etiket: string };
  /** Süzgeç seçiliyken "Filtreleri temizle" bağlantısı (İK Personel mockup'ı); verilmezse çizilmez. */
  temizle?: string | null;
}) {
  return (
    <div className="ekip-suzgec talep-suzgec liste-suzgec">
      {/* Sekmeler panelin ortak sekme bileşeninden (10.12.2026, SekmeBaglantilari); eskiden bu satırın kendi alt çizgili bağlantılarıydı. Adresler ve davranış aynı. */}
      {sekmeler.length ? <SekmeBaglantilari etiket="Liste görünümü" className="liste-suzgec-sekmeler" sekmeler={sekmeler.map((s) => ({ kimlik: s.etiket, etiket: s.etiket, href: s.href, secili: s.aktif, sayi: s.sayi }))} /> : null}
      {durumEtiketi ? <span className="talep-suzgec-etiket">{durumEtiketi}</span> : null}
      <Form action={eylem} className="talep-ara liste-suzgec-arac" role="search">
        {gizli.map(([ad, deger]) => <input key={ad} type="hidden" name={ad} value={deger} />)}
        {ekSecimler.map((x) => <Secici key={x.ad} name={x.ad} deger={x.deger} secenekler={x.secenekler} etiket={x.etiket} otomatikGonder className="liste-suzgec-temsilci" />)}
        {temsilci ? <Secici name={temsilci.ad ?? "temsilci"} deger={temsilci.deger} secenekler={temsilci.secenekler} etiket={temsilci.etiket ?? "Satış temsilcisi"} otomatikGonder className="liste-suzgec-temsilci" /> : null}
        {/* Arama panelin ortak kutusu (17.12.2026, AramaKutusu): simge ve temizle içinde; temizle dolu açılmış listeyi aramasız hâline gönderir. */}
        {arama ? <AramaKutusu key={arama.deger} etiket={arama.etiket} name={arama.ad} defaultValue={arama.deger} placeholder={arama.ipucu} /> : null}
        {temizle ? <DugmeBaglanti tur="ikincil" href={temizle} className="liste-suzgec-temizle">Filtreleri temizle</DugmeBaglanti> : null}
      </Form>
    </div>
  );
}

/** Temsilci seçenekleri: üç listede aynı sıra (Tümü, Atanmamış, adlar). */
export function temsilciSecenekleri(temsilciler: { id: string; ad: string }[]): SeciciSecenek[] {
  return [{ deger: "", etiket: "Tüm temsilciler" }, { deger: "atanmamis", etiket: "Atanmamış" }, ...temsilciler.map((t) => ({ deger: t.id, etiket: t.ad }))];
}
