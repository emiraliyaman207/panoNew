/* Kervansaray pano — Fazilet Takvimi'nden otomatik vakit (Vercel'de çalışır, adresi: /api/vakitler).
   Herkese açık "Yeşilvadi/Şile" sayfasındaki dün/bugün/yarın tablosunu okur, denetler, panoya verir.
   Sonuç 3 saat önbellekte tutulur; Fazilet sitesine günde en çok birkaç istek gider. */
const SAYFA = "https://fazilettakvimi.com/tr/namaz-vakitleri/istanbul/yesilvadi-sile/";
const YER = "Yeşilvadi/Şile";
const ADLAR = ["İmsak", "Sabah", "Güneş", "Öğle", "İkindi", "Akşam", "Yatsı"];
const AYLAR = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];
const iki = n => String(n).padStart(2, "0");
const dk = s => +s.slice(0, 2) * 60 + +s.slice(3);

/* HTML -> { "24.12.2026": ["06:30", ... 7 vakit] }. Şüpheli bir şey görürse hata verir, yanlış vakit vermez. */
export function coz(html, simdi = new Date()) {
  const t = html.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, " ").replace(/<!--[\s\S]*?-->/g, "").replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;|&#xa0;/gi, " ").replace(/&#x2f;|&#47;/gi, "/").normalize("NFC").replace(/\s+/g, " ");
  const gun = "(\\d{1,2}) (" + AYLAR.join("|") + ")(?: \\S+)?";
  const bas = new RegExp("Dün " + gun + " Bugün " + gun + " Yarın " + gun + " (?=İmsak )").exec(t);
  if (!bas) throw new Error("üç günlük tablo bulunamadı");
  if (!t.slice(Math.max(0, bas.index - 400), bas.index).includes(YER)) throw new Error("tablo " + YER + " için değil");
  const satir = new RegExp("^" + ADLAR.map(a => a + " (\\d{2}:\\d{2}) (\\d{2}:\\d{2}) (\\d{2}:\\d{2})").join(" ")).exec(t.slice(bas.index + bas[0].length));
  if (!satir) throw new Error("vakit satırları eksik");
  /* yıl: sayfanın "bugün"ü, Türkiye saatine göre bugüne en yakın olan yıl */
  const tr = new Date(simdi.getTime() + 3 * 36e5), ay = AYLAR.indexOf(bas[4]), g = +bas[3];
  const bugun = [-1, 0, 1].map(k => Date.UTC(tr.getUTCFullYear() + k, ay, g)).sort((a, b) => Math.abs(a - tr) - Math.abs(b - tr))[0];
  if (Math.abs(bugun - tr) > 3 * 864e5) throw new Error("sayfadaki tarih güncel değil");
  const sonuc = {};
  for (let i = 0; i < 3; i++) {
    const d = new Date(bugun + (i - 1) * 864e5);
    if (d.getUTCDate() !== +bas[1 + i * 2] || d.getUTCMonth() !== AYLAR.indexOf(bas[2 + i * 2])) throw new Error("tarihler art arda değil");
    const v = ADLAR.map((_, j) => satir[1 + j * 3 + i]);
    if (v.some((x, j) => dk(x) > 1439 || (j && dk(x) <= dk(v[j - 1])))) throw new Error("vakit sırası bozuk: " + v.join(" "));
    sonuc[iki(d.getUTCDate()) + "." + iki(d.getUTCMonth() + 1) + "." + d.getUTCFullYear()] = v;
  }
  return sonuc;
}

export async function GET() {
  const ortak = { "content-type": "application/json; charset=utf-8", "access-control-allow-origin": "*" };
  try {
    const r = await fetch(SAYFA, { headers: { "user-agent": "KervansarayPano/1.0 (mescit panosu)", "accept": "text/html", "accept-language": "tr" }, signal: AbortSignal.timeout(9000) });
    if (!r.ok) throw new Error("Fazilet sitesi " + r.status + " döndü");
    return new Response(JSON.stringify({ kaynak: SAYFA, cekildi: new Date().toISOString(), vakitler: coz(await r.text()) }, null, 1),
      { headers: { ...ortak, "cache-control": "public, max-age=0, s-maxage=10800, stale-while-revalidate=10800, stale-if-error=86400" } });
  } catch (e) {
    return new Response(JSON.stringify({ hata: String(e && e.message || e), kaynak: SAYFA }), { status: 502, headers: { ...ortak, "cache-control": "no-store" } });
  }
}
