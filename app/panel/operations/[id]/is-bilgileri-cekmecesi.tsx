import Link from "next/link";
import type { ReactNode } from "react";
import { DurumEtiketi } from "../../components/ui/durum-etiketi";
import { dugmeSinifi } from "@/lib/arayuz/os5-bilesen";
import type { StatusTone } from "@/lib/status-tone";
import type { Kunye } from "@/lib/musteri-kunyesi";
import { KopyalaDugmesi } from "../../accounts/kopyala-dugmesi";
import { KunyeBolumu } from "./kunye-bolumu";
import "../../components/ui/os5-bilesenler.css";
import "./is-bilgileri-cekmecesi.css";

/*
  İŞ BİLGİLERİ ÇEKMECESİNİN İÇERİĞİ (08.12.2026). İş bilgileri kartının
  kalemi bunu sağdan açılan ortak çekmecede (PanelDrawer yerlesim="sag",
  telefonda tam ekran) açıyor. Eskiden ortada açılan bir pencereydi
  (PanelModal, "Müşteri ayrıntıları"); bölümler iki sütuna dağılıyor,
  künye ayrı bir pencerede düzenleniyordu.

  Tek sütun: Müşteri, İş, Operasyona devir (varsa), Müşteri künyesi,
  Takip ekranı, Bağlantılı kayıtlar (yalnızca yetkiliye). Satırlar kompakt (etiket solda, değer sağda),
  aralarında ince çizgi. Eksik bilgi "Belirtilmemiş". Kaydırma yalnızca
  çekmece gövdesinde; başlık sabit (PanelDrawer).

  Erişim kuralları sayfadakiyle aynı ve sayfada hesaplanıyor: künyeyi
  düzenleme `duzenlenebilir` (yönetici, sorumlu ya da ek sorumlu),
  Bağlantılı kayıtlar yalnızca talebin satış temsilcisine ve yetkili
  yöneticiye (lib/operasyon-devri satisKayitlariGorunur); öteki
  kullanıcıya bölüm hiç çizilmez. Eskiden operasyon personeli talep,
  teklif ve sözleşmenin numarasını ve durumunu görüyordu (bağlantısız).
*/
export type BagliKayit = { tur: string; ad: string; durum: string; ton: StatusTone | string; href: string | null };

/*
  OPERASYONA DEVİR (08.12.2026, 20261208123741). Satış ekibinin işi
  aktarırken doldurduğu form: operasyon sorumlusu bunu burada görür.
  Yanıtlar devir anındaki soru metniyle saklanıyor (operasyon_devirleri.
  yanitlar), yani kurum devir formunu sonradan değiştirse de burada
  yazan soru, o gün sorulan sorudur. Satış kayıtlarına (talep, teklif,
  sözleşme) erişimi olmayan operasyon personeli de bu bölümü görür.
*/
export type DevirOzeti = {
  devreden: string;
  zaman: string;
  oncelik: string;
  oncelikTon: StatusTone | string;
  not: string | null;
  yanitlar: { etiket: string; metin: string; bos: boolean }[];
};

function Bos() {
  return <span className="ibc-bos">Belirtilmemiş</span>;
}

function Satir({ etiket, children }: { etiket: string; children: ReactNode }) {
  return <div><dt>{etiket}</dt><dd>{children}</dd></div>;
}

