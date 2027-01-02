# Stichwerk – Phase-1-Vertrag (Datenmodell · Mathematik · Design)

## A. Datenmodell (IndexedDB `stichwerk`, DB-Version 1, `schema` = 1)

| Store      | keyPath | Inhalt |
|------------|---------|--------|
| `players`  | `id`    | `Player` (Name, Initialen 2–3, Farbe, Notizen, `isDemo`) |
| `sessions` | `id`    | `GameSession` (Spielabend, Datum `YYYY-MM-DD` in Ortszeit – bis 6 Uhr zählt der Vorabend –, optionale Saison) |
| `games`    | `id`    | `WizardGame` \| `CanastaGame` (nur Roh-Eingaben) |
| `meta`     | `key`   | `settings` |

* Zusatzfelder seit v1.6 (alle optional, `schema` bleibt 1): `WizardRound.cloud` (je Sitz −1 / 0 / +1),
  `WizardRound.estimated` (Stiche vom Zettel geschätzt), `Game.playedAt` (Spielzeitpunkt einer nachgetragenen oder wieder
  geöffneten Partie), `WizardGame.fromSheet` (Eingabe über Punkte), `Settings.backupSnooze`.
* Persistiert werden **nur Roh-Eingaben** (Ansagen, Stiche, Canasta-Details/Quick-Punkte). Punkte, Ränge,
  Elo, WPA usw. sind **pure Ableitungen** → Rundenkorrekturen propagieren automatisch.
* Autosave: jede Mutation schreibt die betroffene Entität sofort (write-through) in IndexedDB.
* Backup-JSON = `{ app, schemaVersion, exportedAt, players, sessions, games, settings }`; Import validiert
  und migriert (`migrate(v → 1)`).
* Demo-Daten tragen `isDemo: true` (Spieler, Sessions, Spiele) und werden per 1-Klick entfernt.
* **Zeitpunkt einer Partie:** `finishedAt = playedAt ?? jetzt`, danach entfällt `playedAt`. Wieder öffnen: Eine bis zum Ende
  gespielte oder vom Zettel nachgetragene Partie behält ihr Datum als `playedAt`; eine vorzeitig beendete, die
  weitergespielt wird, zählt ab ihrem neuen Ende. Verlauf, Spielabende und die Elo-Reihenfolge richten sich nach `finishedAt`.
* **Weiterspielen** ist möglich, solange Runden fehlen (Wizard: `gespielt < geplant`; Canasta: `max(S) < Ziel` oder Open End).
* **Kürzel in der Anzeige:** Haben zwei Spieler dieselben Initialen, bekommt der spätere in der Anzeige das nächste freie Kürzel
  aus seinem Namen (`withDistinctInitials`). Gespeicherte Kürzel bleiben unverändert.
* **Backup-Erinnerung:** ab 5 nicht exportierten Partien (Claude-Speicher: 20); „Später“ verschiebt um dieselbe Zahl.

### Claude-Speicher und Live-Abgleich (`store/cloudDb.ts`)
* Privater Bereich `data/users/<id>/`: Dokumente `players`, `sessions`, `settings` und je Partie `g_<id>`.
* Ein einziges Abo lädt den Bestand und meldet danach Änderungen anderer Geräte. Aus dem Abo heraus wird nie geschrieben.
* Nach einer Pause im Hintergrund wird vor dem ersten Schreiben je Partie nachgesehen: Eine mindestens so weit gespielte fremde
  Fassung gilt, die eigene Eingabe wird verworfen und gemeldet (`conflict`). Spielfortschritt: beendet > laufend, sonst Zahl der
  Runden bzw. Hände.
* Spieler- und Spielabend-Listen: Drei-Wege-Zusammenführung nach ID (`mergeById`).
* Vorübergehende Fehler: Eingaben bleiben in der Warteschlange und werden erneut gespeichert.
* „Gibt es nicht“ (`null`) und „antwortet nicht“ (`undefined`) sind verschieden. Hat dieses Gerät schon einmal im Claude-Speicher
  gespeichert und der Speicher antwortet nicht, zeigt die App einen Hinweis mit „Erneut versuchen“ statt eines leeren Bestands.

## B. Wizard

* Runde `r` (0-basiert) → `k = r + 1` Karten. Standard-Rundenzahl `60 / N` (N = 3…6 → 20/15/12/10).
* Geber in Runde `r`: `(firstDealer + r) mod N`. Ansage-Reihenfolge beginnt links vom Geber
  (`dealer + 1`), Geber sagt als Letzter an.
* **Verbotene Ansage** (Regel „Stiche dürfen nicht aufgehen“): `f = k − Σ bisherige Bids`; gesperrt nur
  wenn `0 ≤ f ≤ k` (sonst ist keine Ansage verboten).
* **Scoring:** `bid = actual → 20 + 10·actual`, sonst `−10·|bid − actual|`.
* Validierung: `0 ≤ bid, actual ≤ k`, `Σ actual ≤ k`. **Bombe:** Ein Stich ohne Gewinner, also `Σ actual = k − 1`. Fehlen mehr
  Stiche, warnt die App, sperrt aber nicht.
