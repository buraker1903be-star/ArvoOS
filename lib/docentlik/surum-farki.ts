/*
  KRİTER SETİ SÜRÜM FARKI (15.12.2026): yeni dönem taslağını önceki
  dönemin setiyle kural kural karşılaştırır — eklenen, değişen, kaldırılan.

  Eşleşme ANLAMSAL anahtarla yapılır, sıra numarasıyla değil. İnceleme
  kayıtlarında yayın satırının yeri "yayin:7" (sıra); ÜAK yeni dönemde
  bir satır eklediğinde ondan sonraki her satır "değişti" görünürdü.
  Burada yayın satırı madde + tür + indeks + Q dilimi + tez işaretiyle
  tanınır; madde, koşul ve faaliyet kendi kodlarıyla. Kaynağın sayfası
  ya da alıntısı değişti diye kural "değişti" sayılmaz: uzmanın bakacağı
  şey hesabı değiştiren değer.

  Saf modül; testi tests/unit/docentlik-surum-farki.test.ts.
*/
import { kurallarinKaynaklari } from "./kaynak-denetimi";
import { kuralDegeri } from "./kriter-durumu";
import type { KriterKurallari, Olcut } from "./puan";

export type FarkSatiri = { anahtar: string; etiket: string; eski: string | null; yeni: string | null };
export type SurumFarki = { eklenen: FarkSatiri[]; degisen: FarkSatiri[]; kaldirilan: FarkSatiri[]; ayni: number };

type Kural = { anahtar: string; etiket: string; deger: string; imza: string };

/* Anahtar sırası sabit JSON: {a,b} ile {b,a} aynı koşul. */
function sabit(x: unknown): string {
  if (Array.isArray(x)) return `[${x.map(sabit).join(",")}]`;
  if (x && typeof x === "object") return `{${Object.keys(x).sort().map((k) => `${JSON.stringify(k)}:${sabit((x as Record<string, unknown>)[k])}`).join(",")}}`;
  return JSON.stringify(x);
}

function kurallar(k: KriterKurallari): Kural[] {
  return kurallarinKaynaklari(k).map((r) => {
    const deger = kuralDegeri(k, r.yer);
    if (r.yer.startsWith("yayin:")) {
      const y = k.yayin_puanlari[Number(r.yer.slice(6)) - 1];
      const anahtar = `yayin:${y.madde}|${[...y.turler].sort().join("+")}|${[...y.indeksler].sort().join("+")}|${(y.q ?? []).join("+")}|${y.tezden ?? ""}`;
      return { anahtar, etiket: `Madde ${y.madde.replace(/^m/, "")} · ${y.ad}`, deger, imza: `${y.puan}|${y.grup ?? ""}` };
    }
    if (r.yer.startsWith("kosul:")) {
      const c = k.kosullar.find((x) => `kosul:${x.kod}` === r.yer);
      return { anahtar: r.yer, etiket: r.etiket, deger, imza: sabit(c?.olcut as Olcut | undefined) };
    }
    if (r.yer.startsWith("madde:")) {
      const m = k.maddeler.find((x) => `madde:${x.kod}` === r.yer);
      return { anahtar: r.yer, etiket: `Madde ${r.yer.slice(7)} · ${r.etiket}`, deger, imza: `${m?.tavan ?? "yok"}` };
    }
    if (r.yer.startsWith("destek:")) {
      // İmza kuralın KENDİSİ (ad + açıklama), uzmanın kararı değil. Eskiden
      // görünen değer imza sayılıyordu ve onda "· Uzman: elle değerlendirilir"
      // de yazıyor: önceki sürümde çözülmüş yedi kural, ÜAK metni aynı
      // olduğu hâlde yeni dönem taslağında "değişti" görünüyordu (2 yerine 9).
      const d = k.desteklenmeyen?.find((x) => `destek:${x.kod}` === r.yer);
      return { anahtar: r.yer, etiket: r.etiket, deger, imza: `${d?.ad ?? ""}|${d?.aciklama ?? ""}` };
    }
    return { anahtar: r.yer, etiket: r.etiket, deger, imza: deger };
  });
}

export function surumFarki(onceki: KriterKurallari, yeni: KriterKurallari): SurumFarki {
  const eski = new Map(kurallar(onceki).map((x) => [x.anahtar, x]));
  const simdi = new Map(kurallar(yeni).map((x) => [x.anahtar, x]));
  const fark: SurumFarki = { eklenen: [], degisen: [], kaldirilan: [], ayni: 0 };
  for (const [a, y] of simdi) {
    const e = eski.get(a);
    if (!e) fark.eklenen.push({ anahtar: a, etiket: y.etiket, eski: null, yeni: y.deger });
    else if (e.imza !== y.imza) fark.degisen.push({ anahtar: a, etiket: y.etiket, eski: e.deger, yeni: y.deger });
    else fark.ayni++;
  }
  for (const [a, e] of eski) if (!simdi.has(a)) fark.kaldirilan.push({ anahtar: a, etiket: e.etiket, eski: e.deger, yeni: null });
  return fark;
}
