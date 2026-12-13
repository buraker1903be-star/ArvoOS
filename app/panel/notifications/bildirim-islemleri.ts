"use client";

import { useCallback, useEffect, useState } from "react";
import { markAllNotificationsReadFromDrawer, markNotificationReadFromDrawer } from "./actions";
import { notifyNotificationTabs } from "./live";
import { getNotificationUnread, setNotificationUnread } from "./unread-store";

/*
  OKUNDU İŞLEMLERİ TEK YERDE (13.12.2026). Zil sayacı, çekmece ve tam sayfa
  aynı durumu göstermeli. Eskiden çekmece kendi listesini ve sayacı
  güncelliyor, sayfa form gönderip yeniden çiziliyordu: sayfada okunan
  bildirim açık bir çekmecede (başka sekmede) okunmamış kalıyor, sayfanın
  "Tümünü okundu işaretle"si yalnızca seçili başlığı okuyordu.

  Akış: sayaç ve görünür satırlar ANINDA güncellenir (iyimser), sonra
  sunucu işlemi çalışır. Sunucu işlemi revalidatePath ile sayfayı ve
  kabuğun sayacını yeniler; kesin sayı oradan gelir. İşlem düşerse sayaç
  ve satırlar geri alınır, hata metni çağırana döner (yutulmaz).

  Satırlar olayla güncellenir (BILDIRIM_OKUNDU): çekmece ve sayfa
  birbirini tanımadan aynı haberi dinliyor. `id` yoksa "hepsi".
*/
export const BILDIRIM_OKUNDU = "arvo:bildirim-okundu";
export type BildirimOkunduDetay = { id: string | null; geriAl?: boolean };

const yay = (detay: BildirimOkunduDetay) => window.dispatchEvent(new CustomEvent<BildirimOkunduDetay>(BILDIRIM_OKUNDU, { detail: detay }));

/** Tek bildirimi okundu işaretler. Hata varsa metni döner. */
export async function bildirimiOku(id: string): Promise<string | null> {
  setNotificationUnread(getNotificationUnread() - 1);
  yay({ id });
  const sonuc = await markNotificationReadFromDrawer(id).catch(() => ({ ok: false as const, error: "Bildirim güncellenemedi. Bağlantınızı kontrol edin." }));
  if (!sonuc.ok) {
    setNotificationUnread(getNotificationUnread() + 1);
    yay({ id, geriAl: true });
    return sonuc.error;
  }
  notifyNotificationTabs();
  return null;
}

/** Kişinin BÜTÜN bildirimlerini okundu işaretler (süzgeçten bağımsız; actions.ts notu). */
export async function hepsiniOku(): Promise<string | null> {
  const once = getNotificationUnread();
  setNotificationUnread(0);
  yay({ id: null });
  const sonuc = await markAllNotificationsReadFromDrawer().catch(() => ({ ok: false as const, error: "Bildirimler güncellenemedi. Bağlantınızı kontrol edin." }));
  if (!sonuc.ok) {
    setNotificationUnread(once);
    yay({ id: null, geriAl: true });
    return sonuc.error;
  }
  notifyNotificationTabs();
  return null;
}

/*
  Görünür satırların okundu katmanı: sunucudan gelen `read` bilgisinin
  üstüne bu oturumda okunanlar. Sunucu yenilemesi geldiğinde satırlar
  zaten okunmuş gelir; katman zararsız kalır. "Hepsi" bir AN olarak
  tutulur: o andan sonra gelen yeni bildirim okunmamış görünmeli.
*/
export function useOkunanlar() {
  const [durum, setDurum] = useState<{ hepsi: number | null; tekler: ReadonlySet<string> }>({ hepsi: null, tekler: new Set() });
  useEffect(() => {
    const dinle = (olay: Event) => {
      const { id, geriAl } = (olay as CustomEvent<BildirimOkunduDetay>).detail;
      setDurum((once) => {
        if (id === null) return { ...once, hepsi: geriAl ? null : Date.now() };
        const tekler = new Set(once.tekler);
        if (geriAl) tekler.delete(id); else tekler.add(id);
        return { ...once, tekler };
      });
    };
    window.addEventListener(BILDIRIM_OKUNDU, dinle);
    return () => window.removeEventListener(BILDIRIM_OKUNDU, dinle);
  }, []);
  return useCallback(
    (oge: { id: string; read: boolean; createdAt: string }) => oge.read || durum.tekler.has(oge.id) || (durum.hepsi !== null && Date.parse(oge.createdAt) <= durum.hepsi),
    [durum],
  );
}
