"use server";

import { cevrimiciEkipOku, type CevrimiciEkip } from "../hr/oturumlar/cevrimici-actions";
import { cevrimiciMusterilerOku, type CevrimiciMusteriler } from "../crm/portal-cevrimici-actions";

type Taraf<T> = { tamam: true; deger: T } | { tamam: false };

/*
  ÜST ÇUBUĞUN İLK OKUMASI TEK İSTEKTE (17.12.2026, performans turu 4).
  Eskiden her panel açılışında iki ayrı sunucu işlemi gidiyordu (ekip +
  müşteri); her istek ara katmanda oturum denetimini (hesap_oturum_denetle)
  ve panel bağlamını (arvo_panel_baglami) YENİDEN çalıştırıyordu. Aynı
  istekte ikisi de cache()'li bağlamı paylaşır.

  YETKİ DEĞİŞMEDİ: iki işlev kendi denetimini kendisi yapıyor
  (hr.oturum.gor + İK modülü / CRM modülü) ve yetkisiz tarafa null döner.
  Bir tarafın okunamaması ötekini düşürmez: istemci yalnızca o tarafta
  "okunamadı" yazar. Sonraki yenilemeler (60 sn / 20 sn) ayrı kalır.
*/
export async function cevrimiciIlkOku(): Promise<{ ekip: Taraf<CevrimiciEkip | null>; musteri: Taraf<CevrimiciMusteriler | null> }> {
  const [ekip, musteri] = await Promise.allSettled([cevrimiciEkipOku(), cevrimiciMusterilerOku()]);
  return {
    ekip: ekip.status === "fulfilled" ? { tamam: true, deger: ekip.value } : { tamam: false },
    musteri: musteri.status === "fulfilled" ? { tamam: true, deger: musteri.value } : { tamam: false },
  };
}