export function IsBilgileriCekmecesi({ musteri, is, kunye, takip, baglantilar, devir = null }: {
  musteri: { ad: string | null; telefon: string | null; eposta: string | null };
  is: { baslangic: string | null; oncelik: string; oncelikTon: StatusTone | string; tur: string; olusturuldu: string; guncellendi: string };
  kunye: { deger: Kunye | null; opportunityId: string | null; workflowId: string; duzenlenebilir: boolean };
  takip: { kod: string | null; adres: string | null };
  /** null: kullanıcı satış kayıtlarını göremez (talebin temsilcisi ya da yetkili yönetici değil); bölüm hiç çizilmez. */
  baglantilar: BagliKayit[] | null;
  devir?: DevirOzeti | null;
}) {
  return (
    <div className="ibc">
      <section className="ibc-bolum" aria-labelledby="ibc-musteri-baslik">
        <div className="ibc-bolum-bas"><h3 id="ibc-musteri-baslik">Müşteri</h3></div>
        <dl className="ibc-satirlar">
          <Satir etiket="Ad soyad">{musteri.ad || <Bos />}</Satir>
          <Satir etiket="Telefon">{musteri.telefon ? <a href={`tel:${musteri.telefon.replace(/[^\d+]/g, "")}`}>{musteri.telefon}</a> : <Bos />}</Satir>
          <Satir etiket="E-posta">{musteri.eposta ? <a href={`mailto:${musteri.eposta}`}>{musteri.eposta}</a> : <Bos />}</Satir>
        </dl>
      </section>

      <section className="ibc-bolum" aria-labelledby="ibc-is-baslik">
        <div className="ibc-bolum-bas"><h3 id="ibc-is-baslik">İş</h3></div>
        <dl className="ibc-satirlar">
          <Satir etiket="Başlangıç">{is.baslangic || <Bos />}</Satir>
          <Satir etiket="Öncelik"><DurumEtiketi ton={is.oncelikTon}>{is.oncelik}</DurumEtiketi></Satir>
          <Satir etiket="Çalışma türü">{is.tur}</Satir>
        </dl>
        <p className="ibc-ikincil">Oluşturuldu {is.olusturuldu} · Son güncelleme {is.guncellendi}</p>
      </section>

      {devir ? (
        <section className="ibc-bolum" aria-labelledby="ibc-devir-baslik">
          <div className="ibc-bolum-bas"><h3 id="ibc-devir-baslik">Operasyona devir</h3></div>
          <dl className="ibc-satirlar">
            <Satir etiket="Devreden">{devir.devreden}</Satir>
            <Satir etiket="Devir zamanı">{devir.zaman}</Satir>
            <Satir etiket="Devirdeki öncelik"><DurumEtiketi ton={devir.oncelikTon}>{devir.oncelik}</DurumEtiketi></Satir>
            {devir.yanitlar.map((yanit, i) => (
              <Satir key={`${i}-${yanit.etiket}`} etiket={yanit.etiket}>{yanit.bos ? <Bos /> : yanit.metin}</Satir>
            ))}
          </dl>
          <div className="ibc-devir-not">
            <small>Devir notu</small>
            {devir.not ? <p>{devir.not}</p> : <p className="ibc-bos">Not yazılmamış.</p>}
          </div>
        </section>
      ) : null}

      <KunyeBolumu kunye={kunye.deger} opportunityId={kunye.opportunityId} workflowId={kunye.workflowId} duzenlenebilir={kunye.duzenlenebilir} />

      <section className="ibc-bolum" aria-labelledby="ibc-takip-baslik">
        <div className="ibc-bolum-bas"><h3 id="ibc-takip-baslik">Takip ekranı</h3></div>
        {takip.kod ? (
          <div className="ibc-takip">
            <code className="ibc-kod" aria-label="Takip kodu">{takip.kod}</code>
            {/* Müşteriye telefonda söylemek ve müşterinin ne gördüğüne bakmak: günlük iki iş. */}
            <KopyalaDugmesi metin={takip.kod} etiket="Kodu kopyala" sinif={dugmeSinifi({ tur: "ikincil", boyut: "sik" })} />
            {takip.adres ? (
              <a className={dugmeSinifi({ tur: "ikincil", boyut: "sik" })} target="_blank" rel="noreferrer" href={`${takip.adres}?code=${encodeURIComponent(takip.kod)}`}>Takip ekranını aç</a>
            ) : null}
          </div>
        ) : <p className="ibc-ikincil">Takip kodu yok (sözleşmeye bağlı değil).</p>}
      </section>

      {baglantilar ? <section className="ibc-bolum" aria-labelledby="ibc-bagli-baslik">
        <div className="ibc-bolum-bas"><h3 id="ibc-bagli-baslik">Bağlantılı kayıtlar</h3></div>
        <ul className="ibc-bagli">
          {baglantilar.map((kayit) => {
            const icerik = <>
              <span className="ibc-bagli-ad"><small>{kayit.tur}</small><b>{kayit.ad}</b></span>
              <DurumEtiketi ton={kayit.ton}>{kayit.durum}</DurumEtiketi>
            </>;
            return (
              <li key={kayit.tur}>
                {kayit.href
                  ? <Link className="ibc-bagli-satir is-baglanti" href={kayit.href}>{icerik}<span className="ibc-ok" aria-hidden="true">›</span></Link>
                  : <div className="ibc-bagli-satir">{icerik}</div>}
              </li>
            );
          })}
        </ul>
      </section> : null}
    </div>
  );
}
