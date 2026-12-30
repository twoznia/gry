// Wyszukiwarka podobnych pytań (wykrywanie powtórzeń faktów) — szybsza i mniej zaszumiona niż grep.
// Czyta CSV w Node (nic nie trafia do kontekstu), normalizuje tekst (małe litery, bez polskich znaków,
// bez słów pomocniczych, prosty stemming = pierwsze 6 znaków słowa) i liczy podobieństwo TF-IDF (cosinus)
// kandydata do każdego pytania tej samej kategorii. Porównywane jest pytanie + poprawna odpowiedź
// (błędne odpowiedzi są pomijane), więc wyłapuje też pytania „odwrócone” (X → Y vs Y → X).
//
// Użycie (z katalogu głównego repo):
//   node .claude/skills/daily-quiz-questions/szukaj.mjs kandydaci.txt [--do RRRR-MM-DD] [--wszystkie]
//       kandydaci: linie `slot|słowa|wiersz_csv` (format sprawdz_duplikaty.sh) albo sam wiersz CSV.
//       Plik docelowy po liczbie pól: 9 → Pytanka, 10 → Pytania (pytania/dane/kategorie/<Kategoria>.csv).
//       Wypisuje werdykt: DUP (≥ 0.45 — prawie na pewno ten sam fakt), PODOBNE (0.25–0.45 — przeczytaj),
//       OK (brak podobnych). Domyślnie pokazuje trafienia tylko dla DUP/PODOBNE (--wszystkie: zawsze top 3).
//       Wykrywa też duplikaty w obrębie paczki kandydatów.
//       --do RRRR-MM-DD — porównuj tylko z wierszami dodanymi PRZED tą datą (np. do ponownego sprawdzenia
//       paczki, która jest już w pliku).
//   node .claude/skills/daily-quiz-questions/szukaj.mjs --fakty "<Kategoria>" ["<Subkategoria>"] [--pytanka]
//       Zwięzła lista faktów (odpowiedź ← skrót pytania) — przejrzyj przed pisaniem szkicu.
//   node .claude/skills/daily-quiz-questions/szukaj.mjs --q "<Kategoria>" "<pytanie> <odpowiedź>" [--pytanka]
//       Doraźne wyszukanie 5 najbliższych pytań.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const DUP = 0.45, SIM = 0.25;
const KAT = 'pytania/dane/kategorie';
const PYTANKA = 'pytanka/dane/pytania.csv';

const STOP = new Set(`a aby albo ale ani az bardzo bez beda bedzie by byc byl byla byli bylo byly co czy czym czego czyj dla do dwa gdy gdzie go i ich ile im inaczej inna inne inny ja jaka jaki jakie jakiego jakiej jakim jako je jego jej jest jestem jesli jezeli juz kiedy kim kogo komu kto ktora ktore ktorego ktorej ktory ktorych ktorym ktorzy lub ma mial miala mialo maja mi na nad nam nas nazywa nazywal nazywala nazywali nazywaja nazywamy nie niz o od oraz po pod podczas przez przy roku r sa sie sposob ta tak takze tam te tego tej ten to tu tym u w we wedlug wlasnie z za ze zwany zwana zwane slynny slynna slynne znany znana znane popularny popularna nosi nosil brzmi oznacza okresla okreslamy the of`.split(/\s+/));

const norm = (s) => s.toLowerCase().replace(/ł/g, 'l').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
function tokens(s) {
    const out = [];
    for (const w of norm(s).split(/[^a-z0-9]+/)) {
        if (!w || STOP.has(w)) continue;
        if (/^\d+$/.test(w)) { out.push(w); continue; }
        if (w.length < 3) continue;
        out.push(w.slice(0, 6));
    }
    return out;
}
const doc = (q, a) => [...tokens(q), ...tokens(a)];
const akey = (a) => [...new Set(tokens(a))].sort().join(' ');

function loadCategory(cat, pytanka, before) {
    let lines;
    if (pytanka) lines = readFileSync(PYTANKA, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/).slice(1);
    else {
        const f = readdirSync(KAT).find((n) => n === `${cat}.csv`);
        if (!f) return null;
        lines = readFileSync(join(KAT, f), 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/);
    }
    const n = pytanka ? 9 : 10, ai = n - 2;
    return lines.map((l) => l.split(';'))
        .filter((r) => r.length >= n - 1 && r[0] === cat && (!before || (r[ai] || '') < before))
        .map((r) => ({ sub: r[1], q: r[3], a: r[4], t: doc(r[3], r[4]), tq: tokens(r[3]), ta: new Set(tokens(r[4])), ak: akey(r[4]) }));
}

function idfOf(rows) {
    const df = new Map();
    for (const r of rows) for (const t of new Set(r.t)) df.set(t, (df.get(t) || 0) + 1);
    const N = rows.length + 1;
    return (t) => Math.log(N / ((df.get(t) || 0) + 0.5)) + 1;
}
function vec(t, idf) {
    const m = new Map();
    for (const x of t) m.set(x, (m.get(x) || 0) + 1);
    let n2 = 0;
    for (const [k, v] of m) { const w = v * idf(k); m.set(k, w); n2 += w * w; }
    return { m, n: Math.sqrt(n2) || 1 };
}
function cos(a, b) {
    let s = 0;
    const [x, y] = a.m.size < b.m.size ? [a, b] : [b, a];
    for (const [k, v] of x.m) { const w = y.m.get(k); if (w) s += v * w; }
    return s / (a.n * b.n);
}

