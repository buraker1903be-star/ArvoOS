import { createHash } from "node:crypto";
import type { MPersonel, PrimSatiri } from "@/lib/prim-motoru";

/*
  Prim Hesaplama süzgeci: dönem, personel, departman ve satış/operasyon.
  Sayfa ile onay işlemi AYNI işlevden süzer — biri bir şey gösterip öteki
  başka kümeyi onaylarsa kullanıcı görmediği primi onaylamış olur.
*/
export type DokumSuzgeci = { personel: string; departman: string; ekip: string };

export function dokumSuz<T extends Pick<PrimSatiri, "personelId" | "ekip">>(satirlar: T[], s: DokumSuzgeci, personel: MPersonel[]): T[] {
  const dep = new Map(personel.map((p) => [p.id, p.departmanId]));
  return satirlar.filter((x) =>
    (!s.personel || x.personelId === s.personel) &&
    (!s.departman || dep.get(x.personelId) === s.departman) &&
    (!s.ekip || x.ekip === s.ekip));
}

/** Onay yükünün parmak izi: sayfa forma koyar, onay işlemi yeniden hesaplayıp kıyaslar. */
export function yukParmakIzi(yuk: unknown) {
  return createHash("sha256").update(JSON.stringify(yuk)).digest("hex").slice(0, 32);
}
