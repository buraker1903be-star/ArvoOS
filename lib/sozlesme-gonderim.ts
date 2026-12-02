/*
  SÖZLEŞMEYİ MÜŞTERİYE GÖNDERMEDEN ÖNCEKİ KONTROLLER (02.12.2026).

  Akış üç ayrı adım: "Sözleşme oluştur" bir TASLAK açar (bağlantısız,
  bildirimsiz), "Sözleşme linki oluştur" imza bağlantısını üretir (durum
  değişmez), "Müşteriye gönder" sırayla iki kontrol ve son onay sorar;
  sözleşme ancak son onaydan ve başarılı gönderimden sonra "İmza
  bekliyor"a geçer.

  Eskiden "İmzaya gönder" tek tıkla hem bağlantıyı üretiyor hem durumu
  "Gönderildi"ye alıyordu; talepten "Direkt sözleşme" ise taslağı imza
  bağlantısıyla birlikte açıyordu (taslak bağlantıdan imzalanabiliyordu).
  Eksik müşteri bilgisiyle ya da tarihsiz taksitle giden sözleşme ancak
  müşteri sorunca fark ediliyordu.

  Zorunlu alanların kararı TEK YERDE: ekran (Evet düğmesi kapalı, eksik
  alan yazılı) ve sunucu (gönderim işlemi aynı listeyi yeniden kurar)
  buradan okur. Kurallar:
    • Müşteri: ad (en az 2 harf) ve en az bir iletişim yolu. Yazılmışsa
      e-posta geçerli biçimde, telefon en az 10 haneli olmalı.
    • Ödeme planı: en az bir taksit; her taksitin vadesi ya da koşulu
      ("işe başlarken", "teslimde") ve tutarı olmalı. Toplam burada
      SORULMUYOR: ödeme planı kaydı taksitleri sözleşme tutarına kendisi
      ölçekliyor (updateContractPaymentPlan · rescaleSchedule), talepten
      açılan taslakta ise plan KDV dahil tutara ölçekli — "toplam = tutar"
      kuralı KDV hariç sözleşmede doğru planı eksik gösterirdi.
    • İş planı: teslim tarihi. Ara teslimler isteğe bağlı; girilen her
      ara teslimin adı ve tarihi olmalı.
*/

export type GonderimMusterisi = { ad: string | null; telefon: string | null; eposta: string | null };
export type GonderimTaksiti = { tutar: number; vade: string | null; kosul: string | null };
export type GonderimAsamasi = { baslik: string | null; tarih: string | null };

const EPOSTA = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const rakamlar = (deger: string | null | undefined) => String(deger ?? "").replace(/\D/g, "");
const dolu = (deger: string | null | undefined) => Boolean(String(deger ?? "").trim());

export function musteriEksikleri(m: GonderimMusterisi): string[] {
  const eksik: string[] = [];
  if (String(m.ad ?? "").trim().length < 2) eksik.push("Müşteri / kurum adı");
  const eposta = String(m.eposta ?? "").trim();
  const telefon = rakamlar(m.telefon);
  if (!eposta && !telefon) eksik.push("Telefon ya da e-posta (en az biri)");
  if (eposta && !EPOSTA.test(eposta)) eksik.push("Geçerli bir e-posta adresi");
  if (dolu(m.telefon) && telefon.length < 10) eksik.push("Geçerli bir telefon numarası (10 hane)");
  return eksik;
}

export function odemeEksikleri(taksitler: GonderimTaksiti[]): string[] {
  if (!taksitler.length) return ["En az bir taksit"];
  const eksik: string[] = [];
  const tarihsiz = taksitler.filter((t) => !dolu(t.vade) && !dolu(t.kosul)).length;
  if (tarihsiz) eksik.push(tarihsiz === 1 ? "Bir taksitin vadesi ya da koşulu" : `${tarihsiz} taksitin vadesi ya da koşulu`);
  if (taksitler.some((t) => !Number.isFinite(t.tutar) || t.tutar <= 0)) eksik.push("Her taksitin tutarı");
  return eksik;
}

export function planEksikleri(teslimTarihi: string | null, asamalar: GonderimAsamasi[]): string[] {
  const eksik: string[] = [];
  if (!dolu(teslimTarihi)) eksik.push("Teslim tarihi");
  const yarim = asamalar.filter((a) => !dolu(a.baslik) || !dolu(a.tarih)).length;
  if (yarim) eksik.push(yarim === 1 ? "Bir ara teslimin adı ya da tarihi" : `${yarim} ara teslimin adı ya da tarihi`);
  return eksik;
}

export type GonderimKontrolu = { musteri: string[]; odeme: string[]; plan: string[] };

export function gonderimKontrolu(girdi: {
  musteri: GonderimMusterisi;
  taksitler: GonderimTaksiti[];
  teslimTarihi: string | null;
  asamalar: GonderimAsamasi[];
}): GonderimKontrolu {
  return {
    musteri: musteriEksikleri(girdi.musteri),
    odeme: odemeEksikleri(girdi.taksitler),
    plan: planEksikleri(girdi.teslimTarihi, girdi.asamalar),
  };
}

export const gonderilebilir = (k: GonderimKontrolu) => !k.musteri.length && !k.odeme.length && !k.plan.length;

/*
  Gönderim yolu. E-posta adresi varsa e-posta; telefon varsa WhatsApp
  (kurumun kendi numarası bağlıysa panelden, değilse WhatsApp Web).
  Liste boşsa müşteri kontrolü zaten geçmemiştir.
*/
export type GonderimKanali = "eposta" | "whatsapp";
export function gonderimKanallari(m: GonderimMusterisi): GonderimKanali[] {
  const kanallar: GonderimKanali[] = [];
  if (EPOSTA.test(String(m.eposta ?? "").trim())) kanallar.push("eposta");
  if (rakamlar(m.telefon).length >= 10) kanallar.push("whatsapp");
  return kanallar;
}
