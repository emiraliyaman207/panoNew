// Kervansaray pano — Fazilet Takvimi (Yeşilvadi/Şile) vakitleri.
// Vercel bu dosyayı /api/vakitler adresinde çalıştırır. Sayfadan dün, bugün ve yarını okur.
// Kural: tarih ve 7 vakit kesin okunamıyorsa HİÇBİR ŞEY döndürmez (yanlış saat yayınlanmasın).

const KAYNAK = "https://fazilettakvimi.com/tr/namaz-vakitleri/istanbul/yesilvadi-sile/";
const AD = ["imsak", "sabah", "gunes", "ogle", "ikindi", "aksam", "yatsi"];
const AYLAR = ["ocak", "subat", "mart", "nisan", "mayis", "haziran", "temmuz", "agustos", "eylul", "ekim", "kasim", "aralik"];

const p2 = (n) => String(n).padStart(2, "0");
const sade = (t) => t.replace(/İ/g, "i").replace(/I/g, "i").toLowerCase().replace(/\u0307/g, "")
  .replace(/ı/g, "i").replace(/ş/g, "s").replace(/ğ/g, "g").replace(/ü/g, "u").replace(/ö/g, "o").replace(/ç/g, "c").replace(/[âîû]/g, (c) => ({ "â": "a", "î": "i", "û": "u" })[c]);

/** İstanbul saatine göre bugün + fark gün */
function gun(fark, simdi = Date.now()) {
  const d = new Date(simdi + 3 * 36e5 + fark * 864e5);
  return { g: d.getUTCDate(), a: d.getUTCMonth() + 1, y: d.getUTCFullYear() };
}
const anahtar = (d) => `${p2(d.g)}.${p2(d.a)}.${d.y}`;

function metne(html) {
  return html
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<\/(tr|p|li|h\d|div|table|caption)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/g, " ").replace(/&amp;/g, "&")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
    .replace(/[ \t\r\f]+/g, " ");
}

const sirali = (v) => v.every((x, i) => i === 0 || x > v[i - 1]);

/** "Dün, bugün ve yarın" tablosu: her vakit satırında 3 saat, başlıkta 3 tarih */
function tablodan(html, simdi) {
  for (const t of html.match(/<table\b[\s\S]*?<\/table>/gi) || []) {
    const satirlar = (t.match(/<tr\b[\s\S]*?<\/tr>/gi) || []).map((r) =>
      (r.match(/<t[hd]\b[\s\S]*?<\/t[hd]>/gi) || []).map((h) => sade(metne(h)).replace(/\s+/g, " ").trim()));
    const vakit = {};
    let tarihler = null;
    for (const s of satirlar) {
      const i = AD.indexOf((s[0] || "").split(" ")[0]);
      const saat = s.slice(1).map((h) => (/\b([01]\d|2[0-3]):[0-5]\d\b/.exec(h) || [])[0]).filter(Boolean);
      if (i >= 0 && saat.length === 3) { vakit[i] = saat; continue; }
      const t3 = s.map((h) => {
        const m = new RegExp(`(\\d{1,2})\\s*(${AYLAR.join("|")})`).exec(h);
        return m ? { g: +m[1], a: AYLAR.indexOf(m[2]) + 1 } : null;
      }).filter(Boolean);
      if (t3.length === 3) tarihler = t3;
    }
    if (!tarihler || Object.keys(vakit).length !== 7) continue;
    // başlıktaki tarihler gerçekten dün / bugün / yarın mı? (bayat sayfa reddedilir)
    for (const kayma of [0, -1, 1]) {
      const beklenen = [gun(kayma - 1, simdi), gun(kayma, simdi), gun(kayma + 1, simdi)];
      if (!beklenen.every((b, j) => b.g === tarihler[j].g && b.a === tarihler[j].a)) continue;
      const sonuc = {};
      beklenen.forEach((b, j) => {
        const v = AD.map((_, i) => vakit[i][j]);
        if (sirali(v)) sonuc[anahtar(b)] = v;
      });
      return sonuc;
    }
  }
  return {};
}

/** Yedek okuma: "bugünkü (31 Aralık 2026 …) namaz vakitleri" + İmsak … Yatsı listesi */
function metinden(html, simdi) {
  const t = sade(metne(html)).replace(/\s+/g, " ");
  const m = new RegExp(`bugunku[^()]{0,40}\\(\\s*(\\d{1,2}) (${AYLAR.join("|")}) (\\d{4})`).exec(t);
  if (!m) return {};
  const d = { g: +m[1], a: AYLAR.indexOf(m[2]) + 1, y: +m[3] };
  if (anahtar(d) !== anahtar(gun(0, simdi))) return {};
  // 7 vakit peş peşe, sırasıyla yazılmış olmalı
  const re = new RegExp(AD.map((a) => `\\b${a}\\s*:?\\s*(\\d\\d:\\d\\d)`).join("[^0-9]{0,30}?"));
  const l = re.exec(t);
  if (!l) return {};
  const v = l.slice(1, 8);
  return sirali(v) ? { [anahtar(d)]: v } : {};
}

export function oku(html, simdi = Date.now()) {
  const tablo = tablodan(html, simdi);
  return tablo[anahtar(gun(0, simdi))] ? tablo : { ...tablo, ...metinden(html, simdi) };
}

export default async function handler(req, res) {
  try {
    const r = await fetch(KAYNAK, {
      headers: { "user-agent": "Mozilla/5.0 (KervansarayPano)", "accept-language": "tr" },
      signal: AbortSignal.timeout(9000),
    });
    if (!r.ok) throw new Error("kaynak " + r.status);
    const gunler = oku(await r.text());
    if (!gunler[anahtar(gun(0))]) throw new Error("bugunun vakti sayfada bulunamadi");
    res.setHeader("Cache-Control", "public, s-maxage=1800");
    res.status(200).json(gunler);
  } catch (e) {
    res.setHeader("Cache-Control", "no-store");
    res.status(502).json({ hata: String((e && e.message) || e) });
  }
}
