// Plan dziennej paczki: dla każdej kategorii i każdego istniejącego poziomu
// wybiera subkategorię (rotacja: najdawniej dodawana, potem najmniej pytań na tym poziomie).
// Użycie: node .claude/skills/daily-quiz-questions/plan.mjs  (z katalogu głównego repo)
import { readFileSync, readdirSync } from 'node:fs';
import { join, basename } from 'node:path';

const LEVELS = ['łatwe', 'średnie', 'trudne', 'bardzo trudne'];

function parse(file, nFields, header) {
    const lines = readFileSync(file, 'utf8').replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim());
    return (header ? lines.slice(1) : lines).map((l) => l.split(';')).filter((f) => f.length === nFields);
}

function kategorieTxt() {
    const map = new Map();
    let cur = null;
    for (const line of readFileSync('pytania/tools/kategorie.txt', 'utf8').split('\n')) {
        const k = line.match(/^(\S.*):\s*$/);
        const s = line.match(/^\s+-\s+(.+?)\s*$/);
        if (k) { cur = k[1].trim(); map.set(cur, []); } else if (s && cur) map.get(cur).push(s[1]);
    }
    return map;
}

function plan(rows, extraSubs, addedIdx) {
    const byCat = new Map();
    for (const r of rows) {
        if (!byCat.has(r[0])) byCat.set(r[0], []);
        byCat.get(r[0]).push(r);
    }
    const out = [];
    for (const [cat, rs] of byCat) {
        const levels = LEVELS.filter((lv) => rs.some((r) => r[2] === lv));
        const subs = new Set([...rs.map((r) => r[1]), ...(extraSubs.get(cat) || [])]);
        const last = new Map();
        for (const r of rs) if ((last.get(r[1]) || '') < r[addedIdx]) last.set(r[1], r[addedIdx]);
        const used = new Set();
        for (const lv of levels) {
            const cnt = (s) => rs.filter((r) => r[1] === s && r[2] === lv).length;
            const cand = [...subs].filter((s) => !used.has(s)).sort((a, b) =>
                (last.get(a) || '').localeCompare(last.get(b) || '') || cnt(a) - cnt(b) || a.localeCompare(b));
            const pick = cand[0] || [...subs][0];
            used.add(pick);
            out.push(`${cat};${pick};${lv}`);
        }
    }
    return out;
}

console.log('# PYTANIA (kategoria;subkategoria;poziom)');
const kt = kategorieTxt();
const katDir = 'pytania/dane/kategorie';
for (const f of readdirSync(katDir).filter((f) => f.endsWith('.csv')).sort()) {
    const rows = parse(join(katDir, f), 10, false);
    const cat = basename(f, '.csv');
    console.log(plan(rows.length ? rows : [], new Map([[cat, kt.get(cat) || []]]), 8).join('\n'));
}
console.log('# PYTANKA (kategoria;subkategoria;poziom)');
console.log(plan(parse('pytanka/dane/pytania.csv', 9, true), new Map(), 7).join('\n'));
