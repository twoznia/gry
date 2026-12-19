// Walidacja plików quizów. Sprawdza TYLKO wiersze z pustą kolumną `validated` (ostatnia kolumna);
// wiersze z datą w `validated` zostały już zwalidowane i są pomijane (biorą udział tylko w wykrywaniu duplikatów).
// Reguły: liczba pól (Pytania 10, Pytanka 9), brak pustych pól (poza validated), poziom z dozwolonego zbioru,
// data `added` i `validated` w formacie RRRR-MM-DD, brak powtórzonej odpowiedzi w wierszu,
// brak duplikatu tekstu pytania (względem wierszy zwalidowanych i wcześniejszych niezwalidowanych).
//
// Użycie (z katalogu głównego repo):
//   node .claude/skills/daily-quiz-questions/waliduj.mjs                    — tylko raport
//   node .claude/skills/daily-quiz-questions/waliduj.mjs --oznacz RRRR-MM-DD — raport + wpisuje datę w `validated`
//                                                                             wierszom, które przeszły walidację
// Wiersze z błędami zostają z pustym `validated` — po poprawce walidator sprawdzi je przy kolejnym uruchomieniu.
// Kod wyjścia ≠ 0, gdy są błędy.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const LEVELS = new Set(['łatwe', 'średnie', 'trudne', 'bardzo trudne']);
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const args = process.argv.slice(2);
const markIdx = args.indexOf('--oznacz');
const markDate = markIdx >= 0 ? args[markIdx + 1] : null;
if (markIdx >= 0 && !DATE.test(markDate || '')) {
    console.error('Podaj datę: --oznacz RRRR-MM-DD');
    process.exit(2);
}

let errors = 0, checked = 0, skipped = 0, marked = 0;

function check(file, nFields, header) {
    const raw = readFileSync(file, 'utf8');
    const bom = raw.startsWith('\uFEFF') ? '\uFEFF' : '';
    const eol = raw.includes('\r\n') ? '\r\n' : '\n';
    const lines = raw.replace(/^\uFEFF/, '').split(/\r?\n/);
    const vi = nFields - 1, ai = nFields - 2; // indeksy kolumn validated i added
    const rows = lines.map((l) => l.split(';'));
    const isData = (i) => lines[i].trim() && !(header && i === 0);
    const isValidated = (i) => rows[i].length === nFields && rows[i][vi].trim() !== '';

    // Pytania zwalidowane — punkt odniesienia dla duplikatów
    const validatedQ = new Map();
    rows.forEach((f, i) => { if (isData(i) && isValidated(i)) validatedQ.set(f[3].trim().toLowerCase(), i + 1); });

    const seen = new Map();
    let changed = false;
    rows.forEach((f, i) => {
        if (!isData(i)) return;
        if (isValidated(i)) {
            skipped++;
            if (!DATE.test(f[vi])) { errors++; console.log(`${file}:${i + 1}: zła data validated "${f[vi]}"`); }
            return;
        }
        checked++;
        let ok = true;
        const err = (m) => { ok = false; errors++; console.log(`${file}:${i + 1}: ${m}`); };
        if (f.length !== nFields) return err(`pól ${f.length}, oczekiwano ${nFields}`);
        if (f.slice(0, vi).some((x) => !x.trim())) err('puste pole');
        if (!LEVELS.has(f[2])) err(`zły poziom "${f[2]}"`);
        if (!DATE.test(f[ai])) err(`zła data added "${f[ai]}"`);
        const answers = f.slice(4, ai).map((x) => x.trim().toLowerCase());
        if (new Set(answers).size !== answers.length) err('powtórzona odpowiedź');
        const q = f[3].trim().toLowerCase();
        if (validatedQ.has(q)) err(`duplikat pytania (zwalidowane w linii ${validatedQ.get(q)})`);
        else if (seen.has(q)) err(`duplikat pytania (linia ${seen.get(q)})`);
        else seen.set(q, i + 1);
        if (ok && markDate) { f[vi] = markDate; lines[i] = f.join(';'); marked++; changed = true; }
    });
    if (changed) writeFileSync(file, bom + lines.join(eol));
}

const katDir = 'pytania/dane/kategorie';
for (const f of readdirSync(katDir).filter((f) => f.endsWith('.csv')).sort()) check(join(katDir, f), 10, false);
check('pytanka/dane/pytania.csv', 9, true);
console.log(`Sprawdzono: ${checked}, pominięto (już zwalidowane): ${skipped}${markDate ? `, oznaczono: ${marked}` : ''}`);
console.log(errors ? `BŁĘDY: ${errors}` : 'OK');
process.exit(errors ? 1 : 0);
