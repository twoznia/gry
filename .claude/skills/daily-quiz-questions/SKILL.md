---
name: daily-quiz-questions
description: "Dzienna paczka pytań: do quizu Pytania (pytania/dane/kategorie/*.csv) i Pytanka (pytanka/dane/pytania.csv) dodaje po 1 nowym pytaniu na każdą parę kategoria × istniejący poziom, z rotacją subkategorii, kontrolą duplikatów, poprawianiem błędnych istniejących pytań i walidacją, potem commit + PR + merge. Użyj przy zaplanowanym, dziennym dodawaniu pytań lub gdy użytkownik prosi o „dzienną paczkę pytań”."
---

Punkt wejścia dla codziennego (często nienadzorowanego) dopisywania pytań do obu quizów. Format pól i zasady ogólne: skill `add-quiz-questions`. Kalibracja trudności: skill `generate-quiz-batch` (sekcja „Kalibracja trudności”). Ten skill ich nie powiela — opisuje procedurę dzienną i narzędzia.

W przebiegu nienadzorowanym nie zadawaj pytań — decyduj sam i zapisz decyzje w podsumowaniu.

## Narzędzia (w tym katalogu, uruchamiaj z katalogu głównego repo)

- `node .claude/skills/daily-quiz-questions/plan.mjs` — wypisuje plan paczki: `kategoria;subkategoria;poziom` dla każdej kategorii obu quizów i każdego poziomu, który **już występuje** w tej kategorii. Subkategorię wybiera rotacyjnie: najpierw ta z najdawniejszą datą `added` (subkategorie dodane dziś/wczoraj idą na koniec), potem najmniej pytań na danym poziomie; w kategorii każda subkategoria najwyżej raz (o ile jest ich dość). Pytania biorą subkategorie z pliku kategorii i z `pytania/tools/kategorie.txt`; Pytanka — tylko z pliku.
- `bash .claude/skills/daily-quiz-questions/sprawdz_duplikaty.sh <plik>` — sprawdza kandydatów (format linii: `slot|słowo1,słowo2|wiersz_csv`) Grepem/awk w pliku docelowym, tylko w obrębie tej samej kategorii. Plik docelowy wybiera po liczbie pól wiersza (8 → Pytanka, 9 → Pytania), bo nazwy kategorii mogą się powtarzać (np. `Sport`). Pokazuje trafienia tej samej poprawnej odpowiedzi (`=ANS`) i słów kluczowych. Trafienia ocenia się ręcznie — dużo to szum (słowo w złej odpowiedzi, inny fakt z tą samą odpowiedzią).
- `node .claude/skills/daily-quiz-questions/waliduj.mjs [--oznacz RRRR-MM-DD]` — walidacja obu quizów, **tylko wierszy z pustą kolumną `validated`** (wiersze z datą są pomijane, służą tylko do wykrywania duplikatów): liczba pól (Pytania 10, Pytanka 9), poziom z dozwolonego zbioru, brak pustych pól (poza `validated`), daty `RRRR-MM-DD`, brak powtórzonych odpowiedzi w wierszu, brak duplikatu tekstu pytania. Z `--oznacz` wpisuje podaną datę w `validated` wierszom, które przeszły; wiersze z błędami zostają puste. Kod wyjścia ≠ 0 przy błędach.

## Procedura

1. **Przygotowanie**
   - `git fetch origin main && git checkout -B claude/pytania-dzienne-RRRRMMDD origin/main` — zawsze świeża gałąź od main.
   - Data raz na starcie: `TZ=Europe/Warsaw date +%F`.
   - **Nie czytaj CSV w całości** (CLAUDE.md) — tylko `grep`/`cut`/`awk`/`head` oraz skrypty z tego katalogu.

2. **Plan** — uruchom `plan.mjs` i zapisz wynik do pliku roboczego w scratchpadzie. Liczba wierszy planu = liczba pytań do dodania (np. Pytania: 18 kategorii × 4 poziomy = 72; Pytanka: suma istniejących poziomów w 9 kategoriach = 20). Nie twórz nowych kategorii, subkategorii spoza istniejących/`kategorie.txt` ani poziomów.

