/*
  İŞİN SORUMLULARI: TEK SEÇİMDEN ASIL + EK (08.12.2026, İşler listesi
  "Sorumlu ata / değiştir" çekmecesi).

  Veri modeli iki parçalı ve öyle kalıyor: asıl sorumlu
  operation_workflows.assigned_employee_id (bildirimler, prim, "Top bizde"
  ve eski kayıtların tamamı buna bakıyor), ek sorumlular
  operation_workflow_assignees'te (en çok 10, asıl sorumlu listede yok —
  20261022081123). Eskiden listedeki çekmece yalnızca asıl sorumluyu
  tek seçimle değiştiriyordu; ek sorumlu yalnızca iş detayından
  düzenlenebiliyordu.

  Çekmecede artık tek bir çoklu seçim var; kaydederken seçim iki parçaya
  bölünüyor:
    - Mevcut asıl sorumlu hâlâ seçiliyse asıl o kalır (yalnızca bir kişi
      eklemek asıl sorumluyu değiştirmemeli: prim ve bildirim ona bağlı).
    - Seçili değilse seçimdeki İLK kişi asıl olur.
    - Seçim boşsa asıl yok, ek yok: "Atanmamış".
  Yinelenen kimlik bir kez sayılır; ek sorumlu sınırı aşılırsa hata
  (sessizce kırpmak, kullanıcının seçtiği birini habersiz düşürürdü).

  Saf modül: birim testi tests/unit/is-sorumlulari.test.ts.
*/

export const EK_SORUMLU_SINIRI = 10;

export type SorumluDagilimi = { asil: string | null; ekler: string[] };

export function sorumluDagilimi(secili: readonly string[], mevcutAsil: string | null): SorumluDagilimi {
  const tekil = [...new Set(secili.map((id) => id.trim()).filter(Boolean))];
  if (!tekil.length) return { asil: null, ekler: [] };
  const asil = mevcutAsil && tekil.includes(mevcutAsil) ? mevcutAsil : tekil[0];
  const ekler = tekil.filter((id) => id !== asil);
  if (ekler.length > EK_SORUMLU_SINIRI) throw new Error(`Bir işe en çok ${EK_SORUMLU_SINIRI + 1} sorumlu atanabilir.`);
  return { asil, ekler };
}

/** Ek sorumlu listesinin farkı: çıkacaklar ve girecekler (yerinde kalanlara dokunulmaz, bildirim yinelenmez). */
export function ekSorumluFarki(simdiki: readonly string[], hedef: readonly string[]): { cikacak: string[]; girecek: string[] } {
  const s = new Set(simdiki);
  const h = new Set(hedef);
  return { cikacak: [...s].filter((id) => !h.has(id)), girecek: [...h].filter((id) => !s.has(id)) };
}
