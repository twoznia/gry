// Walidacja plików quizów: liczba pól, poziomy, puste pola, data, duplikaty pytań, ';' w polach.
// Użycie: node .claude/skills/daily-quiz-questions/waliduj.mjs RRRR-MM-DD  (z katalogu głównego repo)
// Duplikaty, w których nowszy wiersz NIE ma podanej daty (stare, historyczne), są tylko liczone jako ostrzeżenie.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const LEVELS = new Set(['łatwe', 'średnie', 'trudne', 'bardzo trudne']);
let errors = 0;
let oldDups = 0;
const today = process.argv[2] || '';

function check(file, nFields, header) {
    const lines = readFileSync(file, 'utf8').replace(/^﻿/, '').split(/\r?\n/);
    const seen = new Map();
    lines.forEach((line, i) => {
        if (!line.trim() || (header && i === 0)) return;
        const f = line.split(';');
        const err = (m) => { errors++; console.log(`${file}:${i + 1}: ${m}`); };
        if (f.length !== nFields) return err(`pól ${f.length}, oczekiwano ${nFields}`);
        if (f.some((x) => !x.trim())) err('puste pole');
        if (!LEVELS.has(f[2])) err(`zły poziom "${f[2]}"`);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(f[nFields - 1])) err(`zła data "${f[nFields - 1]}"`);
        const answers = f.slice(4, nFields - 1).map((x) => x.trim().toLowerCase());
        if (new Set(answers).size !== answers.length) err('powtórzona odpowiedź');
        const q = f[3].trim().toLowerCase();
        if (seen.has(q)) {
            if (f[nFields - 1] === today) err(`duplikat pytania (linia ${seen.get(q)})`);
            else oldDups++;
        }
        else seen.set(q, i + 1);
    });
}

const katDir = 'pytania/dane/kategorie';
for (const f of readdirSync(katDir).filter((f) => f.endsWith('.csv'))) check(join(katDir, f), 9, false);
check('pytanka/dane/pytania.csv', 8, true);
if (oldDups) console.log(`Ostrzeżenie: ${oldDups} historycznych duplikatów (nie z dnia ${today || '?'})`);
console.log(errors ? `BŁĘDY: ${errors}` : 'OK');
process.exit(errors ? 1 : 0);