* Die Sperre „Stiche dürfen nicht aufgehen“ gilt ab Runde 2 und nur für die Ansage, nicht für Korrekturen durch die Wolke.
* **Wolke:** Ein Spieler ändert seine Ansage nach dem Stich um ±1 (`0 ≤ bid ≤ k`, auch die ursprüngliche Ansage `bid − cloud`).
  Gewertet wird die geänderte Ansage; `cloud` merkt sich die Änderung.
* **Partie vom Zettel** (`engine/sheet.ts`): Bekannt sind Ansage `b` und Punkte `x` je Spieler. Treffer `x > 0`:
  `b′ = (x − 20)/10 = Stiche`, `|b′ − b| = 1` heißt Wolke. Fehlschlag `x = −10d`: Stiche `= b ± d` (mit Wolke `b ± 1 ± d`).
  Gesucht sind alle Verteilungen mit `Σ Stiche ∈ {k, k − 1}` und höchstens einer Wolke; es bleiben die mit den wenigsten Wolken,
  die wahrscheinlichste zuerst. Mehrere Lösungen: Auswahl durch den Spieler, die Runde wird als `estimated` markiert.
  Keine Lösung: Hinweis auf den Schreibfehler (`points`, `clouds`, `sum`, `gap`).
* Tisch-Status: `Σbid − k > 0` Overbid, `< 0` Underbid, `= 0` Exakt.

## C. Canasta

* Hand-Punkte (Detail): `Boni + Tisch − Hand` mit
  `Boni = pure·500 + mixed·300 + wild·W + R3 + Out`,
  `R3 = (n = 4 ? 800 : 100·n) · (melded ? +1 : −1)`, `Out ∈ {0, 100, 200 (verdeckt)}`.
  Ohne Auslage (`melded = false`) gelten Tisch und Canastas als 0.
* Validierung je Hand: höchstens eine Partei macht aus; `Σ Rote Dreien ≤ 4`; alle Werte ≥ 0 & ganzzahlig.
* Erstmeldungs-Hürde nach aktuellem Stand `S`: `S < 0 → 15`, `0 ≤ S < 1500 → 50`, `1500 ≤ S < 3000 → 90`,
  `S ≥ 3000 → 120`.
* Spielende: nach einer Hand mit `max(S) ≥ Ziel`; Sieger = höchster Stand (Gleichstand → geteilter Sieg).
  Open End → manuelles Beenden.

## D. Ränge, Siege, Platzierung

* Ränge mit **Durchschnittsrang bei Gleichstand** (zwei Erste → je 1.5).
* Sieganteil: `m` Spieler teilen Platz 1 → je `1/m` Sieg (Σ Siege pro Partie = 1).
* **Normalisierter Platzierungs-Score:** `(N − rank) / (N − 1) · 100` (N = Anzahl Parteien).
* Podium: `rank ≤ 3` (bei N ≤ 3 → `rank ≤ N − 1`, damit Podium ≠ „teilgenommen“).
* **Record (`records.ts`):** überall als `W–L`, bei Remis `W–L–T` (Halbgeviertstrich). Quote `(W + T/2) / (W + L + T)`, sortiert nach
  `W − L`, dann Quote.
  * Canasta, je Partie: allein Erster = Sieg, geteilter Erster = Remis, sonst Niederlage. Im Team zählt das Ergebnis der Partei für alle
    Mitglieder. Ein Team-Record gilt nur für genau diese Besetzung.
  * Wizard, je Partie: ein Duell gegen jeden Mitspieler, also `W = N − p`, `L = p − 1` ohne Gleichstand; gleich viele Punkte = `T`.
    Dazu je Spielerzahl, wie oft welcher Wettkampf-Platz herauskam (`tables[].places`). Σ W = Σ L über alle Personen.

## E. Statistik

* `safeDiv(a, b, fallback = 0)`: liefert `fallback`, wenn `b = 0` oder Ergebnis nicht endlich.
* Median/IQR mit linearer Interpolation (Typ 7). StdDev = Stichproben-StdAbw. (n − 1), n < 2 → 0.
* **Wilson 95 %:** `p̂ = x/n`, `z = 1.96`;
  `center = (p̂ + z²/2n) / (1 + z²/n)`, `half = z·√(p̂(1−p̂)/n + z²/4n²) / (1 + z²/n)`; `n = 0 → [0, 100]`.
* **Empirical Bayes:** `adj = (n·raw + m·μ_global) / (n + m)` (Standard `m = 5`).
* **Risk-Adjusted Efficiency:** `Ø Pkt/Runde ÷ StdDev` (StdDev = 0 → 0).

## F. Wizard-Analytics (Auszug der exakten Definitionen)

