"use server";

import { flashSuccess, runPanelAction } from "@/lib/panel-action";
import { sendThroughGateway } from "@/lib/whatsapp-gateway";
import { loadConversation } from "@/lib/whatsapp-inbox";
import { markDocumentShared } from "./document-share-actions";
import { belgeAlicisi, belgeyiWhatsappIlet, type Tur } from "./whatsapp-belge-iletimi";

/*
  Teklif ve sözleşmeyi müşteriye WhatsApp'tan göndermek.

  Eskiden düğme `wa.me/?text=...` açıyordu: personel WhatsApp Web'e düşüyor,
  numarayı elle seçiyor, mesajı elle yapıştırıyordu. Üç sonucu vardı —
  gönderim kaydı hiç tutulmuyordu ("gitti mi" sorusunun yanıtı yoktu),
  yanlış kişiye gitmesi çok kolaydı, ve mesaj personelin kendi telefon
  numarasından gidiyordu, kurumun numarasından değil.

  Artık mesaj kapıdan geçiyor (lib/whatsapp-gateway.ts): tek yerde anahtar,
  tek yerde kayıt. Gönderilen mesaj CRM → WhatsApp ekranında da görünüyor.

  META KURALI iki yol dayatıyor:
    - Müşteri son 24 saatte yazdıysa serbest metin gider; e-postayla aynı
      metni yolluyoruz, bağlantı içinde.
    - Yazmadıysa yalnızca ONAYLI ŞABLON gider. Şablonda bağlantı dinamik
      URL düğmesinde; oraya yalnızca paylaşım anahtarı gönderiliyor, tabanı
      Meta'da sabit (app/b/kisa-baglanti.ts bunu kurumun alan adına taşır).

  Şablon henüz onaylı değilse Meta 132001 döndürür ve kullanıcı bunu
  ekranda okur. Sessizce e-postaya ya da wa.me'ye düşmüyoruz: "gönderdim"
  sanıp beklemek, hiç göndermemekten kötü.
*/

/*
  Gönderimin kendisi whatsapp-belge-iletimi.ts'te (02.12.2026'da ayrıldı,
  gerekçe orada). Teklif burada taslaktan çıkıyor; sözleşme taslağı ise
  YALNIZCA gönderim kontrollerinden çıkıyor (markDocumentShared sözleşme
  taslağına dokunmuyor), yani buradan gelen sözleşme zaten gönderilmiş
  olan, mesaj bir hatırlatma.
*/
async function belgeyiWhatsappGonder__impl(kind: Tur, token: string) {
  const { musteri, sablonla } = await belgeyiWhatsappIlet(kind, token);
  // Yalnızca mesaj gerçekten gittiğinde taslaktan çıkar.
  await markDocumentShared(kind, token);

  await flashSuccess(sablonla ? `WhatsApp'tan gönderildi (onaylı şablon): ${musteri}` : `WhatsApp'tan gönderildi: ${musteri}`);
}

export async function belgeyiWhatsappGonder(kind: Tur, token: string): Promise<void> {
  await runPanelAction(() => belgeyiWhatsappGonder__impl(kind, token));
}


/*
  Belgeyle ilgili serbest metin gönderimi (takip kodu, ek protokol
  hatırlatması…).

  Bunlar teklif/sözleşmenin kendisi değil, onunla ilgili ikincil mesajlar
  ve her birinin ayrı bir onaylı şablonu yok. Bu yüzden yalnızca 24 saatlik
  pencere içinde gidiyorlar; pencere kapalıyken sebebini söyleyip
  duruyoruz. Sessizce wa.me'ye düşmüyoruz — kullanıcı gönderdiğini sanıp
  beklerdi.

  Metin ekrandan geliyor çünkü her çağrı yerinin kendi cümlesi var; ama
  ALICI ekrandan gelmiyor, belgeden okunuyor: numarayı istemciden almak,
  ekranı değiştirebilen birinin mesajı istediği numaraya yollaması demekti.
*/
async function belgeMetniGonder__impl(kind: Tur, token: string, metin: string) {
  const govde = String(metin ?? "").trim();
  if (!govde) throw new Error("Gönderilecek metin boş.");

  const hedef = await belgeAlicisi(kind, token);
  if (hedef.yol !== "panel") {
    throw new Error(
      "Panelden göndermek için kendi WhatsApp Business numaranızı bağlayın (Ayarlar → Entegrasyonlar).",
    );
  }

  const { windowOpen } = await loadConversation(hedef.organizationId, hedef.telefon);
  if (!windowOpen) {
    throw new Error(
      "Müşteri son 24 saatte yazmadığı için serbest metin gönderilemiyor (Meta kuralı). " +
        "Bu mesajın onaylı şablonu yok; müşteri size yazdığında gönderebilirsiniz.",
    );
  }

  const sonuc = await sendThroughGateway({
    product: "arvoos",
    organizationId: hedef.organizationId,
    sender: "organization",
    messages: [{ to: hedef.telefon, text: govde, ref: hedef.belgeId }],
  });

  const ilk = sonuc.results[0];
  if (!ilk?.sent) throw new Error(ilk?.error ?? "Mesaj gönderilemedi.");

  await flashSuccess(`WhatsApp'tan gönderildi: ${hedef.musteriAdi || hedef.telefon}`);
}

export async function belgeMetniGonder(kind: Tur, token: string, metin: string): Promise<void> {
  await runPanelAction(() => belgeMetniGonder__impl(kind, token, metin));
}
