import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  dogrulamaOzeti, donemBelgesiNedeni, incelemeleriOku, kaynakDonemi, kuralDegeri, kuralKumesi, onayEngeli, ozetYazisi, setDurumu,
} from "../../lib/docentlik/kriter-durumu.ts";
import type { KaynakSonucu, KaynakDurumu } from "../../lib/docentlik/kaynak-denetimi.ts";
import type { KriterKurallari } from "../../lib/docentlik/puan.ts";

/* 14.12.2026: Kriter setleri sekmesinin ilk ekranı — set durumu, kural kümeleri ve onay engeli. */
const URL = "https://www.uak.gov.tr/documents/x.pdf";
const belge = (d?: string) => ({ belge: { ad: "Tablo 10", tablo_url: URL, ...(d ? { hazirlanan_donem: d } : {}) } });
const set = (o: Partial<{ tur: string; durum: string; donem: string; donem_belgesi_url: string | null; kurallar: unknown }>) =>
  ({ tur: "resmi", durum: "taslak", donem: "2027-03", donem_belgesi_url: URL, kurallar: belge("2027-03"), ...o });
const sonuc = (yer: string, durum: KaynakDurumu, belirsiz?: string): KaynakSonucu => ({
  yer, etiket: yer, sayilar: [], durum, aciklama: null, bulunduguSayfa: null, eksikSayilar: [],
  kaynak: { url: URL, sayfa: 1, bent: "Madde 1", alinti: "en az doksan (90) puan", ...(belirsiz ? { belirsiz } : {}) },
});

describe("set durumu", () => {
  test("demo tür → Deneme; onaylı → Onaylı; geri çekilmiş → Eski sürüm", () => {
    assert.equal(setDurumu(set({ tur: "demo", donem_belgesi_url: null })), "deneme");
    assert.equal(setDurumu(set({ durum: "dogrulandi" })), "onayli");
    assert.equal(setDurumu(set({ durum: "geri_cekildi" })), "eski");
  });

  test("Mart 2027 seti Ekim 2026 belgesinden → Dönem belgesi bekleniyor; hedef ve kaynak dönem ayrı yazılır", () => {
    const s = set({ kurallar: belge("2026-10") });
    assert.equal(setDurumu(s), "donem_belgesi");
    assert.equal(kaynakDonemi(s), "2026-10");
    assert.match(donemBelgesiNedeni(s)!, /Ekim 2026 belgesinden hazırlandı; hedef dönem Mart 2027/);
    assert.match(onayEngeli(s, null)!, /Mart 2027 belgesi doğrulanmadan gerçek aday puanlamasında kullanılamaz/);
  });

  test("dönem belgesi adresi yoksa da Dönem belgesi bekleniyor", () => {
    const s = set({ donem_belgesi_url: null, kurallar: belge() });
    assert.equal(setDurumu(s), "donem_belgesi");
    assert.equal(kaynakDonemi(s), null);
    assert.match(donemBelgesiNedeni(s)!, /henüz yüklenmedi/);
  });

  test("dönemle eşleşen belgeli taslak → Uzman incelemesi bekleniyor", () => {
    assert.equal(setDurumu(set({})), "uzman_incelemesi");
    assert.equal(setDurumu(set({ kurallar: belge() })), "uzman_incelemesi");
  });
});