* Aggressivitäts-Index `= Ø(bid/k) · N · 100` (100 = fairer Anteil `1/N`), analog Trick-Share.
* Hit-Rate-Buckets: `0`, `1–2`, `3–4`, `5+`; `MSE = Ø(actual − bid)`, `MAE = Ø|actual − bid|`.
* EV je Bid-Level `0,1,2,3,4+` = Ø Rundenpunkte.
* Positionen: Pos 0 = 1. Ansager, Pos N−1 = Letzter (Geber), sonst Mitte.
  **Geber-Fluch** = HitRate(Geber, Regel aktiv & `0 ≤ f ≤ k`) gegen alle übrigen eigenen Runden (siehe „Vergleich unter gleichen
  Bedingungen“).
* Tisch-Dynamik nach `Δ = Σbid − k`: Overbid (+1, +2, +3+), Underbid, Exakt.
* **Spielphasen (`analytics/wizardPhases.ts`):** Drittel der GEPLANTEN Runden, `Phase(r) = ⌊3 · (r + ½) / R⌋` (r 0-basiert) →
  20 Runden: 1–7 · 8–13 · 14–20; 15: 1–5 · 6–10 · 11–15; 12: 1–4 · 5–8 · 9–12; 10: 1–3 · 4–7 · 8–10. Unter 3 geplanten Runden
  gibt es keine Phasen. Vorzeitig beendete Partien behalten ihre Einteilung.
  - Je Spieler und Phase: Ø Punkte je Runde; **Vorsprung** je Runde `= x_i − Ø_{j≠i} x_j` (Σ am Tisch = 0); Trefferquote mit
    Wilson-Intervall; Ø Abweichung; Phasensiege; Ø Platz im Gesamtstand nach der Phase; Ø Veränderung der Siegchance je Partie
    (Σ der drei Phasen = Veränderung über die ganze Partie).
  - **Phasen-Score** `= 100 · Ø_{j≠i} Φ((P_i − P_j) / σ_Phase)` über die Punkte der Phase, `σ_Phase = √(Σ_{r ∈ Phase} d_{k_r}²)`
    (Glücks-Streuung wie beim Elo). 50 = Tisch-Niveau, Ø am Tisch = 50. Nur vollständig gespielte Phasen.
  - **Stärkste Phase:** Abstand `= Score_beste − Ø der beiden anderen` über Partien mit drei vollständigen Phasen. Zufallsspanne
    mit `z = Φ⁻¹(1 − 0,05/3) = 2,128` (die beste von dreien wird ausgewählt) und t-Korrektur; Streuung je Partie aus den Daten,
    gedämpft zur reinen Glücks-Streuung (Gewicht 5 Partien). Etikett (Frühstarter / Midgame-Typ / Finisher) gilt als belegt, wenn
    Abstand > Spanne; darunter als Tendenz, unter 6 Punkten „Konstant“, unter 2 Partien „Noch offen“.
  - **Tisch je Phase:** Ø Punkte, Trefferquote, wie oft der Phasensieger die Partie gewinnt (gegen Ø 1/n) und der Anteil an der
    gesamten Bewegung der Siegchancen.
* Clutch = die letzten 3 gespielten Runden, unabhängig von den Phasen.
* Lead-Conversion = Siegquote, wenn nach `⌊R/2⌋` Runden (geteilt) in Führung.
* Desperation-Index = Aggressivität (letzte 3 Runden, Rückstand > 0) − eigene Gesamt-Aggressivität; EV = Ø Pkt.
* **Tilt** = HitRate(Runde t | Pkt(t−1) ≤ −20) gegen die übrigen eigenen Runden ab t ≥ 2.
* **Vergleich unter gleichen Bedingungen (Geber-Fluch, Tilt; `standardizedDiff`):** Schichten = Kartenzahl-Bänder 1–3, 4–6, 7–10,
  11–15, 16+. Nur Testrunden, zu deren Band es eine Vergleichsrunde gibt. `ref = Σ_B (n_B / n) · HR_Vergleich,B`,
  `Δ = HR_Test − ref`, Zufallsspanne `±1,96 · √(p̃(1 − p̃)/n + Σ_B (n_B/n)² · p̃_B(1 − p̃_B)/m_B)` mit `p̃ = (x + 1)/(n + 2)`.
  Unter 5 vergleichbaren Runden steht nur die Zahl der Runden da.
* **Wolke & Bombe (`analytics/wizardSpecial.ts`):** Bombe = Runde mit genau einem fehlenden Stich, auffällig = mehr als einer.
  Trefferquote mit gegen ohne Bombe: nur innerhalb derselben Spielphase verglichen und nach Mantel-Haenszel gewichtet
  (`w = n₁n₂/(n₁ + n₂)`), Zufallsspanne mit demselben `p̃`. Wolke: gerettet = Treffer erst
  durch die Wolke, verpasst = ohne Wolke wäre es ein Treffer gewesen; Punkte `= Punkte(bid) − Punkte(bid − cloud)`.
