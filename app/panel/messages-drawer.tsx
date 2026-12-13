"use client";

import { OsSimge } from "./os/os-icons";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useOdakTuzagi } from "./components/odak-tuzagi";
import { usePathname, useRouter } from "next/navigation";
import { MessagesApp } from "./messages/messages-app";
import { createInitialState, initMessages, MESAJ_GELDI_OLAYI, MESAJLARI_AC_OLAYI, useMessagesState } from "./messages/messages-store";
import type { MessagesInit } from "./messages/messages-shared";

// Üst çubuktaki "Mesajlar" düğmesi ve sağdan açılan mesaj penceresi.
// Depo pencere hiç açılmasa da başlar: okunmamış rozeti canlı kalır.
// Pencere içeriği ilk açılışta yüklenir; kapalıyken klavyeyle erişilmez (inert).
export function MessagesDrawer({ init }: { init: MessagesInit }) {
  const pathname = usePathname();
  const onPage = pathname.startsWith("/panel/messages");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  /* Bildirimden ya da uyarıdan gelen "şu konuşmayı aç" isteği; n her
     istekte artar ki aynı konuşma ikinci kez istendiğinde de açılsın. */
  const [acilacak, setAcilacak] = useState<{ kanal: string; n: number } | null>(null);
  const [uyari, setUyari] = useState<{ kanal: string; baslik: string; metin: string } | null>(null);
  const cekmeceRef = useRef<HTMLDivElement>(null);
  const fallback = useMemo(() => createInitialState(init), [init]);
  const s = useMessagesState(fallback);
  const unread = Object.values(s.unread).reduce((total, count) => total + (count || 0), 0);

  useEffect(() => {
    initMessages(init);
  }, [init]);

  useEffect(() => {
    const show = (olay: Event) => {
      const kanal = (olay as CustomEvent<{ kanal?: string } | null>).detail?.kanal;
      setUyari(null);
      /* Mesajlar sayfasındayken pencere yok: konuşma sayfada açılır. */
      if (onPage) {
        if (kanal) router.push(`/panel/messages?sohbet=${encodeURIComponent(kanal)}`);
        return;
      }
      if (kanal) setAcilacak((onceki) => ({ kanal, n: (onceki?.n ?? 0) + 1 }));
      setMounted(true);
      setOpen(true);
    };
    window.addEventListener(MESAJLARI_AC_OLAYI, show);
    return () => window.removeEventListener(MESAJLARI_AC_OLAYI, show);
  }, [onPage, router]);

  useEffect(() => {
    const geldi = (olay: Event) => setUyari((olay as CustomEvent<{ kanal: string; baslik: string; metin: string }>).detail);
    window.addEventListener(MESAJ_GELDI_OLAYI, geldi);
    return () => window.removeEventListener(MESAJ_GELDI_OLAYI, geldi);
  }, []);

  useEffect(() => {
    if (!uyari) return;
    const zaman = window.setTimeout(() => setUyari(null), 8000);
    return () => window.clearTimeout(zaman);
  }, [uyari]);

  useEffect(() => {
    document.documentElement.classList.toggle("messages-drawer-open", open);
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !document.querySelector(".msg-sheet, .msg-lightbox")) setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.documentElement.classList.remove("messages-drawer-open");
    };
  }, [open]);

  /* Odak penceredeyken dışarı kaçmasın (components/odak-tuzagi):
     açılışta içeri al, kabuğu inert yap, kapanışta geri ver. */
  useOdakTuzagi(open, cekmeceRef, "msg-drawer-root");

  // Pencere üst çubuğun içinde çizilirse, çubuğun buzlu cam efekti
  // (backdrop-filter) fixed konumu çubuğa hapsediyor ve pencere ince bir
  // şerit olarak açılıyordu. Bu yüzden panelin köküne (.panel-root: tema
  // değişkenleri orada) portal ile taşınır. Yalnızca tarayıcıda, ilk
  // etkileşimden sonra (mounted) kurulur.
  const portalTarget = mounted ? document.querySelector(".panel-root") : null;

  const badge = unread ? <span className="panel-unread-badge">{unread > 99 ? "99+" : unread}</span> : null;
  const label = `Mesajlar${unread ? `, ${unread} okunmamış` : ""}`;

  return (
    <>
      {onPage ? (
        <Link className="panel-quick-action" href="/panel/messages" aria-current="page" aria-label={label}>
          <span className="panel-quick-icon" aria-hidden="true"><OsSimge ad="messages" boyut={20} /></span>
          <b>Mesajlar</b>
          {badge}
        </Link>
      ) : (
        <button
          className="panel-quick-action"
          type="button"
          // Fareyle üzerine gelince/odaklanınca pencere önceden kurulur;
          // böylece ilk açılışta da kayarak gelir.
          onPointerEnter={() => setMounted(true)}
          onFocus={() => setMounted(true)}
          onClick={() => {
            setMounted(true);
            setOpen(true);
          }}
          aria-label={label}
          aria-expanded={open}
          aria-controls="messages-drawer"
        >
          <span className="panel-quick-icon" aria-hidden="true"><OsSimge ad="messages" boyut={20} /></span>
          <b>Mesajlar</b>
          {badge}
        </button>
      )}
      {!onPage && portalTarget
        ? createPortal(
            <div className={`msg-drawer-root${open ? " is-open" : ""}`}>
              <button className="msg-drawer-backdrop" type="button" aria-label="Mesajları kapat" tabIndex={open ? 0 : -1} onClick={() => setOpen(false)} />
              {/* tabIndex -1: açılışta odak buraya alınıyor, ilk Tab
                  pencerenin kendi ilk kontrolüne geçiyor. */}
              <div ref={cekmeceRef} tabIndex={-1} id="messages-drawer" className="msg-drawer" role="dialog" aria-modal="true" aria-label="Mesajlar" inert={!open}>
                <MessagesApp init={init} variant="drawer" active={open} onClose={() => setOpen(false)} acilacak={acilacak} />
              </div>
            </div>,
            portalTarget,
          )
        : null}
      {/* Uyarı da kabuğun köküne taşınır: üst çubuğun buzlu camı fixed
          konumu kendine hapsediyor (yukarıdaki pencereyle aynı sebep). */}
      {uyari && !open && document.querySelector(".panel-root") ? createPortal(
        <div className="msg-uyari" role="status">
          <button
            type="button"
            className="msg-uyari-ac"
            onClick={() => window.dispatchEvent(new CustomEvent(MESAJLARI_AC_OLAYI, { detail: { kanal: uyari.kanal } }))}
          >
            <span className="msg-uyari-ikon" aria-hidden="true"><OsSimge ad="messages" boyut={18} /></span>
            <span className="msg-uyari-metin">
              <b>{uyari.baslik}</b>
              <span>{uyari.metin}</span>
            </span>
            <span className="msg-uyari-git">Aç</span>
          </button>
          <button type="button" className="msg-uyari-kapat" aria-label="Uyarıyı kapat" onClick={() => setUyari(null)}>×</button>
        </div>,
        document.querySelector(".panel-root") as Element,
      ) : null}
    </>
  );
}
