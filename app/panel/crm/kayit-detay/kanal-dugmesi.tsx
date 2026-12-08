"use client";

import { useCallback, useEffect, useSyncExternalStore, type ReactNode } from "react";
import { PanelModal } from "../../components/panel-modal";

/*
  İLETİŞİM KARTININ KANAL DÜĞMESİ (03.11.2026, kurum sahibinin isteği:
  "bildirimler okunduktan sonra sönsün").

  Rozet sunucuda hesaplanınca pencereyi açıp okusanız da sayfa yenilenene
  kadar yanıyordu; yorumlarda ve postalarda ise okunma kaydı hiç yok. Bu
  yüzden "görüldü" anı tarayıcıda, kanal başına tutuluyor: pencere açılınca
  en yeni olayın zamanı yazılır, rozet ondan SONRAKİ olayları sayar.
  Müşteri mesajlarının asıl okundu işareti yine veritabanında
  (MarkCustomerMessagesRead); burası yalnızca düğmenin hemen sönmesi için.

  Tarayıcıya bağlı bir kayıt: başka bir cihazda rozet yeniden görünür.
  Bu bilerek kabul edildi — rozet bir hatırlatma, bir kayıt değil.
*/
const OLAY = "arvo:kanal-goruldu";

function okuGorulme(anahtar: string): string {
  try {
    return window.localStorage.getItem(anahtar) ?? "";
  } catch {
    return "";
  }
}

function abone(degisti: () => void) {
  window.addEventListener(OLAY, degisti);
  window.addEventListener("storage", degisti);
  return () => {
    window.removeEventListener(OLAY, degisti);
    window.removeEventListener("storage", degisti);
  };
}

/*
  GÖRÜLDÜ KAYDI DIŞARIYA DA AÇIK (08.12.2026, İşler listesinin satır
  uyarıları). Liste satırı "okunmamış kurum içi yorum" uyarısını detaydaki
  rozetle AYNI anahtar ve AYNI kuralla hesaplıyor; iki ayrı kural olsaydı
  detayda sönen rozet listede yanmaya devam ederdi. Eskiden bu kayıt
  yalnızca bu düğmenin içindeydi.
*/
/** Kanalın görüldü anı: tarayıcı kaydı ile varsayılanın (ör. kişinin son yorumu) büyüğü. Kayıt değişince yeniden çizer. */
export function useKanalGorulme(anahtar: string, varsayilanGorulme = ""): string {
  const kayitli = useSyncExternalStore(abone, () => okuGorulme(anahtar), () => "");
  return kayitli > varsayilanGorulme ? kayitli : varsayilanGorulme;
}

/** Olayların en yenisini "görüldü" yazar ve aynı sayfadaki bütün dinleyicilere duyurur. */
export function kanalGorulduYaz(anahtar: string, olaylar: string[]) {
  const enYeni = olaylar.reduce((a, b) => (b > a ? b : a), "");
  if (!enYeni) return;
  try {
    if (okuGorulme(anahtar) >= enYeni) return;
    window.localStorage.setItem(anahtar, enYeni);
  } catch {
    /* Gizli pencere ya da kapalı depolama: rozet yalnızca bu açılışta sönmez. */
  }
  window.dispatchEvent(new Event(OLAY));
}

/** Çizildiği an kanalı görüldü sayar: İşler listesinde adresten açılan çekmecenin içine konur. */
export function KanalGoruldu({ anahtar, olaylar }: { anahtar: string; olaylar: string[] }) {
  const imza = olaylar.join("|");
  useEffect(() => {
    kanalGorulduYaz(anahtar, imza ? imza.split("|") : []);
  }, [anahtar, imza]);
  return null;
}

export function KanalDugmesi({
  anahtar,
  etiket,
  olaylar,
  varsayilanGorulme = "",
  title,
  description,
  kicker,
  baslangicAcik = false,
  acmaOlayi,
  sinif,
  simge,
  children,
}: {
  /** localStorage anahtarı (iş + kanal). */
  anahtar: string;
  etiket: string;
  /** Rozete sayılabilecek olayların zamanları (ISO). */
  olaylar: string[];
  /** Hiç açılmadıysa bundan öncesi görülmüş sayılır (yorumlarda: kişinin son yorumu). */
  varsayilanGorulme?: string;
  title: string;
  description?: string;
  kicker?: string;
  baslangicAcik?: boolean;
  /*
    ÇEKMECEYE BAĞLI DÜĞME (07.12.2026, iş detayının mesaj ve yorum
    kartları). Verilirse düğme kendi penceresini açmaz; sayfadaki aynı
    adlı PanelDrawer'ı açar (acmaOlayi) ve çekmece hangi yoldan açılırsa
    açılsın "görüldü" yazar (panel-drawer-acildi). Rozet aynı kalır.
  */
  acmaOlayi?: string;
  /*
    KART BAŞLIĞINDAKİ DÜĞME (07.12.2026, iş detayı). Eskiden düğme kartın
    altında tam genişlikli bir haptı (.opd-kanal); şimdi başlığın sağında
    standart ikincil düğme. `sinif` düğmenin sınıfı, `simge` metnin
    solundaki ikon. Yalnızca acmaOlayi ile.
  */
  sinif?: string;
  simge?: ReactNode;
  children?: ReactNode;
}) {
  const gorulme = useKanalGorulme(anahtar, varsayilanGorulme);
  const sayi = olaylar.filter((zaman) => zaman > gorulme).length;

  const gorulduYaz = useCallback(() => kanalGorulduYaz(anahtar, olaylar), [anahtar, olaylar]);

  /* Adresten açılan pencere (?pencere=mesajlar) de görülmüş sayılır. */
  useEffect(() => {
    if (baslangicAcik) gorulduYaz();
  }, [baslangicAcik, gorulduYaz]);

  useEffect(() => {
    if (!acmaOlayi) return;
    const acildi = (olay: Event) => {
      if ((olay as CustomEvent<{ olay: string | null }>).detail?.olay === acmaOlayi) gorulduYaz();
    };
    window.addEventListener("panel-drawer-acildi", acildi);
    return () => window.removeEventListener("panel-drawer-acildi", acildi);
  }, [acmaOlayi, gorulduYaz]);

  if (acmaOlayi) {
    return (
      <button className={sinif ?? "opd-kanal"} data-tone="neutral" type="button" onClick={() => window.dispatchEvent(new CustomEvent(acmaOlayi))}>
        {simge}
        <span className="panel-modal-trigger-text">{etiket}</span>
        {sayi ? <em className="panel-modal-trigger-rozet">{sayi}</em> : null}
      </button>
    );
  }

  return (
    <PanelModal
      triggerClassName="opd-kanal"
      triggerLabel={etiket}
      triggerBadge={sayi ? String(sayi) : null}
      title={title}
      description={description}
      kicker={kicker}
      boy="yazisma"
      baslangicAcik={baslangicAcik}
      acilinca={gorulduYaz}
    >
      {children}
    </PanelModal>
  );
}