* **Siegwahrscheinlichkeit 2.0 (Wizard):** exakte, diskrete Rundenverteilung auf dem 10-Punkte-Gitter.
  Treffer `20 + 10b` mit `P = h_k · q_k(b)`, Fehlschlag `−10m` mit `P = (1 − h_k) · r_k(m)`, `1 ≤ m ≤ k`.
  `h_k`: Trefferquote, zweistufig gedämpft (Prior `0,3 + 0,5·e^{−(k−1)/5,5} + 0,025·(n − 4)` → alle Spielerzahlen
  bei k mit 20 Pseudo-Beob. → Zelle (k, n) mit 40); `q_k`: Dirichlet (12) zu Binomial(k, 1/n) mit Abschlag
  `½·max(0, |z| − 1,5)²`, `z = (b − k/n) / max(0,3; √(k/n·(1 − 1/n)))`; `r_k`: Dirichlet (12) zu geometrisch mit
  Mittel `1 + ½·max(0, sd − 0,7)`. **Tagesform** `f ~ N(0, τ²)` je Spieler und Partie als Logit-Verschiebung von
  `h_k` (7-Punkt-Gauß-Hermite-Mischung); `τ̂² = Σ(U_p² − V_p) / Σ G_p²` über alle Schnittpunkte p jeder
  Spieler-Partie (Restsumme der Residuen U, Modellvarianz V, Form-Empfindlichkeit G = Σ dμ/df), gedämpft zu
  `τ₀ = 0,3` mit 40 Spieler-Partien. Endstand `F_i = S_i + Σ_{r>p} x_r` per exakter Faltung (Ränder < 1e−15
  abgeschnitten). `P_i = Σ_x P(F_i = x) ∫₀¹ Π_{j≠i} (P(F_j < x) + u·P(F_j = x)) du` (4-Punkt-Gauß-Legendre, exakt
  bis 8 Spieler; Gleichstand fair geteilt). Live: bekannte Ansagen der laufenden Runde → Treffer nur `20 + 10b`,
  Trefferquote mit Ansage-Abschlag, Fehlschlag `≥ round(|b − k/n| − 1,5·sd)` und `≤ max(b, k − b)`.
  `p ≥ R` → deterministisch. `WPA_i(r) = WP_i(r) − WP_i(r−1)`.
* **Glücks-Streuung σ_Paar für die Elo (Paar-Differenzen):** Wizard `d_k² = Ø (x_i − x_j)²` über alle Spielerpaare
  aller Runden mit k Karten, Bayes-geschrumpft (30 Paare) zum Startwert `(18 + 2,7k)²`; `σ_Paar = √(Σ_r d_{k_r}²)`
  über die gespielten Runden. Canasta `d_h² = Ø (h_t − h_u)²` je Hand über alle Parteipaare, geschrumpft (30) zum
  Startwert `1179²`; `σ_Paar = d_h · √Hände`. Beide Startwerte entsprechen den Startmodellen der Siegchance: zu dritt
  über 20 Runden ≈ 219 Punkte (Siegchance: 224), zu viert 160 (150), zu fünft 127 (113); Canasta aus `Aus` und `Andere`
  (Abschnitt G) mit `√((μ_A − μ_B)² + σ_A² + σ_B²)`. Einordnung im Beleg: `|Δp| / σ_Paar` unter 0,4 „knapp“, unter 1 „deutlich“,
  sonst „klar“.
* **Elo 4.0 (Wizard, Canasta, Combo – Parteien t, u; Wizard: jeder für sich):** Ergebnis-Wert je Gegner
  `S_tu = P · H_tu + (1 − P) · M_tu` mit dem Platz-Anteil `P = 0,7`, Platz `H ∈ {1, ½, 0}` und Abstand
  `M_tu = Φ((P_t − P_u) / σ_Paar)` (Gleichstand ½; ohne σ_Paar `M = H`). Der knappste Sieg ist 0,85 wert, der klarste 1.
  Partei-Rating `R_t = Ø R_p`, Elo-Chance `p_tu = 1 / (1 + 10^((R_u − R_t) / 1200))`, Erwartung `E_tu = ½ + γ · (p_tu − ½)`,
  `γ = 0,65`, also `E ∈ [0,175; 0,825]`. Gewicht je Gegner `w = 1 / √(2(T − 1))` (T = 3 → ½; Duell `K/√2`; die ganze
  Partie zählt `√((T − 1)/2)`). `D_t = K · w · Σ_{u≠t}(S_tu − E_tu)`. Je Mitglied `ΔR_p = D_t · m_p`,
  `m_p = s̄ · σ_p² / Σ_{q∈t} σ_q²` (σ vor der Partie inkl. Pause; gleiche σ → `s̄ / |t|`).
  Nullsumme der Grundänderung: `Σ_t D_t = 0` und `Σ_{p∈t} m_p = s̄` → `Σ_p ΔR_p = 0`. Start 1500, K 64 (Einstellung, 16–128).
  **Zusage:** Aus `γ < P` folgt `S − E > 0` für jeden geschlagenen und `< 0` für jeden besser platzierten Gegner, bei jedem
  Elo-Abstand. Wer allein Erster ist, gewinnt also immer Elo, wer allein Letzter ist, verliert immer.
  Klassisches Elo (`S ∈ {1, ½, 0}`, `E` mit 400, `K/(N−1)`, K fest 32) läuft parallel nur zum Vergleich der Prognosegüte.
  Aus früheren Simulationen verworfen: Partielängen-Faktor, Skalierung κ ≠ 1, Dämpfung von E durch g(σ).
