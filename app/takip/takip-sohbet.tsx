"use client";

import { Fragment, startTransition, useActionState, useEffect, useOptimistic, useRef, useState, type KeyboardEvent } from "react";
import { refreshCustomerFileMessages, sendCustomerFileMessage, type CustomerFileMessage, type CustomerMessageState } from "./actions";
import { formatDay, formatTime, IconArrowUp, IconChat } from "../durum/[slug]/status-view";

/*
  MÜŞTERİ ↔ EKİP YAZIŞMASI (13.12.2026'da takip-form.tsx'ten ayrıldı).
  /takip sonuç ekranı ve kurum portalının Mesajlar sekmesi aynı yazışmayı
  kullanıyor; iki kopya yazılsaydı biri 20 sn'lik yenilemeyi, iyimser
  balonu ya da "Bu mesaj silindi"yi kaçırırdı. Davranış taşınırken
  değişmedi.
*/
type ThreadMessage = CustomerFileMessage & { pending?: boolean };

const initialMessageState: CustomerMessageState = { error: null, success: null, messages: null };
const POLL_MS = 20000;

export function TakipSohbeti({ kod, ilkMesajlar, baslik, aciklama, odak = false }: {
  kod: string;
  ilkMesajlar: CustomerFileMessage[];
  baslik: string;
  aciklama: string;
  /** Sekmeye geçince yazma alanına odak (portal: "Operasyon ekibine yaz"). */
  odak?: boolean;
}) {
  const [liveMessages, setLiveMessages] = useState<ThreadMessage[]>(ilkMesajlar);
  const [messages, addOptimisticMessage] = useOptimistic(liveMessages, (current: ThreadMessage[], next: ThreadMessage) => [...current, next]);
  const [messageState, messageAction, messagePending] = useActionState(async (previous: CustomerMessageState, formData: FormData) => {
    const body = String(formData.get("body") ?? "").trim();
    if (body.length >= 2 && body.length <= 2000) {
      // Mesaj anında balon olarak görünür; sunucu yanıtıyla gerçeğiyle değişir.
      addOptimisticMessage({ sender_type: "customer", sender_name: "Siz", body, created_at: new Date().toISOString(), pending: true });
    }
    const next = await sendCustomerFileMessage(previous, formData);
    const fresh = next.messages;
    if (fresh) startTransition(() => setLiveMessages(fresh));
    return next;
  }, initialMessageState);

  const threadRef = useRef<HTMLDivElement>(null);
  const yaziRef = useRef<HTMLTextAreaElement>(null);
  const didInitialScroll = useRef(false);

  useEffect(() => {
    const timer = window.setInterval(async () => {
      if (document.hidden) return;
      const refreshed = await refreshCustomerFileMessages(kod);
      // Geçici bir hata boş liste döndürür; yazışmayı silmek yerine son hal korunur.
      setLiveMessages((current) => (refreshed.length || !current.length ? refreshed : current));
    }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [kod]);

  useEffect(() => {
    const thread = threadRef.current;
    if (!thread) return;
    const smooth = didInitialScroll.current && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    thread.scrollTo({ top: thread.scrollHeight, behavior: smooth ? "smooth" : "auto" });
    didInitialScroll.current = true;
  }, [messages.length]);

  useEffect(() => {
    if (odak) yaziRef.current?.focus({ preventScroll: false });
  }, [odak]);

  const onComposerKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      event.currentTarget.form?.requestSubmit();
    }
  };

  const thread = messages.map((message, index) => {
    const day = formatDay(message.created_at);
    const sameGroup = (other?: ThreadMessage) =>
      !!other && other.sender_type === message.sender_type && other.sender_name === message.sender_name && formatDay(other.created_at) === day;
    const previous = messages[index - 1];
    return {
      message,
      day,
      showDay: !previous || formatDay(previous.created_at) !== day,
      isFirst: !sameGroup(previous),
      isLast: !sameGroup(messages[index + 1]),
    };
  });

  return (
    <section className="trk-card trk-chat" aria-labelledby="trk-chat-title">
      <div className="trk-chat-head">
        <span className="trk-chat-avatar" aria-hidden="true"><IconChat /></span>
        <div>
          <h2 id="trk-chat-title">{baslik}</h2>
          <p>{aciklama}</p>
        </div>
        <span className="trk-count">{liveMessages.length} mesaj</span>
      </div>

      <div className="trk-thread" ref={threadRef} role="log" aria-live="polite" aria-label="Dosya mesajları" tabIndex={0}>
        {thread.length ? thread.map(({ message, day, showDay, isFirst, isLast }, index) => {
          const mine = message.sender_type === "customer";
          const className = ["trk-msg", mine && "is-mine", isFirst && "is-first", isLast && "is-last", message.pending && "is-pending", message.deleted && "is-silindi"].filter(Boolean).join(" ");
          return (
            <Fragment key={`${message.created_at}-${index}`}>
              {showDay ? <p className="trk-day">{day}</p> : null}
              <div className={className}>
                {!mine && isFirst ? <span className="trk-msg-sender" aria-hidden="true">{message.sender_name}</span> : null}
                <p className="trk-bubble"><span className="trk-sr">{mine ? "Siz" : message.sender_name}: </span>{message.deleted ? <em>Bu mesaj silindi</em> : message.body}{message.edited && !message.deleted ? <small className="trk-duzenlendi"> · Düzenlendi</small> : null}</p>
                {isLast ? (
                  <time className="trk-msg-time" dateTime={message.created_at}>{message.pending ? "Gönderiliyor…" : formatTime(message.created_at)}</time>
                ) : null}
              </div>
            </Fragment>
          );
        }) : (
          <div className="trk-thread-empty">
            <span aria-hidden="true"><IconChat size={24} /></span>
            <b>Henüz mesaj yok</b>
            <p>Dosyanızla ilgili ilk sorunuzu aşağıdan iletebilirsiniz.</p>
          </div>
        )}
      </div>

      <form action={messageAction} className="trk-composer">
        <input type="hidden" name="tracking_code" value={kod} />
        <label className="trk-sr" htmlFor="trk-message">Mesajınız</label>
        <div className="trk-composer-row">
          <div className="trk-composer-input">
            <textarea
              ref={yaziRef}
              id="trk-message"
              name="body"
              rows={1}
              required
              minLength={2}
              maxLength={2000}
              placeholder="Mesajınızı yazın…"
              aria-describedby="trk-composer-note"
              onKeyDown={onComposerKeyDown}
            />
          </div>
          <button type="submit" className="trk-send" disabled={messagePending} aria-label={messagePending ? "Gönderiliyor" : "Mesajı gönder"}>
            {messagePending ? <span className="trk-spinner" aria-hidden="true" /> : <IconArrowUp />}
          </button>
        </div>
        <p id="trk-composer-note" className="trk-composer-note">Yanıtınız bu ekranda görüntülenecektir.</p>
        {messageState.error ? <p className="trk-inline-error" role="alert">{messageState.error}</p> : null}
        {messageState.success && !messagePending ? <p className="trk-inline-success" role="status">{messageState.success}</p> : null}
      </form>
    </section>
  );
}