3. **Szkic** — dla każdej pozycji planu napisz 1 pytanie (najlepiej od razu 2 warianty na pozycję, bo dużo prostych faktów już jest w bazie):
   - Pytania: `category;subcategory;level;question;correct;wrong1;wrong2;wrong3;added;validated`
   - Pytanka: `category;subcategory;level;question;correct;wrong1;wrong2;added;validated`
   - `added` = dzisiejsza data, `validated` = **puste** (wiersz kończy się na `;`) — datę wpisze walidator w kroku 6. Bez `;` w polach, bez pustych pól, bez cudzysłowów-escapingu (cudzysłowy w treści jak w istniejących wierszach są OK).
   - Tylko fakty pewne, jedna jednoznacznie poprawna odpowiedź, błędne odpowiedzi wiarygodne, ale ewidentnie błędne (i różne od poprawnej).
   - Kalibracja: `łatwe` — wie każdy dorosły; `średnie` — wiedza ogólna z lekkim wysiłkiem; `trudne` — wymaga zainteresowania tematem; `bardzo trudne` — naprawdę niszowe (test z `generate-quiz-batch`: jeśli przeciętne dziecko zna odpowiedź → to nie jest `bardzo trudne`).
   - Pytanka: dla dzieci w wieku szkolnym — proste, poprawne, życzliwe; styl jak w istniejących wierszach (np. Język Angielski: `Jak po angielsku jest "ŻABA"?` / `Co oznacza słowo "TREE"?`).
   - **Unikaj oczywistych faktów** (Oscary za Titanic, Kubica w Kanadzie 2008, Lewandowski, Ganimedes, strzemiączko itp.) — prawie na pewno już są. Szukaj mniej oczywistych faktów z tej samej subkategorii.

4. **Duplikaty** — przepuść kandydatów przez `sprawdz_duplikaty.sh` (słowa kluczowe: nazwy własne, kluczowy termin, poprawna odpowiedź). Odrzuć kandydata, jeśli ten sam fakt jest już pytany — także w odwrotnym kierunku (np. istnieje „Jak nazywa się zbiór fraszek Potockiego? → Ogród fraszek”, więc nie dodawaj „Kto napisał Ogród fraszek?”). Odrzuconych zastąp kolejnym wariantem i sprawdź ponownie, aż każda pozycja planu ma zaakceptowane pytanie. Licz odrzucone jako „pominięte duplikaty” do raportu. Pilnuj też braku duplikatów w obrębie paczki.
   - Pytanka / Język Angielski: słówko sprawdzaj w obu kierunkach i na wszystkich poziomach (np. dla `"OKNO"` także `"WINDOW"`: `grep -c '"WINDOW"\|"OKNO"' pytanka/dane/pytania.csv`) — większość prostych słówek już jest. Każdy kandydat z `=Q:` to duplikat bez wyjątku.
   - Pytanka są mocno nasycone (Zawody, Numery, Las, Ciało, Jedzenie — nawet 4 rundy kandydatów). Zanim napiszesz szkic, wypisz istniejące poprawne odpowiedzi w subkategorii (`awk -F';' '$1=="Zawody"{print $5}' pytanka/dane/pytania.csv | sort -u`) i wybieraj fakty spoza tej listy.
   - Kandydaci do Pytanek muszą mieć już pełne 9 pól (2 błędne odpowiedzi + puste `validated`) — przy innej liczbie pól skrypt szuka w złym pliku (`pytania/dane/kategorie/...`).
   - Przy ~90 kandydatach wynik skryptu jest bardzo długi — zapisz go do pliku w scratchpadzie i przeglądaj przefiltrowany: `grep -E '^[0-9]+[a-z]? |=ANS|=Q|\[' wynik.txt | cut -c1-170`. W praktyce baza jest mocno nasycona (w Pytaniach ok. 60–75% pierwszych kandydatów to duplikaty — także fakty „mniej oczywiste”; trafienia `=ANS` przy ogólnych odpowiedziach typu „Kwaśny”, „1980” to zwykle szum) — od razu przygotuj 2–3 warianty na pozycję, zwłaszcza w Pytankach (Zawody, Kulinaria, Higiena) i w Pytaniach w Matura Geografia / Matura Język Polski.
   - Trafienia czytaj też pod kątem zgodności faktów: istniejący wiersz może obalić kandydata (np. Złote Lwy 2004 to „Pręgi”, nie „Mój Nikifor”) — wtedy odrzuć kandydata.
   - Zwięzły podgląd wyniku (max 4 trafienia na kandydata, ucięte): `awk '/^[0-9]+[a-z]? /{n=0; print substr($0,1,12); next} {if(n<4) print "  " substr($0,3,95); n++}' wynik.txt` — wynik kandydatów do Pytanek sprawdzaj z prawdziwymi słowami kluczowymi (słowo-wypełniacz typu `x` daje fałszywe ✗).
   - Ręczny `grep -i` bywa zawodny (nie zmienia wielkości liter typu Ź/Ś — np. `źrebi` nie znajdzie „Źrebię”) przy polskich znakach (np. „sól”) — w małych subkategoriach Pytanek lepiej wypisać całą subkategorię: `awk -F';' '$1=="Kulinaria" && $2=="Smaki"{print $4";"$5}' pytanka/dane/pytania.csv`.

