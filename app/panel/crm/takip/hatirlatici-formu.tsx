"use client";

import { TarihSecici } from "@/app/panel/components/tarih-secici";
import { Dugme, Girdi, MetinAlani } from "@/app/panel/components/ui";
import type { KayitTuru } from "@/lib/crm-takip";
import { hatirlaticiEkle } from "./takip-actions";
import "../../components/kayit-formu.css";
// Ortak düğme/alan stili doğrudan: sınıf metni de burada yazılı (os5-dugme özeti), denetim bunu arıyor.
import "../../components/ui/os5-bilesenler.css";
import "./takip.css";

/*
  YENİ HATIRLATICI (02.12.2026). Talep Girişi ve Yeni randevu ile aynı
  düzen: sağdan açılan çekmece, ortak alanlar (components/ui), altta
  Vazgeç · Hatırlatıcıyı kaydet. Kayıt bağı gizli alanlarda; sunucu
  kaydı kullanıcının oturumuyla yeniden okuyor (takip-actions.ts).
  Varsayılan: yarın 09:00 — en sık "yarın ararım".
*/
export function HatirlaticiFormu({ tur, kayitId, varsayilanBaslik, varsayilanTarih }: { tur: KayitTuru; kayitId: string; varsayilanBaslik: string; varsayilanTarih: string }) {
  return (
    <form className="panel-form kayit-formu hatirlatici-formu" action={hatirlaticiEkle}>
      <input type="hidden" name="kayit_turu" value={tur} />
      <input type="hidden" name="kayit_id" value={kayitId} />
      <Girdi etiket="Başlık" name="title" required minLength={2} maxLength={160} defaultValue={varsayilanBaslik} />
      <label className="os5-alan">
        <span className="os5-etiket">Tarih<span className="os5-zorunlu" aria-hidden="true">*</span></span>
        <TarihSecici name="tarih" required defaultValue={varsayilanTarih} />
      </label>
      <Girdi etiket="Saat" name="saat" type="time" required defaultValue="09:00" />
      <MetinAlani etiket="Not" name="note" placeholder="Ne konuşulacak, neyi hatırlatmalı…" />
      <div className="wide panel-form-actions kayit-formu-eylem">
        <Dugme tur="ikincil" onClick={(olay) => olay.currentTarget.dispatchEvent(new CustomEvent("panel-drawer-kapat", { bubbles: true }))}>Vazgeç</Dugme>
        <Dugme type="submit">Hatırlatıcıyı kaydet</Dugme>
      </div>
    </form>
  );
}
