import { Yonlendir } from "../fn/yonlendir";
import { getPanelContext } from "@/lib/panel-context";
import { maliyetGorur } from "../../os/os-bolumler";
import { FATURALAR, MALIYETLER } from "../fn/adresler";

/*
  GİDERLER (09.12.2026). Menüdeki "Giderler" bir sayfa değil, üç sekmenin
  başlığı: İş Maliyetleri (/maliyetler), Ödemeler (/odemeler), Alış
  faturaları (/faturalar?yon=alis). Bu adres yazılırsa ya da paylaşılırsa
  kullanıcının görebildiği ilk sekmeye gider (maliyet yetkisi yoksa alış
  faturaları). Yetki kontrolünü hedef sayfalar kendisi yapıyor.
*/
export default async function GiderlerSayfasi() {
  const { yetkiler } = await getPanelContext();
  /* redirect() değil: panelin Suspense sınırında geç yönlendiriyor ve React #310 bırakıyordu (fn/yonlendir.tsx). */
  return <Yonlendir hedef={maliyetGorur({ modules: [], yetkiler }) ? MALIYETLER : `${FATURALAR}?yon=alis`} metin="Giderler açılıyor…" />;
}