describe("kural kümeleri", () => {
  test("henüz incelenmemiş ya da kaynağı eksik kural Sorunlu/Uyuşmazlık SAYILMAZ, inceleme bekler", () => {
    assert.equal(kuralKumesi(sonuc("a", "tamam"), undefined), "inceleme");
    assert.equal(kuralKumesi(sonuc("a", "belge_yok"), undefined), "inceleme");
    assert.equal(kuralKumesi(sonuc("a", "alinti_yok"), undefined), "inceleme");
  });

  test("belge kuralı doğrulamıyorsa ya da uzman uyuşmuyor dediyse Uyuşmazlık", () => {
    assert.equal(kuralKumesi(sonuc("a", "alinti_sayfada_yok"), undefined), "uyusmazlik");
    assert.equal(kuralKumesi(sonuc("a", "sayi_alintida_yok"), { karar: "uygun" }), "uyusmazlik");
    assert.equal(kuralKumesi(sonuc("a", "tamam"), { karar: "uyusmaz", notu: "90 değil 100" }), "uyusmazlik");
  });

  test("Doğrulandı = otomatik denetim tamam VE uzman uygun", () => {
    assert.equal(kuralKumesi(sonuc("a", "tamam"), { karar: "uygun" }), "dogrulandi");
    assert.equal(kuralKumesi(sonuc("a", "belge_yok"), { karar: "uygun" }), "inceleme");
  });

  test("özet ve onay engeli: eksik → belirsiz/incelenmemiş → hazır", () => {
    const r = [sonuc("a", "tamam"), sonuc("b", "tamam", "sütun kaymış"), sonuc("c", "belge_yok")];
    let o = dogrulamaOzeti(r, {});
    assert.deepEqual(o, { toplam: 3, dogrulandi: 0, inceleme: 3, uyusmazlik: 0, belirsiz: 1, incelenmemis: 3, eksik: 1 });
    assert.match(onayEngeli(set({}), o)!, /1 kuralın kaynağı eksik/);
    o = dogrulamaOzeti(r.slice(0, 2), { a: { karar: "uygun" } });
    assert.match(onayEngeli(set({}), o)!, /1 kural uzman incelemesi bekliyor \(1 belirsiz ya da çelişkili değer\)/);
    o = dogrulamaOzeti(r.slice(0, 2), { a: { karar: "uygun" }, b: { karar: "uygun" } });
    assert.equal(onayEngeli(set({}), o), null);
    assert.equal(ozetYazisi(o), "2/2 doğrulandı");
    o = dogrulamaOzeti(r.slice(0, 2), { a: { karar: "uygun" }, b: { karar: "uyusmaz" } });
    assert.match(onayEngeli(set({}), o)!, /1 kuralda belgeyle uyuşmazlık var/);
    assert.equal(ozetYazisi(o), "1/2 doğrulandı · 1 uyuşmazlık");
  });

  test("bozuk inceleme kaydı 'uygun' sayılmaz", () => {
    assert.deepEqual(incelemeleriOku({ a: { karar: "evet" }, b: "uygun", c: { karar: "uygun", ad: "Selin" } }), { c: { karar: "uygun", notu: null, ad: "Selin", at: null } });
    assert.deepEqual(incelemeleriOku(null), {});
    assert.deepEqual(incelemeleriOku([]), {});
  });
});

describe("kuralın değeri", () => {
  const k = {
    maddeler: [{ kod: "m1", ad: "Makale", tavan: null }, { kod: "m3", ad: "Kitap", tavan: 20 }],
    yayin_puanlari: [{ madde: "m1", puan: 30, ad: "Q1", turler: [], indeksler: [] }],
    grup_tavanlari: { m3_gh: 5 },
    ortak_yazarlik: { kural: "baslica", turler: [], iki_baslica: 0.8, iki_diger: 0.5, cok_baslica: 0.5, cok_diger_toplam: 0.5 },
    sayilan_durumlar: [], atif: { madde: "m5", wos: 3, scopus: 3, bkci: 2, trd: 2, diger: 1 },
    faaliyetler: [{ alan: "ders_yariyil", madde: "m9", puan: 2, blok: 4 }],
    kosullar: [{ kod: "K1", ad: "Asgari", aciklama: "En az 90 puan", olcut: { tur: "doktora_unvani" } }],
  } as unknown as KriterKurallari;
  test("her yer türü okunur yazılır", () => {
    assert.equal(kuralDegeri(k, "madde:m1"), "Tavan yok");
    assert.equal(kuralDegeri(k, "madde:m3"), "En çok 20 puan");
    assert.equal(kuralDegeri(k, "yayin:1"), "30 puan");
    assert.equal(kuralDegeri(k, "faaliyet:ders_yariyil"), "2 puan · her 4 için");
    assert.equal(kuralDegeri(k, "grup:m3_gh"), "Alt tavan en çok 5 puan");
    assert.match(kuralDegeri(k, "ortak_yazarlik"), /başlıca 0,8, diğer 0,5/);
    assert.match(kuralDegeri(k, "atif"), /WoS 3/);
    assert.equal(kuralDegeri(k, "kosul:K1"), "En az 90 puan");
    assert.equal(kuralDegeri(k, "madde:yok"), "—");
  });
});