4a. **Poprawki błędów w istniejących pytaniach** — trafienia z `sprawdz_duplikaty.sh` (i inne wiersze, które zobaczysz przy okazji) czytaj też pod kątem poprawności. Jeśli jesteś **pewien**, że istniejący wiersz jest błędny (zła poprawna odpowiedź, poprawna odpowiedź powtórzona wśród błędnych, fałszywe stwierdzenie w treści, niejednoznaczne pytanie z kilkoma poprawnymi odpowiedziami, literówka w nazwie własnej), popraw go **w miejscu** w pliku kategorii / `pytanka/dane/pytania.csv`:
   - zachowaj kolumny `category`, `subcategory`, `level` i datę `added` (nie zmieniaj dat istniejących wierszy); popraw tylko to, co błędne (treść, odpowiedź, błędne odpowiedzi), a kolumnę `validated` **wyczyść** (zostaw pustą, żeby walidator sprawdził wiersz ponownie),
   - jeśli nie da się pytania sensownie naprawić — usuń wiersz,
   - przy wątpliwościach nie zmieniaj — wypisz wiersz w raporcie jako „do sprawdzenia”,
   - poprawiony wiersz musi dalej przejść `waliduj.mjs`, a poprawa nie może stworzyć duplikatu faktu,
   - każdą poprawkę zapisz (stary → nowy, jednym zdaniem) do opisu PR i licz do raportu.
   Tak samo: jeśli zauważysz błąd w tym skillu lub jego skryptach — popraw go w tym samym PR.

5. **Zapis**
   - Pytania: dopisz każdy wiersz na końcu `pytania/dane/kategorie/<Kategoria>.csv` (jeśli plik nie kończy się znakiem nowej linii — najpierw ją dodaj). Poza poprawkami z kroku 4a nie edytuj plików kategorii w innych miejscach i nie zmieniaj dat istniejących wierszy.
   - Pytanka: dopisz na końcu `pytanka/dane/pytania.csv` (nagłówek zostaje, BOM zostaje).
   - Przebuduj: `node pytania/tools/merge_kategorie.mjs` (musi przejść bez błędu). Nigdy nie edytuj `pytania/dane/pytania.csv` ręcznie.
   - `pytania/tools/postep.txt` dotyczy `generate-quiz-batch` — tego skilla nie zmieniaj.

6. **Walidacja** — `node .claude/skills/daily-quiz-questions/waliduj.mjs` musi zwrócić `OK` (sprawdza tylko wiersze z pustym `validated`: nowe i poprawione). Potem oznacz je: `node .claude/skills/daily-quiz-questions/waliduj.mjs --oznacz <data>` i przebuduj `node pytania/tools/merge_kategorie.mjs`. Dodatkowo sprawdź liczby: `grep -c ';<data>;'` (data `added` i średnik po niej) w plikach kategorii (suma = liczba pozycji planu dla Pytań) i w `pytanka/dane/pytania.csv`. Upewnij się, że para kategoria;poziom z paczki pokrywa się 1:1 z planem. Bez testów przeglądarkowych.

7. **Dostarczenie**
   - Commit (po polsku): `Pytania: dzienna paczka RRRR-MM-DD` — pliki kategorii, `pytania/dane/pytania.csv`, `pytanka/dane/pytania.csv` (+ poprawki istniejących pytań z kroku 4a i ewentualne poprawki tego skilla).
   - `git -c push.negotiate=true push -u origin <gałąź>`.
   - PR przez REST (GraphQL/`gh pr` nie działa): `gh api repos/twoznia/gry/pulls -f title=... -f head=<gałąź> -f base=main -f body=...`, potem `gh api -X PUT repos/twoznia/gry/pulls/<numer>/merge -f merge_method=merge`.
   - Konflikt przy merge: `git fetch origin main && git rebase origin/main`; przy konflikcie w `pytania/dane/pytania.csv` weź wersję z main, dokończ rebase i przebuduj `merge_kategorie.mjs`, zwaliduj, `git push --force-with-lease`, spróbuj merge raz jeszcze. Jeśli nadal się nie da — zostaw PR otwarty i zgłoś to.

8. **Raport** (krótko, po polsku): ile pytań dodano do Pytań i do Pytanek, czy PR zmergowany (link), ile kandydatów odrzucono jako duplikaty, ile istniejących pytań poprawiono/usunięto (krótko co) i ewentualne wiersze „do sprawdzenia”.
