import type { FormulaDef } from './formulaDef';

/**
 * Formel-Lupe (ⓘ) für alle Kern-Kennzahlen: jede einmal mathematisch (Mini-TeX → MathML)
 * und einmal in Worten, plus Rechenbeispiel und Lesehilfe.
 * Alle Beispiele sind mit den Engine-Funktionen nachgerechnet (wilson, shrink, multiplayerEloDeltas, winProbabilities …).
 */
export const CORE_FORMULAS = {
  /* ------------------------------------------------------------ Basis */
  games: {
    title: 'Spiele (Stichprobe n)',
    math: [String.raw`n = \left| \{\, g \in G_{\text{Filter}} \mid g\ \text{abgeschlossen} \,\} \right|`],
    where: [
      [String.raw`G_{\text{Filter}}`, 'alle Partien, die zum aktuellen Filter passen (Zeitraum, Saison, Abend, Spielerzahl, Modus, Regel)'],
      [String.raw`n`, 'Stichprobengröße: Anzahl gezählter Partien'],
      [String.raw`\mid`, '„für die gilt“'],
    ],
    words:
      'Zählt, wie viele Partien in die Auswertung eingehen. Mitgezählt werden nur abgeschlossene Partien mit mindestens einer gespielten Runde bzw. Hand – laufende, pausierte oder leere Partien bleiben außen vor, damit halbe Spiele keine Statistik verzerren.\n\nDas n ist die wichtigste Zahl neben jeder Kennzahl: Je kleiner es ist, desto stärker kann Zufall das Ergebnis bestimmen. Deshalb markiert Stichwerk Werte mit weniger als 5 Partien mit einem gelben n-Badge.',
    example: 'Du hast 12 Wizard-Partien angelegt, eine davon läuft noch → n = 11. Filterst du auf „30 Tage“ und 4 davon liegen länger zurück → n = 7.',
    read: 'Faustregel: Unter 5 Partien sind Unterschiede zwischen Spielern meist Zufall, ab etwa 20 Partien werden Tendenzen belastbar. Vergleiche Spieler mit ähnlich großem n oder schalte die Bayes-Adjustierung ein.',
  },
  wins: {
    title: 'Siege (mit geteilten Siegen)',
    math: [String.raw`W = \sum_{g=1}^{n} w_g`, String.raw`w_g = \cases{1/m_g & \text{bei Platz 1} \\ 0 & \text{sonst}}`],
    where: [
      [String.raw`W`, 'Siege eines Spielers (kann Brüche wie 3,5 enthalten)'],
      [String.raw`w_g`, 'Sieganteil in Partie g'],
      [String.raw`m_g`, 'Anzahl der Spieler bzw. Parteien, die sich in Partie g Platz 1 teilen'],
      [String.raw`n`, 'deine Partien im Filter'],
    ],
    words:
      'Ein Sieg zählt 1. Teilen sich mehrere Spieler (oder Canasta-Parteien) punktgleich den ersten Platz, wird der Sieg fair aufgeteilt: Bei zwei Gleichplatzierten bekommt jeder ½, bei drei jeder ⅓. So wird pro Partie immer genau ein Sieg verteilt – niemand wird für einen Gleichstand doppelt belohnt.\n\nIm Canasta-Teammodus bekommt jedes Mitglied der Gewinnerpartei den vollen Sieganteil der Partei.',
    example: 'Du gewinnst 3 Partien allein und teilst dir einmal Platz 1 mit einer Mitspielerin → W = 3 + ½ = 3,5.',
    read: 'Siege allein sagen wenig, solange die Spielzahlen verschieden sind – vergleiche lieber Winrate oder Platzierungs-Score.',
  },
  winRate: {
    title: 'Winrate (Wilson-95-%-Intervall)',
    math: [
      String.raw`\hat{p} = \frac{W}{n}`,
      String.raw`c = \frac{\hat{p} + \frac{z^2}{2n}}{1 + \frac{z^2}{n}}`,
      String.raw`h = \frac{z}{1 + \frac{z^2}{n}} \sqrt{\frac{\hat{p}(1 - \hat{p})}{n} + \frac{z^2}{4n^2}}`,
      String.raw`\mathrm{CI}_{95} = [\,c - h,\ c + h\,]`,
    ],
    where: [
      [String.raw`\hat{p}`, 'beobachtete Siegquote (angezeigt in %)'],
      [String.raw`W`, 'Siege inklusive geteilter Siege (z. B. ½)'],
      [String.raw`n`, 'Partien im Filter'],
      [String.raw`z`, '1,96 – Quantil der Normalverteilung für 95 %'],
      [String.raw`c`, 'Mitte des Intervalls (leicht Richtung 50 % verschoben)'],
      [String.raw`h`, 'halbe Intervallbreite'],
    ],
    words:
      'Die Winrate ist der Anteil deiner Partien, die du gewonnen hast (geteilte Siege anteilig). Weil wenige Partien stark vom Zufall abhängen, zeigt der Balken zusätzlich ein Wilson-Konfidenzintervall: den Bereich, in dem deine „wahre“ Siegquote mit 95 % Sicherheit liegt.\n\nWilson statt der Schulformel p ± 1,96·√(p(1−p)/n), weil die bei kleinem n und bei 0 % oder 100 % unsinnige Intervalle liefert (nach zwei Siegen aus zwei Partien etwa „100 % ± 0“). Wilson zieht die Mitte leicht Richtung 50 % und bleibt immer im Bereich 0–100 %.',
    example: '3 Siege in 10 Partien → 30 %, Intervall ≈ 11–60 %. 30 Siege in 100 Partien → ebenfalls 30 %, aber Intervall ≈ 22–40 %: gleiche Quote, viel genauer bestimmt.',
    read: 'Überlappen sich die Intervalle zweier Spieler stark, ist der Unterschied noch nicht belastbar. Die „faire“ Winrate hängt von der Tischgröße ab (zu viert 25 %, im Canasta-Duell 50 %) – lies den Wert immer in diesem Kontext.',
  },
  recordCanasta: {
    title: 'Canasta-Record',
    math: [
      String.raw`\text{Record} = W\text{–}L`,
      String.raw`W = \sum_{g} [\,S_g > \max_j S_{j,g}\,]`,
      String.raw`L = \sum_{g} [\,S_g < \max_j S_{j,g}\,]`,
      String.raw`\text{Quote} = \frac{W + \frac{T}{2}}{W + L + T} \cdot 100\,\%`,
    ],
    where: [
      [String.raw`W, L`, 'Siege und Niederlagen'],
      [String.raw`S_g`, 'Endstand deiner Partei in Partie g'],
      [String.raw`S_{j,g}`, 'Endstand der anderen Partei j'],
      [String.raw`T`, 'Remis: Erster mit Gleichstand'],
    ],
    words:
      'Die Bilanz wie im Sport: erst die Siege, dann die Niederlagen. Im Team zählt das Ergebnis der Partei für alle, die dazugehören. Spielen drei oder mehr Parteien einzeln, ist nur der alleinige erste Platz ein Sieg, alles dahinter eine Niederlage.\n\nEndet eine Partie an der Spitze mit Gleichstand, steht sie als Remis an dritter Stelle, zum Beispiel 4–2–1. In der Quote zählt ein Remis halb.',
    example: '6 Partien: viermal gewonnen, zweimal verloren → 4–2, Quote 67 %.',
    read: 'Mehr Siege als Niederlagen heißt positiver Record. Bei wenigen Partien steckt noch viel Kartenglück darin: 4–2 und 2–4 liegen nur zwei Partien auseinander.',
  },
  recordWizard: {
    title: 'Wizard-Record',
    math: [
      String.raw`\text{Record} = \sum_{g} (N_g - p_g) \;\text{–}\; \sum_{g} (p_g - 1)`,
      String.raw`\text{Quote} = \frac{\text{gewonnene Duelle}}{\sum_g (N_g - 1)} \cdot 100\,\%`,
    ],
    where: [
      [String.raw`N_g`, 'Spielerzahl in Partie g'],
      [String.raw`p_g`, 'dein Platz in Partie g'],
      [String.raw`N_g - p_g`, 'Mitspieler hinter dir: gewonnene Duelle'],
      [String.raw`p_g - 1`, 'Mitspieler vor dir: verlorene Duelle'],
    ],
    words:
      'Wizard kennt mehr als Sieg und Niederlage, deshalb zählt jede Partie als Duell gegen jeden Mitspieler. Wer am Ende weniger Punkte hat als du, ist ein gewonnenes Duell, wer mehr hat, ein verlorenes. So stecken Platz und Spielerzahl zusammen in einem Record: Platz 2 zu fünft ist 3–1, Platz 2 zu dritt nur 1–1.\n\nDie Tabelle „Plätze nach Spielerzahl“ zeigt, wie oft du welchen Platz belegt hast, je Spielerzahl in einer eigenen Zeile. Haben zwei gleich viele Punkte, steht dieses Duell als Remis an dritter Stelle und zählt in der Quote halb.',
    example: 'Platz 1 zu fünft (4–0), Platz 3 zu viert (1–2) und Platz 2 zu dritt (1–1) → zusammen 6–3, Quote 67 %.',
    read: '50 % sind an jedem Tisch genau die Mitte, egal wie viele mitspielen. Der Record belohnt deshalb auch gute zweite Plätze. Wie oft du wirklich gewonnen hast, steht in der Spalte für Platz 1.',
  },
  podium: {
    title: 'Podium-Quote',
    math: [
      String.raw`\mathrm{Podium} = \frac{1}{n}\sum_{g=1}^{n} [\,\rho_g \le L(N_g)\,] \cdot 100\,\%`,
      String.raw`L(N) = \cases{3 & N \ge 4 \\ \max(1, N - 1) & N \le 3}`,
    ],
    where: [
      [String.raw`\rho_g`, 'dein Wettkampf-Platz in Partie g (Gleichstand: 1-1-3)'],
      [String.raw`N_g`, 'Anzahl Spieler bzw. Parteien in Partie g'],
      [String.raw`L(N)`, 'Podiumsgrenze für die Tischgröße'],
      [String.raw`[\,\cdot\,]`, 'Iverson-Klammer: 1, wenn die Bedingung stimmt, sonst 0'],
    ],
    words:
      'Wie oft landest du auf dem Podium? Bei vier und mehr Spielern zählen die Plätze 1–3. An kleinen Tischen wäre das sinnlos (zu dritt stünde jeder immer auf dem Podium), deshalb zählt bei N ≤ 3 nur Platz ≤ N − 1 – zu dritt also Platz 1–2, im Canasta-Duell oder 2-gegen-2 nur der Sieg.\n\nGleichstände zählen wie im Sport: Teilen sich zwei Spieler Platz 3, stehen beide auf dem Podium (Wettkampf-Platz 1-1-3). Endet ein Canasta-Duell unentschieden, sind beide Erste.',
    example: '10 Partien zu viert: 2× Platz 1, 3× Platz 2, 1× Platz 3, 4× Platz 4 → 6/10 = 60 %.',
    read: 'Die Podium-Quote misst Konstanz statt Dominanz: Wer selten gewinnt, aber fast nie Letzter wird, hat eine hohe Podium-Quote bei moderater Winrate. Zu viert läge reiner Zufall bei 75 %.',
  },
  avgRank: {
    title: 'Ø Platzierung (Rang)',
    math: [
      String.raw`\bar{\rho} = \frac{1}{n}\sum_{g=1}^{n} \rho_g`,
      String.raw`\rho_i = 1 + \#\{j : S_j > S_i\} + \frac{\#\{j \ne i : S_j = S_i\}}{2}`,
    ],
    where: [
      [String.raw`\bar{\rho}`, 'durchschnittlicher Rang (kleiner = besser)'],
      [String.raw`\rho_g`, 'dein Rang in Partie g'],
      [String.raw`S_j`, 'Endstand von Spieler bzw. Partei j'],
      [String.raw`\#\{\ldots\}`, 'Anzahl der Elemente'],
    ],
    words:
      'Dein durchschnittlicher Platz über alle Partien – 1 wäre perfekt. Bei Punktgleichheit bekommen alle Beteiligten den Mittelwert der betroffenen Plätze: Zwei Spieler auf Platz 1/2 erhalten je Rang 1,5. Dadurch bleibt die Rangsumme pro Partie immer gleich und Gleichstände verzerren nichts.',
    example: 'Endstände 10, 30, 30, 5 → Ränge 3; 1,5; 1,5; 4. Deine Ränge in drei Partien 1; 3; 2 → Ø 2,0.',
    read: 'Der Rang hängt von der Tischgröße ab: Platz 3 zu sechst ist gut, zu dritt der letzte Platz. Für Vergleiche über verschiedene Tischgrößen ist der normalisierte Platzierungs-Score besser geeignet.',
  },
  placement: {
    title: 'Normalisierter Platzierungs-Score',
    math: [String.raw`\mathrm{PS}_g = \frac{N_g - \rho_g}{N_g - 1} \cdot 100`, String.raw`\overline{\mathrm{PS}} = \frac{1}{n}\sum_{g=1}^{n} \mathrm{PS}_g`],
    where: [
      [String.raw`N_g`, 'Spieler bzw. Parteien in Partie g'],
      [String.raw`\rho_g`, 'dein Rang (Gleichstand → Durchschnittsrang)'],
      [String.raw`\mathrm{PS}_g`, 'Score dieser Partie: 100 = Sieg, 0 = letzter Platz'],
      [String.raw`n`, 'deine Partien im Filter'],
    ],
    words:
      'Übersetzt jede Platzierung auf eine Skala von 0 bis 100: Sieger bekommen 100, Letzte 0, alles dazwischen linear. So werden Partien mit unterschiedlicher Spielerzahl vergleichbar – Platz 2 von 6 (80) ist mehr wert als Platz 2 von 3 (50).\n\nDer Ø-Score über alle Partien ist die Hauptkennzahl der Ranglisten, weil er jede Partie berücksichtigt und nicht nur Siege.',
    example: '5 Spieler, du wirst Zweiter: (5 − 2)/(5 − 1) · 100 = 75. Teilst du dir Platz 2–3: Rang 2,5 → 62,5.',
    read: 'Ein zufällig spielender Mensch landet im Schnitt bei 50. Werte deutlich über 50 bedeuten, dass du regelmäßig vor der Konkurrenz landest. Im Canasta-Duell ist der Score 100 (Sieg) oder 0 (Niederlage).',
  },
  bayes: {
    title: 'Empirical-Bayes-Adjustierung',
    math: [String.raw`\hat{\theta} = \frac{n \cdot x + m \cdot \mu}{n + m}`, String.raw`\hat{\theta} = x + \frac{m}{n + m}\,(\mu - x)`],
    where: [
      [String.raw`x`, 'Rohwert des Spielers (z. B. Winrate oder Platzierungs-Score)'],
      [String.raw`n`, 'Partien des Spielers'],
      [String.raw`\mu`, 'Gruppenmittel (gewichtet nach Partien bzw. Runden)'],
      [String.raw`m`, 'Prior-Stärke aus den Einstellungen (Standard 5)'],
      [String.raw`\hat{\theta}`, 'adjustierter Wert'],
    ],
    words:
      'Kleine Stichproben schwanken stark: Wer 2 von 2 Partien gewinnt, hat 100 % Winrate – das sagt aber kaum etwas. Die Bayes-Adjustierung tut so, als hättest du zusätzlich m „Durchschnittspartien“ gespielt, und mischt deinen Wert entsprechend mit dem Gruppenmittel.\n\nMit wenigen Partien rückt der Wert deshalb stark zur Mitte, mit vielen Partien bleibt er fast unverändert (die zweite Zeile zeigt das: Der Anteil m/(n + m) schrumpft mit wachsendem n). So lassen sich Spieler mit sehr unterschiedlicher Spielzahl fair in einer Rangliste vergleichen.',
    example: 'm = 5, Gruppen-Winrate μ = 25 %. 2 Siege aus 2 Partien → (2 · 100 + 5 · 25)/7 ≈ 46,4 %. 40 Partien mit 40 % → (40 · 40 + 5 · 25)/45 ≈ 38,3 %.',
    read: 'Die Adjustierung ändert nur die Rangliste, nicht deine Rohdaten. Ein größeres m macht die Liste vorsichtiger, ein kleineres lässt Ausreißer stehen. Auch die Wizard-Hit-Rate wird mit der Partienzahl als n gewichtet.',
  },
  avgFinal: {
    title: 'Ø Endpunkte, Median & IQR',
    math: [
      String.raw`\bar{S} = \frac{1}{n}\sum_{g=1}^{n} S_g`,
      String.raw`h = (n - 1)\,q + 1, \quad l = \lfloor h \rfloor`,
      String.raw`Q_q = s_{(l)} + (h - l)\,(s_{(l+1)} - s_{(l)})`,
      String.raw`\mathrm{Median} = Q_{0,5}, \quad \mathrm{IQR} = Q_{0,75} - Q_{0,25}`,
    ],
    where: [
      [String.raw`S_g`, 'dein Endstand in Partie g (Canasta: Endstand deiner Partei)'],
      [String.raw`s_{(l)}`, 'l-kleinster Endstand nach dem Sortieren'],
      [String.raw`q`, 'gesuchtes Quantil, z. B. 0,25 / 0,5 / 0,75'],
      [String.raw`\mathrm{IQR}`, 'Interquartilsabstand: Breite der mittleren 50 %'],
    ],
    words:
      'Der Durchschnitt deiner Endstände zeigt dein typisches Punkteniveau, reagiert aber stark auf Ausreißer: Eine Katastrophen-Partie zieht ihn deutlich nach unten. Deshalb stehen daneben der Median – der mittlere Wert, wenn man alle Endstände sortiert – und der IQR, die Spannweite der mittleren Hälfte deiner Ergebnisse.\n\nQuantile werden mit linearer Interpolation zwischen zwei Nachbarwerten berechnet (Standardverfahren „Typ 7“, wie in R und bei QUANTIL.INKL in Excel).',
    example: 'Endstände 90, 180, 240, 260, 310 → Ø 216, Median 240, Q₂₅ = 180, Q₇₅ = 260 → IQR 80.',
    read: 'Liegt der Ø deutlich unter dem Median, hast du ein paar richtig schlechte Partien. Ein kleiner IQR heißt: Du spielst sehr gleichmäßig. Endpunkte hängen von Rundenzahl und Tischgröße ab – vergleiche nur ähnliche Partien.',
  },
  perRound: {
    title: 'Ø Punkte pro Runde',
    math: [String.raw`\bar{x} = \frac{1}{R}\sum_{r=1}^{R} x_r`, String.raw`x_r = \cases{20 + 10\,a_r & b_r = a_r \\ -10\,|b_r - a_r| & b_r \ne a_r}`],
    where: [
      [String.raw`R`, 'alle deine gespielten Runden (über alle Partien im Filter)'],
      [String.raw`x_r`, 'deine Punkte in Runde r'],
      [String.raw`b_r`, 'deine Ansage'],
      [String.raw`a_r`, 'tatsächlich gemachte Stiche'],
    ],
    words:
      'Wie viele Punkte holst du im Schnitt pro Wizard-Runde? Jede Runde zählt gleich viel, egal in welcher Partie. Ein Treffer bringt 20 Punkte plus 10 pro Stich, jeder Stich Abweichung kostet 10 Punkte.\n\nDer Wert hängt weniger an der Partielänge als die Endpunkte. Beachte aber: Runden mit vielen Karten bringen mehr Punkte und mehr Risiko – zu dritt wird bis 20 Karten gespielt, zu sechst nur bis 10.',
    example: 'Runden mit +40, −10, +20 und +30 → Ø (40 − 10 + 20 + 30)/4 = 20 Punkte.',
    read: 'Positiv heißt: Du gewinnst im Schnitt mehr, als du verlierst. Zusammen mit der Volatilität σ ergibt sich die Risk-Adjusted Efficiency.',
  },
  volatility: {
    title: 'Volatilität (σ der Rundenpunkte)',
    math: [String.raw`\sigma = \sqrt{\frac{1}{R - 1}\sum_{r=1}^{R} (x_r - \bar{x})^2}`],
    where: [
      [String.raw`x_r`, 'deine Punkte in Runde r'],
      [String.raw`\bar{x}`, 'Ø Punkte pro Runde'],
      [String.raw`R`, 'Anzahl deiner Runden (bei R < 2 ist σ = 0)'],
    ],
    words:
      'Die Standardabweichung misst, wie stark deine Rundenergebnisse um deinen Schnitt schwanken. Ein kleines σ heißt: Du spielst berechenbar, mit kleinen Gewinnen und kleinen Verlusten. Ein großes σ heißt: große Treffer und teure Fehlschläge wechseln sich ab.\n\nGeteilt wird durch R − 1 (Stichproben-Standardabweichung), weil der Mittelwert selbst aus denselben Daten geschätzt wird.',
    example: 'Runden +30, −10, +50, +40 → Ø 27,5; Abweichungen 2,5 / −37,5 / 22,5 / 12,5 → Quadratsumme 2075 → σ = √(2075/3) ≈ 26,3.',
    read: 'Volatilität ist nicht „schlecht“ – entscheidend ist das Verhältnis zur Rendite (RAE, Risiko/Rendite-Plot). Wer oft Partien mit vielen Karten pro Runde spielt (zu dritt bis 20), hat naturgemäß ein höheres σ.',
  },
  rae: {
    title: 'Risk-Adjusted Efficiency (RAE)',
    math: [String.raw`\mathrm{RAE} = \frac{\bar{x}}{\sigma}`, String.raw`\mathrm{RAE} = 0 \quad \text{falls}\ \sigma = 0`],
    where: [
      [String.raw`\bar{x}`, 'Wizard: Ø Punkte pro Runde · Canasta: Ø Punkte pro Hand'],
      [String.raw`\sigma`, 'Standardabweichung derselben Punkte'],
    ],
    words:
      'Die RAE setzt Ertrag und Risiko ins Verhältnis – ähnlich der Sharpe-Ratio bei Geldanlagen: Wie viele Punkte holst du pro „Einheit Schwankung“? Wer im Schnitt viel holt und dabei konstant bleibt, hat eine hohe RAE; wer seine Punkte nur mit wilden Ausschlägen erzielt, eine niedrige.\n\nIn Wizard wird mit Runden gerechnet, in Canasta mit Händen.',
    example: 'Ø 12 Punkte pro Runde bei σ = 24 → RAE = 0,5. Ein Spieler mit ebenfalls Ø 12, aber σ = 40 kommt nur auf 0,3.',
    read: 'Negativ = im Schnitt Punkteverlust. Vergleiche RAE nur innerhalb eines Spiels (Wizard mit Wizard), da die Punkteverteilungen der beiden Spiele völlig verschieden sind.',
  },
  streaks: {
    title: 'Streaks (Serien)',
    math: [
      String.raw`\mathrm{Streak} = \max_{i \le j} \{\, j - i + 1 \mid e_i = \cdots = e_j = 1 \,\}`,
      String.raw`\text{Win:}\ e_g = [\,w_g > 0\,]`,
      String.raw`\text{Hit:}\ e_r = [\,b_r = a_r\,]`,
    ],
    where: [
      [String.raw`e`, 'Ereignisfolge in zeitlicher Reihenfolge (1 = Erfolg, 0 = nicht)'],
      [String.raw`w_g`, 'Sieganteil in Partie g (geteilte Siege zählen)'],
      [String.raw`b_r,\ a_r`, 'Ansage und gemachte Stiche in Runde r'],
    ],
    words:
      'Die Win-Streak ist deine längste Serie von Wizard-Partien in Folge (chronologisch, im aktuellen Filter), in denen du gewonnen oder dir den Sieg geteilt hast. Die Hit-Streak ist die längste Folge exakt getroffener Ansagen innerhalb einer einzelnen Partie – sie reißt am Partieende ab.\n\nStreaks sind Rekord-Kennzahlen: Sie zeigen Spitzenleistungen, aber wenig über deine typische Stärke.',
    example: 'Partien chronologisch: Sieg, Sieg, Niederlage, Sieg, Sieg, Sieg, Niederlage → Win-Streak 3. Runden einer Partie: ✓✓✓✗✓✓✓✓✓✗ → Hit-Streak 5.',
    read: 'Lange Serien entstehen schon durch Zufall, wenn man viele Partien spielt – vergleiche Streaks nur bei ähnlicher Spielzahl.',
  },

  /* ---------------------------------------------------------- Bidding */
  hitRate: {
    title: 'Hit-Rate (Trefferquote)',
    math: [String.raw`\mathrm{HR} = \frac{1}{R}\sum_{r=1}^{R} [\,b_r = a_r\,] \cdot 100\,\%`, String.raw`\mathrm{CI}_{95}: \ \text{Wilson-Intervall mit}\ z = 1,96`],
    where: [
      [String.raw`R`, 'Anzahl deiner Runden'],
      [String.raw`b_r`, 'Ansage in Runde r'],
      [String.raw`a_r`, 'tatsächlich gemachte Stiche'],
      [String.raw`[\,\cdot\,]`, 'Iverson-Klammer: 1 bei Treffer, sonst 0'],
    ],
    words:
      'Wie oft triffst du deine Ansage exakt? Eine Runde zählt als Treffer, wenn gemachte Stiche und Ansage genau übereinstimmen – egal ob 0 oder 7 angesagt war. Die Hit-Rate ist die zentrale Präzisions-Kennzahl in Wizard, weil nur exakte Treffer Pluspunkte bringen.\n\nDas Wilson-Konfidenzintervall (95 %) zeigt, wie genau der Wert bei deiner Rundenzahl bestimmt ist. Mit eingeschalteter Bayes-Option wird die Hit-Rate zum Tischmittel geschrumpft.',
    example: '42 Treffer in 60 Runden → 70 %, Intervall ≈ 57–80 %.',
    read: 'Runden mit vielen Karten sind schwerer zu treffen – vergleiche deshalb auch die Hit-Rate nach Bid-Höhe. Die Spalte „Stirnrunde“ zeigt die Hit-Rate in der verdeckt gespielten ersten Runde.',
  },
  aggression: {
    title: 'Aggressivitäts-Index (Bid-Share)',
    math: [String.raw`\mathrm{AGG} = \frac{1}{R}\sum_{r=1}^{R} \frac{b_r}{k_r} \cdot N_r \cdot 100`],
    where: [
      [String.raw`b_r`, 'deine Ansage in Runde r'],
      [String.raw`k_r`, 'Karten (= Stiche) in Runde r'],
      [String.raw`N_r`, 'Spieler am Tisch'],
    ],
    words:
      'Wie viel vom Kuchen beanspruchst du mit deinen Ansagen? Fair wäre ein N-tel aller Stiche. Der Index setzt deine Ansage ins Verhältnis zu diesem fairen Anteil: 100 heißt „genau dein Anteil“, 150 heißt „anderthalbmal so viel“.\n\nDurch die Normierung mit k und N sind Runden mit 3 und mit 15 Karten sowie Tische mit 3 und 6 Spielern direkt vergleichbar.',
    example: '4 Spieler, 8 Karten, du sagst 3 an → 3/8 · 4 · 100 = 150. Fair wären 2 Stiche (= 100).',
    read: 'Ab etwa 112 färbt Stichwerk den Wert als deutlich offensiv, ab 90 abwärts als defensiv. Ob das gut ist, zeigt erst der Vergleich mit Hit-Rate und MSE: aggressiv und trotzdem treffsicher ist die Königsdisziplin.',
  },
  trickShare: {
    title: 'Trick-Share (Stich-Anteil)',
    math: [String.raw`\mathrm{TS} = \frac{1}{R}\sum_{r=1}^{R} \frac{a_r}{k_r} \cdot N_r \cdot 100`],
    where: [
      [String.raw`a_r`, 'gemachte Stiche in Runde r'],
      [String.raw`k_r`, 'Karten in Runde r'],
      [String.raw`N_r`, 'Spieler am Tisch'],
    ],
    words:
      'Das Gegenstück zum Aggressivitäts-Index – aber für die tatsächlich gemachten Stiche: Wie viel deines fairen Stich-Anteils holst du wirklich? 100 = genau ein N-tel der Stiche.\n\nIm Vergleich mit dem Bid-Share erkennst du systematische Fehleinschätzungen: Liegt dein Bid-Share deutlich über dem Trick-Share, sagst du mehr an, als du machst.',
    example: '4 Spieler, 8 Karten, du machst 1 Stich → 1/8 · 4 · 100 = 50.',
    read: 'Über alle Spieler einer Runde gemittelt ergibt der Trick-Share genau 100, weil alle Stiche verteilt werden. Ein hoher Trick-Share ist nicht automatisch gut – Punkte gibt es nur für exakte Treffer.',
  },
  buckets: {
    title: 'Hit-Rate nach Bid-Höhe',
    math: [
      String.raw`\mathrm{HR}_B = \frac{\#\{r : b_r \in B,\ b_r = a_r\}}{\#\{r : b_r \in B\}}`,
      String.raw`B \in \{\, \{0\},\ \{1, 2\},\ \{3, 4\},\ \{5, 6, \ldots\} \,\}`,
    ],
    where: [
      [String.raw`B`, 'Bid-Bucket: 0er, 1–2, 3–4, 5+'],
      [String.raw`b_r`, 'Ansage in Runde r'],
      [String.raw`a_r`, 'gemachte Stiche'],
    ],
    words:
      'Teilt deine Runden nach der Höhe der Ansage in vier Gruppen und berechnet für jede Gruppe die Trefferquote. So siehst du, wo deine Stärken liegen: Manche Spieler treffen Nullen sicher, verschätzen sich aber bei hohen Ansagen – oder umgekehrt.\n\nJede Zelle zeigt ihr eigenes n, denn hohe Ansagen sind selten und deshalb oft wenig belastbar.',
    example: '12 Null-Ansagen, davon 10 getroffen → 0er-Hit-Rate 83 %. 5 Ansagen ab 5 Stichen, davon 2 getroffen → 40 % (n = 5, geringe Konfidenz).',
    read: 'Vergleiche die Buckets mit deiner Gesamt-Hit-Rate: Eine deutlich schwächere Gruppe zeigt, welche Ansage-Höhe du überdenken solltest.',
  },
  mse: {
    title: 'Mean Signed Error (Bias)',
    math: [String.raw`\mathrm{MSE} = \frac{1}{R}\sum_{r=1}^{R} (a_r - b_r)`],
    where: [
      [String.raw`a_r`, 'gemachte Stiche in Runde r'],
      [String.raw`b_r`, 'Ansage in Runde r'],
      [String.raw`R`, 'Anzahl deiner Runden'],
    ],
    words:
      'Der mittlere vorzeichenbehaftete Fehler zeigt, in welche Richtung du dich verschätzt. Negativ heißt: Du machst im Schnitt weniger Stiche als angesagt – du überbietest (Overbidder). Positiv heißt: Du machst mehr als angesagt – du bietest zu vorsichtig (Underbidder).\n\nAchtung: MSE steht hier für Mean Signed Error, nicht für den quadratischen Fehler. Weil sich Fehler in beide Richtungen aufheben, ist ein MSE nahe 0 nur zusammen mit dem MAE aussagekräftig.',
    example: 'Ansagen 3, 2, 4 und gemachte Stiche 2, 2, 3 → Fehler −1, 0, −1 → MSE ≈ −0,67: deutliche Overbidder-Tendenz.',
    read: 'Werte unter −0,2 markiert Stichwerk gelb als Overbidder-Tendenz, Werte über +0,2 als Underbidder-Tendenz.',
  },
  mae: {
    title: 'Mean Absolute Error',
    math: [String.raw`\mathrm{MAE} = \frac{1}{R}\sum_{r=1}^{R} |a_r - b_r|`, String.raw`\bar{x}_{\text{Strafe}} = -10 \cdot \mathrm{MAE}`],
    where: [
      [String.raw`a_r`, 'gemachte Stiche in Runde r'],
      [String.raw`b_r`, 'Ansage in Runde r'],
      [String.raw`\bar{x}_{\text{Strafe}}`, 'Ø Strafpunkte pro Runde (über alle Runden)'],
    ],
    words:
      'Der mittlere absolute Fehler misst, um wie viele Stiche du im Schnitt danebenliegst – unabhängig von der Richtung. 0 hieße: jede Ansage exakt getroffen. Anders als die Hit-Rate unterscheidet der MAE zwischen „knapp daneben“ und „völlig verschätzt“.\n\nWeil jeder Stich Abweichung genau 10 Punkte kostet, ist MAE × 10 exakt dein durchschnittlicher Strafpunkte-Verlust pro Runde.',
    example: 'Abweichungen −1, 0, −1, +2 → MAE = (1 + 0 + 1 + 2)/4 = 1,0 Stiche → im Schnitt 10 Strafpunkte pro Runde.',
    read: 'Je kleiner, desto besser. Ein niedriger MAE bei mäßiger Hit-Rate heißt: Wenn du danebenliegst, dann meist nur knapp.',
  },
  calibration: {
    title: 'Kalibrierungs-Plot',
    math: [String.raw`y(b) = \frac{1}{n_b}\sum_{r : b_r = b} a_r`, String.raw`\text{ideal:}\ y(b) = b`],
    where: [
      [String.raw`b`, 'Ansage-Höhe (x-Achse)'],
      [String.raw`y(b)`, 'Ø tatsächlich gemachte Stiche bei dieser Ansage (y-Achse)'],
      [String.raw`n_b`, 'Anzahl Runden mit Ansage b (Punktgröße)'],
    ],
    words:
      'Für jede Ansage-Höhe wird gemittelt, wie viele Stiche du dann tatsächlich gemacht hast. Liegt der Punkt auf der 45°-Linie, bist du perfekt kalibriert: Wenn du 3 sagst, machst du im Schnitt auch 3.\n\nPunkte unterhalb der Linie bedeuten Überschätzung (du sagst mehr an, als du machst), Punkte oberhalb Unterschätzung. Größere Punkte stehen für mehr Runden und sind verlässlicher.',
    example: 'Du hast 8-mal 2 angesagt und dabei 1, 2, 2, 3, 2, 1, 2, 2 Stiche gemacht → Ø 1,875: knapp unter der Linie.',
    read: 'Fällt die Kurve gerade bei hohen Ansagen unter die Linie, überschätzt du große Hände. Kleine Punkte (wenig n) nicht überinterpretieren.',
  },
  ev: {
    title: 'Expected Value je Bid-Level',
    math: [
      String.raw`\mathrm{EV}(b) = \frac{1}{n_b}\sum_{r : b_r = b} x_r`,
      String.raw`b \in \{\, 0,\ 1,\ 2,\ 3,\ \ge 4 \,\}`,
      String.raw`x_r = \cases{20 + 10\,a_r & b_r = a_r \\ -10\,|b_r - a_r| & \text{sonst}}`,
    ],
    where: [
      [String.raw`\mathrm{EV}(b)`, 'Ø Rundenpunkte bei Ansage b'],
      [String.raw`n_b`, 'Runden mit dieser Ansage'],
      [String.raw`x_r`, 'deine Punkte in Runde r'],
    ],
    words:
      'Was bringt dir eine bestimmte Ansage im Schnitt ein? Für jede Ansage-Höhe (0, 1, 2, 3 und 4+) werden alle Rundenpunkte gemittelt – Treffer und Fehlschläge zusammen. So siehst du, welche Ansagen sich für dich lohnen.\n\nHohe Ansagen bringen bei Treffern viel (20 + 10 pro Stich), kosten bei Fehlschlägen aber oft mehrere Stiche Abweichung. Der EV fasst beides in einer Zahl zusammen.',
    example: 'Viermal 2 angesagt: Treffer (+40), 1 daneben (−10), Treffer (+40), 2 daneben (−20) → EV = 50/4 = 12,5.',
    read: 'Ein negativer EV heißt: Diese Ansage-Höhe kostet dich im Schnitt Punkte. Das kleine n unter jedem Wert zeigt, wie belastbar er ist.',
  },
  hitMiss: {
    title: 'Treffer vs. Fehlschlag',
    math: [
      String.raw`\bar{x}_{\text{Treffer}} = \frac{1}{|T|}\sum_{r \in T} (20 + 10\,a_r)`,
      String.raw`\bar{x}_{\text{Miss}} = \frac{1}{|M|}\sum_{r \in M} \left(-10\,|b_r - a_r|\right)`,
      String.raw`\bar{x} = \mathrm{HR} \cdot \bar{x}_{\text{Treffer}} + (1 - \mathrm{HR}) \cdot \bar{x}_{\text{Miss}}`,
    ],
    where: [
      [String.raw`T`, 'Runden mit exaktem Treffer'],
      [String.raw`M`, 'Runden mit Fehlschlag'],
      [String.raw`|T|`, 'Anzahl der Runden in T'],
      [String.raw`\mathrm{HR}`, 'Hit-Rate als Anteil (0–1)'],
    ],
    words:
      'Zerlegt deine Rundenpunkte in zwei Hälften: Wie viel bringt dir ein Treffer im Schnitt, und wie viel kostet dich ein Fehlschlag? Ein Treffer ist umso wertvoller, je mehr Stiche dabei angesagt waren; ein Fehlschlag umso teurer, je weiter du danebenliegst.\n\nZusammen mit der Hit-Rate ergibt sich daraus exakt dein Ø pro Runde (dritte Zeile).',
    example: 'Treffer mit 0, 2 und 1 Stichen → (20 + 40 + 30)/3 = +30. Fehlschläge um 1 und 3 Stiche → (−10 − 30)/2 = −20.',
    read: 'Hohe Ø-Treffer-Punkte zeigen Mut zu großen Ansagen; ein kleiner Ø-Verlust zeigt, dass Fehlschläge meist nur knapp ausfallen.',
  },
  quadrant: {
    title: 'Risiko/Rendite-Quadranten',
    math: [
      String.raw`x_i = \sigma_i, \quad y_i = \bar{x}_i`,
      String.raw`Q_i = \cases{\text{Dominant} & y_i \ge \tilde{y} \land x_i \le \tilde{x} \\ \text{High-Risk} & y_i \ge \tilde{y} \land x_i > \tilde{x} \\ \text{Passiv} & y_i < \tilde{y} \land x_i \le \tilde{x} \\ \text{Chaos} & y_i < \tilde{y} \land x_i > \tilde{x}}`,
    ],
    where: [
      [String.raw`\sigma_i`, 'Volatilität von Spieler i (x-Achse)'],
      [String.raw`\bar{x}_i`, 'Ø Punkte pro Runde (y-Achse)'],
      [String.raw`\tilde{x},\ \tilde{y}`, 'Gruppen-Mediane von σ und Ø Pkt/Runde'],
    ],
    words:
      'Jeder Spieler wird als Punkt eingetragen: nach rechts mehr Schwankung, nach oben mehr Punkte pro Runde. Die Mediane der Gruppe teilen das Feld in vier Quadranten: „Dominant / Konstant“ (viele Punkte, wenig Risiko), „High-Risk / High-Reward“ (viele Punkte, viel Risiko), „Passiv / Sicher“ (wenig Punkte, wenig Risiko) und „Chaos“ (wenig Punkte, viel Risiko).\n\nMediane statt Mittelwerte, damit ein einzelner Extremspieler die Grenzen nicht verschiebt.',
    example: 'Gruppen-Mediane: σ = 25 und Ø 8 Pkt/Runde. Du: σ = 20, Ø 12 → oben links, „Dominant / Konstant“.',
    read: 'Die Quadranten sind relativ zur Gruppe – mit anderen Mitspielern kann derselbe Spielstil in einem anderen Feld landen. Oben links ist das Ziel.',
  },

  /* ---------------------------------------------------------- Kontext */
  seat: {
    title: 'Seat-/Positions-Matrix',
    math: [
      String.raw`\mathrm{pos}(s) = (s - d - 1)\;\mathrm{mod}\;N`,
      String.raw`\mathrm{HR}_p = \frac{\#\{r : \mathrm{pos}_r = p,\ b_r = a_r\}}{\#\{r : \mathrm{pos}_r = p\}}`,
      String.raw`p \in \{\, 0 = \text{1. Ansager},\ \text{Mitte},\ N - 1 = \text{Geber} \,\}`,
    ],
    where: [
      [String.raw`s`, 'dein Sitzplatz'],
      [String.raw`d`, 'Sitz des Gebers in dieser Runde'],
      [String.raw`N`, 'Spieler am Tisch'],
      [String.raw`p`, 'Ansage-Position (Gruppe)'],
    ],
    words:
      'Wer zuerst ansagen muss, weiß am wenigsten über die anderen; der Geber sagt zuletzt an und kennt alle Ansagen – ist dafür bei der Regel „Stiche dürfen nicht aufgehen“ eingeschränkt. Die Matrix zeigt deine Hit-Rate und Ø Punkte getrennt nach Ansage-Position: 1. Ansager (links vom Geber), Mitte und Geber.\n\nDie Tönung jeder Zelle zeigt die Abweichung von deiner eigenen Gesamt-Hit-Rate – so erkennst du, wo du besser oder schlechter spielst als sonst.',
    example: '4 Spieler, Geber auf Sitz 2: Ansage-Reihenfolge Sitz 3 → 0 → 1 → 2. Sitz 3 ist 1. Ansager (Position 0), Sitz 2 als Geber Position 3.',
    read: 'Grüne Tönung = an dieser Position besser als dein Schnitt, rote = schwächer. Kleine Abweichungen sind bei wenigen Runden meist Zufall – achte auf das n.',
  },
  dealerCurse: {
    title: 'Geber-Fluch',
    math: [
      String.raw`f = k - \sum_{j \ne d} b_j, \quad \text{Sperre} \iff 0 \le f \le k`,
      String.raw`\Delta = \mathrm{HR}_{\text{gesperrt}} - \mathrm{HR}^{k\text{-adj}}_{\text{übrige}}`,
      String.raw`\mathrm{HR}^{k\text{-adj}}_{\text{übrige}} = \frac{1}{n}\sum_{r \in \text{gesperrt}} \mathrm{HR}_{\text{übrige}}(\beta(k_r))`,
      String.raw`\text{Zufall} = \pm 1{,}96 \sqrt{\frac{\tilde p\,(1 - \tilde p)}{n} + \sum_{\beta} \left(\frac{n_\beta}{n}\right)^{2} \frac{\tilde q_\beta (1 - \tilde q_\beta)}{m_\beta}}`,
    ],
    where: [
      [String.raw`f`, 'verbotene Geber-Ansage'],
      [String.raw`d`, 'Geber'],
      [String.raw`k`, 'Karten in der Runde'],
      [String.raw`\text{übrige}`, 'alle eigenen Runden ohne Sperre, auch die als Nicht-Geber'],
      [String.raw`\beta(k)`, 'Kartenzahl-Band: 1–3, 4–6, 7–10, 11–15, 16–20'],
      [String.raw`n,\ n_\beta`, 'gesperrte Geber-Runden insgesamt und je Band'],
      [String.raw`m_\beta`, 'Vergleichsrunden je Band'],
      [String.raw`\tilde p,\ \tilde q_\beta`, '(Treffer + 1) / (Runden + 2) der gesperrten Runden und der Vergleichsrunden je Band'],
    ],
    words:
      'Bei der Regel „Stiche dürfen nicht aufgehen“ darf der Geber nicht so ansagen, dass die Summe aller Ansagen genau der Kartenzahl entspricht. Der Geber-Fluch misst, ob diese Sperre Treffer kostet: die Hit-Rate als gesperrter Geber minus die Hit-Rate in den übrigen eigenen Runden.\n\nDer Geber sagt zuletzt an und weiß deshalb am meisten. Der Fluch ist also das, was die Sperre kostet, abzüglich dieses Vorteils. Verglichen wird nur mit Runden ähnlicher Kartenzahl, denn mit vielen Karten trifft man seltener.\n\nDie Zufallsspanne sagt, wie groß der Unterschied allein durch Glück werden kann (95 %).',
    example: '5 Karten, die anderen sagen 1 + 2 + 1 = 4 an → f = 1: Der Geber darf nicht 1 sagen. Gesperrt 8 von 20 getroffen (40 %), in den übrigen Runden mit ähnlicher Kartenzahl 33 von 60 (55 %) → Δ = −15 pp. Zufallsspanne: ±25 pp. Die −15 pp können also noch Glück sein.',
    read: 'Negativ = die Sperre schadet. Der Balken bleibt grau, solange der Unterschied innerhalb der Zufallsspanne liegt. Den Archetyp „Geber-Fluch-Opfer“ gibt es ab 10 gesperrten Runden, wenn Δ unter −15 pp und außerhalb der Zufallsspanne liegt und du deutlich schlechter abschneidest als der Gruppenmedian.',
  },
  table: {
    title: 'Tisch-Dynamik',
    math: [
      String.raw`\Delta_r = \sum_{i=1}^{N} b_{i,r} - k_r`,
      String.raw`\text{Lage} = \cases{\text{Overbid (+1, +2, +3+)} & \Delta_r > 0 \\ \text{Exakt} & \Delta_r = 0 \\ \text{Underbid} & \Delta_r < 0}`,
    ],
    where: [
      [String.raw`\Delta_r`, 'Summe aller Ansagen minus Kartenzahl'],
      [String.raw`b_{i,r}`, 'Ansage von Spieler i in Runde r'],
      [String.raw`k_r`, 'Karten in Runde r'],
    ],
    words:
      'Beschreibt die Stimmung am Tisch: Sagen alle zusammen mehr Stiche an, als es gibt (Overbid), muss mindestens einer danebenliegen und es wird um jeden Stich gekämpft. Sagen sie weniger an (Underbid), muss jemand ungewollt Stiche nehmen. Bei „Exakt“ könnten theoretisch alle treffen.\n\nFür jede Lage zeigt die Tabelle deine Hit-Rate und Ø Punkte; Overbid ist zusätzlich nach +1, +2 und +3 oder mehr aufgeschlüsselt.',
    example: '6 Karten, Ansagen 2 + 1 + 3 + 2 = 8 → Δ = +2: „Over +2“ – mindestens ein Spieler muss scheitern.',
    read: 'Die Tönung zeigt die Abweichung von deiner eigenen Hit-Rate. Wer bei starkem Overbid noch trifft, behält im Stichkampf die Nerven.',
  },
  clutch: {
    title: 'Clutch-Hit-Rate',
    math: [String.raw`C = \{\, r : r > R - 3 \,\}`, String.raw`\mathrm{HR}_{\text{Clutch}} = \frac{1}{|C|} \sum_{r \in C} [\,b_r = a_r\,]`],
    where: [
      [String.raw`C`, 'deine Clutch-Runden: die letzten drei gespielten Runden jeder Partie'],
      [String.raw`R`, 'gespielte Runden der Partie'],
      [String.raw`b_r, a_r`, 'Ansage und gemachte Stiche in Runde r'],
      [String.raw`[\,\cdot\,]`, 'Iverson-Klammer: 1, wenn die Aussage stimmt, sonst 0'],
    ],
    words:
      'Die letzten drei Runden sind die Crunchtime: Die meisten Karten sind im Spiel, es geht um die meisten Punkte und kaum jemand kann danach noch etwas aufholen. Die Clutch-Hit-Rate ist deine Trefferquote genau in diesen Runden.\n\nSie ist der härteste Kern des Lategames. Wie du über ganze Spielphasen hinweg abschneidest, zeigt die Karte „Early-, Mid- & Lategame“.',
    example: '15 Runden: Clutch = Runden 13, 14 und 15. Triffst du zwei davon → 67 %.',
    read: 'Liegt deine Clutch-Hit-Rate mindestens 10 pp über dem Tischwert (bei ≥ 9 Clutch-Runden), vergibt Stichwerk den Archetyp „Clutch-Finisher“.',
  },
  leadConversion: {
    title: 'Lead-Conversion',
    math: [
      String.raw`h = \lfloor R/2 \rfloor`,
      String.raw`L = \{\, g : S_g(h) = \max_j S_{g,j}(h) \,\}`,
      String.raw`\mathrm{LC} = \frac{|\{g \in L : w_g > 0\}|}{|L|}`,
    ],
    where: [
      [String.raw`S_g(h)`, 'dein Punktestand nach h Runden'],
      [String.raw`L`, 'Partien, in denen du zur Halbzeit (allein oder geteilt) geführt hast'],
      [String.raw`w_g`, 'Sieganteil (auch ein geteilter Sieg zählt als Erfolg)'],
    ],
    words:
      'Wie oft machst du aus einer Halbzeitführung auch einen Sieg? Betrachtet werden alle Partien, in denen du nach der Hälfte der Runden vorne lagst (auch geteilt). Die Lead-Conversion ist der Anteil davon, den du am Ende gewonnen hast – ein geteilter Sieg zählt mit.\n\nSie trennt Spieler, die Vorsprünge sicher nach Hause bringen, von solchen, die gut starten, aber hinten raus einbrechen.',
    example: 'Du führst in 8 Partien zur Halbzeit und gewinnst davon 6 → 75 %.',
    read: 'Werte nahe 100 % zeigen Abgeklärtheit. Beachte den Bruch unter dem Wert – oft gibt es nur wenige Halbzeitführungen.',
  },
  desperation: {
    title: 'Desperation-Bidding-Index',
    math: [
      String.raw`D = \{\, r \in C : S_i^{\text{vor}}(r) < \max_j S_j^{\text{vor}}(r) \,\}`,
      String.raw`\Delta = \mathrm{AGG}(D) - \mathrm{AGG}_{\text{gesamt}}`,
      String.raw`\mathrm{EV}_D = \frac{1}{|D|}\sum_{r \in D} x_r`,
    ],
    where: [
      [String.raw`C`, 'Clutch-Runden: die letzten drei gespielten Runden'],
      [String.raw`D`, 'deine Clutch-Runden, in die du mit Rückstand gehst'],
      [String.raw`S^{\text{vor}}(r)`, 'Punktestand vor der Runde'],
      [String.raw`\mathrm{AGG}`, 'Aggressivitäts-Index (Bid-Share)'],
      [String.raw`x_r`, 'deine Punkte in Runde r'],
    ],
    words:
      'Liegst du in den letzten drei Runden hinten, ist die Versuchung groß, mit riskanten Ansagen alles auf eine Karte zu setzen. Der Index vergleicht deinen Bid-Share in genau diesen Rückstand-Runden mit deinem Bid-Share insgesamt: Ein positives Δ heißt, du bietest in der Verzweiflung offensiver.\n\nDer EV zeigt, ob sich das lohnt – also deine Ø Punkte in diesen Runden.',
    example: 'Gesamt-Bid-Share 100, in Rückstand-Clutch-Runden 130 → Δ = +30 pp. EV −12: Die Hail-Mary-Ansagen kosten dich im Schnitt 12 Punkte pro Runde.',
    read: 'Ein hohes Δ mit positivem EV ist mutig und klug; ein hohes Δ mit stark negativem EV verschenkt Punkte. Werte über +10 pp hebt Stichwerk hervor.',
  },
  tilt: {
    title: 'Tilt-Detektor',
    math: [
      String.raw`T = \{\, r \ge 2 : x_{r-1} \le -20 \,\}`,
      String.raw`\Delta = \mathrm{HR}(T) - \mathrm{HR}^{k\text{-adj}}(\bar{T})`,
      String.raw`\mathrm{HR}^{k\text{-adj}}(\bar{T}) = \frac{1}{n}\sum_{r \in T} \mathrm{HR}_{\bar{T}}(\beta(k_r))`,
      String.raw`\text{Zufall} = \pm 1{,}96 \sqrt{\frac{\tilde p\,(1 - \tilde p)}{n} + \sum_{\beta} \left(\frac{n_\beta}{n}\right)^{2} \frac{\tilde q_\beta (1 - \tilde q_\beta)}{m_\beta}}`,
    ],
    where: [
      [String.raw`T`, 'Runden direkt nach einem „Bad Beat“ (Vorrunde ≤ −20, also ≥ 2 Stiche daneben)'],
      [String.raw`\bar{T}`, 'alle übrigen eigenen Runden ab Runde 2'],
      [String.raw`x_{r-1}`, 'deine Punkte in der Vorrunde'],
      [String.raw`\beta(k)`, 'Kartenzahl-Band: 1–3, 4–6, 7–10, 11–15, 16–20'],
      [String.raw`n,\ n_\beta`, 'Runden nach Bad Beats insgesamt und je Band'],
      [String.raw`m_\beta`, 'Vergleichsrunden je Band'],
      [String.raw`\tilde p,\ \tilde q_\beta`, '(Treffer + 1) / (Runden + 2) nach Bad Beats und in den Vergleichsrunden je Band'],
    ],
    words:
      'Spielst du nach einem bitteren Fehlschlag schlechter? Als Bad Beat zählt eine Runde mit −20 Punkten oder weniger – du lagst also mindestens zwei Stiche daneben. Verglichen wird deine Hit-Rate in der jeweils nächsten Runde mit deiner Hit-Rate in allen anderen Runden.\n\nVerglichen wird nur mit Runden ähnlicher Kartenzahl: Bad Beats passieren vor allem mit vielen Karten, und die folgende Runde hat noch mehr. Ohne diese Bereinigung sähe die höhere Schwierigkeit fälschlich wie Tilt aus.\n\nDie Zufallsspanne sagt, wie groß der Unterschied allein durch Glück werden kann (95 %).',
    example: 'Nach Bad Beats 9 von 20 getroffen (45 %), in den übrigen Runden mit ähnlicher Kartenzahl 58 von 100 (58 %) → Δ = −13 pp. Zufallsspanne: ±24 pp. Ein Beweis für Tilt ist das noch nicht.',
    read: 'Negativ = nach Bad Beats triffst du seltener, positiv = du bleibst eiskalt. Grau = der Unterschied kann noch Zufall sein. Ab 8 Runden nach Bad Beats vergibt Stichwerk die Archetypen „Tilt-Anfällig“ (Δ ≤ −10 pp, außerhalb der Zufallsspanne und deutlich unter dem Gruppenmedian) und „Eiskalt“ (Δ ≥ +5 pp und außerhalb der Zufallsspanne).',
  },
  wpa: {
    title: 'Win Probability Added (WPA)',
    math: [
      String.raw`\mathrm{WPA}_i(r) = P_i(r) - P_i(r - 1)`,
      String.raw`P_i(r) = \sum_x \Pr(F_i = x) \int_0^1 \prod_{j \ne i} \left( \Pr(F_j < x) + u\, \Pr(F_j = x) \right) du`,
      String.raw`F_i = S_i(r) + x_{i,r+1} + \cdots + x_{i,R}, \qquad \Pr(x = 20 + 10b) = h_k\, q_k(b)`,
      String.raw`\text{Clutch-WPA}_i = \sum_{r > R - 3} \mathrm{WPA}_i(r)`,
    ],
    where: [
      [String.raw`P_i(r)`, 'Siegwahrscheinlichkeit von Spieler i nach Runde r (Siegwahrscheinlichkeit 2.0)'],
      [String.raw`S_i(r)`, 'Punktestand nach Runde r'],
      [String.raw`F_i`, 'möglicher Endstand: Stand plus alle Restrunden, exakt gefaltet'],
      [String.raw`h_k,\ q_k(b)`, 'Trefferquote bei k Karten und Verteilung der getroffenen Ansagen (aus euren Runden)'],
      [String.raw`u`, 'Hilfsvariable für geteilte Siege bei Gleichstand'],
      [String.raw`R`, 'Rundenzahl der Partie'],
    ],
    words:
      'Nach jeder Runde berechnet Stichwerk für jeden Spieler die Siegwahrscheinlichkeit – exakt aus allen noch möglichen Rundenergebnissen (siehe Siegwahrscheinlichkeit 2.0). WPA ist die Veränderung dieser Wahrscheinlichkeit durch eine Runde.\n\nSummiert zeigt sie, wie viel Siegchance du selbst erspielt (oder verspielt) hast. Clutch-WPA zählt nur die letzten drei Runden, in denen eine Runde besonders viel entscheidet.',
    example: 'Vor Runde 14 hast du 30 % Siegchance, nach einem Treffer mit 4 Stichen 45 % → WPA = +15 pp. Ein Fehlschlag, der dich auf 12 % drückt, wäre −18 pp.',
    read: 'WPA bewertet Runden nach ihrer Wirkung auf das Ergebnis: Ein Treffer in der letzten Runde bei knappem Stand zählt viel mehr als derselbe Treffer in Runde 2. Steht der Sieger schon fest, bringt auch ein großer Treffer kaum noch WPA.',
  },
  trump: {
    title: 'Trumpf-Statistik',
    math: [
      String.raw`\mathrm{HR}_c = \frac{\#\{r : t_r = c,\ b_r = a_r\}}{\#\{r : t_r = c\}}`,
      String.raw`\bar{x}_c = \frac{1}{n_c}\sum_{r : t_r = c} x_r`,
    ],
    where: [
      [String.raw`c`, 'Trumpffarbe: Rot, Gelb, Grün, Blau oder kein Trumpf'],
      [String.raw`t_r`, 'getrackter Trumpf in Runde r'],
      [String.raw`n_c`, 'Runden mit Trumpf c'],
      [String.raw`x_r`, 'deine Punkte in Runde r'],
    ],
    words:
      'Für Partien mit aktiviertem Trumpf-Tracking zeigt die Tabelle deine Hit-Rate und Ø Punkte je Trumpffarbe. „Kein Trumpf“ steht für Runden ohne Trumpffarbe, etwa wenn ein Narr aufgedeckt wird oder in der letzten Runde.\n\nSo erkennst du, ob du mit bestimmten Trumpflagen besser oder schlechter klarkommst – zum Beispiel, weil du Runden ohne Trumpf anders einschätzt.',
    example: '20 Runden mit Rot als Trumpf, 14 davon getroffen → 70 %.',
    read: 'Die Farben sind im Prinzip gleichwertig – größere Unterschiede zwischen ihnen sind bei kleinem n meist Zufall. Aussagekräftiger ist der Vergleich „mit Trumpf“ gegen „kein Trumpf“.',
  },
  elo: {
    title: 'Wizard-Elo 4.0 (Platz, Abstand, Gegner, Einspielphase)',
    math: [
      String.raw`S_{ij} = 0{,}7 \cdot H_{ij} + 0{,}3 \cdot \Phi\left( \frac{p_i - p_j}{\sigma_{\text{Paar}}} \right)`,
      String.raw`E_{ij} = \tfrac{1}{2} + 0{,}65 \cdot \left( \frac{1}{1 + 10^{(R_j - R_i)/1200}} - \tfrac{1}{2} \right)`,
      String.raw`\Delta R_i = \lambda_i \cdot \frac{K}{\sqrt{2(N - 1)}} \sum_{j \ne i} (S_{ij} - E_{ij})`,
      String.raw`\sigma_{\text{Paar}}^2 = \sum_{r} d_{k_r}^2`,
    ],
    where: [
      [String.raw`H_{ij}`, 'Platz: 1, wenn i vor j landet, ½ bei Gleichstand, 0 dahinter'],
      [String.raw`p_i`, 'Endstand von i'],
      [String.raw`\sigma_{\text{Paar}}`, 'Glücks-Streuung des Abstands zweier Spieler in dieser Partie'],
      [String.raw`d_k^2`, 'mittlere quadrierte Punkt-Differenz zweier Spieler in einer Runde mit k Karten – gemessen in allen euren Partien (bei wenigen Daten mit Vorwissen gemittelt)'],
      [String.raw`\Phi`, 'Standardnormalverteilung'],
      [String.raw`S_{ij}`, 'Ergebnis-Wert: ½ bei Gleichstand, 0,85 beim knappsten Sieg, bis 1 bei einem klaren'],
      [String.raw`E_{ij}`, 'Erwartung aus den Ratings vor der Partie, immer zwischen 0,175 und 0,825'],
      [String.raw`R_i`, 'Rating vor der Partie (Start 1500)'],
      [String.raw`K`, 'Lernrate (Standard 64, in den Einstellungen)'],
      [String.raw`N`, 'Spieler in der Partie'],
      [String.raw`\lambda_i`, 'Lernfaktor der Einspielphase: 3 für ganz Neue, 1 für Eingespielte (siehe „Einspielphase“)'],
    ],
    words:
      'Elo 4.0 zerlegt jede Partie in Duelle – jeder gegen jeden. Jedes Duell bekommt einen Ergebnis-Wert zwischen 0 und 1.\n\nPlatz (70 %): Liegst du am Ende vor dem Gegner, ist das allein schon 0,7 wert – egal, wie knapp es war.\n\nAbstand (30 %): Den Rest gibt es dafür, wie klar du vorn liegst. Der Punktabstand wird durch die Glücks-Streuung σ_Paar geteilt – den Abstand, der zwischen zwei Spielern allein durch die Karten typischerweise entsteht. Die App misst ihn direkt aus den Rundenpunkten aller eurer Partien. Ein hauchdünner Sieg ist 0,85 wert, ein klarer fast 1.\n\nGegnerstärke: Abgezogen wird, was die Ratings erwarten ließen. Gegen Stärkere bringt ein Sieg etwas mehr, gegen Schwächere etwas weniger. Die Erwartung geht nur abgeschwächt ein und bleibt immer unter dem Wert des knappsten Siegs. Deshalb gilt ohne Ausnahme: Jeder Gegner hinter dir bringt Elo, jeder vor dir kostet. Wer allein gewinnt, verliert nie Elo; wer allein Letzter wird, gewinnt nie welche.\n\nFeldgröße: Jedes Duell zählt mit dem Gewicht 1/√(2(N − 1)), zu dritt also ½. In einer Sechserrunde zählt jedes einzelne Duell weniger, die ganze Partie aber mehr als ein Duell – sie verrät mehr über die Spielstärke.\n\nEinspielphase: Wer neu ist oder lange nicht gespielt hat, bewegt sich stärker – die erste Partie zählt dreifach, danach immer weniger, bis die Einstufung sicher ist (Faktor λ). Unter eingespielten Spielern bleibt die Summe aller Änderungen exakt null. Woraus sich deine Änderung in einer Partie zusammensetzt, zeigt der Elo-Beleg in der Partie-Ansicht.',
    example:
      'Vier eingespielte Spieler mit je 1500, Endstand 320 / 180 / 150 / −40, σ_Paar = 160 (15 Runden). Gewicht je Duell 64 / √6 = 26,1. Wer gewinnt, holt S = 0,94 · 0,96 · 1,00 bei E = 0,5 → 26,1 · (0,44 + 0,46 + 0,50) = +36,5. Zweiter Platz +10,6, dritter −9,5, letzter −37,5. Mit 1700 statt 1500 gäbe es für den Sieg +31,6: Der Elo-Vorsprung macht nur wenig aus. Wären alle vier ganz neu (λ = 3), zählte dieselbe Partie dreifach: +109,4 / +31,7 / −28,6 / −112,5.',
    read: 'Wie viel Elo es gibt, entscheidet vor allem der Platz, dann der Abstand und nur ein wenig die Stärke der Gegner. 1500 ist der Startwert. In Simulationen mit bekannter wahrer Spielstärke sagt Wizard-Elo 4.0 Ergebnisse so gut voraus wie Elo 3.1. Die wahre Rangfolge trifft es etwas langsamer (Rangkorrelation nach 30 Partien 0,77 statt 0,79), weil der Abstand weniger zählt.',
  },
  canastaElo: {
    title: 'Canasta-Elo 4.0 (Team, Partner, Anteil, Einspielphase)',
    math: [
      String.raw`R_t = \frac{1}{|t|}\sum_{p \in t} R_p`,
      String.raw`S_{tu} = 0{,}7 \cdot H_{tu} + 0{,}3 \cdot \Phi\left( \frac{P_t - P_u}{\sigma_{\text{Paar}}} \right), \quad \sigma_{\text{Paar}} = d_h \sqrt{H}`,
      String.raw`D_t = \frac{K}{\sqrt{2(T - 1)}}\sum_{u \ne t} (S_{tu} - E_{tu})`,
      String.raw`\Delta R_p = \lambda_t \cdot D_t \cdot \bar{s} \cdot \frac{\sigma_p^2}{\sum_{q \in t} \sigma_q^2}`,
    ],
    where: [
      [String.raw`t,\ u`, 'Parteien (Teams oder Einzelspieler)'],
      [String.raw`R_t`, 'Team-Rating = Ø der Mitglieder – ein stärkerer Partner hebt die Erwartung an euch'],
      [String.raw`H_{tu}`, 'Platz: 1 vor Partei u, ½ bei Gleichstand, 0 dahinter'],
      [String.raw`P_t`, 'Endstand der Partei'],
      [String.raw`d_h`, 'typische Streuung der Punkt-Differenz zweier Parteien in einer Hand (aus allen euren Partien)'],
      [String.raw`H`, 'gespielte Hände'],
      [String.raw`E_{tu}`, 'Erwartung wie beim Wizard-Elo, immer zwischen 0,175 und 0,825'],
      [String.raw`T`, 'Anzahl Parteien'],
      [String.raw`\bar{s}`, 'Ø Teamgröße der Partie'],
      [String.raw`\sigma_p`, 'Unsicherheit von p vor der Partie – wer unsicherer eingestuft ist, trägt den größeren Anteil'],
      [String.raw`\lambda_t`, 'Lernfaktor der Einspielphase der Partei, aus der Team-Unsicherheit √(Ø σ²): 3 für ein ganz neues Team, 1 für Eingespielte'],
    ],
    words:
      'Im Canasta treten Parteien gegeneinander an. Jede Partei bekommt als Rating den Durchschnitt ihrer Mitglieder; dann läuft dieselbe Elo-4.0-Rechnung wie bei Wizard über die Parteien: Der Sieg selbst zählt 70 %, der Abstand 30 % (gemessen an der Glücks-Streuung der Partie), und die Gegnerstärke geht abgeschwächt ein. Je mehr Hände gespielt wurden, desto größer ist die Streuung d_h·√H – 1000 Punkte Vorsprung nach 3 Händen wiegen mehr als nach 10.\n\nDer Partner zählt über das Team-Rating: Mit einem stärkeren Partner seid ihr eher Favorit – ein Sieg bringt dann etwas weniger, eine Niederlage kostet etwas mehr. Mit einem schwächeren Partner ist es umgekehrt. Ein Sieg bringt aber immer Elo.\n\nDas Team-Ergebnis wird nach Unsicherheit verteilt: Wer neu ist oder lange pausiert hat (großes σ), bekommt den größeren Teil – über diese Person verrät die Partie am meisten. Bei gleicher Unsicherheit bewegen sich beide genau gleich. Dazu kommt die Einspielphase: Ist ein Team noch unsicher eingestuft, zählt die Partie für beide mehr (Faktor λ der Partei). Unter eingespielten Teams bleibt die Summe aller Änderungen exakt null. In Einzelpartien (jeder für sich) entspricht Canasta-Elo dem Wizard-Verfahren.',
    example:
      'Anna (1600, σ 140) und Ben (1400, σ 280) schlagen Clara und Dana (je 1500, σ 175) mit 5200 : 3900 nach 5 Händen, d_h = 1180 → σ_Paar = 1180 · √5 ≈ 2640. Φ(1300 / 2640) = 0,69 → S = 0,7 + 0,3 · 0,69 = 0,91, E = 0,5 → D = 64 / √2 · 0,407 = +18,4. Anteile 140² : 280² = 20 % : 80 % → Anna +7,4, Ben +29,4; Clara und Dana je −18,4 – so wäre es unter Eingespielten. Hier sind beide Teams noch unsicher eingestuft: Team-σ √((140² + 280²) / 2) ≈ 221 → λ = 1,57, Gegner σ 175 → λ = 1,22. Ergebnis: Anna +11,6, Ben +46,3, Clara und Dana je −22,4.',
    read: 'Canasta-Elo und Wizard-Elo sind getrennte Skalen; das Combo-Elo führt beide Spiele zusammen. In Simulationen sind Vorhersagen und Rangfolge praktisch so gut wie bei Elo 3.1 (Rangkorrelation nach 30 Partien 0,48). Die Aufteilung nach Unsicherheit hilft vor allem, wenn neue Spieler dazukommen.',
  },

  /* ---------------------------------------------------------- Canasta */
  perHand: {
    title: 'Punkte pro Hand',
    math: [String.raw`\bar{h} = \frac{1}{H}\sum_{j=1}^{H} h_j`, String.raw`\sigma_h = \sqrt{\frac{1}{H - 1}\sum_{j=1}^{H} (h_j - \bar{h})^2}`],
    where: [
      [String.raw`h_j`, 'Punkte deiner Partei in Hand j (inklusive Abzüge)'],
      [String.raw`H`, 'Anzahl Hände'],
      [String.raw`\sigma_h`, 'Standardabweichung der Handpunkte'],
    ],
    words:
      'Der Durchschnitt zeigt, wie viele Punkte deine Partei pro Hand einfährt – das Canasta-Gegenstück zu „Punkte pro Runde“. Daneben stehen der Median (robust gegen einzelne Riesenhände) und die Standardabweichung σ als Maß für die Schwankung.\n\nIm Teammodus bekommt jedes Mitglied die Handpunkte seiner Partei. Gezählt werden Detail- und Quick-Hände.',
    example: 'Hände 600, −50, 1200, 250 → Ø 500, Median 425, σ ≈ 537.',
    read: 'Ein Ø weit über dem Median heißt: Ein paar Monster-Hände ziehen den Schnitt hoch. Ein hohes σ ist im Canasta normal, weil Canastas und Ausmachen große Sprünge erzeugen.',
  },
  pace: {
    title: 'Pace (Hände bis zum Ziel)',
    math: [String.raw`\mathrm{Pace} = \frac{1}{|Z|}\sum_{g \in Z} H_g`, String.raw`Z = \{\, g : S_{g,\text{du}} \ge \text{Ziel} \,\}`],
    where: [
      [String.raw`H_g`, 'Anzahl Hände der Partie g'],
      [String.raw`Z`, 'deine Partien, in denen deine Partei die Zielpunktzahl erreicht hat'],
      [String.raw`S_{g,\text{du}}`, 'Endstand deiner Partei in Partie g'],
    ],
    words:
      'Wie viele Hände brauchst du (bzw. deine Partei) bis zur Zielpunktzahl, z. B. 5000? Gezählt werden nur Partien, in denen deine Partei das Ziel tatsächlich erreicht hat – Open-End-Partien, vorzeitig beendete Partien und Partien, in denen der Gegner zuerst ankam, fallen heraus.\n\nSo misst die Pace dein eigenes Tempo auf dem Weg zum Ziel und nicht bloß die Länge der Partien, an denen du beteiligt warst.',
    example: 'Partien bis 5000 enden nach 9, 11 und 7 Händen → Pace = 27/3 = 9,0.',
    read: 'Kleinere Werte = schnellere Partien. Vergleiche nur Partien mit gleichem Ziel (5000, 7500, 10000), sonst verzerrt die Zielhöhe den Wert.',
  },
  negRate: {
    title: 'Negativ-Hand-Quote',
    math: [String.raw`\mathrm{NQ} = \frac{\#\{j : h_j < 0\}}{H} \cdot 100\,\%`],
    where: [
      [String.raw`h_j`, 'Punkte deiner Partei in Hand j'],
      [String.raw`H`, 'Anzahl Hände'],
    ],
    words:
      'Wie oft schließt deine Partei eine Hand mit Minuspunkten ab? Das passiert, wenn die Gegner ausmachen, während du noch viele Karten auf der Hand hast, oder wenn du ohne Auslage Rote Dreien hältst.\n\nDie Quote ist ein Risiko-Indikator: Sie zeigt, wie oft es dich erwischt – unabhängig davon, wie hoch der Verlust ausfällt.',
    example: '3 negative Hände von 20 → 15 %.',
    read: 'Je niedriger, desto besser. Wie teuer es wird, wenn es dich erwischt, zeigt der Caught-Heavy-Index.',
  },
  purity: {
    title: 'Purity Ratio (Reinheit)',
    math: [String.raw`\mathrm{Purity} = \frac{P}{P + M} \cdot 100\,\%`],
    where: [
      [String.raw`P`, 'reine Canastas (ohne Joker und Zweier) aus Detail-Händen'],
      [String.raw`M`, 'gemischte Canastas aus Detail-Händen'],
    ],
    words:
      'Welcher Anteil deiner Canastas ist rein? Reine Canastas bringen nach Standardregel 500 statt 300 Bonuspunkte, sind aber schwerer zu bauen, weil keine Joker oder Zweier helfen dürfen. Eine hohe Purity zeigt Geduld und gute Kartenplanung.\n\nGezählt werden nur Detail-Hände, in denen deine Partei ausgelegt hat – Quick-Hände enthalten keine Canasta-Aufschlüsselung.',
    example: '6 reine und 9 gemischte Canastas → 6/15 = 40 %.',
    read: 'Ab 50 % und mindestens 10 Prozentpunkten über dem Gruppenmedian (bei ≥ 10 Detail-Händen) gibt es den Archetyp „Reinstoff-Spezialist“.',
  },
  anatomy: {
    title: 'Score-Anatomie',
    math: [
      String.raw`h = 500\,P + 300\,M + 1000\,W + T + R_3 + A - D`,
      String.raw`\bar{\beta}_c = \frac{1}{H_{\text{det}}}\sum_{j=1}^{H_{\text{det}}} \beta_{c,j}`,
    ],
    where: [
      [String.raw`P,\ M,\ W`, 'reine, gemischte und Wild-Canastas (Wild nur, wenn aktiviert)'],
      [String.raw`T`, 'Kartenpunkte der Auslage'],
      [String.raw`R_3`, 'Rote Dreien: je 100, alle vier 800; ohne Auslage negativ'],
      [String.raw`A`, 'Ausmach-Bonus: 100 normal, 200 verdeckt'],
      [String.raw`D`, 'Abzug für Karten, die noch auf der Hand sind'],
      [String.raw`\beta_{c,j}`, 'Beitrag der Komponente c in Detail-Hand j'],
      [String.raw`H_{\text{det}}`, 'Anzahl deiner Detail-Hände'],
    ],
    words:
      'Zerlegt deine Punkte in ihre Bestandteile: Canasta-Boni (rein, gemischt, wild), Kartenpunkte auf dem Tisch, Rote Dreien, Ausmach-Bonus und Abzüge für Karten auf der Hand. So siehst du, woher deine Punkte wirklich kommen – aus vielen Canastas, aus hohen Kartenwerten oder aus schnellem Ausmachen.\n\nOhne Auslage zählen nur die Roten Dreien (negativ) und der Handabzug. Ausgewertet werden ausschließlich Detail-Hände; die Bonuswerte stammen aus den Regeln der jeweiligen Partie (Standard 500 / 300 / 1000). „Canastas pro Spiel“ teilt durch die Partien mit Detail-Händen.',
    example: 'Eine Hand mit 1 reinen und 2 gemischten Canastas, 285 Tischpunkten, 2 Roten Dreien und normalem Ausmachen: 500 + 600 + 285 + 200 + 100 = 1685.',
    read: 'Die Ansicht „pro Hand“ macht Spieler mit unterschiedlich vielen Detail-Händen vergleichbar. Ein großer Anteil an Hand-Abzügen deutet darauf hin, dass du oft mit vollen Händen erwischt wirst.',
  },
  goOut: {
    title: 'Going-Out-Rate & Verdeckt',
    math: [
      String.raw`\mathrm{GO} = \frac{\#\{j : \text{Partei macht aus}\}}{H_{\text{det}}} \cdot 100\,\%`,
      String.raw`\mathrm{Verdeckt} = \frac{\#\{j : \text{verdeckt ausgemacht}\}}{H_{\text{det}}} \cdot 100\,\%`,
    ],
    where: [[String.raw`H_{\text{det}}`, 'deine Detail-Hände']],
    words:
      'Wie oft beendet deine Partei die Hand selbst, indem sie ausmacht? Ausmachen bringt einen Bonus (100, verdeckt 200) und erwischt die Gegner mit Karten auf der Hand – der stärkste Tempo-Hebel im Canasta.\n\n„Verdeckt“ zählt die Hände, in denen ihr alles auf einmal aus der Hand ausgelegt habt, ohne vorher etwas gemeldet zu haben.',
    example: '7-mal ausgemacht in 25 Detail-Händen → 28 %; davon 1-mal verdeckt → 4 %.',
    read: 'Bei zwei Parteien liegt der faire Anteil bei höchstens 50 % (wenn jede Hand durch Ausmachen endet), bei mehr Parteien entsprechend niedriger. Ab 35 % und 7 pp über dem Gruppenmedian gibt es den Archetyp „Canasta-Closer“.',
  },
  caughtHeavy: {
    title: 'Caught-Heavy-Index',
    math: [String.raw`\mathrm{CH} = \frac{1}{|C|}\sum_{j \in C} D_j`, String.raw`C = \{\, j : \text{Gegner macht aus} \,\}`],
    where: [
      [String.raw`C`, 'Detail-Hände, in denen eine gegnerische Partei ausgemacht hat'],
      [String.raw`D_j`, 'dein Handabzug in Hand j (Kartenwert auf der Hand)'],
    ],
    words:
      'Wie teuer wird es, wenn dich die Gegner erwischen? Betrachtet werden alle Detail-Hände, in denen eine andere Partei ausgemacht hat. Der Index ist der durchschnittliche Abzug für die Karten, die deine Partei in diesem Moment noch auf der Hand hatte – Hände ohne Abzug zählen als 0 mit.\n\nEin hoher Wert zeigt, dass du gern Karten hortest (etwa für reine Canastas) und dafür zahlst, wenn die Hand plötzlich endet.',
    example: 'Gegner machen 6-mal aus, deine Abzüge: 120, 0, 85, 40, 200, 35 → 480/6 = 80.',
    read: 'Niedrig ist gut. Ab Ø 80 Punkten Abzug (mindestens 5 Fälle) vergibt Stichwerk den Archetyp „Kartenhamster“.',
  },
  zones: {
    title: 'Schwellen-Effizienz',
    math: [
      String.raw`z(S) = \cases{15 & S < 0 \\ 50 & 0 \le S < 1500 \\ 90 & 1500 \le S < 3000 \\ 120 & S \ge 3000}`,
      String.raw`\bar{h}_z = \frac{1}{n_z}\sum_{j : z(S_j) = z} h_j`,
    ],
    where: [
      [String.raw`S_j`, 'Punktestand deiner Partei vor Hand j'],
      [String.raw`z(S)`, 'Mindestwert der Erstmeldung bei diesem Stand'],
      [String.raw`h_j`, 'Punkte der Hand'],
      [String.raw`n_z`, 'Hände in dieser Zone'],
    ],
    words:
      'Je höher dein Punktestand, desto mehr Kartenpunkte brauchst du für die erste Meldung einer Hand: 15 bei negativem Stand, 50 bis 1495, 90 bis 2995 und 120 ab 3000. Diese Hürde bremst Führende.\n\nDie Tabelle zeigt deine Ø Punkte pro Hand in jeder Zone. So erkennst du, ob du an der höheren Hürde einbrichst oder auch mit 120er-Erstmeldung stark bleibst.',
    example: 'Vor der Hand steht deine Partei bei 1600 → Zone 90: Ihr braucht 90 Punkte für die erste Auslage.',
    read: 'Ein starker Einbruch in der 120er-Zone erklärt oft, warum Führungen kurz vor dem Ziel noch kippen. Ergänzend: „Hände ab 3000“.',
  },
  from3000: {
    title: 'Hände ab 3000',
    math: [String.raw`h_{3000} = H - j^{*}`, String.raw`j^{*} = \min\{\, j : S(j) \ge 3000 \,\}`],
    where: [
      [String.raw`H`, 'Hände der Partie insgesamt'],
      [String.raw`j^{*}`, 'Hand, in der deine Partei erstmals 3000 Punkte erreicht'],
      [String.raw`S(j)`, 'Punktestand deiner Partei nach Hand j'],
    ],
    words:
      'Ab 3000 Punkten gilt die höchste Erstmeldungs-Hürde (120). Die Kennzahl zählt, wie viele Hände deine Partei nach dem erstmaligen Erreichen von 3000 noch bis zum Partieende gebraucht hat – nur in Partien, die ihr gewonnen habt.\n\nSie misst die Abschluss-Stärke: Wer schnell von 3000 ins Ziel kommt, lässt sich von der hohen Hürde nicht ausbremsen.',
    example: 'Ihr erreicht 3000 in Hand 6 einer Partie mit 9 Händen → 9 − 6 = 3 Hände.',
    read: 'Kleiner ist besser. Gilt nur für gewonnene Partien, in denen ihr die 3000 überschritten habt; das n unter dem Wert zeigt, wie viele Partien eingeflossen sind.',
  },
  synergy: {
    title: 'Synergie-Lift (Duo)',
    math: [String.raw`\mathrm{Lift}(A, B) = \mathrm{WR}(A{+}B) - \frac{\mathrm{WR}(A) + \mathrm{WR}(B)}{2}`],
    where: [
      [String.raw`\mathrm{WR}(A{+}B)`, 'Winrate von A und B als gemeinsames Team'],
      [String.raw`\mathrm{WR}(A)`, 'Team-Modus-Winrate von A mit beliebigen Partnern'],
    ],
    words:
      'Passen zwei Spieler als Team besonders gut zusammen? Der Lift vergleicht die Winrate des Duos mit dem, was man aus den Einzelstärken erwarten würde – dem Mittel ihrer Team-Winraten mit beliebigen Partnern.\n\nPositiv heißt: Zusammen sind sie besser als die Summe ihrer Teile. Negativ heißt: Das Duo bleibt unter seinen Möglichkeiten.',
    example: 'A gewinnt im Team-Modus 50 %, B 40 %, als Duo 70 % → Lift = 70 − 45 = +25 pp.',
    read: 'Die Einzel-Winraten enthalten die gemeinsamen Partien bereits, deshalb fällt der Lift eher zu klein als zu groß aus. Erst ab einigen gemeinsamen Partien aussagekräftig.',
  },
  teammateLift: {
    title: 'Teammate-Lift',
    math: [String.raw`\ell_Y = \bar{h}_Y^{\text{mit X}} - \bar{h}_Y^{\text{ohne X}}`, String.raw`\mathrm{Lift}(X) = \frac{\sum_Y w_Y\,\ell_Y}{\sum_Y w_Y}`],
    where: [
      [String.raw`Y`, 'Partner, die mit und ohne X im Team gespielt haben'],
      [String.raw`\bar{h}_Y`, 'Ø Punkte pro Hand der Partei von Y'],
      [String.raw`\ell_Y`, 'Punkte-Unterschied für Partner Y'],
      [String.raw`w_Y`, 'gemeinsame Hände von X und Y (Gewicht)'],
    ],
    words:
      'Macht ein Spieler seine Partner besser? Für jeden Partner Y wird verglichen, wie viele Punkte pro Hand dessen Team mit X erzielt und wie viele ohne X. Diese Differenzen werden mit der Zahl gemeinsamer Hände gewichtet gemittelt.\n\nSo misst der Lift den Beitrag von X über verschiedene Partner hinweg – nicht nur, ob X selbst gut abschneidet.',
    example: 'Partner Y: mit X 650, ohne X 520 Pkt/Hand → +130 (30 Hände). Partner Z: mit X 480, ohne X 500 → −20 (10 Hände). Lift = (30 · 130 + 10 · (−20))/40 = +92,5.',
    read: 'Positiv = Partner punkten mit X mehr als sonst. Nur Partner, die auch ohne X Team-Partien gespielt haben, gehen ein.',
  },

  /* ------------------------------------------------------ Cross-Game */
  dna: {
    title: 'Spieler-DNA (Perzentile)',
    math: [String.raw`\mathrm{Pz}(v) = \frac{\#\{u < v\} + \frac{1}{2}\,(\#\{u = v\} - 1)}{n - 1} \cdot 100`],
    where: [
      [String.raw`v`, 'Rohwert des Spielers auf einer Achse'],
      [String.raw`u`, 'Rohwerte aller Spieler der Gruppe (inklusive dir)'],
      [String.raw`n`, 'Spieler mit Daten auf dieser Achse'],
    ],
    words:
      'Die DNA zeigt dein Profil auf sechs Achsen: Platzierung, Präzision (Hit-Rate), Aggressivität (Bid-Share), Konstanz (niedrige Volatilität), Clutch (Hit-Rate in den letzten 3 Runden) und Canasta-Power (Ø Punkte pro Hand).\n\nDamit so verschiedene Größen in ein Radar passen, wird jeder Rohwert in einen Perzentil-Rang innerhalb der Gruppe übersetzt: 100 = bester Wert der Gruppe, 0 = niedrigster; Gleichstände teilen sich den mittleren Rang.',
    example: '5 Spieler mit Hit-Raten 72, 68, 61, 55, 49 %: Wer 68 % hat, liegt über 3 der 4 anderen → Perzentil 75.',
    read: 'Perzentile sind relativ: 100 heißt „Bester der Gruppe“, nicht „perfekt“. Bei Konstanz wird die Volatilität umgedreht (weniger Schwankung = höherer Wert). Fehlen Daten (z. B. nie Canasta gespielt), bleibt die Achse leer.',
  },
  h2h: {
    title: 'Head-to-Head',
    math: [String.raw`\text{Ergebnis} = \cases{W & \rho_A < \rho_B \\ T & \rho_A = \rho_B \\ L & \rho_A > \rho_B}`, String.raw`\mathrm{Balance} = \frac{W - L}{n}`],
    where: [
      [String.raw`\rho_A`, 'Rang von A in der gemeinsamen Partie'],
      [String.raw`W,\ L,\ T`, 'Siege, Niederlagen und Remis von A gegen B, in dieser Reihenfolge auch im Record'],
      [String.raw`n`, 'gemeinsame Partien als Gegner (W + L + T)'],
    ],
    words:
      'Wie schneidest du im direkten Vergleich gegen einen bestimmten Mitspieler ab? Gezählt werden nur Partien, in denen ihr beide gegeneinander gespielt habt (Teamkollegen im Canasta zählen nicht). Wer in der Partie vor dem anderen landet, bekommt einen Sieg – unabhängig davon, ob er die Partie insgesamt gewonnen hat.\n\nDie Balance fasst die Bilanz in einer Zahl zwischen −100 % (immer dahinter) und +100 % (immer davor) zusammen.',
    example: '10 gemeinsame Partien: 6 Siege, 3 Niederlagen, 1 Remis → Record 6–3–1, Balance = (6 − 3)/10 = +30 %.',
    read: 'Im Detail stehen zusätzlich die Ø Punktedifferenz je Spiel und die aktuelle Serie. Wenige gemeinsame Partien (n < 5) sind kaum aussagekräftig.',
  },
  form: {
    title: 'Form (heiß / kalt)',
    math: [
      String.raw`F_0 = 50`,
      String.raw`L_t = 50 + 100\,(M_t - E_t)`,
      String.raw`F_t = F_{t-1} + \frac{1}{4}\,(L_t - F_{t-1})`,
      String.raw`\text{Topform}: F \ge 65, \quad \text{Formtief}: F \le 35`,
    ],
    where: [
      [String.raw`F_t`, 'deine Form nach der t-ten Partie (0–100)'],
      [String.raw`L_t`, 'deine Leistung in dieser Partie, 50 = genau wie erwartet'],
      [String.raw`M_t`, 'Abstand zu den Gegnern als Wert von 0 bis 1: knapp verloren ist fast ½, klar gewonnen fast 1'],
      [String.raw`E_t`, 'Abstand-Wert, den die Combo-Elo gegen diese Gegner erwarten ließ'],
    ],
    words:
      'Die Form zeigt, ob du gerade besser oder schlechter spielst, als deine Elo erwarten lässt. Alle starten in der Mitte bei 50. Jede Partie (Wizard und Canasta gemischt) zieht die Form ein Viertel des Weges zu deiner Leistung in dieser Partie. Neue Partien zählen dadurch am meisten, alte verblassen nach und nach.\n\nAnders als in der Elo zählt hier nicht der Platz, sondern nur der Abstand und die Stärke der Gegner: Eine knappe Niederlage gegen Stärkere kann die Form sogar heben, ein klarer Sieg hebt sie stark. Ab 3 Partien gibt es den Status: 65 und mehr ist „Topform“, 35 und weniger „Formtief“.',
    example: 'Start 50. Klarer Sieg gegen Gleichstarke mit Leistung 90 → 50 + ¼ · 40 = 60. Danach knapp verloren mit Leistung 44 → 60 − ¼ · 16 = 56.',
    read: 'Die Form misst nicht, wie stark jemand ist, das macht die Elo. Auch bei gleichbleibender Stärke landet durch Kartenglück etwa jede zehnte Person über 65 oder unter 35.',
  },
  winProb: {
    title: 'Siegwahrscheinlichkeit 2.0',
    math: [
      String.raw`\Pr(x = 20 + 10b) = h_k\, q_k(b), \qquad \Pr(x = -10m) = (1 - h_k)\, r_k(m)`,
      String.raw`h_k(f) = \frac{1}{1 + e^{-(\operatorname{logit} h_k + f)}}, \qquad f \sim \mathrm{N}(0,\ \tau^2)`,
      String.raw`F_i = S_i + x_{i,p+1} + \cdots + x_{i,R} \quad (\text{exakte Faltung } \ast)`,
      String.raw`P_i = \sum_x \Pr(F_i = x) \int_0^1 \prod_{j \ne i} \left( \Pr(F_j < x) + u\, \Pr(F_j = x) \right) du`,
      String.raw`W(a, b) = \sum_{x, y} \Pr(x, y) \cases{ \text{Sieg / Remis / Niederlage} & \max(a + x,\ b + y) \ge T \\ W(a + x,\ b + y) & \text{sonst} }`,
      String.raw`\Pr(x, y) = \frac{N}{N + 15}\, \hat{p}_{\text{eure Hände}}(x, y) + \frac{15}{N + 15}\, p_{\text{Prior}}(x, y)`,
    ],
    where: [
      [String.raw`S_i`, 'aktueller Stand von Spieler bzw. Partei i'],
      [String.raw`h_k`, 'Wizard: Trefferquote bei k Karten (aus euren Runden, gedämpft zum Prior)'],
      [String.raw`q_k(b),\ r_k(m)`, 'Wizard: wie oft bei einem Treffer b angesagt war bzw. ein Fehlschlag m Stiche daneben lag'],
      [String.raw`f,\ \tau`, 'Wizard: Tagesform je Spieler und Partie und ihre Streuung (aus euren Partien, Start τ = 0,3)'],
      [String.raw`F_i`, 'möglicher Endstand: heutiger Stand plus alle Restrunden p+1 … R'],
      [String.raw`\ast`, 'Faltung: alle Kombinationen der Rundenergebnisse mit ihren Wahrscheinlichkeiten'],
      [String.raw`u`, 'Hilfsvariable für faire Gleichstände: bei T Gleichplatzierten zählt jeder Sieg 1/(1 + T)'],
      [String.raw`W(a, b)`, 'Canasta: Siegchance beim Stand a : b (exakt für alle Stände berechnet)'],
      [String.raw`T`, 'Canasta: Zielpunktzahl – die Partie endet nach der Hand, in der sie jemand erreicht'],
      [String.raw`\Pr(x, y)`, 'Canasta: wie oft eine Hand x Punkte für die eine und y für die andere Partei bringt'],
      [String.raw`N`, 'Canasta: Anzahl eurer erfassten Hände (nach 15 Händen zählen sie zur Hälfte)'],
    ],
    words:
      'Die Siegwahrscheinlichkeit beantwortet: Wie oft gewinnt jeder von genau diesem Stand aus, wenn man den Rest der Partie unendlich oft weiterspielt? Stichwerk schätzt das nicht mehr über eine Glockenkurve, sondern spielt alle noch möglichen Ergebnisse exakt durch.\n\nWizard: Eine Runde kann nur ganz bestimmte Punkte bringen – Treffer 20 + 10 × Ansage, Fehlschlag −10 je Stich daneben. Wie oft das bei k Karten passiert, lernt Stichwerk aus euren Runden. Die Restrunden werden exakt miteinander „gefaltet“: So entsteht für jeden Spieler die Verteilung aller möglichen Endstände. Weil die Punkte pro Runde begrenzt sind, bekommen unmögliche Aufholjagden wirklich 0 %: 200 Punkte Rückstand vor der letzten Runde holt man praktisch nicht mehr auf. Schon abgegebene Ansagen der laufenden Runde fließen sofort ein – wer 0 ansagt, kann diese Runde höchstens 20 Punkte holen.\n\nTagesform: Niemand spielt jede Runde unabhängig gleich gut. Wie stark die Form innerhalb einer Partie schwankt, misst Stichwerk aus euren Partien. Bei vielen offenen Runden macht sie die Prognose etwas vorsichtiger, in der letzten Runde fast gar nicht.\n\nCanasta: Die Partie endet nach der Hand, in der eine Partei das Ziel erreicht; der höhere Stand gewinnt. Stichwerk rechnet für jeden möglichen Spielstand exakt aus, wohin die nächste Hand führen kann. Steht eine Partei kurz vor dem Ziel, muss der Rückstand deshalb meist in genau der nächsten Hand aufgeholt werden – schwer, aber möglich. Die Handpunkte stammen aus euren Händen, gemischt mit einem Startwert mit realistisch großen Ausschlägen (Joker-Canasta, alle Roten Dreien …): Etwa jede zwölfte Hand geht mit über 2000 Punkten Unterschied aus. Open End mit 2 Parteien rechnet Stichwerk ebenfalls exakt (mit eurer Ø Handzahl); bei 3+ Parteien spielt es den Rest 2000-mal reproduzierbar durch.',
    example:
      'Wizard zu dritt vor der letzten Runde (20 Karten): 500 / 300 / 250 → 100 % / 0 % / 0 %. Bei 400 / 300 / 250 → ≈ 88 % / 11 % / 1 %; sagt der Führende dann 0 an und der Zweite 12 → ≈ 80 % / 20 % / 0 %. Canasta mit Ziel 5000: 4900 : 3000 → ≈ 94 % : 6 % (die 1900 Punkte müssen in der nächsten Hand aufgeholt werden), 2500 : 500 → ≈ 81 % : 19 %. Werte mit Startwerten, mit euren Daten leicht anders.',
    read: 'Eine Wahrscheinlichkeit ist keine Gewissheit: Von allen Situationen mit 20 % gewinnt die Seite ungefähr jede fünfte. „<1 %“ heißt möglich, aber sehr unwahrscheinlich; „0 %“ heißt praktisch ausgeschlossen. ▲▼ zeigt, um wie viele Prozentpunkte die letzte Runde bzw. Hand (in Wizard auch die Ansagen) die Chance verändert hat. In Tests mit Tausenden simulierten Partien liegen die neuen Werte deutlich näher an den tatsächlichen Siegquoten als die alte Glockenkurven-Rechnung.',
  },
} satisfies Record<string, FormulaDef>;
