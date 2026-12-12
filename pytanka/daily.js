// ── Daily quiz — zestawy z pytania/dane/daily/<RRRR-MM>.json, lista dni w index.json ──
// Link do konkretnego dnia: daily.html?data=RRRR-MM-DD

const LETTERS = ['A', 'B', 'C', 'D'];
const MONTHS = ['styczeń', 'luty', 'marzec', 'kwiecień', 'maj', 'czerwiec',
    'lipiec', 'sierpień', 'wrzesień', 'październik', 'listopad', 'grudzień'];
const MONTHS_GEN = ['stycznia', 'lutego', 'marca', 'kwietnia', 'maja', 'czerwca',
    'lipca', 'sierpnia', 'września', 'października', 'listopada', 'grudnia'];
const WEEKDAYS = ['niedziela', 'poniedziałek', 'wtorek', 'środa', 'czwartek', 'piątek', 'sobota'];

const $ = id => document.getElementById(id);
const monthCache = {};
let dates = [];
let state = { date: null, questions: [], cur: 0, score: 0, answered: false, results: [] };

function formatDate(d) {
    const [y, m, day] = d.split('-').map(Number);
    const wd = WEEKDAYS[new Date(y, m - 1, day).getDay()];
    return `${wd}, ${day} ${MONTHS_GEN[m - 1]} ${y}`;
}

function showScreen(id) {
    document.querySelectorAll('.screen').forEach(s => s.classList.toggle('active', s.id === id));
    window.scrollTo(0, 0);
}

// ── Wyniki zapamiętane w przeglądarce ────────────────────────────────────────
function loadScores() {
    try { return JSON.parse(localStorage.getItem('pytanka-daily-wyniki') || '{}'); } catch { return {}; }
}
function saveScore(date, score, total) {
    try {
        const all = loadScores();
        all[date] = { score, total };
        localStorage.setItem('pytanka-daily-wyniki', JSON.stringify(all));
    } catch { /* brak localStorage — trudno */ }
}

// ── Filtry: rok → miesiąc → dzień ────────────────────────────────────────────
function fillSelect(sel, items, selected) {
    sel.innerHTML = '';
    items.forEach(([value, label]) => {
        const opt = document.createElement('option');
        opt.value = value;
        opt.textContent = label;
        sel.appendChild(opt);
    });
    sel.value = items.some(([v]) => v === selected) ? selected : items[items.length - 1][0];
}

function selectDate(date) {
    const [y, m] = date.split('-');
    const years = [...new Set(dates.map(d => d.slice(0, 4)))];
    fillSelect($('sel-year'), years.map(v => [v, v]), y);
    updateMonths(m);
    const day = dates.includes(date) ? date.slice(8) : null;
    updateDays(day);
}

function updateMonths(selected) {
    const y = $('sel-year').value;
    const months = [...new Set(dates.filter(d => d.startsWith(y)).map(d => d.slice(5, 7)))];
    fillSelect($('sel-month'), months.map(v => [v, MONTHS[Number(v) - 1]]), selected);
}

function updateDays(selected) {
    const prefix = `${$('sel-year').value}-${$('sel-month').value}-`;
    const days = dates.filter(d => d.startsWith(prefix)).map(d => d.slice(8));
    fillSelect($('sel-day'), days.map(v => [v, String(Number(v))]), selected);
    updateSelected();
}

function currentSelection() {
    return `${$('sel-year').value}-${$('sel-month').value}-${$('sel-day').value}`;
}

function updateSelected() {
    const date = currentSelection();
    $('daily-date').textContent = formatDate(date);
    const s = loadScores()[date];
    $('daily-last').textContent = s ? `Twój ostatni wynik: ${s.score} / ${s.total}` : '';
}

$('sel-year').addEventListener('change', () => { updateMonths(null); updateDays(null); });
$('sel-month').addEventListener('change', () => updateDays(null));
$('sel-day').addEventListener('change', updateSelected);
$('btn-latest').addEventListener('click', () => selectDate(dates[dates.length - 1]));

// ── Ładowanie danych ─────────────────────────────────────────────────────────
async function loadIndex() {
    const startBtn = $('btn-start');
    try {
        const res = await fetch('dane/daily/index.json', { cache: 'no-cache' });
        if (!res.ok) throw new Error(res.status);
        dates = ((await res.json()).dates || []).filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
        if (!dates.length) throw new Error('brak dni');
        const wanted = new URLSearchParams(location.search).get('data');
        selectDate(wanted && dates.includes(wanted) ? wanted : dates[dates.length - 1]);
        startBtn.disabled = false;
        startBtn.textContent = 'Start';
    } catch (e) {
        $('daily-date').textContent = '';
        $('setup-error').textContent = 'Nie udało się wczytać listy daily quizów.';
        startBtn.textContent = 'Brak danych';
    }
}

async function loadDay(date) {
    const key = date.slice(0, 7);
    if (!monthCache[key]) {
        const res = await fetch(`dane/daily/${key}.json`, { cache: 'no-cache' });
        if (!res.ok) throw new Error(res.status);
        monthCache[key] = await res.json();
    }
    const set = monthCache[key][date];
    if (!Array.isArray(set) || !set.length) throw new Error('brak zestawu');
    return set;
}

// ── Gra ──────────────────────────────────────────────────────────────────────
$('btn-start').addEventListener('click', async () => {
    const date = currentSelection();
    $('setup-error').textContent = '';
    try {
        const questions = await loadDay(date);
        startGame(date, questions);
    } catch (e) {
        $('setup-error').textContent = 'Nie udało się wczytać pytań z tego dnia.';
    }
});