* **Einspielphase (Einstellung `eloBoost`, Standard an):** Lernfaktor je Partei
  `λ_t = 1 + β · clamp((σ_t² − σ_min²) / (σ₀² − σ_min²), 0, 1)`, `β = 2`, `σ_t = √(Ø σ_p²)` vor der Partie inkl. Pause.
  Änderung je Mitglied `ΔR_p = λ_t · D_t · m_p`. Grundänderung `D_t · m_p` bleibt exakt nullsummig; mit λ ≠ 1 ist die
  Gesamtsumme ≠ 0 (ein Neuling verschiebt die Summe, Eingespielte verlieren nicht mehr als ohne λ). Alle λ = 1 ⇒
  exakte Nullsumme. Aus: `λ ≡ 1`.
* **Gespeicherte Einstellungen (`domain/settings.ts`):** Fehlt `eloV` oder ist es kleiner als 4, wird das gespeicherte `eloK`
  einmal verdoppelt (Standard früher 32, jetzt 64; Grenzen 16–128) und `eloV = 4` gesetzt. Gilt für IndexedDB, Claude-Speicher
  und Backups. Die Partien selbst bleiben unverändert, jede Elo wird bei jedem Laden aus ihnen gerechnet.
* **Elo-Beleg (je Person und Partie, exakt):** `m̄ = s̄ / |t|`, `c = K · w · m̄`, `E⁰_pu = E(R_p, R_u)` (eigenes Rating
  ohne Partner). Platz `= c · P · Σ(H − ½)`, Abstand `= c · (1 − P) · Σ(M − ½)`, Gegnerstärke `= c Σ(½ − E⁰)`,
  Partner `= c Σ(E⁰ − E)`, Anteil `= K w (m_p − m̄) Σ(S − E)`, Einspielphase `= (λ_t − 1) · K w m_p Σ(S − E)`;
  Summe `= ΔR_p`. Elo-Quellen = Summe der Belege `= R_p − Start`. Elo-Einsatz und Live-Hochrechnung rechnen mit
  demselben λ.
* **Elo-Einsatz vor der Partie:** typisches σ_Paar (Wizard: R Runden, Standard `60 / N`; Canasta:
  `Ø Hände bis 5000 · Ziel / 5000`, mit 3 Partien zu 5 Händen geschrumpft), knapp `M = 0,6` (`Δp = 0,253 σ_Paar`, `S = 0,88`), klar `M = 0,9`
  (`Δp = 1,282 σ_Paar`, `S = 0,97`); mehr als zwei Parteien: Fokus-Partei mit ±Δp vor allen anderen, die untereinander
  gleichauf sind. Einen Break-even-Abstand gibt es nicht mehr: Die Elo-Kurve (ΔR in Abhängigkeit von Δp) springt bei
  Gleichstand und hat links davon nie ein Plus, rechts nie ein Minus.
* **Live-Hochrechnung:** ΔR, wenn die Partie jetzt endete: σ_Paar nur der gespielten Runden/Hände, Ratings vor
  der Partie – identisch zur Wertung einer vorzeitig beendeten Partie.
* **Unsicherheit σ (Anzeige, Prognose, Team-Anteil und Einspielphase):** `q = ln 10 / 700`,
  `g(σ) = 1 / √(1 + 3q²σ²/π²)`, Information `I = q² · Σ_u w · g(σ_u)² · G(1 − G)` mit `w = 1/√(T−1)` und
  `G = 1 / (1 + 10^(−g(σ_u) · (R_t − R_u) / 700))`, `σ' = max(σ_min, 1 / √(1/σ² + I))`, `σ₀ = 350`,
  `σ_min = √(K / q)` (≈ 139,5 bei K 64). Pause: `σ² += c² · Tage`, `c² = (σ₀² − σ_min²) / 730`, höchstens σ₀.
  Vorläufig bei `σ > 245`. Gegenüber der früheren Skala (σ₀ 200, 400 Punkte) ist alles um 1,75 gestreckt, so wie sich die
  Elo-Werte jetzt weiter verteilen.
* **Prognosen:** `P(i vor j) = 1 / (1 + 10^(−g(σ_ij) · (R_i − R_j) / 1200))`, `g` hier mit `q = ln 10 / 1200`,
  `σ_ij = √(σ_i² + σ_j²)`; `P(i wirklich stärker) = Φ((R_i − R_j) / σ_ij)`; Siegchance vor der Partie:
  Luce `π_i ∝ 10^(a · R_i / 1200)`, `a = g(√2 · σ̄)`, `σ̄ = √(Ø σ²)`.
