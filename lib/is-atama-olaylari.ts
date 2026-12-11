import { todayInIstanbul } from "./istanbul-date";
import type { MIs } from "./prim-motoru";

const gunu = (damga: string) => todayInIstanbul(new Date(damga));

export type AtamaSatiri = { personelId: string | null; basladi: string; bitti: string | null; kaynak: "tetikleyici" | "baslangic" | "dogrulama" };

/*
  İŞİN ATAMA OLAYLARI, GEÇMİŞTEN (11.12.2026; migration 20261210203332'deki not).
  - İlk atama: geçmişin kişili ilk satırı. Tetikleyici ya da dayanaklı
    doğrulama satırıysa kişi ve gün bilinir; "başlangıç" satırıysa (iş
    migration'dan önce açılmış, ilk ataması bilinmiyor) doğrulanamadı.
    Eskiden ilk atama günü işin açıldığı gündü ve kişi bugünkü sorumluydu.
  - Tamamlanma anının sorumlusu: o anı kapsayan tetikleyici/başlangıç
    satırının kişisi. Tamamlanma kayıt başlangıcından önceyse dayanaklı
    doğrulama satırı (o tarihte atanan kişi) esas alınır; o da yoksa
    doğrulanamadı.
  Aynı anda iki satır varsa doğrulama önce gelir (doğrulanan tarih kayıt
  başlangıç günüyse an, başlangıç anına eşitlenir).
*/
export function isAtamaOlaylari(satirlar: AtamaSatiri[], sorumlu: string | null, teslim: string | null): Pick<MIs, "ilkAtama" | "ilkAtamaDogrulanamadi" | "tamamlayan" | "tamamlayanDogrulanamadi"> {
  const an = (d: string) => new Date(d).getTime();
  const sirali = [...satirlar].sort((a, b) => an(a.basladi) - an(b.basladi) || (a.kaynak === "dogrulama" ? -1 : b.kaynak === "dogrulama" ? 1 : 0));
  const ilk = sirali.find((x) => x.personelId);
  let ilkAtama: MIs["ilkAtama"] = null;
  let ilkAtamaDogrulanamadi = false;
  if (!sirali.length) ilkAtamaDogrulanamadi = Boolean(sorumlu);
  else if (ilk && ilk.kaynak === "baslangic") ilkAtamaDogrulanamadi = true;
  else if (ilk) ilkAtama = { personelId: ilk.personelId!, gun: gunu(ilk.basladi)! };

  let tamamlayan: string | null = null;
  let tamamlayanDogrulanamadi = false;
  if (teslim) {
    const t = an(teslim);
    const kapsayan = sirali.find((x) => x.kaynak !== "dogrulama" && an(x.basladi) <= t && (x.bitti === null || t < an(x.bitti)));
    if (kapsayan) tamamlayan = kapsayan.personelId;
    else {
      const dogrulanan = [...sirali].reverse().find((x) => x.kaynak === "dogrulama" && an(x.basladi) <= t);
      if (dogrulanan) tamamlayan = dogrulanan.personelId;
      else tamamlayanDogrulanamadi = true;
    }
  }
  return { ilkAtama, ilkAtamaDogrulanamadi, tamamlayan, tamamlayanDogrulanamadi };
}
