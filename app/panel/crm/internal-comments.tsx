import { getPanelContext } from "@/lib/panel-context";
import { istanbulDateTime } from "@/lib/istanbul-date";
import { addInternalComment } from "./actions";
import { InternalCommentItem, YorumSatiri } from "./internal-comment-item";
import { YorumYazAlani } from "./yorum-yaz-alani";
import "./yorum-cekmecesi.css";

type ContextType = "request" | "proposal" | "contract" | "operation";
type Comment = {
  id: string;
  body: string;
  context_type: ContextType;
  created_by: string;
  created_at: string;
  edited_at: string | null;
};

const contextNames: Record<ContextType, string> = {
  request: "Talep",
  proposal: "Teklif",
  contract: "Sözleşme",
  operation: "Operasyon",
};

export async function InternalComments({
  opportunityId,
  contextType,
  contextId,
  gorunum = "kart",
}: {
  opportunityId: string;
  contextType: ContextType;
  contextId: string;
  /*
    SOHBET GÖRÜNÜMÜ. Operasyon iş detayında kurum içi yorumlar müşteri
    mesajlarının yanında duruyor; ikisi aynı işi yapıp farklı
    göründüğünde hangisinin müşteriye gittiği karışıyor. "sohbet"te
    sıra eskiden yeniye ve yazma alanı altta — mesajlaşma uygulaması
    nerede durduğunu öğrenmek gerekmeyen tek kalıp. CRM sayfaları
    "kart" ile olduğu gibi kalıyor.

    AKIŞ GÖRÜNÜMÜ (talep detayı, 2026-10): yorumlar bir sekmenin içinde;
    sekme zaten "Yorumlar" diyor. Kendi başlığı ("Kurum içi · gizli /
    Görüşme ve yorum geçmişi" + açıklama) ve kesik çizgili büyük boş
    kutusu tekrar ediyordu; burada yok, yazma alanı üstte.
  */
  /*
    SEKME GÖRÜNÜMÜ (02.12.2026, CRM detayının "Yorumlar" sekmesi): ana
    alanın genişliğinde; üstte "Yorum yaz" (yorum-yaz-alani.tsx: taslak
    başarısız gönderimde korunur), altta yazarın tam adı, tarih ve saat.
  */
  /*
    ÇEKMECE GÖRÜNÜMÜ (07.12.2026, iş detayının yorum çekmecesi): geçmiş
    başlığın hemen altından başlıyor (en yeni üstte), her yorum tek blok:
    yazar · zaman, altında metin; Düzenle / Sil satırın ⋯ menüsünde
    (eskiden her yorumun altında kırmızı "Sil" düğmesi duruyordu). Yetki
    aynı: düzenleme yazara, silme yazara ya da crm.yorum.yonet'e. Yazma
    alanı altta sabit, düğmesi "Yorum ekle".
  */
  gorunum?: "kart" | "sohbet" | "akis" | "sekme" | "cekmece";
}) {
  const { supabase, membership, userId, izin } = await getPanelContext();
  const { data, error } = await supabase
    .from("crm_internal_comments")
    .select("id,body,context_type,created_by,created_at,edited_at")
    .eq("organization_id", membership.organization_id)
    .eq("opportunity_id", opportunityId)
    .order("created_at", { ascending: gorunum === "sohbet" });
  if (error) throw new Error("Kurum içi yorumlar okunamadı: " + error.message);

  const comments = (data ?? []) as Comment[];
  const authorIds = [...new Set([...comments.map((comment) => comment.created_by), userId])];
  const [{ data: employees }, { data: profiles }] = await Promise.all([
    supabase
      .from("hr_employees")
      .select("user_id,full_name,job_title")
      .eq("organization_id", membership.organization_id)
      .in("user_id", authorIds),
    supabase.from("profiles").select("id,full_name").in("id", authorIds),
  ]);
  const profileNames = new Map((profiles ?? []).map((profile) => [profile.id, profile.full_name]));
  const employeeNames = new Map((employees ?? []).map((employee) => [employee.user_id, employee.full_name]));
  const employeeTitles = new Map((employees ?? []).map((employee) => [employee.user_id, employee.job_title]));
  const authorName = (authorId: string) => employeeNames.get(authorId) || profileNames.get(authorId) || "Ad soyad bilgisi eksik";
  const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toLocaleUpperCase("tr-TR")).join("") || "--";
  const currentAuthorName = authorName(userId);
  // Yönetici başkasının yorumunu silebilir ama düzenleyemez.
  const isManager = izin("crm.yorum.yonet");

  if (gorunum === "cekmece") {
    return (
      <section className="ic-cekmece" aria-label="Kurum içi yorumlar">
        <ol className="ic-cekmece-liste">
          {comments.map((comment) => {
            const name = authorName(comment.created_by);
            return (
              <li key={comment.id}>
                <i className="ic-cekmece-avatar" aria-hidden="true">{initials(name)}</i>
                <YorumSatiri
                  ad={comment.created_by === userId ? `${name} (siz)` : name}
                  zaman={istanbulDateTime(comment.created_at, { dateStyle: "medium", timeStyle: "short" })}
                  zamanDamga={comment.created_at}
                  commentId={comment.id}
                  body={comment.body}
                  opportunityId={opportunityId}
                  contextType={contextType}
                  contextId={contextId}
                  editedAt={comment.edited_at}
                  canEdit={comment.created_by === userId}
                  canDelete={comment.created_by === userId || isManager}
                />
              </li>
            );
          })}
          {!comments.length ? <li className="ic-cekmece-bos">Henüz yorum yok. Müşteriyle konuşulanları buraya yazın; yalnızca ekip görür.</li> : null}
        </ol>
        <form action={addInternalComment} className="ic-cekmece-yaz">
          <input type="hidden" name="opportunity_id" value={opportunityId} />
          <input type="hidden" name="context_type" value={contextType} />
          <input type="hidden" name="context_id" value={contextId} />
          <textarea name="body" required maxLength={4000} rows={2} aria-label={`${currentAuthorName} adına kurum içi yorum (yalnızca ekip görür)`} placeholder="Yorum yazın… Yalnızca ekip görür." />
          <button className="panel-primary" type="submit">Yorum ekle</button>
        </form>
      </section>
    );
  }

  return (
    <section className={`panel-card crm-internal-comments${gorunum === "sohbet" ? " ic-sohbet" : gorunum === "akis" || gorunum === "sekme" ? " ic-akis" : ""}${gorunum === "sekme" ? " ic-sekme" : ""}`}>
      {gorunum === "akis" || gorunum === "sekme" ? null : <div className="crm-internal-comments-head">
        <div>
          <small className="panel-kicker">KURUM İÇİ · GİZLİ</small>
          <h2>Görüşme ve Yorum Geçmişi</h2>
          <p>Talep, teklif ve sözleşme boyunca aynı kayıt zincirinde devam eder. Müşteri ekranında gösterilmez.</p>
        </div>
        <span className="crm-internal-comment-count">{comments.length} yorum</span>
      </div>}

      {gorunum === "sekme" ? (
        <YorumYazAlani opportunityId={opportunityId} contextType={contextType} contextId={contextId} yazar={currentAuthorName} basHarf={initials(currentAuthorName)} />
      ) : <form action={addInternalComment} className="crm-internal-comment-form">
        <input type="hidden" name="opportunity_id" value={opportunityId} />
        <input type="hidden" name="context_type" value={contextType} />
        <input type="hidden" name="context_id" value={contextId} />
        <div className="crm-internal-comment-composer-avatar" aria-hidden="true">{initials(currentAuthorName)}</div>
        <div className="crm-internal-comment-composer">
          {/* Akış görünümünde yazan kişi avatarda; "… adına kurum içi not" tekrar etmez. */}
          {gorunum === "akis" ? null : (
            <label htmlFor={`internal-comment-${contextId}`}>
              <strong>{currentAuthorName}</strong>
              <span>adına kurum içi not</span>
            </label>
          )}
          <textarea id={`internal-comment-${contextId}`} name="body" required maxLength={4000} aria-label={`${currentAuthorName} adına kurum içi not`} placeholder="Müşteriyle ne konuşuldu? Müşteri ne söyledi? Bir sonraki adımı ekleyin…" />
          <div>
            <small>{gorunum === "akis" ? "Yalnızca ekibiniz görür" : "Yalnızca kurum içinde görünür"}</small>
            <button className="panel-primary" type="submit">{gorunum === "akis" ? "Kaydet" : "Yorumu Kaydet"}</button>
          </div>
        </div>
      </form>}

      <div className="crm-internal-comment-list">
        {comments.map((comment) => {
          const name = authorName(comment.created_by);
          // Sohbet görünümü kendi notlarını sağa yaslıyor (CSS); kart
          // görünümünde bu veri okunmuyor.
          return <article key={comment.id} data-benim={comment.created_by === userId ? "evet" : undefined}>
            <div className="crm-internal-comment-avatar" aria-hidden="true">{initials(name)}</div>
            <div className="crm-internal-comment-content">
              <div className="crm-internal-comment-meta">
                <div>
                  <strong>{name}</strong>
                  {employeeTitles.get(comment.created_by) ? <small>{employeeTitles.get(comment.created_by)}</small> : null}
                </div>
                <span>{contextNames[comment.context_type]}</span>
                <time dateTime={comment.created_at}>{istanbulDateTime(comment.created_at, { dateStyle: "medium", timeStyle: "short" })}</time>
              </div>
              <InternalCommentItem
                commentId={comment.id}
                body={comment.body}
                opportunityId={opportunityId}
                contextType={contextType}
                contextId={contextId}
                editedAt={comment.edited_at}
                canEdit={comment.created_by === userId}
                canDelete={comment.created_by === userId || isManager}
              />
            </div>
          </article>;
        })}
        {!comments.length
          ? gorunum === "akis" || gorunum === "sekme"
            ? <p className="ic-akis-bos">Henüz yorum yok. Müşteriyle konuşulanları buraya yazın; yalnızca kurum içinde görünür.</p>
            : <p className="panel-empty">Henüz kurum içi yorum bulunmuyor. İlk görüşme notunu ekleyin.</p>
          : null}
      </div>
    </section>
  );
}