* **Combo-Elo:** eine Wertung über alle Partien beider Spiele, zeitlich sortiert, mit denselben Regeln
  (Wizard: Einzelspieler; Canasta: Parteien). σ_Paar macht die Vorsprünge beider Spiele vergleichbar, das
  Gewicht `1/√(2(T − 1))` die Partien mit unterschiedlich vielen Parteien.
* **Prognosegüte:** `Brier = Ø(P_ij − S_ij)²` über alle Gegner-Paare (Ratings VOR der Partie);
  `Skill = 1 − Brier / Brier_Münze` mit `Brier_Münze = Ø(½ − S_ij)²` auf denselben Paaren.
  Zufallsspanne (95 %): `±1,96 · SE / Brier_Münze`, `SE = √(G/(G−1) · Σ_g (D_g − P_g d̄)²) / P` mit
  `D_g` = Summe der Fehler-Differenzen (Münzwurf − Elo) der `P_g` Paare von Partie g (nach Partien geclustert);
  analog für „vs. klassisches Elo“. Unter 2 Partien: SE = 0 (nicht angezeigt).
* **Zufallsspanne einer Quoten-Differenz (`rateDiffBand`, Momentum):** `p̃ = (x + 1)/(n + 2)`,
  `±1,96 · √(p̃₁(1 − p̃₁)/n₁ + p̃₂(1 − p̃₂)/n₂)`; |Δ| innerhalb ⇒ „Zufall“. Geteilt wird durch das echte n: Mit `n + 2`
  (Agresti-Caffo, bis v1.5) lag die Quote grundloser Ausschläge bei kleinen Stichproben bei 10–18 % statt 5 %, jetzt bei 5–7 %.
* **Elo-Verlauf (`eloTimeline`):** Jede Linie beginnt beim Startwert (1500), auch wenn jemand erst später dazukommt: Der erste Punkt
  steht an der Stelle vor der eigenen ersten Partie. Danach folgt ein Punkt je Partie mit der Elo danach. Gilt für alle Diagramme
  (Elo-Rennen, Verläufe in Analytics, Karriere im Profil, Sparklines).
* **Form:** Alle starten bei `F₀ = 50`. Leistung einer Partie `L = clamp(50 + 100 · (M̄ − Ē), 0, 100)` mit der mittleren
  Punkt-Leistung `M̄ = Ø Φ(Δp/σ_Paar)` und der Erwartung `Ē = Ø 1 / (1 + 10^((R_u − R_t) / (1200 · √2)))` aus der Combo-Elo;
  50 heißt: genau wie erwartet. Der Platz-Anteil der Elo geht hier nicht ein, damit ein knapper Ausgang knapp bleibt. `F ← F + 0,25 · (L − F)`. „Topform“ und „Formtief“ ab 3 Partien und
  mindestens 15 Punkten Abstand zur Mitte. In der Simulation mit gleich starken Spielern löst das bei 5–18 % grundlos aus.
* **Ligen (`league.ts`):** Name für den Elo-Bereich, gerechnet am gerundeten Abstand zum Startwert: Bronze unter −200, Silber ab −200,
  Gold ab −50, Platin ab +100, Diamant ab +250, Legende ab +400. Jede Liga ist 150 Punkte breit, alle starten in Gold.
* **Siegerehrung (`ceremony.ts`) und Abend-Rückblick (`recap.ts`)** werten nichts neu, sie stellen nur zusammen: Reihenfolge,
  Combo-Elo vorher und nachher, Liga-Wechsel (nicht bei der ersten Partie), Rekorde (ab 4 Partien des Spiels) und Erfolge dieser
  Partie. Der Rückblick braucht einen Abend mit mindestens zwei Partien und zeigt höchstens vier Momente; ein Umschwung zählt
  ab 25 Prozentpunkten Siegchance.
* **Abend-Verlauf:** Steigung des Platz-Scores je weiterer Partie am Abend, Zufallsspanne `±1,96 · s / √Σ(x − x̄)²` mit der über
  alle Spieler gemessenen Streuung s (Vorwissen 37 Punkte, Gewicht 5). „Spätzünder“ / „Frühstarter“ erst ab zwei Abenden mit
  mindestens zwei Partien und außerhalb der Spanne.

## G. Canasta-Analytics