const cache = new Map();
function corpus(cat, pytanka, before) {
    const key = `${pytanka}|${cat}|${before}`;
    if (!cache.has(key)) {
        const rows = loadCategory(cat, pytanka, before);
        if (!rows) { cache.set(key, null); return null; }
        const idf = idfOf(rows);
        const ans = new Map();
        rows.forEach((r) => { r.v = vec(r.t, idf); r.vq = vec(r.tq, idf); if (r.ak) ans.set(r.ak, (ans.get(r.ak) || 0) + 1); });
        cache.set(key, { rows, idf, ans });
    }
    return cache.get(key);
}
const cut = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
// Ocena podobieństwa dwóch pytań (b — wiersz korpusu z polami t, tq, ta, ak, v, vq):
// - ta sama poprawna odpowiedź: podobieństwo samych pytań + premia zależna od rzadkości odpowiedzi
//   (odpowiedź unikalna w kategorii → duża premia; ogólna typu „Włochy”, „5 lat” → mała),
// - pytanie odwrócone (odpowiedź A jest w pytaniu B i odwrotnie): co najmniej 0.6,
// - inaczej: cosinus pytanie+odpowiedź.
function score(c, x, b) {
    const sq = cos(x.vq, b.vq);
    if (x.ak && x.ak === b.ak) {
        const bonus = 0.35 / Math.max(1, c.ans.get(x.ak) || 1);
        return sq + bonus * (1 - sq);
    }
    const tqa = new Set(x.tq), tqb = new Set(b.tq);
    const inB = x.ta.size && [...x.ta].every((t) => tqb.has(t));
    const inA = b.ta.size && [...b.ta].every((t) => tqa.has(t));
    if (inA && inB) return Math.max(0.6, cos(x.v, b.v));
    return cos(x.v, b.v);
}
function item(c, q, a) {
    const x = { tq: tokens(q), ta: new Set(tokens(a)), ak: akey(a) };
    x.v = vec(doc(q, a), c.idf); x.vq = vec(x.tq, c.idf);
    return x;
}
function top(c, q, a, k) {
    const x = item(c, q, a);
    return c.rows.map((r) => ({ r, s: score(c, x, r) })).sort((p, o) => o.s - p.s).slice(0, k);
}

const args = process.argv.slice(2);
const flag = (f) => args.includes(f);
const opt = (f) => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : null; };
const pytanka = flag('--pytanka');

if (flag('--fakty')) {
    const [cat, sub] = args.slice(args.indexOf('--fakty') + 1).filter((x) => !x.startsWith('--'));
    const c = corpus(cat, pytanka, null);
    if (!c) { console.error(`Brak kategorii: ${cat}`); process.exit(2); }
    const rows = c.rows.filter((r) => !sub || r.sub === sub);
    const seen = new Set();
    for (const r of rows) {
        const key = [...new Set(tokens(r.q))].sort((x, y) => c.idf(y) - c.idf(x)).slice(0, 4).join(' ');
        const line = `${cut(r.a, 40)} ← ${key}`;
        if (!seen.has(line)) { seen.add(line); console.log(line); }
    }
    console.error(`(${rows.length} pytań)`);
} else if (flag('--q')) {
    const [cat, text] = args.slice(args.indexOf('--q') + 1).filter((x) => !x.startsWith('--'));
    const c = corpus(cat, pytanka, null);
    if (!c) { console.error(`Brak kategorii: ${cat}`); process.exit(2); }
    for (const { r, s } of top(c, text, '', 5)) console.log(`${s.toFixed(2)}  ${cut(r.q, 100)} → ${cut(r.a, 40)}`);
} else {
    const file = args.find((x) => !x.startsWith('--') && x !== opt('--do'));
    if (!file) { console.error('Podaj plik kandydatów (lub --fakty / --q).'); process.exit(2); }
    const before = opt('--do');
    const all = flag('--wszystkie');
    const cands = readFileSync(file, 'utf8').split(/\r?\n/).filter((l) => l.trim()).map((l, i) => {
        const p = l.split('|');
        const row = p.length >= 3 ? p.slice(2).join('|') : l;
        const f = row.split(';');
        return { slot: p.length >= 3 ? p[0] : String(i + 1), f, pyt: f.length === 9 };
    });
    const stat = { DUP: 0, PODOBNE: 0, OK: 0 };
    cands.forEach((k, i) => {
        const [cat, , , q, a] = k.f;
        const c = corpus(cat, k.pyt, before);
        if (!c) { console.log(`${k.slot} ?? brak kategorii „${cat}”`); return; }
        const hits = top(c, q, a, 3).map((h) => ({ ...h, q: h.r.q, a: h.r.a, src: '' }));
        // duplikaty w obrębie paczki
        const x = item(c, q, a);
        cands.slice(0, i).forEach((o) => {
            if (o.f[0] !== cat || o.pyt !== k.pyt) return;
            const s = score(c, x, item(c, o.f[3], o.f[4]));
            if (s >= SIM) hits.push({ s, q: o.f[3], a: o.f[4], src: `[paczka ${o.slot}] ` });
        });
        hits.sort((x, y) => y.s - x.s);
        const best = hits[0] ? hits[0].s : 0;
        const exact = c.rows.some((r) => r.q.trim().toLowerCase() === q.trim().toLowerCase());
        const verdict = exact || best >= DUP ? 'DUP' : best >= SIM ? 'PODOBNE' : 'OK';
        stat[verdict]++;
        console.log(`${k.slot} ${verdict}${exact ? ' (identyczne pytanie)' : ''} ${best.toFixed(2)}  ${cut(q, 70)} → ${cut(a, 30)}`);
        if (verdict !== 'OK' || all) for (const h of hits.slice(0, 3)) if (all || h.s >= SIM)
            console.log(`   ${h.s.toFixed(2)} ${h.src}${cut(h.q, 95)} → ${cut(h.a, 35)}`);
    });
    console.error(`DUP: ${stat.DUP}, PODOBNE: ${stat.PODOBNE}, OK: ${stat.OK}`);
}
