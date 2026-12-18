"use client";

import Link from "next/link";
import { useEffect, useState, type MouseEvent } from "react";
import { useRouter } from "next/navigation";
import { useKayitIci } from "../components/kayit-gezinme";
import { listeDonusu } from "./liste-donusu";
import "./listeye-don.css";

/*
  DETAYDAN LİSTEYE DÖNÜŞ (10.12.2026; Talep, Teklif, Sözleşme, İş tam
  sayfaları). Satıra tıklayınca liste kalkıp kaydın tam sayfası açılıyor
  (liste-donusu.ts); bu bağlantı kişiyi bıraktığı listeye — aynı arama,
  süzgeç, sıralama, yüklü satır ve kaydırmayla — geri götürür. Listeden
  gelinmediyse (paylaşılan bağlantı, yenileme sonrası kayıt yok) listenin
  yalın adresi. Tarayıcının geri düğmesi de aynı yere döner.

  Neden router.back() değil: tam sayfada açılan bir ilişkili kayıt
  çekmecesi (?kayit_ac=) geçmişe adım yazıyor; geri adım listeye değil
  o çekmeceye dönebilirdi. Kayıtlı adrese gitmek her durumda listeye çıkar
  ve liste aynı adresle kurulunca konum geri yazılır.

  Kayıt çekmecesinin İÇİNDE çizilmez: orada liste zaten arkada duruyor.
*/
export function ListeyeDon({ adres, etiket }: { adres: string; etiket: string }) {
  const cekmecede = useKayitIci();
  const router = useRouter();
  const [hedef, setHedef] = useState(adres);
  useEffect(() => {
    const k = listeDonusu();
    /* Depodaki adres yalnızca istemcide okunabiliyor; ilk çizim yalın liste adresiyle (sunucuyla aynı). */
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (k && new URL(k.adres, window.location.href).pathname === adres) setHedef(k.adres);
  }, [adres]);
  if (cekmecede) return null;
  /* Hedef tıklama anında da okunur: yavaş cihazda (WebKit öykünmesinde ölçüldü) kişi etkiden önce dokunursa yalın liste adresine gitmesin. */
  const tikla = (olay: MouseEvent<HTMLAnchorElement>) => {
    if (olay.defaultPrevented || olay.button !== 0 || olay.metaKey || olay.ctrlKey || olay.shiftKey || olay.altKey) return;
    const k = listeDonusu();
    if (!k || new URL(k.adres, window.location.href).pathname !== adres) return;
    olay.preventDefault();
    router.push(k.adres);
  };
  return <Link className="listeye-don" href={hedef} onClick={tikla} data-liste-don=""><span aria-hidden="true">←</span>{etiket}</Link>;
}
