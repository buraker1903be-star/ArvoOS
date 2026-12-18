"use client";

import { useState, type ReactNode } from "react";
import { deleteInternalComment, updateInternalComment } from "./actions";
import { ConfirmDeleteButton } from "../accounts/confirm-delete-button";
import { AcilirMenu } from "../components/acilir-menu";
import { SimgeUcNokta } from "../components/konsol-simgeler";
import "./yorum-cekmecesi.css";

/**
 * Bir kurum içi yorumun gövdesi ve işlemleri.
 *
 * Düzenleme yerinde açılıyor (ayrı pencere değil): not genelde tek
 * cümlelik bir düzeltme oluyor, pencere açıp kapatmak fazla adım.
 *
 * Yetki dağılımı:
 *   - Düzenle: yalnızca yorumun yazarı. Başkasının ağzından not
 *     değiştirmek kaydın güvenilirliğini bozar.
 *   - Sil: yazarın kendisi ya da yönetici.
 * Aynı kural veritabanında RLS politikalarıyla da uygulanıyor; buradaki
 * kontrol sadece arayüzü sadeleştirmek için.
 */
export function InternalCommentItem({
  commentId,
  body,
  opportunityId,
  contextType,
  contextId,
  canEdit,
  canDelete,
  editedAt,
}: {
  commentId: string;
  body: string;
  opportunityId: string;
  contextType: string;
  contextId: string;
  canEdit: boolean;
  canDelete: boolean;
  editedAt: string | null;
}) {
  const [editing, setEditing] = useState(false);

  const hidden = (
    <>
      <input type="hidden" name="comment_id" value={commentId} />
      <input type="hidden" name="opportunity_id" value={opportunityId} />
      <input type="hidden" name="context_type" value={contextType} />
      <input type="hidden" name="context_id" value={contextId} />
    </>
  );

  if (editing && canEdit) {
    return (
      <form
        className="crm-internal-comment-edit"
        action={async (formData: FormData) => {
          /* Hata bildirimle çıkar ve düzenleme açık kalır (eskiden hata sayfanın hata ekranını açıyordu). */
          if (await updateInternalComment(formData)) setEditing(false);
        }}
      >
        {hidden}
        <textarea name="body" defaultValue={body} rows={4} required autoFocus />
        <div className="crm-internal-comment-edit-actions">
          <button type="button" className="panel-secondary" onClick={() => setEditing(false)}>
            Vazgeç
          </button>
          <button className="panel-primary">Kaydet</button>
        </div>
      </form>
    );
  }

  return (
    <>
      <p>
        {body}
        {editedAt ? <em className="crm-internal-comment-edited">düzenlendi</em> : null}
      </p>
      {canEdit || canDelete ? (
        <div className="crm-internal-comment-actions">
          {canEdit ? (
            <button type="button" className="panel-secondary" onClick={() => setEditing(true)}>
              Düzenle
            </button>
          ) : null}
          {canDelete ? (
            <form action={deleteInternalComment}>
              {hidden}
              <ConfirmDeleteButton label="Sil" confirmMessage="Bu yorum kalıcı olarak silinsin mi?" />
            </form>
          ) : null}
        </div>
      ) : null}
    </>
  );
}

/*
  ÇEKMECE SATIRI (07.12.2026, iş detayının yorum çekmecesi). Aynı yetki
  dağılımı (yukarıdaki not), işlemler satırın ⋯ menüsünde: eskiden her
  yorumun altında Düzenle ve kırmızı Sil düğmeleri duruyor, listeyi iki
  katına çıkarıyordu. Silme menünün içinde iki adımlı.
*/
export function YorumSatiri({
  ad, zaman, zamanDamga, commentId, body, opportunityId, contextType, contextId, canEdit, canDelete, editedAt,
}: {
  ad: string;
  zaman: string;
  zamanDamga: string;
  commentId: string;
  body: string;
  opportunityId: string;
  contextType: string;
  contextId: string;
  canEdit: boolean;
  canDelete: boolean;
  editedAt: string | null;
}) {
  const [editing, setEditing] = useState(false);
  const hidden = (
    <>
      <input type="hidden" name="comment_id" value={commentId} />
      <input type="hidden" name="opportunity_id" value={opportunityId} />
      <input type="hidden" name="context_type" value={contextType} />
      <input type="hidden" name="context_id" value={contextId} />
    </>
  );
  return (
    <div className="ic-cekmece-govde">
      <p className="ic-cekmece-ust">
        <b>{ad}</b>
        <time dateTime={zamanDamga}>{zaman}</time>
        {editedAt ? <em>Düzenlendi</em> : null}
      </p>
      {editing && canEdit ? (
        <form
          className="ic-cekmece-duzenle"
          action={async (formData: FormData) => {
            if (await updateInternalComment(formData)) setEditing(false);
          }}
        >
          {hidden}
          <textarea name="body" defaultValue={body} rows={3} required autoFocus aria-label="Yorumu düzenle" />
          <div>
            <button type="button" className="panel-secondary" onClick={() => setEditing(false)}>Vazgeç</button>
            <button className="panel-primary">Kaydet</button>
          </div>
        </form>
      ) : (
        <p className="ic-cekmece-metin">{body}</p>
      )}
      {(canEdit || canDelete) && !editing ? (
        <AcilirMenu etiket="Yorum seçenekleri" tetik={<SimgeUcNokta />}>
          {(kapat) => <YorumMenuIcerigi hidden={hidden} canEdit={canEdit} canDelete={canDelete} duzenle={() => { kapat(); setEditing(true); }} />}
        </AcilirMenu>
      ) : null}
    </div>
  );
}

function YorumMenuIcerigi({ hidden, canEdit, canDelete, duzenle }: { hidden: ReactNode; canEdit: boolean; canDelete: boolean; duzenle: () => void }) {
  const [silOnayi, setSilOnayi] = useState(false);
  if (silOnayi) {
    return (
      <form action={deleteInternalComment} className="ic-cekmece-sil-onay">
        {hidden}
        <span>Bu yorum kalıcı olarak silinsin mi?</span>
        <div>
          <button type="button" className="panel-secondary" onClick={() => setSilOnayi(false)}>Vazgeç</button>
          <button type="submit" className="panel-danger">Sil</button>
        </div>
      </form>
    );
  }
  return (
    <>
      {canEdit ? <button type="button" role="menuitem" className="os-menu-item" onClick={duzenle}>Düzenle</button> : null}
      {canDelete ? <button type="button" role="menuitem" className="os-menu-item is-danger" onClick={() => setSilOnayi(true)}>Sil</button> : null}
    </>
  );
}

