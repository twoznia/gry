#!/usr/bin/env bash
# Sprawdza kandydatów na pytania pod kątem powtórzeń faktów (bez wczytywania całych CSV).
# Wejście: plik z liniami  slot|słowo1,słowo2|wiersz_csv
#   slot      – dowolny identyfikator (np. 7a)
#   słowa     – 1–3 charakterystyczne fragmenty (nazwa własna, termin, poprawna odpowiedź)
#   wiersz_csv – gotowy wiersz pytania z pustym validated na końcu (Pytania 10 pól / Pytanka 9 pól)
# Wyjście: "slot OK" albo "slot ✗" + trafienia (=ANS: ta sama poprawna odpowiedź w tej kategorii,
# [słowo]: wiersze tej kategorii zawierające słowo). Trafienia ocenia się ręcznie — część to szum.
# Użycie (z katalogu głównego repo): bash .claude/skills/daily-quiz-questions/sprawdz_duplikaty.sh kandydaci.txt
set -u
while IFS='|' read -r slot kws row; do
  [ -z "$row" ] && continue
  # Plik docelowy po liczbie pól (Pytanka 9, Pytania 10 — z kolumną validated, zwykle pustą) — nazwy kategorii mogą się powtarzać (np. „Sport”)
  c=${row%%;*}; nf=$(echo "$row" | awk -F';' '{print NF}')
  if [ "$nf" -eq 9 ]; then f=pytanka/dane/pytania.csv; else f="pytania/dane/kategorie/$c.csv"; fi
  a=$(echo "$row" | cut -d';' -f5)
  q=$(echo "$row" | cut -d';' -f4)
  # Identyczny tekst pytania (niezależnie od odpowiedzi) — zawsze duplikat
  out=$(awk -F';' -v q="$q" 'tolower($4)==tolower(q){print "  =Q: "$4";"$5}' "$f" | head -1)
  out+=$'\n'$(awk -F';' -v c="$c" -v a="$a" 'tolower($1)==tolower(c) && tolower($5)==tolower(a){print "  =ANS: "$4}' "$f" | head -2)
  IFS=',' read -ra K <<< "$kws"
  for k in "${K[@]}"; do
    out+=$'\n'$(grep -iF -- "$k" "$f" | grep "^$c;" | cut -d';' -f4,5 | sed "s/^/  [$k] /" | head -2)
  done
  out=$(echo "$out" | grep -v '^$' | cut -c1-160)
  if [ -n "$out" ]; then echo "$slot ✗ $(echo "$row" | cut -d';' -f4 | cut -c1-70)"; echo "$out"; else echo "$slot OK"; fi
done < "$1"
