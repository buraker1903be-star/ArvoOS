"use server";

import { getPanelContext } from "@/lib/panel-context";
import { cevrimiciMusteriVerisi } from "./portal-cevrimici-veri";
import type { CevrimiciMusteri } from "@/lib/portal-cevrimici";

/*
  ÜST ÇUBUKTA ÇEVRİMİÇİ MÜŞTERİLER (16.12.2026). "Müşteri · N" sayacı
  ve Çevrimiçi menüsünün Müşteriler sekmesi.

  YETKİ VE KAPSAM SUNUCUDA, KİŞİNİN KENDİ OTURUMUYLA: CRM modülü kapalı
  kişiye null (sayaç hiç çizilmez). Açıksa okuma çağıranın istemcisiyle,
  yani RLS'iyle: crm_portal_oturumlari'nın politikası sözleşmeyi
  görebilene açık, crm_contracts ve crm_opportunities kendi kurallarını
  uyguluyor (satış temsilcisi yalnız kendi müşterisini görür). Kurum
  süzgeci ayrıca yazılı: birden çok kurumda üye olan kişi yalnız açık
  çalışma alanının müşterilerini görsün. service_role YOK — kapsamı kodda
  yeniden yazmak kuralın iki kopyası demek.

  Okunamayan sorgu "kimse yok" değildir: hata fırlatılır, üst çubuk eski
  listeyi bırakıp "okunamadı" yazar (os-cevrimici.tsx).
*/
export type CevrimiciMusteriler = { musteriler: (CevrimiciMusteri & { sonGorulmeSaat: string })[]; guncellendi: string };

export async function cevrimiciMusterilerOku(): Promise<CevrimiciMusteriler | null> {
  return cevrimiciMusteriVerisi(await getPanelContext());
}
