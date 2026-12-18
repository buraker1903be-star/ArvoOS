import { test } from "node:test";
import assert from "node:assert/strict";
import { arsivBelgeAdresi, arsivListeAdresi, belgeTuru, eskiBelgeAdresi } from "../../lib/arsiv-adresleri";
import { eskiPanelAdresi } from "../../lib/panel-eski-adresler";

const ID = "abab1000-0000-4000-8000-000000000011";

test("arşiv: tür eşlemesi iki yönde", () => {
  assert.equal(belgeTuru("teklifler"), "proposal");
  assert.equal(belgeTuru("sozlesmeler"), "contract");
  assert.equal(belgeTuru("proposal"), null);
  assert.equal(belgeTuru("constructor"), null, "nesnenin kendi alanı tür sayılmaz");
  assert.equal(arsivListeAdresi("contract"), "/panel/arsiv/sozlesmeler");
  assert.equal(arsivBelgeAdresi("proposal", ID, "preview"), `/panel/arsiv/teklifler/${ID}/preview`);
});

test("arşiv: eski Dokümanlar listesi ilgili alt menüye, sorgu korunur", () => {
  assert.equal(eskiBelgeAdresi({ pathname: "/panel/documents" }), "/panel/arsiv/teklifler");
  assert.equal(eskiBelgeAdresi({ pathname: "/panel/documents/", search: "?tab=teklifler" }), "/panel/arsiv/teklifler");
  assert.equal(eskiBelgeAdresi({ pathname: "/panel/documents", search: "?tab=sozlesmeler&status=signed&search=Ada&sayfa=2" }),
    "/panel/arsiv/sozlesmeler?status=signed&search=Ada&sayfa=2");
});

test("arşiv: eski belge adresleri (yaşam döngüsü, önizleme, PDF, erişim geçmişi)", () => {
  assert.equal(eskiBelgeAdresi({ pathname: `/panel/documents/proposal/${ID}` }), `/panel/arsiv/teklifler/${ID}`);
  assert.equal(eskiBelgeAdresi({ pathname: `/panel/documents/contract/${ID}/preview` }), `/panel/arsiv/sozlesmeler/${ID}/preview`);
  assert.equal(eskiBelgeAdresi({ pathname: `/panel/documents/contract/${ID}/pdf` }), `/panel/arsiv/sozlesmeler/${ID}/pdf`);
  assert.equal(eskiBelgeAdresi({ pathname: `/panel/documents/contract/${ID}/access-logs`, search: "tur=pdf_download" }),
    `/panel/arsiv/sozlesmeler/${ID}/access-logs?tur=pdf_download`);
  assert.equal(eskiBelgeAdresi({ pathname: "/panel/documents/fatura/x" }), "/panel/arsiv/teklifler", "bilinmeyen tür listeye");
  assert.equal(eskiBelgeAdresi({ pathname: `/panel/documents/contract/${ID}/sil` }), "/panel/arsiv/sozlesmeler", "bilinmeyen alt sayfa listeye");
  assert.equal(eskiBelgeAdresi({ pathname: "/panel/documents/contract/%E0%A4%A" }), "/panel/arsiv/sozlesmeler/%25E0%25A4%25A", "bozuk kodlama düşürmez");
  assert.equal(eskiBelgeAdresi({ pathname: "/panel/documentsx" }), null);
  assert.equal(eskiBelgeAdresi({ pathname: "/panel/crm" }), null);
});

test("arşiv: ara katmanın eski adres kuralı belge adreslerini de çeviriyor", () => {
  assert.equal(eskiPanelAdresi({ pathname: "/panel/documents", search: "?tab=sozlesmeler" }), "/panel/arsiv/sozlesmeler");
  assert.equal(eskiPanelAdresi({ pathname: `/panel/documents/proposal/${ID}/preview` }), `/panel/arsiv/teklifler/${ID}/preview`);
});
