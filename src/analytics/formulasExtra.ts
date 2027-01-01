import type { FormulaDef } from './formulaDef';

/** Formeln der neuen Kennzahlen (Spielerprofil, Spielabende, Rivalitäten, Prognosegüte …). */
export const EXTRA_FORMULAS = {
  wizardRules: {
    title: 'Wizard-Wertung & Ansage-Regel',
    math: [
      String.raw`P(b, a) = \cases{20 + 10a & \text{wenn } a = b \\ -10\,|b - a| & \text{sonst}}`,
      String.raw`f = k - \sum_{j \ne D} b_j \quad \text{gesperrt ab Runde 2, wenn } 0 \le f \le k`,
      String.raw`b_{\text{Wolke}} = b + w, \quad w \in \{-1, 0, +1\}`,
      String.raw`\sum_i a_i \le k \quad (\text{Bombe: } k - \sum_i a_i \text{ Stiche ohne Gewinner})`,
      String.raw`R = \left\lfloor \frac{60}{N} \right\rfloor, \quad k_r = r`,
    ],
    where: [
      [String.raw`b, a`, 'Ansage und tatsächlich gemachte Stiche'],
      [String.raw`k`, 'Karten (= Stiche) dieser Runde'],
      [String.raw`D`, 'Geber – sagt als Letzter an'],
      [String.raw`f`, 'die für den Geber verbotene Ansage (nur während der Ansage, ab Runde 2)'],
      [String.raw`w`, 'Wolke: nachträgliche Korrektur einer Ansage um ±1'],
      [String.raw`R, N`, 'Rundenzahl und Spielerzahl (60 Karten)'],
    ],
    words:
      'Triffst du deine Ansage exakt, bekommst du 20 Punkte plus 10 je Stich – auch eine erfüllte 0 bringt 20. Liegst du daneben, kostet jeder Stich Abweichung 10 Punkte, egal in welche Richtung.\n\nMit der Regel „Stiche dürfen nicht aufgehen“ darf der Geber als Letzter nicht so ansagen, dass die Summe aller Ansagen genau der Kartenzahl entspricht – mindestens einer muss dann danebenliegen. Runde 1 ist ausgenommen: Mit nur einer Karte darf die Summe aufgehen.\n\nSonderkarten: Mit der Wolke wird eine Ansage nachträglich um genau 1 erhöht oder gesenkt – gewertet wird die korrigierte Ansage, eine frühere Sperre spielt dann keine Rolle mehr. Mit der Bombe gewinnt niemand den Stich, in dem sie liegt; deshalb darf die Summe der Stiche kleiner als die Kartenzahl sein, aber nie größer. Gespielt werden 60/N Runden, in Runde r mit r Karten.',
    example: '3 angesagt, 3 gemacht → +50. 3 angesagt, 1 gemacht → −20. 4 Karten, die anderen sagen 1 + 0 + 2 = 3 → der Geber darf nicht 1 ansagen. Wolke: 2 angesagt, +1 korrigiert, 3 gemacht → +50. Bombe bei 5 Karten: nur 4 Stiche werden verteilt.',
    read: 'Die gesperrte Geber-Ansage ist die Grundlage des „Geber-Fluchs“ in den Analytics – Runde 1 zählt dort nie als gesperrt.',
  },
  canastaScoring: {
    title: 'Canasta-Wertung',
    math: [
      String.raw`P = C + T + B_{3} + B_{\text{aus}} - H`,
      String.raw`C = 500\,n_{\text{rein}} + 300\,n_{\text{gem}} \; (+\,1000\,n_{\text{wild}})`,
      String.raw`B_{3} = \pm 100\,n_{3} \quad (\text{alle } 4: \pm 800)`,
      String.raw`\text{Mindestmeldung} = \cases{15 & S < 0 \\ 50 & S < 1500 \\ 90 & S < 3000 \\ 120 & S \ge 3000}`,
    ],
    where: [
      [String.raw`C`, 'Canasta-Boni (Wild-Canastas nur, wenn aktiviert)'],
      [String.raw`n_{\text{rein}}, n_{\text{gem}}`, 'reine bzw. gemischte Canastas'],
      [String.raw`T`, 'Kartenwert der ausgelegten Karten'],
      [String.raw`B_{3}`, 'Rote Dreien: positiv mit Auslage, negativ ohne'],
      [String.raw`B_{\text{aus}}`, 'Ausmachen +100, verdeckt +200'],
      [String.raw`H`, 'Kartenwert, der noch auf der Hand ist (Abzug)'],
      [String.raw`S`, 'Punktestand vor der Hand'],
    ],
    words:
      'Eine Hand setzt sich aus Boni und Kartenwerten zusammen: Canastas bringen standardmäßig 500 (rein) bzw. 300 (gemischt), dazu kommen die Kartenwerte der Auslage, Rote Dreien und der Bonus fürs Ausmachen. Was noch auf der Hand liegt, wird abgezogen. Rote Dreien zählen negativ, wenn die Partei gar nichts ausgelegt hat – dann gibt es auch keine Canasta- und Ausmach-Boni.\n\nWie viele Punkte das erste Auslegen mindestens bringen muss, hängt vom bisherigen Stand ab – diese Schwellen nutzt die App auch für die Schwellen-Effizienz.',
    example: '1 reines + 1 gemischtes Canasta (800), Auslage 235, eine Rote Drei (+100), regulär ausgemacht (+100), nichts auf der Hand → 1.235 Punkte.',
    read: 'Im Quick-Modus wird nur das Ergebnis je Partei erfasst; Detail-Analytics (Purity, Anatomie, Going-Out) ignorieren solche Hände.',
  },
  placeDist: {
    title: 'Platzierungs-Verteilung',
    math: [String.raw`h_p = \sum_{g} [\,\mathrm{Platz}_g = p\,]`, String.raw`\mathrm{Platz}_g = 1 + \left|\{ j : S_j > S_{\text{du}} \}\right|`],
    where: [
      [String.raw`h_p`, 'wie oft du Platz p belegt hast'],
      [String.raw`S_j`, 'Endstand von Spieler bzw. Partei j'],
      [String.raw`[\,\cdot\,]`, 'Iverson-Klammer: 1, wenn die Aussage stimmt, sonst 0'],
    ],
    words:
      'Zählt, wie oft du auf welchem Platz gelandet bist – getrennt nach Wizard (Indigo) und Canasta (Cyan). Der Platz ist der Wettkampf-Platz: eins plus die Anzahl der Gegner mit strikt mehr Punkten. Teilen sich zwei den ersten Platz, sind beide Erste und der Nächste ist Dritter (1-1-3), wie bei Sportergebnissen.',
    example: 'Endstände 210, 210, 150 → Plätze 1, 1, 3. Für die Analytik (Platzierungs-Score) wird dagegen mit dem Durchschnittsrang 1,5 gerechnet.',
    read: 'Viele zweite Plätze bei wenigen Siegen deuten auf konstantes, aber nicht dominantes Spiel hin. Achte darauf, dass Canasta-Partien oft nur zwei Parteien haben – dort gibt es nur Platz 1 oder 2.',
  },
  nights: {
    title: 'Spielabend-Liga',
    math: [String.raw`\mathrm{LP}_i = \sum_{g \in \text{Abend}} \frac{\mathrm{PS}_{i,g}}{100}`, String.raw`\mathrm{PS}_{i,g} = \frac{N_g - r_{i,g}}{N_g - 1} \cdot 100`, String.raw`\text{Champion} = \arg\max_i \mathrm{LP}_i \quad (\text{ab } 2 \text{ Partien})`],
    where: [
      [String.raw`\mathrm{LP}_i`, 'Liga-Punkte von Spieler i an diesem Abend'],
      [String.raw`\mathrm{PS}_{i,g}`, 'Platzierungs-Score in Partie g (0 … 100)'],
      [String.raw`N_g`, 'Anzahl Parteien in Partie g'],
      [String.raw`r_{i,g}`, 'Rang (Gleichstand → Durchschnittsrang)'],
    ],
    words:
      'Ein Spielabend ist eine gespeicherte Session – ohne Session alle Partien eines Kalendertags, wobei Partien bis 6 Uhr morgens noch zum Vorabend zählen. Jede Partie verteilt Liga-Punkte: der Sieger bekommt 1, der Letzte 0, dazwischen linear abgestuft. Wizard und Canasta zählen gleich viel, die Tischgröße ist herausgerechnet.\n\nWer am Abend die meisten Liga-Punkte sammelt, ist Abend-Champion (bei Gleichstand mehrere). Champions gibt es erst ab zwei Partien, damit ein einzelnes Spiel keinen Titel vergibt.',
    example: 'Abend mit drei Partien: Platz 1 von 4 (1,00), Platz 3 von 4 (0,33), Platz 1 von 2 (1,00) → 2,33 Liga-Punkte.',
    read: 'Liga-Punkte belohnen Beständigkeit über den ganzen Abend: Ein Sieg plus zwei letzte Plätze kann gegen drei zweite Plätze verlieren.',
  },
  rivalry: {
    title: 'Rivalitäts-Index',
    math: [String.raw`\mathrm{RI}(A, B) = n - |W - L|`],
    where: [
      [String.raw`n`, 'Partien, in denen A und B Gegner waren'],
      [String.raw`W`, 'Partien, in denen A vor B landete'],
      [String.raw`L`, 'Partien, in denen B vor A landete'],
    ],
    words:
      'Eine echte Rivalität braucht zwei Dinge: viele direkte Duelle und eine knappe Bilanz. Der Index startet bei der Anzahl gemeinsamer Partien als Gegner und zieht den Abstand zwischen Siegen und Niederlagen ab. Remis schaden nicht. Teamkollegen im selben Canasta-Team zählen nicht als Duell.',
    example: '17 Duelle mit 8 : 9 → RI = 17 − 1 = 16. Dagegen 17 Duelle mit 15 : 2 → RI = 17 − 13 = 4: viel gespielt, aber einseitig.',
    read: 'Gelistet sind Paare ab drei Duellen. Ein hoher Index heißt nicht, dass beide gleich stark sind – nur, dass ihr direktes Duell offen ist.',
  },
  eloForecast: {
    title: 'Elo-Prognosegüte',
    math: [
      String.raw`P_{ij} = \frac{1}{1 + 10^{-g(\sigma_{ij})\,(R_i - R_j)/1200}}, \quad \sigma_{ij} = \sqrt{\sigma_i^2 + \sigma_j^2}`,
      String.raw`\mathrm{Brier} = \frac{1}{P} \sum_{(i,j)} \left( P_{ij} - S_{ij} \right)^2`,
      String.raw`\mathrm{Brier}_{\text{Münze}} = \frac{1}{P} \sum_{(i,j)} \left( \tfrac{1}{2} - S_{ij} \right)^2`,
      String.raw`\mathrm{Skill} = \left( 1 - \frac{\mathrm{Brier}}{\mathrm{Brier}_{\text{Münze}}} \right) \cdot 100\,\%`,
      String.raw`\text{Zufall} = \pm 1{,}96 \cdot \frac{100\,\%}{\mathrm{Brier}_{\text{Münze}}} \cdot \frac{1}{P}\sqrt{\tfrac{G}{G-1} \sum_{g} \left( D_g - P_g \bar d \right)^2}`,
    ],
    where: [
      [String.raw`R_i,\ \sigma_i`, 'Elo 4.0 und Unsicherheit von i VOR der Partie (Canasta: Ø der Partei)'],
      [String.raw`g(\sigma)`, 'Dämpfung durch Unsicherheit wie bei ⓘ Unsicherheit, hier mit q = ln 10 / 1200'],
      [String.raw`P_{ij}`, 'vorhergesagte Chance, dass i vor j landet'],
      [String.raw`S_{ij}`, 'Ergebnis: 1 vor, ½ gleich, 0 hinter j'],
      [String.raw`P`, 'Anzahl bewerteter Gegner-Paare'],
      [String.raw`\mathrm{Brier}_{\text{Münze}}`, 'Fehler eines Münzwurfs (immer 50 %) auf denselben Paaren: 0,25 ohne Gleichstände, etwas weniger mit'],
      [String.raw`D_g,\ P_g`, 'Summe der Fehler-Differenzen (Münzwurf − Elo) und Zahl der Paare in Partie g'],
      [String.raw`\bar d,\ G`, 'mittlere Differenz je Paar und Zahl der Partien'],
    ],
    words:
      'Wie gut sagt die Elo-Wertung voraus, wer gewinnt? Für jedes Gegner-Paar jeder Partie wird die Prognose aus den Ratings VOR dem Spiel mit dem echten Ergebnis verglichen. Der Brier-Score ist der mittlere quadratische Fehler dieser Prognosen.\n\nEin Münzwurf (immer 50 %) liegt bei jedem entschiedenen Paar 0,25 daneben, bei Gleichstand gar nicht – er wird deshalb auf genau denselben Paaren mitgerechnet (ohne Gleichstände exakt 0,25). Der Skill-Wert zeigt, wie viel Prozent besser als dieser Münzwurf die Elo-Prognose ist. Die Trefferquote zählt, wie oft der Favorit tatsächlich vorne lag (Remis zählt halb). „Alle“ bewertet Wizard- und Canasta-Elo jeweils auf ihren Partien, „Combo“ das Combo-Elo auf denselben Partien. Das Kalibrierungsdiagramm vergleicht vorhergesagte und tatsächliche Quoten des Favoriten.\n\nZufallsspanne: Auch eine perfekte Wertung trifft bei Kartenspielen oft daneben. Bei wenigen Partien schwankt der Skill deshalb stark. Die App schätzt diese Schwankung aus euren eigenen Partien – je Partie gebündelt, weil die Paare einer Partie zusammenhängen – und zeigt die 95-%-Spanne. Liegt der Skill innerhalb von ±Spanne, ist er noch nicht vom Zufall zu unterscheiden.',
    example: 'Favorit mit 70 % gewinnt: (0,7 − 1)² = 0,09. Verliert er: (0,7 − 0)² = 0,49. Ein Münzwurf hätte (0,5 − 1)² = 0,25. Bei Gleichstand (S = ½): Elo (0,7 − 0,5)² = 0,04, Münzwurf 0 – deshalb zählt der Münzwurf auf denselben Paaren, sonst würden Gleichstände den Skill schönen.',
    read: 'Skill um 0 % bedeutet: Ergebnisse sind (noch) kaum vorhersagbar – typisch bei wenigen Partien oder sehr ausgeglichenen Gruppen. Erst wenn der Skill außerhalb der Zufallsspanne liegt, ist er belastbar: positiv heißt echter Vorhersagewert, negativ, dass die Ratings im Moment eher in die Irre führen.',
  },
  eloCompare: {
    title: 'Elo 4.0 vs. klassisches Elo',
    math: [
      String.raw`\text{Gewinn} = \frac{\mathrm{Brier}_{\text{klassisch}} - \mathrm{Brier}_{4.0}}{\mathrm{Brier}_{\text{klassisch}}} \cdot 100\,\%`,
      String.raw`\mathrm{Brier} = \frac{1}{P}\sum_{(i,j)} (P_{ij} - S_{ij})^2`,
    ],
    where: [
      [String.raw`P_{ij}`, 'Prognose „i vor j“ aus den Ratings VOR der Partie'],
      [String.raw`S_{ij}`, 'tatsächliches Ergebnis: 1 / ½ / 0'],
      [String.raw`\mathrm{Brier}_{\text{klassisch}}`, 'klassisches Elo wie im Schach: nur Sieg/Niederlage, Lernrate K = 32, 400 Punkte ≙ 10 : 1, ohne Unsicherheit'],
      [String.raw`P`, 'bewertete Gegner-Paare'],
    ],
    words:
      'Beide Systeme laufen parallel über dieselben Partien. Für jedes Gegner-Paar wird vor dem Spiel eine Prognose abgegeben und mit dem Ergebnis verglichen. Ein positiver Gewinn heißt: Elo 4.0 (Platz, Abstand, Gegnerstärke, Feldgröße, Partner, Unsicherheit und Einspielphase) sagt die Ergebnisse besser voraus als das klassische Elo.\n\nKartenspiele sind glückslastig – große Sprünge sind deshalb nicht zu erwarten. In Simulationen mit bekannter wahrer Spielstärke war der Prognosefehler von Elo 4.0 kleiner als beim klassischen Elo: bei Wizard um etwa 0,8 %, bei Canasta um 0,2 %, im Combo-Elo um 1,3 %. Bei einer einzelnen Gruppe mit wenigen Dutzend Partien schwankt der Wert aber zufällig um ein paar Prozent in beide Richtungen.',
    example: 'Brier klassisch 0,2310, Elo 4.0 0,2290 → Gewinn = (0,2310 − 0,2290) / 0,2310 = +0,87 %.',
    read: 'Über 0 %: Elo 4.0 ist auf euren Daten besser. Die Bewertung nutzt immer die Ratings VOR der jeweiligen Partie – es sind echte Prognosen, kein Rückblick.',
  },
  comboElo: {
    title: 'Combo-Elo (Wizard + Canasta)',
    math: [
      String.raw`R^{\text{Combo}}_i \leftarrow R^{\text{Combo}}_i + \Delta R_i \quad \text{für jede Partie, zeitlich sortiert}`,
      String.raw`\Delta R_i = \frac{K}{\sqrt{2(T - 1)}}\sum_{u \ne t} \left( S_{tu} - E_{tu} \right) \cdot m_i \cdot \lambda_t`,
      String.raw`S_{tu} = 0{,}7 \cdot H_{tu} + 0{,}3 \cdot \Phi\left( \frac{P_t - P_u}{\sigma_{\text{Paar}}} \right)`,
    ],
    where: [
      [String.raw`R^{\text{Combo}}_i`, 'eine einzige Wertung über alle Partien beider Spiele (Start 1500)'],
      [String.raw`t,\ u,\ T`, 'Parteien der Partie (Wizard: jeder für sich) und ihre Anzahl'],
      [String.raw`H_{tu}`, 'Platz: 1 vor u, ½ gleichauf, 0 dahinter'],
      [String.raw`\sigma_{\text{Paar}}`, 'Glücks-Streuung des Abstands in der jeweiligen Partie – macht Wizard- und Canasta-Vorsprünge vergleichbar'],
      [String.raw`E_{tu}`, 'Erwartung aus den Combo-Ratings vor der Partie'],
      [String.raw`m_i`, 'Anteil am Team-Ergebnis (Wizard und gleiche Unsicherheit: 1)'],
      [String.raw`\lambda_t`, 'Lernfaktor der Einspielphase (eingespielt: 1)'],
    ],
    words:
      'Das Combo-Elo ist EINE Wertung für beide Spiele. Alle abgeschlossenen Partien – Wizard und Canasta – laufen in zeitlicher Reihenfolge durch dieselbe Elo-4.0-Rechnung. Der Platz zählt in beiden Spielen gleich viel; ein Vorsprung wird immer relativ zur Glücks-Streuung des jeweiligen Spiels gemessen: 150 Punkte Vorsprung in Wizard zu dritt und 1800 in Canasta können so gleich viel wert sein.\n\nDas Gewicht 1/√(2(T − 1)) je Gegner sorgt dafür, dass eine Wizard-Runde zu viert und ein Canasta-Duell Team gegen Team fair zueinander zählen: Die Wizard-Partie hat mehr Gegner, jedes Duell darin zählt dafür weniger. Das Combo-Elo ist kein Mittelwert aus Wizard- und Canasta-Elo: Gegner-Stärke wird spielübergreifend gemessen, und wer beide Spiele spielt, sammelt doppelt Information. Es beantwortet die Frage „Wer ist insgesamt die stärkste Person am Spieltisch?“.',
    example:
      'Ben (Combo 1500, eingespielt) gewinnt einen Wizard-Abend zu viert mit Ø S = 0,90 gegen Ø E = 0,50 → 64 / √6 · 3 · 0,40 = +31,4. In der folgenden Canasta-Partie verliert sein Team knapp: S = 0,12, E = 0,50 → 64 / √2 · (−0,38) = −17,2. Combo-Elo danach: 1514,2.',
    read: 'In Simulationen sagt Combo-Elo 4.0 Ergebnisse genauso gut voraus wie Elo 3.1 und trifft die wahre Rangfolge fast gleich gut (Rangkorrelation nach 15 von 60 Partien 0,56 statt 0,57, am Ende 0,73 statt 0,74). Ob es auf euren Daten besser vorhersagt als die Einzel-Wertungen, zeigt die Karte „Elo-Prognosegüte“ (Reiter Combo).',
  },
  league: {
    title: 'Elo-Ligen',
    math: [
      String.raw`d = \text{Elo} - 1500`,
      String.raw`\text{Bronze} < -200 \le \text{Silber} < -50 \le \text{Gold} < 100 \le \text{Platin} < 250 \le \text{Diamant} < 400 \le \text{Legende}`,
    ],
    where: [[String.raw`d`, 'Abstand deiner gerundeten Combo-Elo zum Startwert']],
    words:
      'Die Liga gibt deinem Elo-Bereich einen Namen, gerechnet wird überall weiter mit der Elo selbst. Weil alle bei 1500 starten, beginnen alle in Gold. Wer dazugewinnt, steigt in Platin, Diamant und schließlich Legende auf, wer verliert, rutscht nach Silber oder Bronze.\n\nGezählt wird die Combo-Elo über beide Spiele. Nach jeder Partie kann sich die Liga ändern; ein Aufstieg wird in der Siegerehrung gefeiert. In den ersten Partien geht das schnell, weil die Einspielphase die Elo stärker bewegt.',
    example: 'Combo-Elo 1640 → d = +140 → Platin, noch 110 bis Diamant.',
    read: 'Die Grenzen sind fest gewählt, damit sich ein Aufstieg nach etwas anfühlt. Bei wenigen Partien ist die Liga so unsicher wie die Elo selbst: Steht dort ± 150, kann die wahre Liga eine Stufe höher oder tiefer liegen.',
  },
  eloSigma: {
    title: 'Unsicherheit σ, 95-%-Bereich & „vorläufig“',
    math: [
      String.raw`\sigma_{\text{neu}} = \max\left( \sigma_{\min},\ \frac{1}{\sqrt{1/\sigma^2 + I}} \right)`,
      String.raw`I = q^2 \sum_{u} w\, g(\sigma_u)^2\, E_u (1 - E_u), \quad q = \frac{\ln 10}{700}`,
      String.raw`g(\sigma) = \frac{1}{\sqrt{1 + 3q^2\sigma^2/\pi^2}}`,
      String.raw`\sigma_{\text{Pause}} = \min\left( \sigma_0,\ \sqrt{\sigma^2 + c^2 \cdot \text{Tage}} \right)`,
      String.raw`\text{95-\%-Bereich: } R \pm 1,96\,\sigma`,
    ],
    where: [
      [String.raw`\sigma`, 'Unsicherheit des Ratings (Start σ₀ = 350)'],
      [String.raw`I`, 'Information der Partie: wie viel sie über deine Stärke verrät'],
      [String.raw`w`, 'Gewicht 1/√(T − 1) je Gegner – mehr Gegner liefern mehr Information, aber nicht im gleichen Maß (die Vergleiche hängen zusammen)'],
      [String.raw`E_u`, 'Glicko-Erwartung gegen Gegner u'],
      [String.raw`\sigma_{\min}`, 'Untergrenze √(K/q) ≈ 139,5 bei K = 64: genauer kann ein Rating mit fester Lernrate nicht werden'],
      [String.raw`c`, 'Pausen-Zuwachs: nach 2 Jahren ohne Partie ist σ wieder bei σ₀'],
    ],
    words:
      'Jedes Rating ist eine Schätzung. σ (Sigma) misst, wie genau sie ist – nach dem Glicko-Prinzip von Mark Glickman. Neue Spieler starten mit σ = 350; jede Partie liefert Information I und senkt σ, stärker bei Gegnern mit sicherem Rating. In Pausen wächst σ wieder, weil sich die Spielstärke inzwischen verändert haben kann.\n\nσ zeigt, wie sicher sich die App ist: Der 95-%-Bereich R ± 1,96σ zeigt, wo die wahre Stärke wahrscheinlich liegt. Prognosen werden bei unsicheren Ratings vorsichtiger (Faktor g(σ)), und Ratings mit σ über 245 gelten als „vorläufig“ – etwa die ersten 2 bis 4 Partien oder nach gut 9 Monaten Pause. σ steuert außerdem die Einspielphase: Solange σ über der Untergrenze liegt, zählt jede Partie mehr – ganz neu dreifach (siehe „Einspielphase“). Im Canasta-Team verteilt σ zusätzlich das Team-Ergebnis: Wer unsicherer eingestuft ist, trägt den größeren Anteil.',
    example:
      'σ₀ = 350, Gegner mit σ = 175 → nach 1 Partie zu viert ≈ 284, nach 2 knapp unter 245 (nicht mehr vorläufig), nach 5 ≈ 184, nach 10 ≈ 140 (Untergrenze 139,5). Wer mit σ = 140 ein halbes Jahr pausiert: √(140² + 141,2 · 182) ≈ 213. Ein Rating von 1580 mit σ = 140 heißt: Die wahre Stärke liegt mit 95 % zwischen 1306 und 1854.',
    read: 'Überlappen sich die Bereiche zweier Spieler stark, ist ihr Rangunterschied (noch) nicht belastbar – siehe Matchup-Matrix, „wirklich stärker“. Bei glückslastigen Kartenspielen bleiben die Bereiche lange breit; das ist ehrlich, kein Fehler.',
  },
  eloBeleg: {
    title: 'Elo-Beleg: woraus sich ±Elo zusammensetzt',
    math: [
      String.raw`\Delta R_i = \text{Platz} + \text{Abstand} + \text{Gegner} + \text{Partner} + \text{Anteil} + \text{Einspielphase}`,
      String.raw`\text{Platz} = 0{,}7\,c \sum_{j} (H_{ij} - \tfrac{1}{2}), \quad \text{Abstand} = 0{,}3\,c \sum_{j} (M_{ij} - \tfrac{1}{2})`,
      String.raw`\text{Gegner} = c \sum_{j} (\tfrac{1}{2} - E^{0}_{ij}), \quad \text{Partner} = c \sum_{j} (E^{0}_{ij} - E_{ij})`,
      String.raw`\text{Anteil} = K w\,(m_i - \bar{m}) \sum_{j} (S_{ij} - E_{ij}), \quad c = K w\,\bar{m}`,
      String.raw`\text{Einspielphase} = (\lambda_t - 1) \cdot (\text{Platz} + \cdots + \text{Anteil})`,
    ],
    where: [
      [String.raw`j`, 'gegnerische Parteien der Partie'],
      [String.raw`H_{ij}`, 'Platz: 1 vor, ½ gleichauf, 0 hinter j'],
      [String.raw`M_{ij}`, 'Abstand: Φ(Vorsprung / σ_Paar), ½ bei Gleichstand, nahe 1 bei klarem Vorsprung, nahe 0 bei klarem Rückstand'],
      [String.raw`S_{ij}`, 'Ergebnis-Wert 0,7 · H + 0,3 · M – siehe Wizard-Elo'],
      [String.raw`E_{ij}`, 'Erwartung aus den Partei-Ratings vor der Partie (Team: Ø mit Partner)'],
      [String.raw`E^{0}_{ij}`, 'Erwartung aus deinem eigenen Rating gegen j – ohne Partner'],
      [String.raw`w`, 'Gewicht je Gegner 1/√(2(T − 1)), T = Parteien'],
      [String.raw`m_i,\ \bar{m}`, 'dein Anteil-Faktor und der bei gleicher Unsicherheit im Team (Einzelspieler: beide 1)'],
      [String.raw`\lambda_t`, 'Lernfaktor der Einspielphase deiner Partei: 3 für ganz Neue, 1 für Eingespielte'],
    ],
    words:
      'Der Elo-Beleg zerlegt deine Elo-Änderung einer Partie in bis zu sechs Posten, die zusammen genau die Änderung ergeben.\n\nPlatz: der wichtigste Posten. Jeder Gegner hinter dir bringt gleich viel, jeder vor dir kostet gleich viel – egal, wie knapp es war.\n\nAbstand: Je klarer du vorn liegst, desto mehr kommt dazu; je klarer du hinten liegst, desto mehr geht ab. Gegen einen einzelnen Gegner ist der Posten höchstens 3/7 so groß wie der Platz.\n\nGegnerstärke: Gegen stärkere Gegner gibt es etwas mehr, gegen schwächere etwas weniger – gemessen mit deinem eigenen Rating.\n\nPartner (nur Canasta): Das Team-Rating ist der Durchschnitt beider Partner. Mit einem stärkeren Partner seid ihr eher Favorit – das kostet einen Teil; mit einem schwächeren Partner gibt es etwas dazu. Gegnerstärke und Partner zusammen können einen Sieg kleiner machen, aber nie ins Minus drehen.\n\nAnteil im Team (nur Canasta): Wer unsicherer eingestuft ist, trägt mehr vom Team-Ergebnis, wer sicherer eingestuft ist, weniger.\n\nEinspielphase: Ist die Einstufung noch unsicher (neu oder lange Pause), zählt die ganze Partie mehr. Der Posten ist der Zuschlag (λ − 1) × Summe der übrigen Posten – in der ersten Partie kommt noch einmal das Doppelte dazu (Faktor 3), bei Eingespielten fällt er weg.',
    example:
      'Anna (1600, σ 140) gewinnt mit Ben (1400, σ 280) gegen Clara und Dana (je 1500) mit 5200 : 3900: Platz +15,8 · Abstand +2,6 (1300 Punkte Vorsprung bei Glücks-Streuung ± 2640) · Gegnerstärke −1,4 (Anna ist stärker als die Gegner) · Partner +1,4 (Ben ist schwächer als Anna) · Anteil −11,0 (Anna ist sicherer eingestuft und trägt nur 20 %) = +7,4 vor der Einspielphase. Das Team ist noch unsicher eingestuft (σ 221 → ×1,57): Einspielphase +4,2 → zusammen +11,6.',
    read: 'Fast immer ist der Platz der größte Posten. Ein kleiner Abstand-Posten heißt: Es war knapp. Ein positiver Posten bei der Gegnerstärke heißt: Deine Gegner waren im Schnitt stärker als du. Der Beleg nutzt die Ratings vor der Partie – so, wie sie in die Rechnung eingingen. Die Summe aller Belege zeigt das Profil unter „Woher deine Elo kommt“.',
  },
  eloStakes: {
    title: 'Elo-Einsatz: was knapp oder klar bringt',
    math: [
      String.raw`\Delta R_i(\Delta p) = \lambda_t \cdot K w \sum_{j} \left( S(\Delta p) - E_{ij} \right) \cdot m_i`,
      String.raw`S(\Delta p) = 0{,}7 \cdot H + 0{,}3 \cdot \Phi\left( \frac{\Delta p}{\sigma_{\text{Paar}}} \right)`,
      String.raw`\text{knapp: } \Delta p = 0{,}25\,\sigma_{\text{Paar}} \Rightarrow S = 0{,}88, \quad \text{klar: } \Delta p = 1{,}28\,\sigma_{\text{Paar}} \Rightarrow S = 0{,}97`,
    ],
    where: [
      [String.raw`\Delta p`, 'Endstand-Abstand zu den Gegnern (bei mehr als zwei Parteien: zu allen anderen, die untereinander gleichauf sind)'],
      [String.raw`H`, 'Platz: 1 vorn, 0 hinten'],
      [String.raw`\sigma_{\text{Paar}}`, 'typische Glücks-Streuung für diesen Aufbau: Wizard nach Rundenzahl, Canasta nach Zielpunktzahl (erwartete Hände)'],
      [String.raw`E_{ij}`, 'Erwartung aus den aktuellen Ratings (Team: Ø)'],
      [String.raw`w,\ m_i,\ \lambda_t`, 'Gewicht je Gegner, Anteil im Team und Lernfaktor der Einspielphase – wie im Elo-Beleg'],
    ],
    words:
      'Vor dem Start zeigt die App für jede Person, was ein knapper oder klarer Sieg bringen und eine knappe oder klare Niederlage kosten würde – mit genau diesen Gegnern und Partnern. „Knapp“ heißt: rund ein Viertel der Glücks-Streuung Vorsprung, „klar“ gut eine ganze.\n\nJeder Sieg bringt Elo, jede Niederlage kostet. Weil der Platz 70 % zählt, liegen knapp und klar nicht weit auseinander. Favoriten riskieren etwas mehr, als sie gewinnen können; bei Außenseitern ist es umgekehrt. Wer in der Einspielphase ist, setzt mehr: Gewinn und Verlust sind mit dem Lernfaktor λ multipliziert. Mit „Combo“ siehst du dasselbe für das Combo-Elo.\n\nDie Elo-Kurve zeigt jeden Abstand dazwischen. Der Sprung in der Mitte ist der Platz – vorn oder hinten –, nach außen kommt nur noch der Abstand dazu.',
    example:
      'Team A (1650 und 1550, Ø 1600) gegen Team B (je 1500), alle eingespielt, Ziel 5000 → σ_Paar ≈ 2640, E = 53 %. Team A: knapp gewonnen (+670) +15,8, klar gewonnen (+3380) +19,9, knapp verloren −18,6, klar verloren −22,7. Team B spiegelbildlich. Wäre die Person mit 1550 ganz neu, zählte Team A doppelt (Team-σ → λ = 2): klarer Sieg +10,9 für die eingespielte, +68,6 für die neue Person.',
    read: 'Die Werte sind Prognosen mit den Ratings von heute; nach jeder Partie verschieben sie sich. Die Glücks-Streuung kommt aus euren bisherigen Partien – mit mehr Daten wird sie genauer.',
  },
  eloEinspiel: {
    title: 'Einspielphase: Neue finden schneller ihr Niveau',
    math: [
      String.raw`\lambda_t = 1 + \beta \cdot \min\left( 1,\ \max\left( 0,\ \frac{\sigma_t^2 - \sigma_{\min}^2}{\sigma_0^2 - \sigma_{\min}^2} \right) \right), \quad \beta = 2`,
      String.raw`\sigma_t^2 = \frac{1}{|t|} \sum_{p \in t} \sigma_p^2`,
      String.raw`\Delta R_p = \lambda_t \cdot \Delta R_p^{\text{Grund}}`,
    ],
    where: [
      [String.raw`\lambda_t`, 'Lernfaktor der Partei t: 3 für ganz Neue, 1 für Eingespielte'],
      [String.raw`\sigma_t`, 'Unsicherheit der Partei vor der Partie (Wizard: deine eigene, Canasta-Team: aus beiden Partnern, inklusive Pause)'],
      [String.raw`\sigma_0,\ \sigma_{\min}`, 'Start-Unsicherheit 350 und Untergrenze ≈ 139,5 (bei K = 64)'],
      [String.raw`\beta`, 'Zusatz-Lernrate für ganz Neue: 2, also Faktor 3'],
      [String.raw`\Delta R_p^{\text{Grund}}`, 'Änderung ohne Einspielphase: Platz, Abstand, Gegnerstärke, Partner und Anteil'],
    ],
    words:
      'Am Anfang weiß die App noch nichts über eine Person – jede Partie verrät deshalb viel. In der Einspielphase bewegt sich die Elo stärker, damit Neue schnell dort ankommen, wo sie hingehören: Die erste Partie zählt dreifach, danach sinkt der Faktor mit jeder Partie, bis die Einstufung sicher ist. Gesteuert wird das über die Unsicherheit σ: Sie sinkt mit jeder Partie und steigt in langen Pausen wieder. Wer ein Jahr nicht gespielt hat, startet mit Faktor 2.\n\nDie Mitspieler verlieren dadurch nicht mehr als sonst: Der Faktor gilt nur für die Partei, die noch unsicher eingestuft ist. Unter Eingespielten bleibt Elo eine exakte Nullsumme. Spielt jemand Neues mit, kann sich die Summe aller Ratings verschieben – ein starker Neuling kommt schnell nach oben, ohne den anderen zusätzliche Punkte wegzunehmen.\n\nIn Simulationen mit 300 Gruppen bewegte sich die Elo in den ersten fünf Partien gut doppelt so stark wie ohne Einspielphase, und die Vorhersagen wurden besser: Wizard +0,9 %, Combo +0,3 %, Canasta unverändert. Abschalten lässt sich die Einspielphase in den Einstellungen.',
    example:
      'Neu im Wizard zu dritt, Gegner eingespielt: Partie 1 ×3,00, Partie 2 ×2,27, Partie 3 ×1,89, Partie 5 ×1,48, Partie 10 ×1,10, ab etwa Partie 13 ×1. Ein ganz neues Canasta-Team braucht länger (Partie 5 ×1,68, Partie 10 ×1,25, ab etwa Partie 18 ×1), weil eine Team-Partie weniger über die einzelne Person verrät. Nach einer Pause: 1 Monat ×1,08, 3 Monate ×1,25, 6 Monate ×1,50, 1 Jahr ×2,00.',
    read: 'Der Faktor steht im Elo-Beleg als eigener Posten „Einspielphase ×…“ und vor der Partie im Elo-Einsatz. Große Sprünge in den ersten Partien sind gewollt: Sie zeigen keine Spielstärke-Explosion, sondern schnelles Einordnen.',
  },
  eloSources: {
    title: 'Woher deine Elo kommt',
    math: [
      String.raw`R_i - R_0 = \sum_{g} \Delta R_{i,g}`,
      String.raw`\sum_{g} \Delta R_{i,g} = \sum_{g} \left( \text{Platz} + \text{Abstand} + \text{Gegner} + \text{Partner} + \text{Anteil} + \text{Einspielphase} \right)_g`,
    ],
    where: [
      [String.raw`R_i`, 'aktuelles Rating in der gewählten Wertung (Combo, Wizard oder Canasta)'],
      [String.raw`R_0`, 'Startwert (Standard 1500)'],
      [String.raw`g`, 'deine gewerteten Partien'],
      [String.raw`\text{Platz},\ \ldots`, 'Posten wie im Elo-Beleg einer Partie'],
    ],
    words:
      'Die Karte addiert die Elo-Belege aller deiner Partien. So siehst du, wovon dein Rating lebt: von guten Plätzen, von klaren Abständen oder von starken Gegnern – und wie viel die Favoritenrolle kostet. Die Summe aller Posten ist genau dein heutiges Rating minus Startwert. Der Wert „Ø“ je Partie macht Personen mit unterschiedlich vielen Partien vergleichbar.',
    example: 'Wizard-Elo: Platz +152, Abstand +31, Gegnerstärke −24 → Σ +159: oft vorn, meist recht klar und meist als Favorit.',
    read: 'Platz und Abstand zeigen meist in dieselbe Richtung. Ist der Platz im Plus, der Abstand aber nahe null oder negativ, waren deine Siege eher knapp und deine Niederlagen eher deutlich. Ein positiver Posten bei der Gegnerstärke heißt: Du spielst oft gegen Stärkere. Partner und Anteil erscheinen nur, wenn du Team-Canasta gespielt hast. Die Einspielphase zeigt, wie viel deine ersten Partien (und Partien nach langen Pausen) zusätzlich bewegt haben: positiv, wenn du dich schnell hochgespielt hast.',
  },
  eloLive: {
    title: 'Elo, wenn jetzt Schluss wäre',
    math: [
      String.raw`\Delta R_i^{\text{jetzt}} = \lambda_t \cdot K w \sum_{j} \left( S_{ij}^{\text{jetzt}} - E_{ij} \right) \cdot m_i`,
      String.raw`S_{ij}^{\text{jetzt}} = 0{,}7 \cdot H_{ij} + 0{,}3 \cdot \Phi\left( \frac{p_i - p_j}{\sigma_{\text{bisher}}} \right)`,
      String.raw`\sigma_{\text{bisher}} = \sqrt{\sum_{r \le n} d_{k_r}^2} \ \ \text{(Wizard)}, \qquad \sigma_{\text{bisher}} = d_h \sqrt{n} \ \ \text{(Canasta)}`,
    ],
    where: [
      [String.raw`H_{ij}`, 'Platz im Zwischenstand: 1 vor, ½ gleichauf, 0 hinter j'],
      [String.raw`p_i`, 'aktueller Zwischenstand von i'],
      [String.raw`n`, 'bisher gespielte Runden bzw. Hände'],
      [String.raw`\sigma_{\text{bisher}}`, 'Glücks-Streuung des Abstands nur der bisher gespielten Runden oder Hände'],
      [String.raw`E_{ij},\ w,\ m_i,\ \lambda_t`, 'wie im Elo-Beleg, mit den Ratings vor der Partie'],
    ],
    words:
      'Während der Partie rechnet die App hoch, wie sich die Elo änderte, wenn jetzt Schluss wäre – genau so, wie eine vorzeitig beendete Partie gewertet würde. Den Ausschlag gibt der Platz: Wer gerade allein führt, steht immer im Plus, wer allein hinten liegt, immer im Minus. Wechselt die Reihenfolge, springt der Wert.\n\nBeim Abstand zählt die Glücks-Streuung der bisherigen Runden. Früh in der Partie ist sie klein, deshalb zählt derselbe Vorsprung dort mehr als später.',
    example: 'Wizard zu dritt, alle 1500 und eingespielt, nach 5 Runden 120 / 60 / 20 Punkte, σ_bisher ≈ 60 → +30,0 / −0,9 / −29,1. Derselbe Stand nach 15 Runden (σ ≈ 160) brächte +26,0 / −0,5 / −25,6. Für ganz neue Spieler wäre alles dreimal so groß.',
    read: 'Die Hochrechnung ist keine Prognose für das Ende – dafür gibt es die Siegchance. Gewertet wird erst, wenn die Partie abgeschlossen ist.',
  },
  eloMatchup: {
    title: 'Matchup: Siegchance & „wirklich stärker“',
    math: [
      String.raw`P(i \text{ vor } j) = \frac{1}{1 + 10^{-g(\sigma_{ij})\,(R_i - R_j)/1200}}`,
      String.raw`\sigma_{ij} = \sqrt{\sigma_i^2 + \sigma_j^2}`,
      String.raw`P(i \text{ stärker als } j) = \Phi\left( \frac{R_i - R_j}{\sigma_{ij}} \right)`,
    ],
    where: [
      [String.raw`R_i,\ \sigma_i`, 'aktuelles Rating und Unsicherheit (inklusive Pause bis heute)'],
      [String.raw`g(\sigma)`, 'Dämpfung: je unsicherer, desto näher an 50 %'],
      [String.raw`\Phi`, 'Standardnormalverteilung'],
    ],
    words:
      'Die Matrix zeigt für jedes Paar die Chance, dass die Person der Zeile in einer Partie vor der Person der Spalte landet – die Glicko-Erwartung aus beiden Ratings, gedämpft durch die Unsicherheit beider.\n\nDie zweite Zahl im Tooltip beantwortet eine andere Frage: Wie sicher ist es, dass die Zeilen-Person wirklich stärker ist? Dafür wird die Rating-Differenz durch die gemeinsame Unsicherheit geteilt. Jemand kann nur 59 % Siegchance haben und trotzdem zu 79 % „wirklich stärker“ sein – eine einzelne Partie ist viel zufälliger als die Spielstärke dahinter.',
    example: 'R_i = 1700, R_j = 1500, beide σ = 175: σ_ij = 247,5, g = 0,967 → P(i vor j) = 59,2 %. P(i stärker) = Φ(200 / 247,5) = 79,0 %.',
    read: 'Werte zwischen 45 und 55 % sind praktisch ein Münzwurf. Die Matrix nutzt die gewählte Wertung (Wizard, Canasta oder Combo).',
  },
  eloWinChance: {
    title: 'Siegchance vor der Partie',
    math: [
      String.raw`P(t \text{ gewinnt}) = \frac{10^{a R_t/1200}}{\sum_{u} 10^{a R_u/1200}}`,
      String.raw`a = g\left( \sqrt{2}\,\bar{\sigma} \right), \quad \bar{\sigma} = \sqrt{\tfrac{1}{T}\sum_t \sigma_t^2}`,
    ],
    where: [
      [String.raw`R_t`, 'Elo der Partei (Team: Ø), je nach Spiel Wizard- oder Canasta-Elo'],
      [String.raw`\bar{\sigma}`, 'mittlere Unsicherheit am Tisch'],
      [String.raw`a`, 'Dämpfung durch Unsicherheit (bei sicheren Ratings ≈ 0,98)'],
      [String.raw`T`, 'Anzahl Parteien'],
    ],
    words:
      'Vor dem Start schätzt die App, wer die Partie gewinnt. Grundlage ist das Luce-Modell (Plackett-Luce): Jede Partei bekommt ein Gewicht 10^(a·R/1200); ihre Siegchance ist ihr Anteil an der Summe aller Gewichte. 1200 Punkte Vorsprung bedeuten also eine Chance von 10 : 1, 200 Punkte rund 59 : 41. Unsichere Ratings (neue Spieler, lange Pausen) ziehen alle Chancen Richtung Gleichverteilung.\n\nDie Prognose dient der Spannung, nicht der Wette: In Kartenspielen entscheidet das Blatt oft mehr als das Rating.',
    example: 'Vier Spieler mit 1700 / 1600 / 1500 / 1400, alle σ = 175: a = g(247,5) = 0,967 → Gewichte 1 : 0,83 : 0,69 : 0,57 → Siegchancen 32,3 % / 26,8 % / 22,3 % / 18,5 %.',
    read: 'Ohne Elo-Geschichte (alle 1500) sind alle Chancen gleich. 32 % in einer Viererrunde sind schon eine deutliche Favoritenrolle – Zufall wären 25 %.',
  },
  surprise: {
    title: 'Erwartungs-Übertreffer',
    math: [
      String.raw`\bar{P}_i = \frac{1}{G} \sum_{g} \frac{1}{N_g - 1} \sum_{j \ne i} P_{ij}`,
      String.raw`\bar{S}_i = \frac{1}{G} \sum_{g} \frac{1}{N_g - 1} \sum_{j \ne i} S_{ij}`,
      String.raw`\Delta_i = \bar{S}_i - \bar{P}_i`,
      String.raw`\text{Zufall: } \pm 1{,}96 \cdot \frac{s}{\sqrt{G}}`,
    ],
    where: [
      [String.raw`P_{ij}`, 'Elo-Prognose, Gegner j zu schlagen (Rating und σ vor der Partie)'],
      [String.raw`S_{ij}`, '1 vor j, ½ gleichauf, 0 hinter j'],
      [String.raw`N_g`, 'Parteien in Partie g'],
      [String.raw`G`, 'deine Partien'],
      [String.raw`s`, 'übliche Streuung der Differenz von Partie zu Partie, gemessen über alle Spieler'],
    ],
    words:
      'Vergleicht, welchen Anteil deiner Gegner du laut Elo schlagen „müsstest“, mit dem Anteil, den du tatsächlich schlägst. Positiv heißt: Du spielst besser, als deine Wertung es vorhersagt – deine Elo dürfte steigen. Negativ heißt: Die Ergebnisse bleiben hinter der Erwartung zurück.',
    example: 'Erwartet 48 %, tatsächlich 56 % → Δ = +8 Prozentpunkte. Bei 25 Partien und s = 37 reicht die Zufallsspanne bis ±14,5: noch kein Beweis. Bei 100 Partien wären es ±7,3, dann wäre +8 mehr als Zufall.',
    read: 'Grau heißt: noch im Rahmen des Zufalls. Bei neuen Spielern ist der Wert oft groß, weil ihre Elo noch nicht eingependelt ist. Bei vielen Partien nähert er sich null.',
  },
  allrounder: {
    title: 'Allrounder-Index',
    math: [String.raw`\mathrm{AI} = \sqrt{\overline{\mathrm{PS}}_{W} \cdot \overline{\mathrm{PS}}_{C}}`, String.raw`\text{Balance} = \overline{\mathrm{PS}}_{W} - \overline{\mathrm{PS}}_{C}`],
    where: [
      [String.raw`\overline{\mathrm{PS}}_{W}`, 'Ø Platzierungs-Score in Wizard (0 … 100)'],
      [String.raw`\overline{\mathrm{PS}}_{C}`, 'Ø Platzierungs-Score in Canasta (0 … 100)'],
    ],
    words:
      'Wer ist in beiden Spielen stark? Der Index ist das geometrische Mittel der beiden Platzierungs-Scores. Anders als der normale Durchschnitt bestraft es Einseitigkeit: Wer in einem Spiel glänzt und im anderen untergeht, landet deutlich niedriger als jemand, der in beiden solide ist. Gewertet werden nur Spieler mit Partien in beiden Spielen.',
    example: '80 in Wizard und 20 in Canasta → arithmetisch 50, geometrisch √1600 = 40. Zweimal 50 → 50.',
    read: 'Die Balance zeigt die Richtung: positiv = Wizard-stärker, negativ = Canasta-stärker. Im Streudiagramm liegen Allrounder rechts oben, Spezialisten an den Rändern.',
  },
  momentum: {
    title: 'Momentum (Hot Hand)',
    math: [
      String.raw`p_{+} = P(\text{Sieg}_t \mid \text{Sieg}_{t-1})`,
      String.raw`p_{-} = P(\text{Sieg}_t \mid \neg\text{Sieg}_{t-1})`,
      String.raw`\Delta = p_{+} - p_{-}`,
      String.raw`\text{Zufall} = \pm 1{,}96 \sqrt{\frac{\tilde p_{+}(1-\tilde p_{+})}{n_{+}} + \frac{\tilde p_{-}(1-\tilde p_{-})}{n_{-}}}, \quad \tilde p = \frac{x + 1}{n + 2}`,
    ],
    where: [
      [String.raw`t`, 'deine t-te Partie; t − 1 muss am selben Abend liegen'],
      [String.raw`\text{Sieg}`, 'Platz 1 (auch geteilt)'],
      [String.raw`x,\ n`, 'Siege und Partien im jeweiligen Fall (nach Sieg / nach Nicht-Sieg)'],
    ],
    words:
      'Gibt es Siegesläufe? Betrachtet werden nur direkt aufeinanderfolgende Partien desselben Spielabends. Verglichen wird, wie oft du die nächste Partie gewinnst, wenn du die vorige gewonnen hast, mit dem Fall, dass du sie nicht gewonnen hast. Da beide Quoten von derselben Person stammen, ist die eigene Spielstärke herausgerechnet.\n\nZufallsspanne: Bei wenigen Partien schwanken beide Quoten stark. Die App zeigt deshalb, wie groß ein Unterschied allein durch Zufall werden kann (95 %). Erst ein Δ außerhalb dieser Spanne gilt als „mehr als Zufall“. Je Fall werden ein Sieg und eine Niederlage dazugedacht, damit die Spanne auch bei 0 % oder 100 % nicht auf null schrumpft.',
    example: 'Nach 5 Siegen folgten 2 weitere (40 %), nach 10 Nicht-Siegen folgten 3 Siege (30 %) → Δ = +10 pp. Zufallsspanne: p̃₊ = 3/7, p̃₋ = 4/12 → ±1,96 · √(0,429 · 0,571 / 5 + 0,333 · 0,667 / 10) = ±52 pp – die +10 pp sind also noch Zufall.',
    read: 'Blass mit „Zufall ±x“: Der Unterschied liegt innerhalb dessen, was Glück allein erzeugt – bei 5 Partien je Fall sind das rund ±60 pp. Auch „mehr als Zufall“ trifft bei sechs Personen ab und zu jemanden nur durch Glück (95 % heißt: 1 von 20 Vergleichen schlägt grundlos aus). Ein echter Hot-Hand-Effekt zeigt sich erst, wenn er über viele Abende bleibt.',
  },
  nightCurve: {
    title: 'Abend-Verlauf',
    math: [
      String.raw`\overline{\mathrm{PS}}_k = \text{Ø}\,\mathrm{PS} \text{ in deiner } k\text{-ten Partie des Abends}`,
      String.raw`\beta = \frac{\sum (x - \bar{x})(y - \bar{y})}{\sum (x - \bar{x})^2}`,
      String.raw`\text{Zufall: } \pm 1{,}96 \cdot \frac{s}{\sqrt{\sum (x - \bar{x})^2}}`,
    ],
    where: [
      [String.raw`k`, '1., 2., 3. oder ab der 4. Partie eines Abends'],
      [String.raw`x`, 'Nummer der Partie am Abend'],
      [String.raw`y`, 'Platzierungs-Score dieser Partie'],
      [String.raw`\beta`, 'Steigung der Regressionsgeraden (Punkte je Partie)'],
      [String.raw`s`, 'übliche Streuung des Platz-Scores von Partie zu Partie, gemessen über alle Spieler'],
    ],
    words:
      'Wirst du im Laufe eines Abends besser oder schlechter? Für jeden Abend mit mindestens zwei eigenen Partien werden die Partien durchnummeriert. Die Balken zeigen deinen Ø Platzierungs-Score in der ersten, zweiten, dritten und allen weiteren Partien. Die Steigung β fasst den Trend in einer Zahl zusammen: Platz-Score-Punkte pro zusätzlicher Partie.',
    example: '20 Abende mit je 3 Partien und s = 37 → Zufallsspanne ±1,96 · 37 / √40 = ±11,5. β = +14 wäre damit ein Spätzünder, β = +4,6 noch kein klarer Trend.',
    read: '„Spätzünder“ oder „Frühstarter“ steht erst da, wenn es mindestens zwei solche Abende gibt und die Steigung außerhalb der Zufallsspanne liegt – ein einzelner Abend sagt noch nichts über eine Gewohnheit. Spätere Partien sind seltener: Achte auf n unter den Balken.',
  },
  byK: {
    title: 'Hit-Rate nach Kartenzahl',
    math: [String.raw`\mathrm{HR}_B = \frac{\sum_{r : k_r \in B} [\,b_r = a_r\,]}{\left|\{ r : k_r \in B \}\right|} \cdot 100\,\%`],
    where: [
      [String.raw`B`, 'Kartenzahl-Band: 1–3, 4–6, 7–10, 11–15, 16–20'],
      [String.raw`k_r`, 'Karten in Runde r (= Rundennummer)'],
      [String.raw`b_r, a_r`, 'Ansage und gemachte Stiche'],
    ],
    words:
      'Mit mehr Karten wird das Ansagen schwieriger: Es gibt mehr mögliche Stichzahlen und mehr Unsicherheit. Deshalb wird deine Hit-Rate je Kartenzahl-Band gezeigt und direkt mit dem Tisch-Schnitt im selben Band verglichen (weiße Marke). So siehst du, ob du eher bei kleinen oder bei großen Händen glänzt.',
    example: 'Band 7–10: 21 Treffer in 60 Runden → 35 %, Tisch 49,7 % → du liegst knapp 15 pp darunter.',
    read: 'Dieselben Bänder nutzt die App für die k-adjustierten Baselines (Tilt, Geber-Fluch). Schwache hohe Bänder sind normal – entscheidend ist der Abstand zum Tisch.',
  },
  bidDist: {
    title: 'Ansage-Verteilung',
    math: [String.raw`n_b = \left|\{ r : b_r = b \}\right|`, String.raw`\mathrm{HR}_b = \frac{\left|\{ r : b_r = b \wedge a_r = b \}\right|}{n_b}`],
    where: [
      [String.raw`b`, 'Ansage (0, 1, …, 7, 8+ zusammengefasst)'],
      [String.raw`n_b`, 'wie oft du b angesagt hast'],
      [String.raw`\mathrm{HR}_b`, 'Trefferquote dieser Ansage'],
    ],
    words:
      'Das Histogramm zeigt, welche Ansagen du wie oft machst (Balkenhöhe) und wie viele davon aufgingen (heller Teil). Daran erkennt man Spielstil: Viele Nullen und Einsen sprechen für vorsichtiges Spiel, ein langer rechter Ausläufer für Mut zu großen Ansagen.',
    example: '65-mal „1“ angesagt, 33-mal getroffen → 51 %.',
    read: 'Hohe Ansagen kommen nur in Runden mit vielen Karten vor und treffen naturgemäß seltener – vergleiche sie nicht direkt mit den Nullen.',
  },
  partners: {
    title: 'Partner-Bilanz (Team-Canasta)',
    math: [String.raw`\mathrm{WR}(A, B) = \frac{\text{Siege als Team}}{\text{Partien als Team}}`, String.raw`\mathrm{Lift} = \mathrm{WR}(A, B) - \frac{\mathrm{WR}(A) + \mathrm{WR}(B)}{2}`],
    where: [
      [String.raw`\mathrm{WR}(A)`, 'Team-Winrate von A mit allen Partnern'],
      [String.raw`\mathrm{WR}(A, B)`, 'Winrate von A und B im selben Team'],
    ],
    words:
      'Zeigt für jeden Team-Partner, wie oft ihr zusammen gewonnen habt und wie viele Punkte je Hand euer Team holt. Der Lift vergleicht die gemeinsame Winrate mit dem, was man aus euren Einzel-Winrates erwarten würde: Positiv heißt, ihr seid zusammen stärker als die Summe der Teile.',
    example: 'Zusammen 75 %, du allein 50 %, Partner 60 % → Lift = 75 − 55 = +20 pp.',
    read: 'Team-Duos haben oft nur wenige Partien – ein einzelnes Ergebnis verschiebt den Lift stark.',
  },
  achievements: {
    title: 'Erfolge',
    math: [String.raw`\text{Fortschritt} = \min\left(1, \frac{\text{Ist}}{\text{Ziel}}\right)`, String.raw`\text{Seltenheit} = \frac{\text{Spieler mit Erfolg}}{\text{Spieler mit} \ge 1 \text{ Partie}} \cdot 100\,\%`],
    where: [
      [String.raw`\text{Ist}`, 'dein bisher bester Wert (z. B. längste Serie)'],
      [String.raw`\text{Ziel}`, 'Schwelle des Erfolgs'],
    ],
    words:
      'Erfolge werden vollständig aus den gespeicherten Partien berechnet – nichts wird manuell vergeben. Jeder Erfolg hat eine klare Schwelle, etwa drei Siege in Folge oder eine Hand über 3.000 Punkte. Bei noch nicht erreichten Erfolgen zeigt der Balken, wie nah du dran bist.\n\nDie Seltenheit gibt an, welcher Anteil der Gruppe den Erfolg bereits hat. Unter einem Drittel gilt er als „selten“. Wird eine Partie korrigiert oder gelöscht, wird alles neu berechnet.',
    example: 'Längste Siegesserie 2 → Hattrick (3 in Folge) zu 67 % erfüllt.',
    read: 'Antippen eines erreichten Erfolgs öffnet die Partie, in der er gelang.',
  },
  personalRecords: {
    title: 'Persönliche Rekorde',
    math: [String.raw`\text{Rekord} = \max_{g \in \text{deine Partien}} x_g`, String.raw`\text{Comeback}_g = \max_t \left( \max_j S_j(t) - S_{\text{du}}(t) \right)`],
    where: [
      [String.raw`x_g`, 'Messgröße in Partie g (Endstand, Rundenpunkte, Serie …)'],
      [String.raw`S_j(t)`, 'Punktestand von j nach Runde bzw. Hand t'],
    ],
    words:
      'Deine Bestwerte über alle Partien: höchste Endstände, die beste einzelne Wizard-Runde, das beste Lategame (letztes Drittel einer Partie), die längste Treffer-Serie innerhalb einer Partie, der größte Sprung deiner Siegchance in einer Runde, die beste Canasta-Hand und die größten Comebacks. Ein Comeback ist der größte Rückstand auf den Führenden, den du in einer später gewonnenen Partie aufgeholt hast.',
    example: 'Nach Runde 6 lagst du 80 Punkte hinter dem Führenden und hast trotzdem gewonnen → Comeback 80.',
    read: 'Elo-Peaks sind filterunabhängig, weil die Elo immer über alle Partien gerechnet wird.',
  },
  phases: {
    title: 'Early-, Mid- & Lategame',
    math: [
      String.raw`\text{Phase}(r) = \left\lfloor \frac{3\,(r - \frac{1}{2})}{R} \right\rfloor \quad (0 = \text{Early},\ 1 = \text{Mid},\ 2 = \text{Late})`,
      String.raw`\bar{x}_{\text{Phase}} = \frac{1}{|P|} \sum_{r \in P} x_r`,
    ],
    where: [
      [String.raw`r`, 'Rundennummer (1 bis R) = Anzahl Karten'],
      [String.raw`R`, 'geplante Runden der Partie (60 ÷ Spielerzahl, wenn nicht anders eingestellt)'],
      [String.raw`P`, 'alle deine Runden in dieser Phase, über alle Partien im Filter'],
      [String.raw`x_r`, 'deine Punkte in Runde r'],
    ],
    words:
      'Jede Wizard-Partie wird in drei gleich lange Drittel geteilt: Earlygame, Midgame und Lategame. Für jede Phase siehst du den Schnitt über alle deine Runden darin: Punkte pro Runde, Trefferquote, Vorsprung auf die Gegner und wie stark sich deine Siegchance in dieser Phase verändert hat.\n\nGeteilt wird nach der geplanten Rundenzahl. Eine vorzeitig beendete Partie behält also ihre Einteilung und hat dann eben kein Lategame. Partien mit weniger als drei geplanten Runden zählen nicht mit.',
    example: 'Zu dritt (20 Runden): Early 1–7, Mid 8–13, Late 14–20. Zu viert (15): 1–5, 6–10, 11–15. Zu fünft (12): 1–4, 5–8, 9–12. Zu sechst (10): 1–3, 4–7, 8–10.',
    read: 'Die Punkte steigen zum Ende hin bei allen, weil mehr Karten im Spiel sind. Ob jemand in einer Phase wirklich stark ist, zeigt deshalb der Vorsprung auf die Gegner. Unter etwa 10 Partien sind Unterschiede zwischen den Phasen meist noch Zufall.',
  },
  phaseLead: {
    title: 'Vorsprung pro Runde',
    math: [
      String.raw`v_{i,r} = x_{i,r} - \frac{1}{N - 1} \sum_{j \ne i} x_{j,r}`,
      String.raw`\bar{v}_i = \frac{1}{|P|} \sum_{r \in P} v_{i,r}`,
      String.raw`\sum_{i} v_{i,r} = 0`,
    ],
    where: [
      [String.raw`x_{i,r}`, 'Punkte von Spieler i in Runde r'],
      [String.raw`N`, 'Spieler am Tisch'],
      [String.raw`P`, 'deine Runden in der Phase'],
      [String.raw`\bar{v}_i`, 'dein Ø Vorsprung pro Runde in dieser Phase'],
    ],
    words:
      'Vergleicht deine Punkte in jeder Runde mit dem Schnitt deiner Gegner in genau derselben Runde. Plus heißt: Du hast mehr geholt als die anderen. Minus heißt: weniger. So stört es nicht, dass späte Runden für alle mehr Punkte bringen oder dass an größeren Tischen weniger Runden gespielt werden.\n\nIn jeder Runde ergeben die Vorsprünge aller Spieler zusammen null – was jemand gewinnt, verlieren die anderen.',
    example: 'Runde 10 zu dritt: Du holst +40, die anderen +30 und −10. Der Schnitt der Gegner ist +10 → dein Vorsprung beträgt +30.',
    read: 'Der Wert hinter dem ± ist die Zufallsspanne (95 %). Solange der Vorsprung kleiner ist als diese Spanne, kann er noch Glück sein.',
  },
  phaseScore: {
    title: 'Phasen-Score & Spielertyp',
    math: [
      String.raw`s_{i} = \frac{100}{N - 1} \sum_{j \ne i} \Phi\left( \frac{X_i - X_j}{\sigma_{\text{Phase}}} \right)`,
      String.raw`\text{Abstand} = \bar{s}_{\text{beste Phase}} - \frac{\bar{s}_{2} + \bar{s}_{3}}{2}`,
      String.raw`\text{klar, wenn Abstand} > 2{,}13 \cdot \mathrm{SE}`,
    ],
    where: [
      [String.raw`X_i`, 'deine Punkte in dieser Phase einer Partie'],
      [String.raw`\sigma_{\text{Phase}}`, 'übliche Glücks-Streuung des Abstands zweier Spieler in diesen Runden (wie beim Elo)'],
      [String.raw`\Phi`, 'Verteilungsfunktion der Normalverteilung: macht aus dem Abstand einen Wert zwischen 0 und 1'],
      [String.raw`\bar{s}`, 'Mittel über deine Partien'],
      [String.raw`\mathrm{SE}`, 'Standardfehler des Abstands (bei wenigen Partien etwas größer angesetzt)'],
    ],
    words:
      'Der Phasen-Score sagt auf einer Skala von 0 bis 100, wie gut du in einer Phase gegen den Tisch abschneidest: 50 ist gleichauf, darüber warst du besser. Wie beim Elo zählt nicht nur, ob du vorne lagst, sondern auch, wie deutlich – gemessen an der üblichen Glücks-Streuung. Dadurch lassen sich die drei Phasen direkt miteinander vergleichen.\n\nDie Phase mit dem höchsten Score bestimmt den Spielertyp: Frühstarter, Midgame-Typ oder Finisher. Liegen alle drei eng beieinander, giltst du als konstant. Ein „eher“ steht davor, solange der Abstand auch durch Zufall entstehen könnte.',
    example: 'Lategame zu dritt: Du holst 210 Punkte, die anderen 90 und −30, die übliche Streuung beträgt 170. Φ(120/170) = 0,76 und Φ(240/170) = 0,92 → Phasen-Score 84.',
    read: 'Die Zufallsspanne ist am Anfang groß: zu dritt rund ±31 Punkte nach 5 Partien, ±22 nach 10 und ±15 nach 20. Ein klarer Spielertyp braucht deshalb Geduld.',
  },
  special: {
    title: 'Wolke & Bombe',
    math: [
      String.raw`\text{Bombe in Runde } r, \text{ wenn } \sum_i a_{i,r} = k_r - 1`,
      String.raw`\Delta = \frac{\sum_p g_p \, (q_p - q'_p)}{\sum_p g_p}, \quad g_p = \frac{n_p \, n'_p}{n_p + n'_p}`,
      String.raw`\text{Wolke} = P(b + w, a) - P(b, a), \quad w \in \{-1, +1\}`,
    ],
    where: [
      [String.raw`a_{i,r}, k_r`, 'gemachte Stiche und Kartenzahl der Runde'],
      [String.raw`q_p, q'_p`, 'Trefferquote mit und ohne Bombe in Phase p (Early, Mid, Late)'],
      [String.raw`n_p, n'_p`, 'Zahl der Ansagen mit und ohne Bombe in dieser Phase'],
      [String.raw`g_p`, 'Gewicht der Phase: hoch, wenn es auf beiden Seiten viele Runden gibt'],
      [String.raw`P(b, a)`, 'Wizard-Punkte für Ansage b und a Stiche'],
      [String.raw`w`, 'Wolke: +1 oder −1 auf die eigene Ansage'],
    ],
    words:
      'Die Bombe: Ihren Stich gewinnt niemand. Fehlt am Ende einer Runde genau ein Stich, war sie im Spiel – das erkennt die App von selbst, auch in alten Partien. Verglichen wird, wie oft mit und ohne Bombe getroffen wird. Weil Bomben spät häufiger vorkommen und spät ohnehin seltener getroffen wird, zählt nur der Vergleich innerhalb derselben Spielphase.\n\nDie Wolke: Wer ihren Stich gewinnt, muss die eigene Ansage um 1 erhöhen oder senken. Das kann eine Runde retten (Treffer nur dank Wolke) oder verderben (Treffer nur wegen ihr verpasst). „Punkte durch Wolke“ vergleicht die echten Punkte mit denen, die es ohne sie gegeben hätte.',
    example: 'Early 7 von 10 Ansagen mit Bombe getroffen und 32 von 40 ohne, Late 18 von 40 mit und 5 von 10 ohne: Alles in einen Topf geworfen wären es 50 % gegen 74 %. Je Phase verglichen bleiben nur −7,5 Prozentpunkte. Wolke: 2 angesagt, auf 3 erhöht, 3 gemacht → +50 statt −10, also +60 und gerettet.',
    read: 'Solange der Unterschied kleiner ist als die Zahl hinter dem ±, kann er Zufall sein. Wolken zählen erst, wenn sie eingetragen sind; in alten Runden fehlen sie, bis du sie nachträgst.',
  },
  phaseDecides: {
    title: 'Welche Phase entscheidet?',
    math: [
      String.raw`Q = \frac{100}{G} \sum_{g} \sum_{i} p_{i,g}\, w_{i,g}`,
      String.raw`\text{Anteil} = \frac{\sum_{r \in P} \sum_i |\Delta \mathrm{WP}_{i,r}|}{\sum_{r} \sum_i |\Delta \mathrm{WP}_{i,r}|}`,
    ],
    where: [
      [String.raw`p_{i,g}`, 'Phasensieg von Spieler i in Partie g (1, bei Gleichstand geteilt, sonst 0)'],
      [String.raw`w_{i,g}`, 'Sieganteil in der ganzen Partie'],
      [String.raw`G`, 'Partien, in denen diese Phase komplett gespielt wurde'],
      [String.raw`\Delta \mathrm{WP}_{i,r}`, 'Veränderung der Siegchance von i in Runde r'],
    ],
    words:
      'Zwei Blickwinkel auf dieselbe Frage. Erstens: Wie oft gewinnt der Spieler mit den meisten Punkten einer Phase am Ende auch die Partie? Zweitens: Wie viel von allem Auf und Ab der Siegchancen passiert in dieser Phase?\n\nDas Lategame liegt fast immer vorn, weil dort die meisten Punkte vergeben werden. Spannend ist, wie viel das Early- und das Midgame trotzdem ausmachen.',
    example: 'In 10 Partien gewinnt der Lategame-Sieger 7-mal auch die Partie → 70 %. Hätte die Phase nichts mit dem Ausgang zu tun, wären es zu dritt 33 %.',
    read: 'Der Vergleichswert „ohne Zusammenhang“ ist der Kehrwert der Spielerzahl. Je weiter die Quote darüber liegt, desto wichtiger war die Phase für den Sieg.',
  },
} satisfies Record<string, FormulaDef>;
