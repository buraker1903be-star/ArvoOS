/* 13.12.2026: kurum portalının kabuğu portal-giris.tsx'e taşındı (iki
   sütunlu giriş + dosya detayı); burada yalnızca yükleme iskeleti kaldı.
   Eskiden OrgLookupShell tek kartlık sorgu ekranını çiziyordu. */

/* Kurum bilgisi gelene kadar gösterilen iskelet (loading.tsx). */
export function OrgLookupLoading() {
  return (
    <main className="status-lookup-shell" aria-busy="true">
      <div className="trk-topbar">
        <div className="trk-topbar-inner"><span className="trk-skel" style={{ width: 132, height: 24 }} /></div>
      </div>
      <div className="trk-org-page">
        <section className="trk-card trk-lookup-card">
          <span className="trk-sr" role="status">Sayfa yükleniyor…</span>
          <div className="trk-skeleton" aria-hidden="true">
            <span className="trk-skel" style={{ width: 48, height: 48, borderRadius: 14 }} />
            <span className="trk-skel" style={{ width: "55%", height: 28 }} />
            <span className="trk-skel" style={{ width: "90%", height: 16 }} />
            <span className="trk-skel" style={{ height: 60, borderRadius: 14 }} />
            <span className="trk-skel" style={{ height: 52, borderRadius: 14 }} />
          </div>
        </section>
      </div>
    </main>
  );
}
