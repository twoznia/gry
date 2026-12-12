// Daily quiz: dopisuje zestaw 10 pytań na dany dzień do pytanka/dane/daily/<RRRR-MM>.json
// i aktualizuje pytanka/dane/daily/index.json (lista dni).
//
// Użycie:
//   node pytanka/tools/daily_quiz.mjs              # dzisiejsza data (Europe/Warsaw)
//   node pytanka/tools/daily_quiz.mjs 2026-12-06   # konkretny dzień
//   node pytanka/tools/daily_quiz.mjs --print      # wypisz zestaw dnia (JSON) na stdout
//
// Losowanie jest deterministyczne (ziarno = data), więc ten sam dzień przy tych samych
// danych daje ten sam zestaw. Istniejącego dnia nie nadpisuje.
//
// Zasady wyboru:
//  - 5 pytań z najnowszą datą `added` (<= dzień quizu), reszta losowo ze wszystkich,
//  - max 2 pytania z jednej kategorii, max 5 z jednego poziomu,
//  - bez pytań użytych we wcześniejszych daily quizach,
//  - pomija pytania z długimi / trudnymi do wymówienia odpowiedziami (quiz bywa czytany na głos),
//  - odpowiedzi tasowane i zapisane w stałej kolejności A–C (pytanka: 3 odpowiedzi).
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const csvFile = join(__dirname, '..', 'dane', 'pytania.csv');
const dailyDir = join(__dirname, '..', 'dane', 'daily');
const indexFile = join(dailyDir, 'index.json');

const COUNT = 10;
const NEWEST = 5;
const MAX_PER_CATEGORY = 2;
const MAX_PER_LEVEL = 5;

const args = process.argv.slice(2);
const printOnly = args.includes('--print');
const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Warsaw' }).format(new Date());
const date = args.find((a) => /^\d{4}-\d{2}-\d{2}$/.test(a)) || today;
const monthFile = join(dailyDir, `${date.slice(0, 7)}.json`);

const readJson = (file, fallback) => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : fallback);

const month = readJson(monthFile, {});
if (month[date]) {
    if (printOnly) console.log(JSON.stringify(month[date], null, 1));
    else console.log(`Daily quiz ${date} już istnieje — bez zmian.`);
    process.exit(0);
}

// ── Dane (pytanka: category;subcategory;level;question;correct;wrong1;wrong2;added) ──
const rows = readFileSync(csvFile, 'utf8')
    .replace(/^﻿/, '')
    .split(/\r?\n/)
    .slice(1)
    .map((line) => line.split(';').map((c) => c.trim()))
    .filter((c) => c.length >= 8 && c[3] && c[7] <= date)
    .map(([category, subcategory, level, question, correct, w1, w2, added]) => ({
        category, subcategory, level, question, correct, wrong: [w1, w2], added,
    }));

// Pytania już użyte w poprzednich dniach
const used = new Set();
if (existsSync(dailyDir)) {
    for (const f of readdirSync(dailyDir)) {
        if (!/^\d{4}-\d{2}\.json$/.test(f)) continue;
        for (const set of Object.values(readJson(join(dailyDir, f), {}))) {
            for (const q of set) used.add(q.question);
        }
    }
}

function speakable(q) {
    const answers = [q.correct, ...q.wrong];
    if (q.question.length > 170) return false;
    if (new Set(answers.map((a) => a.toLowerCase())).size < 3) return false;
    return answers.every((a) =>
        a && a.length <= 30 && a.split(/\s+/).length <= 4 &&
        !/[=^_{}\\/<>|#@[\]²³√∑∫]|[A-Z]{3,}\d|\d{5,}/.test(a));
}

const pool = rows.filter((q) => speakable(q) && !used.has(q.question));
if (pool.length < COUNT) {
    console.error(`Za mało pytań do losowania (${pool.length}).`);
    process.exit(1);
}

// ── Deterministyczny PRNG (ziarno = data) ────────────────────────────────────
let seed = [...date].reduce((h, ch) => Math.imul(h ^ ch.charCodeAt(0), 16777619), 2166136261) >>> 0;
function rand() {
    seed = (seed + 0x6D2B79F5) >>> 0;
    let t = seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
}

// ── Wybór ────────────────────────────────────────────────────────────────────
const maxAdded = pool.reduce((m, q) => (q.added > m ? q.added : m), '');
const chosen = [];
const perCat = {};
const perLevel = {};
function take(q, levelCap = MAX_PER_LEVEL) {
    if (chosen.includes(q)) return false;
    if ((perCat[q.category] || 0) >= MAX_PER_CATEGORY) return false;
    if ((perLevel[q.level] || 0) >= levelCap) return false;
    chosen.push(q);
    perCat[q.category] = (perCat[q.category] || 0) + 1;
    perLevel[q.level] = (perLevel[q.level] || 0) + 1;
    return true;
}
const newestShuffled = shuffle(pool.filter((q) => q.added === maxAdded));
for (const q of newestShuffled) {
    if (chosen.length >= NEWEST) break;
    take(q);
}
const allShuffled = shuffle(pool);
for (const q of allShuffled) {
    if (chosen.length >= COUNT) break;
    take(q);
}
for (const q of allShuffled) {
    if (chosen.length >= COUNT) break;
    take(q, Infinity);
}

const set = shuffle(chosen).map((q) => {
    const answers = shuffle([q.correct, ...q.wrong]);
    return {
        category: q.category,
        subcategory: q.subcategory,
        level: q.level,
        question: q.question,
        answers,
        correct: answers.indexOf(q.correct),
        added: q.added,
    };
});

if (printOnly) {
    console.log(JSON.stringify(set, null, 1));
    process.exit(0);
}

// ── Zapis ────────────────────────────────────────────────────────────────────
mkdirSync(dailyDir, { recursive: true });
month[date] = set;
const sortedMonth = Object.fromEntries(Object.entries(month).sort(([a], [b]) => a.localeCompare(b)));
writeFileSync(monthFile, JSON.stringify(sortedMonth, null, 1) + '\n');

const index = readJson(indexFile, { dates: [] });
index.dates = [...new Set([...index.dates, date])].sort();
writeFileSync(indexFile, JSON.stringify(index, null, 1) + '\n');

console.log(`Dodano daily quiz ${date}: ${set.length} pytań (${new Set(set.map((q) => q.category)).size} kategorii).`);