* Pace = Ø Hände bis Zielerreichung (nur regulär beendete Partien mit Ziel).
* Anatomie/Purity/Closing nur aus `isDetailed = true`: `Purity = pure / (pure + mixed)`.
* Caught-Heavy = Ø Handabzug in Händen, in denen eine gegnerische Partei ausmacht.
* Schwellen-Zonen nach Stand **vor** der Hand (15/50/90/120). Hände ab 3000 bis Sieg.
* Duo-Synergie-Lift `= WR(A,B) − (WR(A) + WR(B)) / 2` (WR = Team-Modus-Winrate); als Duo-Rekord erst ab 5 gemeinsamen Partien.
* Teammate-Lift ab 10 Händen. Teammate-Lift(X) = gewichteter Ø über Partner Y von `Pkt/Hand(Y mit X) − Pkt/Hand(Y ohne X)`.
* **Siegwahrscheinlichkeit 2.0 (Canasta):** gemeinsame Handverteilung `P(x, y)` auf dem 100er-Raster
  (−1500 … 6000): Prior ½·(Aus ⊗ Andere + Andere ⊗ Aus) mit Aus `100 + Gamma(2,6; 470)`, Andere
  `−450 + Gamma(3,4; 320)` (σΔ ≈ 1180, `P(|Δ| > 2000)` ≈ 8 %), gemischt mit euren Händen (Kern 150, Parteien
  gespiegelt) im Gewicht `N / (N + 15)`. Spielende: nach der Hand, in der eine Partei das Ziel T erreicht; höchster
  Stand gewinnt, Gleichstand geteilt. 2 Parteien mit Ziel: exakte Rekursion
  `W(a, b) = Σ P(x, y) · [max(a+x, b+y) ≥ T ? Ergebnis : W(a+x, b+y)]` auf dem 200er-Raster (Gauß-Seidel bis
  Δ < 1e−10, Stände < −2000 geklemmt), erste Hand exakt auf dem 100er-Raster, danach bilinear. Open End mit 2 Parteien:
  exakte Faltung der Hand-Differenzen über die Ø Resthände (Ø Handzahl beendeter Open-End-Partien, Prior 6 mit
  Gewicht 3). 3+ Parteien: Simulation mit Seed = Hash(Stand), 2000 Läufe für den aktuellen Stand, 1000 für ältere
  Verlaufspunkte.
* **Canasta-Elo:** Partei-Rating = Ø der Mitglieder, Partei-σ = √(Ø σ²) (für Prognosen und σ-Information);
  `σ_Paar = d_h · √Hände`; Partei-Delta `D_t` wie oben, je Mitglied `D_t · s̄ · σ_p² / Σσ²` → exakt nullsummen-invariant
  auch bei ungleicher Teamgröße und ungleicher Unsicherheit.

## H. Design-System 4.0

* **Tischdesigns:** `html[data-design]` setzt nur Farbton, Sättigung und Licht (`--th`, `--tc`, `--tl`, `--amb-a`, `--amb-b`):
  Mitternacht (Standard), Samt, Filz, Nebula, Polar, Onyx. Alle Flächen und Texte sind daraus in OKLCH gerechnet
  (Hintergrund L 0,148 · Fläche 0,176 · Karte 0,212 · erhöht 0,262 · Text 0,965 / 0,80 / 0,70). Die Helligkeitsstufen bleiben
  überall gleich, damit auch die Kontraste gleich bleiben.
* **Semantik:** Grün `#2fd08c` Treffer/Positiv · Rosé `#ff6b81` Miss/Abzug · Bernstein `#ffb545` Overbid/Warnung · Violett `#7c6cff`
  Wizard · Cyan `#22c8e6` Canasta · Gold `#f7cf62` Sieg. Farben von Personen folgen der Person, nie dem Rang.
* **Schrift:** „Stichwerk Sans“ (variabel, 400–900, Breite 75–125 %), eingebettet, dazu die System-Schriften als Ersatz.
  Zahlen tabellarisch, große Zahlen und Titel breit gesetzt. Lizenz: `src/assets/fonts/OFL.txt`.
* **Bewegung (`motion.tsx`, `nav.ts`):** Federn als `linear()`-Kurven (soft, snap, bounce) mit Bézier-Ersatz. Ziffern rollen (`Num`), Zeilen
  tauschen sichtbar den Platz (`useFlip`), Linien zeichnen sich beim ersten Erscheinen.
  Seitenwechsel: Fotografiert wird nur der **alte** Stand, er gleitet als Bild hinaus; der neue ist sofort echt und bedienbar.
  Tippt jemand, während das Bild entsteht, wird das Tippen auf Navigation, Umschalter und
  (beim Öffnen einer Seite) „Zurück“ nachgeholt. Karten fliegen zwischen
  Album und Profil, Titelbilder zwischen Start und „Neue Partie“. Ein neues Tischdesign breitet sich als Kreis vom Antippunkt aus.
* **Material (`backdrop.ts`, `ambient.tsx`):** Der Hintergrund ist ein Shader (WebGL, eine Fläche, ein Programm je Tischdesign): Seide,
  Samt, Filz, Nebel, Polarlicht, Marmor. Er folgt dem Licht der Seite und dem Finger und trägt Farbwellen (`pulse`), z. B. wenn ein Jeton
  landet, eine Hand gespeichert wird oder ein Profil aufgeht (`useArrival`). In Ruhe zeichnet er rund 30 Bilder pro Sekunde, nach 45 s ohne
  Berührung bleibt er stehen, hinter Siegerehrung und Rückblick pausiert er (`useCoverStage`). Höchstens 420.000 Bildpunkte; kommt ein Gerät
  nicht mit, geht es in drei Stufen bis 60.000 herunter und hält dann an. Ohne WebGL übernehmen zwei weiche Farblichter in CSS.
  Große helle Flächen deckelt der Shader (Leuchtdichte ab 0,034 weich begrenzt), damit Text darauf lesbar bleibt; Sterne sind ausgenommen.
