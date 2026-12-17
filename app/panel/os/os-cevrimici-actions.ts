"use server";

import { getPanelContext } from "@/lib/panel-context";
import type { CevrimiciEkip } from "../hr/oturumlar/cevrimici-actions";
import type { CevrimiciMusteriler } from "../crm/portal-cevrimici-actions";
import { cevrimiciEkipVerisi } from "../hr/oturumlar/cevrimici-veri";
import { cevrimiciMusteriVerisi } from "../crm/portal-cevrimici-veri";

type Taraf<T> = { tamam: true; deger: T } | { tamam: false };

/*
  ÜST ÇUBUĞUN İLK OKUMASI TEK İSTEKTE (17.12.2026, performans turu 4).
  Eskiden her panel açılışında iki ayrı sunucu işlemi gidiyordu (ekip +
  müşteri); her istek ara katmanda oturum denetimini (hesap_oturum_denetle)
  ve panel bağlamını (arvo_panel_baglami) YENİDEN çalıştırıyordu. Aynı
  istekte bağlam BİR KEZ okunup iki okumaya verilir — cache() sunucu
  işleminde hafızaya almadığı için (ölçüldü: eylem başına iki
  arvo_panel_baglami) bunu açıkça yapmak gerekiyor.

  YETKİ DEĞİŞMEDİ: iki okuma kendi denetimini bağlamdan kendisi yapıyor
  (hr.oturum.gor + İK modülü / CRM modülü) ve yetkisiz tarafa null döner.
  Bir tarafın okunamaması ötekini düşürmez: istemci yalnızca o tarafta
  "okunamadı" yazar. Sonraki yenilemeler (60 sn / 20 sn) ayrı kalır.
*/
export async function cevrimiciIlkOku(): Promise<{ ekip: Taraf<CevrimiciEkip | null>; musteri: Taraf<CevrimiciMusteriler | null> }> {
  const context = await getPanelContext();
  const [ekip, musteri] = await Promise.allSettled([cevrimiciEkipVerisi(context), cevrimiciMusteriVerisi(context)]);
  return {
    ekip: ekip.status === "fulfilled" ? { tamam: true, deger: ekip.value } : { tamam: false },
    musteri: musteri.status === "fulfilled" ? { tamam: true, deger: musteri.value } : { tamam: false },
  };
}
