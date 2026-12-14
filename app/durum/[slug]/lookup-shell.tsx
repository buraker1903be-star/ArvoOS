import "@/app/login/login-konsol.css";
import "./portal.css";

/* 13.12.2026: kurum portalının kabuğu portal-giris.tsx'e taşındı (iki
   sütunlu giriş + dosya detayı); burada yalnızca yükleme iskeleti kaldı.
   Eskiden OrgLookupShell tek kartlık sorgu ekranını çiziyordu. */

/*
  Kurum bilgisi gelene kadar gösterilen iskelet (loading.tsx). Girişle
  aynı .kg-* yerleşimi (14.12.2026): solda marka alanı, sağda 400 px'lik
  sütunda başlık, alan ve düğme yerleri. Eskiden iskelet eski tek kartlık
  ekranın biçimindeydi; sayfa açılınca kart kayboluyor, iki sütun
  beliriyordu.
*/
export function OrgLookupLoading() {
  return (
    <div className="kg-kimlik prt-kg" aria-busy="true">
      <div className="kg-form">
        <div className="kg-arac" />
        <main className="kg-icerik">
          <div className="kg-kutu">
            <span className="prt-kg-sr" role="status">Sayfa yükleniyor…</span>
            <div className="prt-kg-iskelet" aria-hidden="true">
              <span style={{ width: "70%", height: 30 }} />
              <span style={{ width: "90%", height: 16 }} />
              <span style={{ width: "30%", height: 14, marginTop: 12 }} />
              <span style={{ height: 40 }} />
              <span style={{ height: 40, marginTop: 8 }} />
            </div>
          </div>
        </main>
      </div>
      <aside className="kg-marka" aria-hidden="true" />
    </div>
  );
}
