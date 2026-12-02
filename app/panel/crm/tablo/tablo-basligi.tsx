import type { Sutun } from "@/lib/tablo-tercihleri";

/*
  Tablonun başlık satırı KATALOGDAN çiziliyor (02.12.2026): sütun
  sırası ile görünüm kuralının nth-child sırası aynı kaynaktan gelsin
  (tablo-sutunlari.tsx). Başlık odaklanabilir — menü klavyeden de
  açılıyor; tutamaç fareyle/dokunmayla genişlik için, klavyede aynı iş
  Alt+ok tuşlarıyla başlığın üstünde.

  Hücrelerin sınıfları (crm-col-rep, crm-col-takip…) mevcut duyarlı
  kurallar için korunuyor: dar ekranda gizlenen sütun yine gizleniyor.
*/
const SINIF: Record<string, string> = {
  konu: "crm-col-konu",
  temsilci: "crm-col-rep",
  tutar: "crm-col-amount",
  teslim: "crm-col-date",
  gecerlilik: "crm-col-date",
  takip: "crm-col-contact crm-col-takip",
};

export function TabloBasligi({ katalog }: { katalog: readonly Sutun[] }) {
  return (
    <thead>
      <tr>
        {katalog.map((s) => (
          <th
            key={s.anahtar}
            className={["sutun-basligi", SINIF[s.anahtar]].filter(Boolean).join(" ")}
            data-sutun={s.anahtar}
            tabIndex={0}
            aria-haspopup="menu"
            title="Sütun seçenekleri: sağ tık, uzun basma ya da Enter. Genişlik: kenarı sürükleyin veya Alt+←/→."
          >
            <span className="sutun-basligi-ad">{s.ad}</span>
            <span className="sutun-tutamac" aria-hidden="true" />
          </th>
        ))}
        <th aria-label="İşlemler" />
      </tr>
    </thead>
  );
}