* **Tiefe:** Wizard-Tisch und Canasta-Bahn liegen perspektivisch im Raum (`project` rechnet Punkte der Bahn auf den Schirm, Schrift und Köpfe
  stehen aufrecht). Titelbilder (`Cover`) bestehen aus Ebenen, die sich mit Maus und Scrollen verschieden weit bewegen; `bare` lässt den
  Kartenfächer weg und dient als Hintergrund für Kopfbereiche, `--fx` legt die Mitte.
* **Folie und Prägung:** Spielerkarten tragen eine Hologramm-Folie auf den Linien ihres Musters (`Foil`), einen Rand in der Farbe der Liga
  und Kürzel mit Prägung. Namen in Siegerehrung und Rückblick sind Metallbuchstaben (`Letters`); die Überschrift trägt den ganzen Namen
  als `aria-label`.
* **Erzeugte Bilder** (Muster, Filz) stehen über `printClass` einmal als Regel im Stilblatt, nie als `data:`-Text an Elementen: Safari liest ihn
  sonst für jedes Element neu. Karten drehen sich mit `FlipCard`; dort schaltet neben `backface-visibility` auch `visibility` um
  (`--snap-half`, `flip-front`, `flip-rear`), weil Safari bewegte Ebenen im Inneren sonst von hinten zeigt.
* **Flug und Funken (`fly.ts`, `fireworks.tsx`):** Jetons, Logo und Krone fliegen auf einer Wurfbahn (`arc`), das Original erscheint erst bei
  der Landung. Das Feuerwerk ist eine Leinwand mit additivem Licht; Ablauf und Formen sind reine Funktionen (`program`, `shell`).
  Funken stecken je Schwarm in einem eigenen Kasten ab `viewTop`, also unter den festen Zeilen der Seite.
* **Feste Zeilen (`Page shelf`, `shelf.ts`):** `fold` (Spielwahl) schiebt sich beim Scrollen unter den Kopf, `bar` (Kategorien) bleibt stehen. Beide liegen
  außerhalb des scrollenden Inhalts, der an ihrer Unterkante ausgeblendet wird (`--shelf`, `--fold`, `--edge`). Regel: **im scrollenden Inhalt kein
  `.glass`**, schwebende Teile dort sind deckend (`.float`); Zeilen ohne Inhalt dahinter nutzen `.rail`. Schrift endet vor Pfeilen, nie darunter.
* **3D-Körper (`solid.ts`, `Solid`, `sprites.ts`):** Pokal, Medaille, Liga-Kristall und Krone aus einem Studio (WebGL 2, eine unsichtbare Leinwand für alle).
  Zuerst steht immer das vorgerenderte Bild, mit echter Grafikkarte übernimmt der Körper. Er ruht nach 15 s, außerhalb des Bildschirms und im
  Hintergrund. Gravur höchstens zweizeilig (`cupLines`).
* **Einmarsch (`Kickoff.tsx`):** `store.kickoff` trägt Partie und Ausgang; Bahnen sind gekippte Kästen (kein `clip-path`). Entfällt bei Nachträgen und
  reduzierter Bewegung. Der Tisch wartet darunter mit `hold` und teilt erst aus, wenn die Bahnen aufgehen.
* **Ranglisten:** `DataTable rank` färbt Zeilen in der Farbe der Person und vergibt Medaillen nach der sortierten Spalte; Gleichstand teilt sich den Platz.
  `Column.best`: `low` = klein ist gut, `none` = keine Wertung, nur Nummern.
* **Ruhe:** Bei `prefers-reduced-motion` steht alles sofort im Endzustand, der Rückblick blättert nicht von selbst, Konfetti und Übergänge
  entfallen, der Hintergrund steht still, Vorhang, Feuerwerk, Flüge, Lichtwellen und Einmarsch gibt es nicht. Browser ohne View Transitions zeigen
  die neue Seite einfach mit kurzem Hereingleiten.
* **Leistung:** Animiert werden `transform`, `opacity` und bei kleinen Teilen Hintergrundlage oder Breite. Kartenmuster und Siegchancen
  rechnet `warm.ts` in Leerlaufpausen vor.
* **Touch:** Tap-Ziele ≥ 44 px (teils über unsichtbare Trefferfläche), `touch-action: manipulation`, Safe-Area-Insets.
* **Layout:** ab 1024 px Navigation links und zweispaltig (Eingabe | Live-Telemetrie, Verlauf in zwei gleich langen Spalten), Analytics als
  Bento-Grid; darunter Ein-Hand-Modus mit schwebender Navigation unten.
