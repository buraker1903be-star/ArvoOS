import type { Siralama, Sutun } from "@/lib/tablo-tercihleri";

/*
  Tablonun başlık satırı GÖRÜNEN sütunlardan, kullanıcının sırasıyla
  çiziliyor (02.12.2026); gövde hücreleri aynı listeden. Sütun
  tercihleri başlıkta: sağ tık, uzun basma, menü tuşu / Shift+F10
  (tablo-sutunlari.tsx). Genişlik tutamacı fareyle/dokunmayla, klavyede
  Alt+←/→.

  SIRALANABİLİR başlık bir bağlantı: sol tık artan ↔ azalan arasında
  geçer, yön başlıkta (ok + aria-sort). Sıra sayfalamadan önce süzgece
  uyan bütün kayıtlara uygulanıyor; bağlantı arama, temsilci ve durum
  süzgecini koruyup sayfayı başa alıyor (adresi sayfa kuruyor).
  Sıralanamayan başlık (sayfa başına hesaplanan sütunlar) odaklanabilir
  bir hücre: Enter menüyü açar.

  Hücrelerin sınıfları (crm-col-rep, crm-col-takip…) mevcut duyarlı
  kurallar için korunuyor.
*/
const SINIF: Record<string, string> = {
  konu: "crm-col-konu",
  temsilci: "crm-col-rep",
  /* İşler (operasyon_isler): sorumlu, CRM tablolarındaki temsilci gibi çizilir. */
  sorumlu: "crm-col-rep",
  ilerleme: "crm-col-progress",
  tutar: "crm-col-amount",
  teslim: "crm-col-date",
  gecerlilik: "crm-col-date",
  takip: "crm-col-contact crm-col-takip",
};
/* Katalogda `sag` işaretli sütun (Finans tutarları, 09.12.2026) sağa hizalı:
   eskiden hiza yalnızca "tutar" anahtarına bağlıydı ve Finans'ın "Kalan",
   "Açık bakiye" gibi para sütunları başlıkta sola yaslanıyordu. */

export function TabloBasligi({ sutunlar, siralama, siralamaAdresi }: {
  sutunlar: readonly Sutun[];
  siralama?: Siralama | null;
  siralamaAdresi?: (anahtar: string) => string;
}) {
  return (
    <thead>
      <tr>
        {sutunlar.map((s) => {
          const aktif = siralama?.anahtar === s.anahtar;
          const yon = aktif ? (siralama!.artan ? "ascending" : "descending") : undefined;
          const siralanir = Boolean(s.sira && siralamaAdresi);
          return (
            <th
              key={s.anahtar}
              className={["sutun-basligi", SINIF[s.anahtar] ?? (s.sag ? "crm-col-amount" : null)].filter(Boolean).join(" ")}
              data-sutun={s.anahtar}
              tabIndex={siralanir ? undefined : 0}
              aria-haspopup="menu"
              aria-sort={yon}
              title={siralanir
                ? "Sıralamak için tıklayın. Taşımak için başlığı sürükleyin. Sütun seçenekleri: sağ tık, uzun basma ya da Shift+F10."
                : "Taşımak için başlığı sürükleyin. Sütun seçenekleri: sağ tık, uzun basma ya da Enter. Genişlik: kenarı sürükleyin veya Alt+←/→."}
            >
              {siralanir ? (
                <a className="sutun-sirala" draggable={false} href={siralamaAdresi!(s.anahtar)} data-yon={aktif ? (siralama!.artan ? "artan" : "azalan") : undefined}>
                  <span className="sutun-basligi-ad">{s.ad}</span>
                  <span className="sutun-sirala-ok" aria-hidden="true">{aktif ? (siralama!.artan ? "↑" : "↓") : "↕"}</span>
                  {aktif ? <span className="sutun-gizli">{siralama!.artan ? " (artan sıralı)" : " (azalan sıralı)"}</span> : null}
                </a>
              ) : <span className="sutun-basligi-ad">{s.ad}</span>}
              <span className="sutun-tutamac" aria-hidden="true" />
            </th>
          );
        })}
        <th aria-label="İşlemler" />
      </tr>
    </thead>
  );
}