function startGame(date, questions) {
    state = { date, questions, cur: 0, score: 0, answered: false, results: [] };
    try { history.replaceState(null, '', `?data=${date}`); } catch { /* np. file:// */ }
    showScreen('screen-game');
    renderQuestion();
}

function renderProgress() {
    const bar = $('progress-bar');
    bar.innerHTML = '';
    state.questions.forEach((_, i) => {
        const dot = document.createElement('div');
        dot.className = 'progress-dot';
        const r = state.results[i];
        if (r) {
            dot.classList.add('done');
            if (!r.isCorrect) dot.classList.add('wrong');
        } else if (i === state.cur) {
            dot.classList.add('current');
        }
        bar.appendChild(dot);
    });
}

function renderQuestion() {
    const q = state.questions[state.cur];
    $('q-counter').textContent = `Pytanie ${state.cur + 1} / ${state.questions.length}`;
    $('score-display').textContent = state.score;
    $('q-date-label').textContent = `Daily quiz · ${formatDate(state.date)}`;
    $('q-category-name').textContent = q.category;
    $('q-subcategory-name').textContent = [q.subcategory, q.level].filter(Boolean).join(' · ');
    $('q-question').textContent = q.question;
    $('feedback').textContent = '';
    $('feedback').className = 'feedback';
    $('btn-next').style.display = 'none';

    const grid = $('answers-grid');
    grid.innerHTML = '';
    q.answers.forEach((text, i) => {
        const btn = document.createElement('button');
        btn.className = 'answer-btn';
        const letter = document.createElement('span');
        letter.className = 'ans-letter';
        letter.textContent = LETTERS[i];
        const label = document.createElement('span');
        label.textContent = text;
        btn.append(letter, label);
        btn.addEventListener('click', () => handleAnswer(i));
        grid.appendChild(btn);
    });

    state.answered = false;
    renderProgress();
}

function handleAnswer(chosen) {
    if (state.answered) return;
    state.answered = true;
    const q = state.questions[state.cur];
    const isCorrect = chosen === q.correct;

    $('answers-grid').querySelectorAll('.answer-btn').forEach((btn, i) => {
        btn.disabled = true;
        if (i === q.correct) btn.classList.add('correct');
        if (i === chosen && !isCorrect) btn.classList.add('wrong');
    });

    const fb = $('feedback');
    if (isCorrect) {
        state.score++;
        fb.textContent = '✅ Dobrze!';
        fb.className = 'feedback ok';
    } else {
        fb.textContent = `❌ Błąd! Prawidłowa: ${LETTERS[q.correct]}: ${q.answers[q.correct]}`;
        fb.className = 'feedback bad';
    }
    $('score-display').textContent = state.score;
    state.results[state.cur] = { chosen, isCorrect };
    renderProgress();

    const next = $('btn-next');
    next.textContent = state.cur + 1 >= state.questions.length ? 'Zobacz wyniki →' : 'Następne pytanie →';
    next.style.display = 'inline-block';
}

$('btn-next').addEventListener('click', () => {
    state.cur++;
    if (state.cur >= state.questions.length) {
        showResults();
    } else {
        renderQuestion();
        window.scrollTo(0, 0);
    }
});

// ── Wyniki ───────────────────────────────────────────────────────────────────
function resultRow(q, r) {
    const row = document.createElement('div');
    row.className = 'result-row';
    const icon = document.createElement('span');
    icon.className = 'result-icon';
    icon.textContent = r.isCorrect ? '✅' : '❌';
    const box = document.createElement('div');
    box.className = 'result-q';
    const text = document.createElement('div');
    text.className = 'q-text';
    text.textContent = q.question;
    const ans = document.createElement('div');
    ans.className = 'q-ans';
    const correct = document.createElement('span');
    correct.className = 'correct-ans';
    correct.textContent = q.answers[q.correct];
    if (r.isCorrect) ans.append(correct);
    else ans.append(`Twoja: ${q.answers[r.chosen]} → `, correct);
    box.append(text, ans);
    row.append(icon, box);
    return row;
}

function showResults() {
    const { score, questions, results, date } = state;
    const n = questions.length;
    const pct = score / n;
    saveScore(date, score, n);

    $('result-date').textContent = formatDate(date);
    $('result-score').textContent = score;
    $('result-max').textContent = `na ${n} pytań`;
    let comment = '';
    if (pct === 1)       comment = '🏆 Doskonale! Bezbłędny wynik!';
    else if (pct >= 0.8) comment = '🎉 Świetny wynik!';
    else if (pct >= 0.6) comment = '👍 Nieźle!';
    else if (pct >= 0.4) comment = '📖 Jest nad czym popracować.';
    else                 comment = '💪 Spróbuj jeszcze raz!';
    $('result-comment').textContent = comment;

    const wrongList = $('wrong-list');
    const allList = $('result-list');
    wrongList.innerHTML = '';
    allList.innerHTML = '';
    questions.forEach((q, i) => {
        if (!results[i].isCorrect) wrongList.appendChild(resultRow(q, results[i]));
        allList.appendChild(resultRow(q, results[i]));
    });
    const anyWrong = wrongList.children.length > 0;
    $('wrong-head').style.display = anyWrong ? '' : 'none';
    wrongList.style.display = anyWrong ? '' : 'none';

    showScreen('screen-results');
}

$('btn-replay').addEventListener('click', () => startGame(state.date, state.questions));
$('btn-other').addEventListener('click', () => {
    selectDate(state.date);
    showScreen('screen-setup');
});

loadIndex();
