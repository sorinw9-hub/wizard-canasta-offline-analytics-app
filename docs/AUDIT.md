# Stichwerk – Selbst-Audit

Stand: 02.01.2027 (v4.2) · Build `dist/index.html` (eine Datei mit JS, CSS, Bildern und Schrift, 1,9 MB)

## Neu in v4.2: Records und Wizard-Karten nach dem Vorbild der echten
**Wunsch:** Bei jeder Person steht ganz oben ein Canasta-Record mit Siegen und Niederlagen, dazu für Wizard etwas Ähnliches, das Spielerzahl und Platz abbildet. Die Wizard-Karten sollen den echten sehr nahe kommen: W statt Z beim Zauberer, ein Narrenzeichen statt N. Rechnungen (Elo, Form, Siegchancen) sind unverändert.

**Record (`analytics/records.ts`, `components/Record.tsx`):**
- **Canasta:** Siege–Niederlagen der eigenen Partei. Nur der alleinige erste Platz ist ein Sieg, ein geteilter erster Platz ein Remis. Remis stehen nur dann als dritte Zahl dahinter, wenn es welche gab.
- **Wizard:** Jede Partie ist ein Duell gegen jeden Mitspieler. Platz 1 zu fünft ist 4–0, Platz 3 zu fünft 2–2, Platz 2 zu dritt 1–1. 50 % sind damit an jedem Tisch genau die Mitte. Darunter zeigt eine Tabelle, wie oft welcher Platz zu dritt, zu viert, zu fünft und zu sechst herauskam.
- **Wo er steht:** im Profil direkt unter dem Namen und an den Abschnitten Wizard und Canasta, in der Spielerliste, als erste Spalte beider Ranglisten, im Duell-Vergleich und beim Einmarsch (bei Teams der gemeinsame Record). In Analytics → Wizard gibt es dazu die Karte „Plätze nach Spielerzahl“.
- **Eine Schreibweise:** Gegner-Bilanz und Head-to-Head-Matrix nannten die Remis bisher in der Mitte. Jetzt gilt überall Siege–Niederlagen(–Remis).

**Wizard-Karten (`tools/wizard-karten`, `components/wizsigns.ts`):** Kartenmaß, schwarze Bänder mit rauer Kante, Name in Unziale, Zeichen in allen vier Ecken und ein Farbzeichen unter jeder Zahl folgen den echten Karten. Alle Figuren, Ziffern und Zeichen sind eigene Entwürfe, es ist kein Bild und kein Logo des Verlags übernommen.
- **Bilder:** Jede Figur ist eine räumliche Szene aus Abstandsfeldern, im Shader beleuchtet und danach mit einem Pinselfilter übermalt (anisotroper Kuwahara-Filter und Pinselspur). `bauen.cjs` malt sie neu, das Ergebnis ist auf das Byte gleich (6 WebP, zusammen 122 kB).
- **Zeichen:** W, Narrenkappe, Ziffern und die vier Farbzeichen entstehen aus Strichen einer Breitfeder (`zeichen.py`) und liegen als Pfade im Code. Die App schreibt damit auch die Trumpfkarte am Tisch und die Trumpfwahl.

**Beim Prüfen gefunden und behoben:**
1. **„Zurück“ direkt nach dem Öffnen ging verloren.** Die neue Seite gleitet 56 px herein, ein Tipp auf den Endplatz des Knopfs traf so lange ins Leere. Seine Trefferfläche reicht jetzt währenddessen bis dorthin, und ein Tipp während der Aufnahme des alten Bilds wird nachgeholt. Tipps bis 60 ms nach dem Wechsel gingen vorher in 55 von 56 Versuchen verloren. Jetzt war bei 1 von 192 die Seite nach einer Sekunde noch nicht gewechselt, sonst immer.
2. **Gegner-Bilanz auf dem Handy.** Serien brachen auf vier Zeilen um; der Balken liegt jetzt unter dem Text.
3. **Fächer auf der Startseite.** Die oberste Karte ragte bei einer laufenden Partie aus dem Bild. Lage und Größe sind je Breite neu gesetzt, der Rundenbalken endet vor den Karten.
4. **Blasse Zeile im Profil.** „16 Partien · 9 Abende“ lag auf hellen Farben bei 3,1 : 1 Kontrast und ist jetzt weiß mit weichem Schatten.
5. **Nur in WebKit: „2–2“ brach am Strich um.** Records und Bereiche wie „4–2“ bleiben in Texten und ⓘ-Erklärungen jetzt auf einer Zeile (`keepPairs`).
6. **Lange Records liefen aus der Kachel.** „6–18–1“ war auf dem iPad hochkant und bei 320 px Breite zu breit. Die Zahl richtet sich jetzt nach der Kachelbreite, und beide Kacheln liegen auf einer Linie (54 Ansichten: 9 Profile, 6 Breiten ab 320 px).

**Grenzen:** Der Wizard-Record zählt jeden Mitspieler gleich, unabhängig von dessen Elo; dafür gibt es die Elo selbst. Geprüft in Chromium und WebKitGTK, nicht auf echten Geräten.

## Neu in v4.1: Elo 4.0, echte Wizard-Karten, Stirnrunde
**Wunsch:** Die Elo soll sich stärker bewegen, denn nach vielen Partien lagen alle noch eng beieinander. Die Elo-Unterschiede sollen weniger ausmachen, und der Platz soll mehr zählen als der Abstand. Auslöser war eine Partie, in der kurz vor Schluss der Erste Elo verloren und der Letzte gewonnen hätte. Dazu Wizard-Karten statt normaler Spielkarten auf der Startseite und die Stirnrunde als Standard.

**Rechnung (`engine/elo.ts`, rückwirkend für alle gespeicherten Partien):**
- **Platz vor Abstand:** Der Ergebnis-Wert je Gegner besteht zu 70 % aus dem Platz und zu 30 % aus dem Abstand. Der knappste Sieg ist 85 % wert, der klarste 100 %.
- **Gegnerstärke abgeschwächt:** Skala 1200 statt 400·√2, und die Chance geht nur zu 65 % in die Erwartung ein. Sie liegt damit immer zwischen 17,5 und 82,5 %, also unter dem Wert des knappsten Siegs.
- **Folge ohne Ausnahme:** Jeder geschlagene Gegner bringt Elo, jeder besser platzierte kostet. Wer allein Erster ist, gewinnt immer, wer allein Letzter ist, verliert immer, auch bei großem Elo-Abstand.
- **Mehr Ausschlag:** Lernrate K 64 statt 32 (Einstellung 16–128). Gespeicherte ältere Werte werden einmal verdoppelt (`domain/settings.ts`), auch aus alten Backups.
- **Mitgewachsen:** Unsicherheit σ (Start 350, Untergrenze 139,5, vorläufig über 245) und die Ligen (Silber ab −200, Gold ab −50, Platin ab +100, Diamant ab +250, Legende ab +400). Form und Siegchancen in der laufenden Partie rechnen wie bisher.

**Simulation (300 Gruppen × 60 Partien mit bekannter wahrer Stärke; gegen v4.0):**
| Wertung | Ø Änderung je Partie | Spannweite nach 30 Partien | Log-Loss der Prognosen | Rangkorrelation nach 30 Partien |
|---|---|---|---|---|
| Wizard | 34,2 (vorher 10,0) | 668 (174) | 0,6592 (0,6603) | 0,771 (0,794) |
| Canasta | 41,1 (13,8) | 455 (162) | 0,6892 (0,6883) | 0,480 (0,482) |
| Combo | 29,8 (9,2) | 509 (141) | 0,6683 (0,6686) | 0,644 (0,651) |

- Alleiniger Erster verliert Elo oder alleiniger Letzter gewinnt welche: 0 %, vorher je nach Wertung in 1,0 bis 3,6 % der Partien.
- **Preis:** Die Vorhersagen sind gleich gut, aber die Rangfolge in Wizard und Combo wird etwas langsamer richtig. Der knappe Sieg, der jetzt fast voll zählt, ist oft Glück.
- Der Break-even-Abstand beim „Elo-Einsatz“ entfällt: Jeder Sieg bringt Elo.

**Wizard-Karten (`components/art.tsx`, `tools/wizard-karten`):** Die Kachel „Wizard-Spiel“, die Bühne einer laufenden Partie und „Neues Wizard-Spiel“ zeigen sechs Karten: einen Narren, vier Zahlenkarten in Blau, Rot, Grün und Gelb und den Zauberer. Die Zahlen von 1 bis 13 werden bei jedem Öffnen neu ausgeteilt. Die sechs Figuren sind eigene Zeichnungen (SVG), vorab gerendert zu WebP (107 kB); `bauen.cjs` zeichnet sie neu (in v4.2 durch gemalte Karten ersetzt). Canasta behält die normalen Karten.

**Stirnrunde:** Bei neuen Wizard-Partien ist „Runde 1 verdeckt“ an. In einer laufenden Partie lässt es sich im Menü umschalten, ältere Partien stellt „Daten“ mit einem Tipp um. Das ändert nur die Auswertung von Runde 1 (Spalte „Stirnrunde“), nicht Punkte, Elo oder Siegchancen.

**Beim Prüfen gefunden und behoben:**
1. **Knappe Begründung im Elo-Beleg.** Im Duell stand beim Posten „Platz“ nur „Sieg“, beim Partner teils „46 % statt 46 %“. Beide Texte sagen jetzt, was gemeint ist.
2. **Fächer auf der Startseite.** Die sechste Karte lag im Handy-Format unter dem Titel und dem Rundenbalken. Winkel, Lage und Balkenlänge sind angepasst.
3. **Glücks-Streuung der Elo (v4.1.1).** Das Maß für den Abstand ging mit unpassenden Startwerten los: bei Wizard mit 598 statt rund 220 Punkten für eine Partie zu dritt, bei Canasta mit 636 statt rund 1180 je Hand. Bei wenigen eigenen Partien blieb davon viel übrig. Ein klarer Wizard-Sieg zählte im Abstands-Anteil deshalb kaum mehr als ein knapper, und der Spielertyp der Spielphasen wurde bei wenigen Partien fast nie „klar“. Die Siegchance war schon in v1.3 umgestellt worden, die Elo nicht. Jetzt teilen sich beide dieselben Startwerte (`engine/wpa.ts`). Zwischen gleich starken Personen ist Ø (Abstand / σ)² jetzt 0,97 bis 1,16 (vorher 0,22 bis 0,44; 1 wäre genau richtig). Der Spielertyp schlägt bei reinem Zufall in 4,8 bis 6,1 % der Fälle an (vorgesehen: 5 %).
4. **„Knapp“ und „deutlich“.** „Knapp“ endet im Beleg jetzt bei 0,4 statt 0,25 Streuungen, also dort, wo eine einzelne Runde oder Hand das Ergebnis nicht mehr dreht.

**Grenzen:** Alle Elo-Werte ändern sich einmal deutlich. Geprüft in Chromium und WebKitGTK, nicht auf echten Geräten.

## Neu in v4.0: freie Kategorien-Zeile, echtes 3D, Einmarsch
**Wunsch:** Die Kategorien in der Zeile oben wurden verdeckt, das soll weg; dazu die Grafik weiter ausbauen. Rechnungen (Elo, Form, Siegchancen) sind unverändert.

**Kategorien-Zeile (`components/JumpBar.tsx`, `components/layout.tsx`):** Die Zeile klebte im scrollenden Inhalt und war halb durchsichtig, deshalb schienen Karten durch die Namen. Jetzt liegt sie in einem festen Regal außerhalb des Inhalts, der an der Unterkante des Regals ausläuft. Hinter den Namen kann nichts mehr stehen. Jede Kategorie hat ein Zeichen, ein Spielchip rollt zur aktiven. Die Spielwahl faltet sich beim Scrollen weg, die Kategorien bleiben. Gleiches Regal im Profil und im Verlauf.

**Echtes 3D (`ui/solid.ts`):** Ein eigener kleiner Renderer (WebGL 2) zeichnet Pokale, Medaillen, Liga-Kristalle und die Krone mit Spiegelungen, Gravur und farbigem Seitenlicht. Überall liegen vorgerenderte Bilder (14 WebP, 173 kB); wo ein Körper groß zu sehen ist, übernimmt der echte und lässt sich drehen und anschubsen. Nach 15 s Ruhe, außerhalb des Bildschirms und im Hintergrund rechnet nichts.

**Neue Szenen:**
- **Einmarsch** vor jeder neuen Partie: schräge Bahnen in den Farben der Personen oder Teams, mit Karte, Name aus Metallbuchstaben, Elo und erstem Geber. Dauert 2 bis 3 s, ein Tipp überspringt ihn. Danach teilt am Wizard-Tisch die Person aus, die gibt; beim Canasta springt eine Startampel auf Grün.
- **Siegerehrung** endet mit einem Pokal, in den Name, Spiel und Datum graviert sind.
- **Vitrine** im Profil: ein Pokal für jeden Sieg, Silber und Bronze fürs Podest, antippen und drehen.
- **Duelle** als Plakat mit geteilter Fläche und direktem Vergleich von sieben Kennzahlen.
- **Ranglisten** mit Medaillen und Zeilen in der Farbe der Person, **Rekordtafeln**, **Verlauf** an einem leuchtenden Faden, **Ergebnisbild** mit graviertem Pokal.

**Beim Prüfen gefunden und behoben:**
1. **Funken über der Zeile.** Funken aus dem Elo-Rennen flogen über die Kategorien. Jeder Schwarm steckt jetzt in einem Kasten, der unter dem Regal beginnt.
2. **Pfeile auf den Namen.** Auf iPad und Desktop lag der Pfeil am Ende der Zeile halb über dem Nachbarnamen, in Tabellen über der letzten Spaltenüberschrift. Die Schrift endet jetzt vor dem Pfeil; seine Tap-Fläche ist 46 statt 30 px breit.
3. **Falsche Medaillen.** In Ranglisten bekam bei „Pace“ und „Neg.-Quote“ der größte Wert Gold, obwohl dort klein gut ist, und selbst „Spiele“ oder „σ“ hatten Medaillen. Spalten sagen jetzt, was gut ist (`best`), wertfreie zeigen nur Nummern.
4. **Nur in WebKit: leere Seite** für einen Moment nach einem Tipp auf den schon gewählten Reiter. Er löst jetzt keinen Seitenwechsel mehr aus.
5. **Weg zurück zur Spielwahl.** Weil sie sich beim Scrollen wegfaltet, führt ein Tipp auf den schon offenen Reiter jetzt an den Seitenanfang.
6. **Schmale Handys (360 px):** Die Spielwahl lief über den Rand, die Tafel im Duell verdeckte Namen, Rekordtitel waren gekürzt.

**Grenzen:** Wie bei v3.0 geprüft in Chromium und WebKitGTK mit Software-Grafik, nicht auf echten Geräten. Der drehbare 3D-Körper erscheint nur mit echter Grafikkarte, sonst bleibt das vorgerenderte Bild; für die Prüfung wurde er erzwungen. Bei „Bewegung reduzieren“ entfallen Einmarsch, Ampel und Drehung.

## Neu in v3.0: echte Materialien, Tiefe, lebendige Bühne
**Wunsch:** Grafik und Animationen noch weiter verbessern. Rechnungen (Elo, Form, Siegchancen) sind unverändert.

**Material und Licht (`ui/backdrop.ts`):** Jedes Tischdesign ist ein bewegtes Material aus der Grafikkarte: Seidenbahnen, Samtvorhang, Filz unter einer Lampe, Nebel, Polarlicht, Marmor mit Goldadern. Es folgt dem Finger und trägt Farbwellen, wenn ein Chip landet, eine Hand gespeichert wird oder ein Profil aufgeht. In „Daten“ zeigen die sechs Designs ihr echtes Material als Probe.

**Tiefe:**
- **Wizard-Tisch** mit Filz, Lederrand und Trumpfkarte, Karten in der Hand, fliegenden Chips und wandernder Krone; **Canasta** als Rennbahn mit Zieltor, Flutlicht und Fähnchen, beides perspektivisch.
- **Titelbilder** aus Ebenen, die sich mit Maus und Scrollen verschieden weit bewegen, auf Startseite, Partie, Analytics und Report.
- **Spielerkarten** mit Hologramm-Folie auf den Linien des Musters, Prägung und einem Rand in der Farbe der Liga.
- **Verlauf:** Beendete Partien leuchten in der Farbe des Siegers, bei Teams in beiden.

**Siegerehrung und Rückblick:** Vorhang, Scheinwerfer, Namen aus Metallbuchstaben, Feuerwerk in Kartenzeichen, sichtbarer Liga-Aufstieg; der Abend-Rückblick blättert als Würfel. Eigenes Layout für quer gehaltene Handys.

**Diagramme:** Lichtpunkte laufen die Linien entlang, das Fadenkreuz federt, der Führungswechsel im Elo-Rennen lässt die Krone springen, die Siegchance fließt, das DNA-Radar ist größer und reagiert auf jede Achse.

**Kleine Bewegungen:** Navigation mit dehnbarer Markierung und eigenen Symbol-Animationen, Logo fliegt beim Start in die Leiste, Kopfzeile schrumpft beim Scrollen, Tasten mit Hub, Meldungen als Kapsel, Wellen beim Tippen.

**Ergebnisbild für den Gruppenchat:** „X gewinnt“ in Metallschrift, Hologramm-Karten, Ränder in Gold, Silber und Bronze, Scheinwerfer, Feuerwerk, Konfetti. Bei Teams sind jetzt beide Karten ganz lesbar.

**Beim Prüfen gefunden und behoben:**
1. **Blasse Schrift auf hellem Material.** Gemessen wurde jeder Text gegen seinen wirklichen Hintergrund (Bild ohne Schrift, schlechtestes Zehntel der Bildpunkte). Untertitel lagen teils bei 2,2 : 1. Jetzt deckelt der Shader große helle Flächen, die beiden Grautöne sind heller, farbige Schildchen deckend, violette Tasten etwas dunkler. Ziel 4,5 : 1 (große Schrift 3 : 1) ist bei allen lesbaren Texten der gemessenen Ansichten erreicht. Ausgenommen sind gezeichnete Kartenwerte, geprägte Kürzel und Beschriftungen mit dunklem Umriss in farbigen Flächen.
2. **Hintergrund auf langsamen Geräten.** Die Auflösung sank erst nach vielen Sekunden. Jetzt springt sie nach rund einer Sekunde gleich auf die Stufe, die rechnerisch flüssig läuft; reicht auch die nicht, steht das Bild still.
3. **Siegerehrung im Querformat:** Text und Elo-Kasten liefen unten hinaus.
4. **Dichtes Feuerwerk** wurde zu einem weißen Fleck. Funken haben jetzt je Form ein eigenes Leuchten.
5. **Namen in der Startliste** waren auf dem Handy auf „Nora &…“ gekürzt. Der Knopf zeigt dort nur noch sein Symbol.
6. **Achsenzahlen im Elo-Rennen** blieben am Rand halb durchsichtig stehen.
7. **Metallbuchstaben** las die Sprachausgabe einzeln vor. Überschriften tragen jetzt den ganzen Namen.
8. **Nur in WebKit (Safari-Technik): Siegerkarte verraten.** Vor dem Umdrehen war statt der Rückseite das spiegelverkehrte Gesicht zu sehen. Die Seiten schalten jetzt zusätzlich ihre Sichtbarkeit um, genau wenn die Karte hochkant steht. Ein Test rechnet diese Zeitpunkte aus den Bewegungskurven nach.
9. **Nur in WebKit: eckige Kartenecken.** Die Glanzschicht lief über die Rundung hinaus. Sie hat jetzt eine eigene.
10. **Nur in WebKit: träge Seitenwechsel.** Das Muster jeder Karte und Zeile stand als langer Bildtext am Element und wurde jedes Mal neu gelesen. Es steht jetzt einmal im Stilblatt (`printClass`): Verlauf 336 → 103–201 ms, Startseite 298 → 185 ms, Spieler 149 → 96 ms Rechenzeit in der Testumgebung.

**Grenzen:** Geprüft in Chromium mit nachgestellten Bildschirmen (iPhone, iPad, Desktop) und in WebKitGTK 2.52, der Technik hinter Safari, in iPhone- und iPad-Größe. Beides mit Software-Grafik, nicht auf echten Geräten. Wie flüssig der Hintergrund auf einem bestimmten Gerät läuft, ist deshalb nicht gemessen. Ohne WebGL zeigt die App wie in v2.0 zwei weiche Farblichter.

## Neu in v2.0: neue Optik, Bewegung, Siegerehrung, Abend-Rückblick
**Wunsch:** Die Grafik massiv verbessern (Designs, weiche Animationen), Elo-Kurven wirklich bei 1500 beginnen lassen und den Formverlauf nicht mehr bei 0 oder 100 starten.

**Kurven:**
- **Elo:** Jede Linie beginnt beim Startwert, auch bei Leuten, die später dazukommen (`eloTimeline`). Vorher war der erste Punkt schon die Elo nach der ersten Partie.
- **Form neu gerechnet:** Start bei 50 = spielt so gut, wie die Elo erwarten lässt. Jede Partie zieht den Wert um ein Viertel zur gezeigten Leistung. Vorher war der erste Punkt der Platz-Score der ersten Partie, also 0 oder 100.

**Optik:** Sechs Tischdesigns, Spielerkarten mit eigenem Muster und Liga-Wappen, Album statt Liste, Hall of Fame mit Podest, eigene eingebettete Schrift, neues App-Zeichen, gezeichnete Wizard- und Canasta-Karten. Alle Diagramme neu gezeichnet (Elo-Rennen zum Abspielen, Elo-Rangliste als Berge, Formbarometer, Siegchance als Fläche).

**Im Spiel:** Wizard-Tisch mit Sitzplätzen, Chips für die Ansagen und fliegenden Punkten; Canasta als Rennen bis zum Ziel. Nach der letzten Runde startet die Siegerehrung: Karten werden vom letzten bis zum ersten Platz umgedreht, dann Krone, Konfetti, Elo, Liga und neue Erfolge. Ab zwei Partien am Abend gibt es einen Abend-Rückblick zum Durchtippen, dazu ein Ergebnisbild für den Gruppenchat mit Spielverlauf.

**Beim Prüfen gefunden und behoben:**
1. **Verlorene Eingaben beim Seitenwechsel.** Während eines Übergangs (rund 0,4 s) nahm die neue Seite kein Tippen an. Jetzt wird nur noch die alte Seite als Bild gezeigt, die neue ist sofort bedienbar. Gemessen: höchstens 155 ms statt rund 500 ms, und Tippen auf Navigation und Umschalter wird auch in dieser Zeit nachgeholt.
2. **Leere Seite beim Wechsel zwischen Wizard, Canasta und Cross-Game** (200–300 ms). Der alte Inhalt bleibt jetzt stehen, bis der neue gezeichnet ist.
3. **„−0“** bei kleinen Minusbeträgen heißt jetzt „±0“.
4. **Hinweise verdeckten „Rückgängig“** in der laufenden Partie. Sie erscheinen auf dem Handy jetzt unter dem Kopf.
5. **Zu schmale Schalter** (W, C) und Köpfe im Formbarometer: Tap-Fläche jetzt überall ≥ 44 px.
6. **Abgeschnitten:** Datum in den Partie-Zeilen, lange Namen in Elo-Rennen und Elo-Rangliste. Zeilen zeigen unter einem Spielabend nur noch die Uhrzeit, Namen brechen um.

## Neu in v1.6: Spielphasen, Nachtragen vom Zettel, Live-Abgleich
**Wunsch:** Die App insgesamt verbessern und für Wizard zeigen, wie jeder Spieler im Schnitt im Early-, Mid- und Lategame abschneidet.

**Spielphasen (`analytics/wizardPhases.ts`):**
- Einteilung in Drittel der geplanten Runden: 20 Runden → 1–7 · 8–13 · 14–20; 15 → 1–5 · 6–10 · 11–15; 12 → 1–4 · 5–8 · 9–12; 10 → 1–3 · 4–7 · 8–10. Vorzeitig beendete Partien behalten ihre Einteilung.
- Je Spieler und Phase: Ø Punkte, Vorsprung auf die Gegner derselben Runde, Trefferquote, Siegchancen-Bewegung, Phasensiege, Ø Platz danach und ein Phasen-Score (50 = Tisch-Niveau, dieselbe Glücks-Streuung wie beim Elo).
- „Frühstarter“, „Midgame-Typ“ oder „Finisher“ ohne „eher“ steht erst da, wenn der Abstand der besten Phase über der Zufallsspanne liegt. Simulation mit Spielern ohne echte Lieblingsphase: 4,5–5,7 % Fehlalarme (Ziel 5 %).
- Zu sehen in Analytics (Karte mit Verlauf und Tabelle), Profil, Partie-Ansicht, Live-Tabelle, Report-Card und CSV (`points_early`, `points_mid`, `points_late`, `phase`). Zwei neue Erfolge (Durchmarsch, Endspurt), ein neuer Rekord (Stärkstes Lategame).

**Eintragen:**
- **Vom Zettel nachtragen:** Ansage und Punkte genügen, die Stiche rechnet `engine/sheet.ts` zurück, inklusive Wolke und Bombe. Echter Zettel mit 12 Runden zu fünft: 10 Runden eindeutig, 2 mit Auswahl. Schreibfehler werden mit Ursache gemeldet. Zufallstest: In 3000 Runden war die wahre Verteilung ohne Wolke immer unter den Lösungen.
- **Eingabe:** Tastenfeld und Hauptknopf stehen fest am unteren Rand, nur die Spielerliste scrollt. Handy-Reiter getrennt in Eingabe, Tabelle und Verlauf.
- **Nachträglich:** Datum ändern, vorzeitig beendete Partien weiterspielen, Runden wieder öffnen (das Datum bleibt), Spielabende umbenennen.
- **Wolke** wird in der Runde gespeichert; Karte „Wolke & Bombe“ mit geretteten und verpassten Treffern.

**Mehrere Geräte (`store/cloudDb.ts`):** Änderungen kommen live an. Ein alter offener Tab überschreibt keine weitergespielte Partie mehr. Fällt die Verbindung aus, bleiben Eingaben in der Warteschlange.

**Statistik korrigiert:**
1. **Zufallsspanne zu eng.** Agresti-Caffo mit `n + 2` im Nenner schlug bei kleinen Stichproben in 10–18 % der Fälle grundlos aus. Mit dem echten n sind es 5–7 %. Beispiel 40 % von 5 gegen 30 % von 10: ±52 statt ±45 pp.
2. **Geber-Fluch und Tilt** verglichen auch Runden, zu denen es keine ähnlichen gab. Jetzt nur innerhalb gleicher Kartenbänder und mit Zufallsspanne.
3. **Form „heiß“ / „kalt“** schon nach wenigen Partien. Jetzt ab 6 Partien und ±20 Punkten.
4. **Abend-Verlauf:** Ein einzelner Abend galt als Trend. Jetzt braucht es zwei und eine Steigung außerhalb der Zufallsspanne.
5. **Zettel-Hinweis „Summe zu klein / zu groß“** nannte zu weite Grenzen, weil er mehrere Wolken zuließ. Jetzt mit höchstens einer.

**Darstellung:** Sprungleiste in langen Ansichten; Rundentabelle mit Phasen, Punkten oben und Ansage/Stiche darunter; Kürzel stehen am Ende ihrer Linie; gleiche Kürzel werden in der Anzeige unterschieden; Einzahl und Mehrzahl stimmen; Spielerzeilen sind für Screenreader keine verschachtelten Knöpfe mehr.

## Neu in v1.5: Elo 3.1 – Einspielphase
**Wunsch:** In den ersten Partien soll sich die Elo jeder Person deutlich stärker bewegen, damit man schneller zu einer Baseline kommt.

**Rechnung (`engine/elo.ts`, `learnFactor`):**
- Lernfaktor je Partei: λ = 1 + β · clamp((σ² − σ_min²) / (σ₀² − σ_min²), 0, 1) mit β = 2. Ganz neu (σ = 200) ⇒ ×3, eingespielt (σ = σ_min = 74,6) ⇒ ×1. σ der Partei = √(Ø σ² der Mitglieder), inklusive Pausen-Wachstum.
- Jede Änderung der Partei wird mit ihrem λ multipliziert. Die Grundänderung (ohne λ) bleibt eine exakte Nullsumme; unter Eingespielten (alle λ = 1) ist auch die Gesamtänderung null. Mitspieler eines Neulings verlieren dadurch nicht mehr als sonst.
- Verlauf für eine neue Person (zu dritt): ×3,00 / 2,29 / 1,91 / 1,67 / 1,51 / 1,40 … ×1,14 in Partie 10, ×1 ab etwa Partie 15. Canasta-Team: ×1,71 in Partie 5, ×1,28 in Partie 10. Pausen: 30 Tage ×1,08, 1 Jahr ×2,0.
- Elo-Beleg: neuer Posten „Einspielphase ×λ“ = (λ − 1) · Grundänderung; die Posten summieren weiter exakt zur Änderung.
- Einstellbar: „Elo-Einspielphase“ in Daten & Einstellungen (Standard an). CSV: neue Spalte `elo_learn_factor`.

**Simulation (400 Gruppen × 60 Partien mit bekannter wahrer Stärke; Log-Loss der Paar-Prognosen, ρ nach 5 / 10 / 15 / 30 / 60 Partien):**
| Wertung | klassisch | Elo 3.0 | Elo 3.1 |
|---|---|---|---|
| Wizard Log-Loss | 0,6585 | 0,6560 | 0,6543 |
| Wizard ρ | 0,45 / 0,58 / 0,63 / 0,70 / 0,79 | 0,47 / 0,59 / 0,66 / 0,73 / 0,81 | 0,47 / 0,59 / 0,65 / 0,73 / 0,81 |
| Canasta Log-Loss | 0,6704 | 0,6660 | 0,6653 |
| Canasta ρ | 0,25 / 0,33 / 0,36 / 0,45 / 0,57 | 0,27 / 0,34 / 0,42 / 0,50 / 0,63 | 0,28 / 0,34 / 0,41 / 0,50 / 0,63 |
| Combo Log-Loss | 0,6739 | 0,6674 | 0,6668 |
| Combo ρ | 0,34 / 0,43 / 0,51 / 0,61 / 0,71 | 0,38 / 0,51 / 0,58 / 0,67 / 0,77 | 0,38 / 0,50 / 0,58 / 0,67 / 0,77 |

- Elo 3.1 gegen Elo 3.0 (gepaart, ±1 Standardfehler): Wizard +0,26 % ± 0,03 (erste 10 Partien +0,32 %), Canasta +0,10 % ± 0,05, Combo +0,09 % ± 0,03. Mittlere |ΔElo| in den ersten 5 Partien 15,6 statt 6,8 (2,3-fach).
- Robustheit (5 Szenarien, 300 Gruppen: Canasta-Glücksanteil 7 / 15 / 25 %, 30 / 60 / 120 Partien, Formdrift): Wizard +0,16 bis +0,26 %, Combo +0,06 bis +0,10 %, Canasta −0,06 bis +0,19 %.
- Verworfen: höheres festes K (K 40 / 48: ±0,02 %), feste Partien-Zähler (schlechtere Einstufung von Neulingen, Canasta bis −0,22 %), volle Glicko-Lernrate σ²-proportional (ρ nach 60 Partien −0,02 bis −0,04), λ je Person statt je Partei (Canasta +0,05 statt +0,10 %).

### Weitere Verbesserungen in v1.5
1. **Neue Partie auf dem iPhone:** In der Sitzordnung waren Namen auf einen Buchstaben gekürzt, „Hinzufügen“ ragte über den Rand. Der erste Geber wird jetzt unter der Liste gewählt oder ausgelost („Auslosen“) und bleibt beim Umsortieren dieselbe Person.
2. **Datum:** Neue Spielabende nutzten das UTC-Datum. Jetzt gilt das Ortsdatum, und bis 6 Uhr morgens zählt noch der Vorabend (wie in der Spielabend-Liga). Spielabende erscheinen überall als „17.11.26“ statt „2026-11-17“. Demo-Partien liegen abends ab 19 Uhr statt morgens.
3. **Neue Spieler** bekommen die erste noch freie Farbe der validierten Palette (vorher konnte sie mit einer vorhandenen Person kollidieren).
4. **Elo-Prognosegüte:** Skill und „vs. klassisches Elo“ zeigen eine 95-%-Zufallsspanne (Standardfehler nach Partien geclustert) und eine Einordnung in Worten („Noch Zufall“ / „Echter Vorhersagewert“).
5. **Momentum:** Je Person und gesamt eine 95-%-Zufallsspanne der Quoten-Differenz (Agresti-Caffo); Werte innerhalb der Spanne sind blass und mit „Zufall ±x“ markiert.
6. **Layout:** Kartentitel brechen um statt abgeschnitten zu werden (ⓘ bleibt sichtbar), Aktionen rutschen auf schmalen Bildschirmen unter den Titel; Kachel-Beschriftungen und Rekordbuch-Einträge zweizeilig; Canasta-Hände-Tabelle passt aufs iPhone (Σ unter der Hand-Punktzahl, Modus unter der Hand-Nummer); Linien-Endlabels der Canasta-Partie als Initialen („NO/GR“); „Gefahrenzone“ stapelt auf dem iPhone.
7. **Texte:** „Partie zählt ×…“ im Elo-Beleg heißt jetzt „Partiegewicht ×… (zu dritt = 1)“, damit es nicht mit dem Faktor der Einspielphase verwechselt wird; Letzter Spielabend zeigt „2 Siege · 2,00 LP“ statt „2 S“; Comebacks heißen „1.595 Pkt. aufgeholt“.

## Neu in v1.4: Elo 3.0 – Abstand, Gegner und Partner sichtbar
**Wunsch:** Wie viel Elo man gewinnt oder verliert, soll vom Siegabstand, von der Gegnerstärke und im Canasta vom Partner abhängen – und man soll sehen, warum.

**Rechnung (`engine/elo.ts`, `eloGame`):**
- Abstand: S = Φ(Δp / σ_Paar). σ_Paar wird jetzt direkt aus den Punkt-Differenzen zweier Spieler bzw. Parteien gemessen (Wizard je Kartenzahl, Canasta je Hand) statt aus √2 · Einzelstreuung.
- Gegnerstärke: Erwartung E aus den Ratings vor der Partie (400·√2-Skala).
- Feldgröße: Gewicht je Gegner 1/√(2(T − 1)). Zu dritt ½ wie bisher; Duell K/√2 statt K; zu sechst 1/√10 statt 1/5. σ-Information je Gegner 1/√(T − 1).
- Partner: Team-Rating = Ø der Mitglieder; ein stärkerer Partner erhöht die Erwartung an das Team.
- Anteil im Team: Das Team-Ergebnis wird nach σ² verteilt (gleiches σ → gleich viel), die Nullsumme bleibt exakt.
- Elo-Beleg: Jede Änderung zerfällt exakt in Sieg + Abstand + Gegner + Partner + Anteil (`analytics/eloBeleg.ts`).

**Simulation (200 Gruppen × 60 Partien mit bekannter wahrer Stärke; Log-Loss der Paar-Prognosen, Rangkorrelation ρ nach 15 / 30 / 60 Partien):**
| Wertung | klassisch | Elo 2.0 | Elo 3.0 |
|---|---|---|---|
| Wizard Log-Loss | 0,6570 | 0,6542 | 0,6541 |
| Wizard ρ | 0,63 / 0,70 / 0,79 | 0,68 / 0,74 / 0,82 | 0,66 / 0,74 / 0,81 |
| Canasta Log-Loss | 0,6698 | 0,6649 | 0,6646 |
| Canasta ρ | 0,36 / 0,44 / 0,57 | 0,40 / 0,49 / 0,62 | 0,42 / 0,50 / 0,63 |
| Combo Log-Loss | 0,6729 | 0,6748 | 0,6656 |
| Combo ρ | 0,49 / 0,59 / 0,71 | 0,48 / 0,59 / 0,70 | 0,57 / 0,65 / 0,76 |

- Paarweise gegen Elo 2.0 in 6 Szenarien (Canasta-Glücksanteil 7 / 15 / 25 %, 30 / 60 / 120 Partien, Formdrift): Combo-Prognose in allen 6 besser (+1,0 bis +1,4 %), Canasta +0,03 bis +0,13 %, Wizard +0,02 bis +0,07 %. Die Wizard-Rangfolge am Ende liegt 0,003–0,009 niedriger (praktisch gleich).
- Verworfen, weil die Vorhersage schlechter wurde: Partielänge als Faktor (in E oder im Schritt), Siegbonus ω = 0,25 / 0,5, Abstands-Skala κ = 0,7 / 1,4 / 2, Dämpfung von E durch g(σ), höhere Lernrate für neue Spieler.

**Oberfläche:**
- Partie-Ansicht: Karte „Elo-Beleg“ – Person wählen, Spiel-Elo oder Combo, fünf Posten mit Balken und Begründung, Vergleich mit jedem Gegner (Abstand, Ist, Soll, Elo).
- Live (Wizard und Canasta): „Elo, wenn jetzt Schluss wäre“.
- Profil: „Woher deine Elo kommt“ – Summe aller Belege je Wertung, Ø je Partie, Hinweise in Worten.
- Neues Spiel: „Elo-Einsatz“ in der Elo-Prognose – knapp / klar gewonnen oder verloren je Person, Break-even-Vorsprung, Elo-Kurve, Umschalter Combo.
- Formel-Lupe: 4 neue Einträge (Elo-Beleg, Elo-Einsatz, Woher deine Elo kommt, Elo wenn jetzt Schluss wäre), 5 neu geschrieben (Wizard-, Canasta-, Combo-Elo, Unsicherheit, vs. klassisches Elo); jetzt 72.
- **Hinweis:** Alle Elo-Werte werden rückwirkend mit Elo 3.0 neu berechnet. Zu dritt ändert sich das Gewicht nicht; Wizard zu viert oder mehr bewegt etwas mehr, Canasta Team gegen Team etwas weniger als in v1.3.

### Korrekturen in v1.4
1. **Neues Canasta-Spiel auf dem iPhone.** Im Team-Modus waren die Sitzplatz-Knöpfe (nach oben / unten / entfernen) nur 33 px breit. Sie sind jetzt 44 px breit; „Team A“ erscheint auf schmalen Bildschirmen als „A“.

## Neu in v1.3: Siegwahrscheinlichkeit 2.0
**Problem der alten Rechnung:** Endstände als Glockenkurve um den aktuellen Stand.
- Wizard: Prior-Streuung je Runde σ_k = 12 + 7k, also 152 Punkte bei 20 Karten. Tatsächlich streuen Rundenpunkte bei 20 Karten um rund 50. Bei wenigen eigenen Partien war die Rechnung daher 3-mal zu vorsichtig: Vor der letzten Runde hatte der Zweite bei 200 Punkten Rückstand noch 15 %.
- Canasta: feste Zahl an Resthänden (⌈Abstand / Ø⌉) und eine Glockenkurve. Bei 4900 : 3000 blieb eine einzige Hand mit Streuung 450, der Rückstand bekam 0,1 %. Wie Canasta wirklich endet (nach der Hand mit ≥ Ziel, höchster Stand gewinnt), spielte keine Rolle.

**Neu – Wizard (`wpWizard.ts`):**
- Exakte Rundenverteilung: Treffer 20 + 10b, Fehlschlag −10m. Trefferquote, Ansagen und Fehlergrößen lernt das Modell aus allen Runden, gedämpft zu einem Prior.
- Exakte Faltung der Restrunden und exakte Sieganteile mit fairen Gleichständen.
- Bekannte Ansagen der laufenden Runde fließen live ein.
- Tagesform-Unsicherheit τ wird aus den Partien geschätzt. Eine spielerbezogene Stärke wurde getestet und verworfen: Sie verschlechterte die Prognosen in allen Phasen.

**Neu – Canasta (`wpCanasta.ts`):**
- Gemeinsame Handverteilung beider Parteien aus euren Händen plus Prior mit großen Ausschlägen (≈ 8 % der Hände > 2000 Unterschied).
- Für 2 Parteien eine exakte Rekursion über alle Spielstände mit der echten Ende-Regel; Open End mit 2 Parteien per exakter Faltung. 3+ Parteien: 2000 reproduzierbare Simulationen.
- Laufzeit: 500-Partien-Fuzz im Browser ca. 1,4 s (vorher ca. 1,0 s mit der alten, ungenauen Rechnung).

**Szenarien (nur Prior, alt → neu):**
| Situation | alt | neu |
|---|---|---|
| Wizard, 3 Spieler, vor der letzten Runde, 500 / 300 / 250 | 75,7 / 15,1 / 9,2 % | 100 / 0 / 0 % |
| Wizard, wie oben, 400 / 300 / 250 | 57,7 / 26,0 / 16,4 % | 88 / 11 / 1 % |
| Wizard, 4 Spieler, 2 Runden vor Schluss, 300 / 260 / 180 / 150 | 42 / 31 / 15 / 12 % | 68 / 29 / 3 / 1 % |
| Canasta 4900 : 3000 (Ziel 5000) | 99,9 / 0,1 % | 93,6 / 6,4 % |
| Canasta 3000 : 1000 | 94,2 / 5,8 % | 82,8 / 17,2 % |
| Canasta 2500 : 500 | 92 / 8 % | 81 / 19 % |

**Kalibrierung (simulierte Partien, Training 150 / Test 300 je Lauf):**
- Wizard, 5 Läufe: In der letzten Runde ist der Brier-Score in allen 5 Läufen besser (z. B. 0,259 → 0,244). In der späten Phase ist er in 3 von 5 Läufen besser, in den anderen 2 praktisch gleich (< 0,001). In der frühen und mittleren Phase sind beide Rechnungen etwa gleich gut (±0,003).
- Wizard, Kalibrierung: Wo die alte Rechnung (schon mit vielen eigenen Daten) 85 % sagte, gewann der Favorit tatsächlich in 86–96 % der Fälle. Bei der neuen liegen die Werte bei 76–86 %. Je nach Lauf ist die neue etwas zu sicher oder trifft genau.
- Canasta: Die neue Rechnung ist in allen Phasen besser (z. B. ab 4000 Punkten Führung Log-Loss 0,418 → 0,383). Die Kalibrierung liegt nahe der Diagonalen; die alte machte aus 97 % tatsächlich 89 %.
- Eine Regressionsprüfung mit eigener Kalibrierung ist Teil der Testsuite (`tests/wp.test.ts`).

**Oberfläche:**
- Karte „Siegchance“ mit Verlauf und ▲▼-Änderung in Prozentpunkten.
- Wizard: Siegchance-Streifen in der Eingabe, der schon während der Ansagen reagiert.
- Anzeige „<1 %“ bzw. „>99 %“ statt irreführender 0 / 100 %.
- Formel-Lupe „Siegwahrscheinlichkeit 2.0“ und „WPA“ neu.
- Elo nutzt weiterhin die bisherige Glücks-Streuung, Elo-Werte ändern sich also nicht.

## Neu in v1.2: Elo 2.0 & Combo-Elo
- **Der Vorsprung zählt (weiches Ergebnis).** Statt nur 1 / ½ / 0 zählt S_ij = Φ((p_i − p_j) / (√2 · σ_Spiel)).
  - σ_Spiel ist die Glücks-Streuung der Partie: in Wizard √(Σ σ_k²) über die gespielten Runden, in Canasta σ_Hand · √Hände.
  - Ein knapper Sieg bringt so weniger als ein klarer.
  - Die Erwartung ist passend flacher: E_ij = 1 / (1 + 10^((R_j − R_i) / (400 · √2))) (Thurstone-Modell).
  - Die Nullsumme bleibt exakt.
- **Unsicherheit ± σ (Glicko-Prinzip).**
  - Jede Wertung startet bei σ = 200.
  - Mit jeder Partie sinkt σ: Information I = q² · Σ g(σ_u)² · E (1 − E), Untergrenze σ_min = √(K / q) ≈ 75.
  - In Pausen wächst σ wieder, nach rund zwei Jahren bis auf 200.
  - Bei σ > 140 gilt eine Wertung als „vorläufig“; das betrifft etwa die ersten 5 Partien.
  - σ steuert nur Anzeige und Prognosen, nicht die Schrittweite. Schnelleres Lernen für Neue wurde getestet und verworfen, weil die Prognosen schlechter wurden.
- **Combo-Elo.** Eine einzige Wertung über alle Wizard- und Canasta-Partien in zeitlicher Reihenfolge. Über σ_Spiel sind die Vorsprünge beider Spiele vergleichbar.
- **Prognosen.**
  - P(i vor j) = 1 / (1 + 10^(−g(σ_ij) · (R_i − R_j) / 400));
  - P(i wirklich stärker) = Φ((R_i − R_j) / σ_ij);
  - Siegchancen vor der Partie nach dem Luce-Modell, gedämpft durch die Unsicherheit.
- **Vergleich mit klassischem Elo.** Das klassische Elo (nur Sieg / Niederlage, gleiches K) läuft parallel. Die Karte „vs. klassisches Elo“ zeigt den Brier-Gewinn auf den eigenen Daten, für Alle / Wizard / Canasta / Combo.
- **Grafiken:**
  - Elo-Rangliste als Forest-Plot: Punkt = Rating, Balken = ± σ, Linie = 95 %; vorläufige Wertungen hohl;
  - Matchup-Matrix mit „vor dir“ und „wirklich stärker“;
  - Elo-Karriere mit Combo-Linie und zuschaltbarem ± σ-Band;
  - Elo-Karte im Profil, die die eigene Position zwischen allen anderen zeigt;
  - Elo-Prognose beim Anlegen einer Partie;
  - Home-Karte „Elo-Spitze“ mit Combo / W / C.
- **Weitere Anpassungen:**
  - `matches.csv` hat 4 neue Spalten (`elo_sigma`, `combo_elo_before`, `combo_elo_after`, `combo_elo_delta`), jetzt 29.
  - Das Rekordbuch kennt „Elo-Peak Combo“.
  - Die Erfolge „Elite“ (ab 1575) und „David gegen Goliath“ (ab 60 Punkten Rating-Abstand) sind an die ruhigere Elo-2.0-Skala angepasst.
  - Die Einstellung „Elo-Lernrate K“ (Standard 32) gilt für alle drei Wertungen.
  - Die Formel-Lupe hat 5 neue Kennzahlen, insgesamt 68.
- **Messwerte (Simulation mit 40 Demo-Gruppen):**
  - Rangkorrelation mit der wahren Spielstärke nach 8 Partien: Wizard 0,43 → 0,46, Canasta 0,36 → 0,41, Combo 0,35 → 0,42.
  - Brier-Gewinn gegenüber klassischem Elo: Einzel-Wertungen im Mittel +0,25 % (je Gruppe −3,4 % bis +2,7 %), Combo +0,8 % (29 von 40 Gruppen besser).
- **Hinweis:** Alle Elo-Werte unterscheiden sich von v1.1. Sie werden rückwirkend aus den gespeicherten Partien neu berechnet.

### Korrekturen in v1.2
1. **„Skill gegen Münzwurf“ war bei Gleichständen zu hoch.** Die Referenz war fest 0,25, doch ein Münzwurf trifft Gleichstände (S = ½) exakt. Referenz ist jetzt der Münzwurf auf denselben Paaren: Ø(½ − S)². In den Demo-Daten (2 % Gleichstände) sinkt der Skill dadurch um rund 2 Prozentpunkte.
2. **Elo-Achse auf dem iPhone.** Die Zahlen der Rangliste überlappten. Sie werden jetzt nach der verfügbaren Breite ausgedünnt.
3. **Abgeschnittene Untertitel.** Karten-Untertitel dürfen zwei Zeilen nutzen.
4. **Elo-Rekorde mit Tausenderpunkt** („1.551“). Elo erscheint jetzt überall ohne Trennzeichen („1551“).
5. **Linien-Labels der Elo-Karriere.** Sie heißen jetzt „Combo / Wiz / Can“ statt „X / W / C“.

## Neu in v1.1
- **Spielerprofile.** Jeder Spielername ist klickbar und öffnet ein Profil. Klickbar ist er in der Spielerliste, in allen Analytics-Tabellen, in der Hall of Fame, in den Partie-Details und in der Report-Card.

  Das Profil zeigt:
  - Karriere-Score, Form und Elo-Karriere;
  - Platzverteilung und Rhythmus (Momentum, Abend-Verlauf, Elo-Erwartung);
  - Wizard-Ansageprofil mit Hit-Rate je Kartenzahl, Ansage-Verteilung und DNA-Radar;
  - Canasta-Profil mit Score-Anatomie und Partnern;
  - Gegner-Bilanz, persönliche Rekorde, 21 Erfolge mit Seltenheit und Partien-Log.
- **Spielübergreifende Statistiken:**
  - Spielabend-Liga (Abend endet um 6 Uhr; Champion ab 2 Partien);
  - Rivalitäts-Index n − |W − L|;
  - Elo-Prognosegüte (Brier-Score, Skill gegen Münzwurf, Kalibrierung);
  - Erwartungs-Übertreffer, Allrounder-Index √(PS_W · PS_C), Momentum (Hot Hand) und Abend-Verlauf (OLS-Steigung).
- **Formel-Lupe ⓘ.** Jede der 63 Kennzahlen hat:
  - eine mathematische Darstellung (MathML, offline gerendert) mit Symbol-Legende;
  - eine Erklärung in Worten;
  - ein durchgerechnetes Beispiel;
  - einen Lesehinweis und eine Konfidenz-Angabe.
- **Optik:**
  - Home-Dashboard mit Podium, Storylines, Erfolgs-Feed und letztem Spielabend;
  - animierte Karten, Ringe und Balken; „Bewegung reduzieren“ wird respektiert;
  - Konfetti auf der Report-Card direkt nach Spielende.

### Wolke, Bombe & „Runde 1 darf aufgehen“ (aus der Live-Version übernommen)
Diese Regeln waren direkt im veröffentlichten Artefakt ergänzt worden. Sie sind jetzt Teil des Quellcodes, getestet und im Build enthalten:
- **Wolke.** Im Stich-Modus öffnet ein Tipp auf einen Spieler ein Panel mit Stich-Eingabe und Wolke-Korrektur (−1 / ohne / +1). Die Korrektur gilt immer relativ zur ursprünglichen Ansage, die Zeile zeigt „0 → 1 ☁“ und gewertet wird die korrigierte Ansage. Eine direkte neue Ansage setzt die Wolke des Sitzes zurück. Bei einem Treffer springt das Panel zum nächsten offenen Spieler, bei einem Fehlschlag bleibt es für eine mögliche Wolke offen.
- **Bombe.** Σ Stiche ≤ k statt = k: Ein Stich darf ohne Gewinner bleiben. Der Tracker zeigt „Ohne Gewinner (Bombe)“ und „Runde N abschließen · 1 ohne Gewinner“; mehr Stiche als Karten werden blockiert („1 Stich(e) zu viel“). Der Runden-Editor zeigt dasselbe.
- **Geber-Sperre.** Sie gilt nur während der Ansage (danach ändert nur noch die Wolke) und erst ab Runde 2. Abgeleitete Runden und der Geber-Fluch zählen Runde 1 nie als gesperrt. Badge „Runde 1: darf aufgehen“, Hinweis beim Anlegen, Regel im Menü „(ab Runde 2)“ und die ⓘ-Erklärung der Wizard-Regeln sind angepasst.
- **Bedienung.** Spielerzeilen im Tracker lassen sich jetzt auch per Tastatur (Enter/Leertaste) auswählen und melden ihren Zustand (`aria-pressed`).

### Korrekturen in v1.1
1. **Podiumsquote (Wizard)** zählte mit Durchschnittsrängen. Bei Gleichstand fiel so ein geteilter dritter Platz aus dem Podium. Jetzt gelten Wettkampf-Plätze (1-1-3).
2. **Canasta-Pace** zählte auch Partien der Verlierer-Seite. Jetzt zählen nur Partien, in denen die eigene Seite das Ziel erreicht.
3. **Formel-Lupe abgeschnitten.** Dialoge in animierten Karten (eigener Containing Block durch `transform`) wurden abgeschnitten. Sheets werden jetzt per Portal in `<body>` gerendert.
4. **MathML verschluckte Rand-Leerzeichen** in `\text{…}`. Sie werden jetzt als geschützte Leerzeichen ausgegeben.
5. **Kleine Tap-Flächen.** Spieler-Links (36 px + unsichtbare Trefferfläche = 48 px) und die Filter-Schalter Alle/W/C (48 px breit) haben jetzt volle Tap-Größe.
6. **Profil-Layout.** Jeder Abschnitt hat ein eigenes Raster, sodass Karten nicht mehr über Abschnittsgrenzen wandern. Die Spaltenbreiten sind so gewählt, dass auf iPad und Desktop keine halbleeren Karten entstehen.

## Prüfungen

| Prüfung | Ergebnis |
|---|---|
| TypeScript strict (`noUncheckedIndexedAccess`, `noUnused*`) | 0 Fehler |
| Vitest gesamt | 496/496 grün (21 Dateien) |
| Vitest: Records | 12/12 grün: Handbeispiele für 3 bis 6 Personen und Gleichstände, Canasta einzeln und im Team, Team-Record nur in genau dieser Besetzung, Canasta-Siege = Siege der übrigen Auswertungen, Reihenfolge beim Sortieren, Anzeige im Profil vor allen anderen Kennzahlen, Spielerliste; im Fuzz-Test dazu: gewonnene = verlorene Duelle über alle Personen, Plätze je Spielerzahl = Partien |
| Vitest: Elo 4.0 | 12/12 grün: 3000 zufällige Partien mit Elo-Abständen bis 12 000 Punkte (alleiniger Erster gewinnt immer, alleiniger Letzter verliert immer, jeder Gegner hinter einem bringt Elo), Ausschlag eingespielter Spieler 25 bis 35 Elo, Spannweite gegen klassisches Elo, Umrechnung gespeicherter Lernraten auch aus alten Backups, jeder Posten im Beleg mit Begründung |
| Vitest: Glücks-Streuung | 5/5 grün: Startwerte wie im Modell der Siegchance (3 bis 6 Personen), 640 simulierte Partien gleich starker Personen liegen im Schnitt so weit auseinander wie angenommen, typische Partien ohne eigene Daten, Worte im Beleg |
| Vitest: Stirnrunde und Titelkarten | 7/7 grün: Standard an, Umstellen ändert weder Punkte noch Runden noch Elo, Spalte „Stirnrunde“, Hinweis unter „Daten“, Wizard-Fächer mit Narrenkappe, je einer Zahl von 1 bis 13 in allen vier Farben und W, jedes Zeichen in allen vier Ecken, Canasta mit Spielkarten |
| Vitest: Szenen 4.0 | 16/16 grün: Einmarsch mit 2–6 Parteien (Namen, Geber, „VS“, „erste Partie“, Ablauf im Speicher), Pokale je Platz, Gravur, 14 verschiedene 3D-Bilder, Duell-Streifen und -Vergleich, Medaillen mit Gleichstand und „klein ist gut“, Rekordtafeln, Unterkante des Regals |
| Vitest: Unit (Wizard, Canasta, Elo 4.0, Wilson, Bayes, WPA, Spielphasen, Zettel, I/O, Cross-Game, Profil, Formel-Lupe, Kurven ab 1500 und 50, Ligen) | 72/72 grün |
| Vitest: Optik-Logik | 42/42 grün: Elo-Verläufe beginnen beim Startwert, Form ab 50, Ligen an den Grenzen, rollende Ziffern, Siegerehrung (Reihenfolge, Gleichstand, Aufstiege, Rekorde, Erfolge); neu in v3.0: Perspektive der Canasta-Bahn, Wurfbahn, Feuerwerk (Ablauf und Formen), Auflösungsstufen des Hintergrunds, Zeitpunkte beim Umdrehen der Karten, Zahlenformate |
| Vitest: Abend-Rückblick | 8/8 grün: Elo über den Abend = Summe der Partien, Momente, Dauer, Abende mit einer Partie |
| Vitest: Spielphasen | 29/29 grün: Einteilung für 3–20 Runden lückenlos; Phasenpunkte, Runden und Treffer ergeben die Partie; Σ Vorsprung = 0; Σ Siegchancen-Bewegung der Phasen = Bewegung je Partie; Phasen-Score am Tisch im Schnitt 50; Zufallsspanne; Erfolge, Rekord, CSV (Demo + 2 Fuzz-Sets) |
| Vitest: Zettel, Wolke & Bombe | 11/11 grün: echter Zettel (12 Runden zu fünft), 3000 Zufallsrunden, Schreibfehler, Wirkung der Wolke, Vergleich mit gegen ohne Bombe innerhalb der Phase |
| Vitest: Zufallsspannen, Form, Texte | 16/16 grün: Fehlalarm-Quote < 8 % bei gleicher Trefferchance (18 000 Simulationen), bereinigter Vergleich, Abend-Verlauf, Kürzel, Einzahl/Mehrzahl |
| Vitest: Partien verwalten | 12/12 grün: Nachtragen mit Datum, Weiterspielen, Wieder öffnen, Wolke im Backup, Spielabende, Erkennung des Claude-Speichers |
| Vitest: Live-Abgleich | 20/20 grün: zwei Geräte, Konflikte, Ausfall und Wiederverbindung, zusammengeführte Listen |
| Vitest: Siegwahrscheinlichkeit 2.0 | 14/14 grün: Sieganteile = Brute Force (40 Zufallsfälle inkl. Gleichstände), Faltung/Mischung erhalten Masse und Mittel, nur gültige Wizard-Punkte, Szenarien (letzte Runde +200 > 99,99 %), Ansagen deckeln die Runde, Tagesform-Schätzung erkennt echte Schwankung, Canasta exakt = Simulation (Ziel und Open End, ±3,5 pp), Kalibrierung auf simulierten Partien |
| Vitest: Elo-Bausteine (Unit) | exakte Handbeispiele: Ergebnis-Wert aus Platz und Abstand, abgeschwächte Erwartung, Glickman-Beispiel σ 200 → 151,4 (auf die neue Skala gestreckt), Pausen-Wachstum, Prognosen symmetrisch und durch σ gedämpft, Gewicht 1/√(2(T − 1)), Team-Anteil nach σ²; Nullsumme für Wizard, Canasta und Combo; σ ∈ [σ_min, σ₀]; Combo = Wizard + Canasta; Prognosegüte auf allen 4 Wertungen; Münzwurf-Referenz exakt |
| Vitest: Elo sichtbar | 19/19 grün: Beleg-Posten = Änderung für jede Person jeder Partie (Spiel-Elo und Combo, Demo + 2 Fuzz-Sets), Grund-Nullsumme je Partie, Einspielphase (neu ×3, eingespielt ×1, monoton, begrenzt; Neuling bewegt sich stärker, Eingespielte nicht stärker als sonst; Einstellung aus ⇒ λ = 1 und exakte Nullsumme), Partner-Posten nur im Team, Elo-Quellen = Rating − Start, Einsatz (klar > knapp > 0 > knapp verloren > klar verloren), Elo-Kurven monoton, Live-Hochrechnung nullsummig |
| Vitest: Live-Übergänge Wolke, Bombe & Geber-Sperre | 18/18 grün: Sperre erst ab Runde 2 und nur in der Ansage, Wolke relativ zur ursprünglichen Ansage (inkl. Eigenschaftstest über 300 zufällige Korrekturen), Grenzen 0 und k, Σ Stiche ≤ k, Wertung mit korrigierter Ansage, Backup-Roundtrip eines offenen Drafts mit Wolke |
| Vitest: Fuzz 500 Partien (Seed 1337 und Seeds 1–3) | grün |
| Vitest: Formel-Lupe (81 Kennzahlen) | jede Formel- und Legendenzeile parst zu MathML; Worte, Beispiel und Lesehinweis vorhanden |
| Vitest: Cross-Game & Profil | exakte Handbeispiele (Abend-Cutoff, OLS, Allrounder, Momentum, Zufallsspanne ±52 pp aus der ⓘ-Erklärung) und Invarianten auf Demo + 2 Fuzz-Sets (Brier ∈ [0, 1], Zufallsspanne endlich und > 0 ab 2 Partien, Σ Bins = Paare, jede Partie genau einem Abend, Profile ohne NaN, Quoten in [0, 100], Seltenheit = Anteil der Gruppe) |
| Vitest: SSR-Render-Smoke (leer, Demo, 2 Fuzz-Sets × alle Screens × 8 Filter × 3 Tabs, Report-Cards, Live-Screens, alle Spielerprofile, Wizard-Live mit Wolke/Bombe/Sperre) | kein Throw, kein `NaN`/`Infinity`/`undefined` |
| Chromium offline (iPad 1180×820, iPhone 390×844) | 0 Konsolenfehler, 0 externe Requests, keine NaN-Attribute in SVG, keine überlappenden SVG-Labels, kein horizontaler Overflow, alle Tap-Targets ≥ 48 px (teils über unsichtbare Trefferfläche) |
| End-to-End im Browser | 3 Wizard-Runden inkl. Geber-Sperre, „Rest →“, vorzeitiges Beenden mit Report und Konfetti; Canasta-Detail-Hand (750 : 215 korrekt) |
| End-to-End v1.1 | Spielerliste → Profil; ⓘ-Sheet mit MathML (alle Formeln sichtbar gerendert); Analytics-Tabelle → Profil; Partie → Spieler-Chip → Profil → zurück zur Partie; alle 7 neuen Cross-Karten vorhanden |
| End-to-End Elo 2.0 (iPad mit Touch, iPhone, Desktop) | 76 Prüfungen grün: Home-Tabs Combo / W / C; Rangliste mit Hover-Tipp (Desktop); Matrix-Zelle öffnet das Duell; Prognosegüte mit Combo-Tab und Vergleich zum klassischen Elo; Profil mit Elo-Karte, Combo-KPI und ± σ-Band im Tooltip; Prognose beim Anlegen (Wizard: 4 Spieler, Σ ≈ 100 %; Canasta: 2 Parteien); kein NaN, kein Overflow, Tap-Ziele ≥ 44 px, 0 Konsolenfehler, 0 Netzanfragen |
| End-to-End Elo 3.0 (iPhone, iPad, Desktop) | 153 Prüfungen grün: Elo-Beleg in Canasta-Team- und Wizard-Partien (Posten = Änderung, Partner nur im Team, Personenwahl, Combo, Vergleich je Gegner), ⓘ mit MathML; Profil „Woher deine Elo kommt“ mit Wertungs-Tabs; Elo-Einsatz bei „Neues Spiel“ (Reihenfolge, Break-even-Satz, Elo-Kurve mit Tooltip, Combo); Live-Hochrechnung Canasta nach 1 Hand und Wizard nach Runde 1 (Σ ≈ 0); kein NaN, kein Overflow, Tap-Ziele ≥ 44 px, 0 Konsolenfehler, 0 Netzanfragen. Ältere Suiten (Elo 2.0-Ansichten 76/76, Siegchance, Wolke & Bombe) erneut grün |
| End-to-End v1.5 (iPhone, iPad, Desktop) | 234 Prüfungen grün: neuer Spieler bekommt eine freie Farbe; Sitzordnung mit lesbaren Namen, „Erster Geber“ per Auswahl und „Auslosen“, Geber bleibt beim Umsortieren dieselbe Person, Live zeigt „Geber: Nora“; Live-Hochrechnung mit „×3,00“ für den Neuling und nullsummiger Grundänderung; Elo-Beleg mit Posten „Einspielphase ×3,00“ (Summe = Änderung) und ⓘ; Profil „Einspielphase: nächste Partie ×…“; Einstellung aus ⇒ kein Posten; CSV-Spalte `elo_learn_factor` ∈ [1; 3] (Neuling 3); keine ISO-Daten, Demo-Partien abends; Canasta-Hände-Tabelle ohne Scrollen, Endlabels „NO/GR“; Prognosegüte (4 Tabs) und Momentum mit Zufallsspanne; Kartentitel und ⓘ vollständig; kein NaN, kein Overflow, Tap-Ziele ≥ 44 px, 0 Konsolenfehler, 0 Netzanfragen. Ältere Suiten erneut grün: Elo 3.x 153/153, Elo 2.0-Ansichten 76/76, Siegchance, Wolke & Bombe |
| End-to-End v1.6 (iPhone, iPad hoch und quer, Desktop) | 112 Prüfungen grün: Partie vom Zettel (33), Abgleich zweier Geräte inkl. Ausfall (11), Ladefehler (8), Wolke und Runden-Editor (12), Sprungleiste und Spielphasen (40), Partien und Spielabende verwalten (8). Ältere Suiten angepasst und erneut grün: Elo 3.x 153/153, v1.5 234/234, Elo-Ansichten 76/76, Siegchance, Wolke & Bombe |
| Kategorien-Zeile (iPhone 390 und 360 px, iPad quer und hoch, Desktop) | 653 Messungen grün auf Analytics (Wizard, Canasta, Cross-Game), Profil und Verlauf: beim Scrollen und nach jedem Sprung liegt nichts über oder hinter den Namen, das Ziel steht direkt unter der Zeile, der aktive Name ist ganz zu sehen |
| End-to-End v4.1 (iPhone, iPad, Desktop) | alle älteren Suiten an die neuen Bezeichnungen angepasst und erneut grün; neu: Beim Elo-Einsatz steht bei jedem Sieg ein Plus und bei jeder Niederlage ein Minus (Wizard, Canasta, Combo), nachgestellte knappe Partie zu dritt vor der letzten Runde (Erster mit Plus, Letzter mit Minus), Umstellen auf Stirnrunde samt Speichern, Fächer in sechs Bildschirmgrößen |
| End-to-End v4.2 (iPhone, iPad, Desktop) | alle älteren Suiten erneut grün; neu: früher Tipp auf „Zurück“ (192 Versuche unter Last), Profil in sechs Breiten ab 320 px, Einmarsch mit Records, Duell, Matrix und Gegner-Bilanz, Trumpfkarte und Trumpfwahl mit Farbzeichen, Selbsttest in der App |
| WebKitGTK 2.52, v4.2 | Startseite, Spieler, Profil, Rangliste, Einmarsch und der Wechsel von der Kachel zur neuen Partie Bild für Bild ohne Fehlermeldung (390×844 und 1080×810) |
| WebKitGTK 2.52, v4.1 | Startseite, „Neues Wizard-Spiel“, Einmarsch, Partie mit Elo-Beleg, Profil und Einstellungen ohne Fehlermeldung; Wechsel von der Kachel zur neuen Partie Bild für Bild |
| End-to-End v4.0 | alle älteren Suiten auf der neuen Oberfläche erneut grün (iPhone, iPad, Desktop); Einmarsch in 7 Bildschirmgrößen mit 2–6 Personen, neue Szenen bei 360 px, mit reduzierter Bewegung, Kontrast, Ergebnisbild mit und ohne WebGL |
| WebKitGTK 2.52, v4.0 | Einmarsch, Kategorien-Zeile samt Sprüngen, Ranglisten, Duelle, Rekordtafeln, Vitrine, Pokal, Siegerehrung und Verlauf ohne Fehlermeldung |
| End-to-End v3.0 (iPhone, iPad, Desktop, mit Bewegung) | 219 Prüfungen grün (je 73): alles aus v2.0 auf der neuen Oberfläche, dazu Ergebnisbild aus der Report-Card, Startseite in Ruhe ohne lange Aufgaben, bei reduzierter Bewegung stehen alle fünf Bereiche still |
| WebKitGTK 2.52 (Safari-Technik), 390×844 und 1080×810 | 12 Ansichten samt Live-Tischen, Report, Siegerehrung und Rückblick ohne Fehlermeldung; Bilder verglichen, drei Abweichungen gefunden und behoben (siehe oben) |
| Textkontrast am echten Hintergrund | alle lesbaren Texte der gemessenen Ansichten ≥ 4,5 : 1 (große Schrift ≥ 3 : 1), gemessen am schlechtesten Zehntel der Bildpunkte hinter jedem Text |
| End-to-End v2.0 (iPhone, iPad, Desktop, mit Bewegung) | 210 Prüfungen grün: jede Linie beginnt bei 1500 bzw. 50 (gemessen am gezeichneten Pfad); Siegerehrung startet nach einer Live-Partie, Überspringen, Wiederholen, Report, Ergebnisbild; schnelles Tippen quer durch Reiter und Umschalter (Abstände 5–220 ms), nichts bleibt hängen; Rückblick per Tippen, Tasten und von selbst; sechs Tischdesigns, gespeichert und nach dem Neuladen da; bei „Bewegung reduzieren“ steht alles still; 0 Konsolenfehler, 0 Netzanfragen. Ältere Suiten an die neue Oberfläche angepasst und erneut grün: v1.6 112/112, v1.5 234/234, Elo 3.x 153/153, Elo-Ansichten 85/85, Siegchance, Wolke & Bombe |
| End-to-End Wolke & Bombe (iPhone 13 + iPad) | je 22 Prüfungen grün: Runde 1 ohne Sperre, Wolke +1 (Anzeige „0 → 1 ☁“, Wertung +30/+20/−10 in der Tabelle), Panel-Führung, Sperre „0 gesperrt“ in Runde 2, Bombe mit „· 1 ohne Gewinner“, „1 Stich(e) zu viel“ blockiert; 0 Konsolenfehler, 0 externe Requests, Tap-Targets ≥ 48 px |
| End-to-End Siegchance 2.0 (iPhone 13 + iPad) | alle Prüfungen grün: Streifen erst ab Runde 2, reagiert auf die erste Ansage (▲▼ sichtbar), Karte „inkl. 1 von 3 Ansagen“ mit Verlauf, ⓘ mit 6+ MathML-Formeln, Canasta 4900 : 3000 → Rückstand 3 % (Demo-Hände) mit Verlauf; 0 Konsolenfehler, 0 Netzanfragen, Tap-Ziele ≥ 44 px |
| Self-Test-Runner in der App | 71/71 Unit · 500-Partien-Fuzz in ca. 1 s, alle Invarianten erfüllt |
| Backup → Alles löschen → Restore → Reload | 36 Partien über IndexedDB erhalten |
| CSV | Demo-Daten: `matches.csv` 133 Teilnahmen + Header (33 Spalten, neu `points_early`, `points_mid`, `points_late`), `rounds.csv` 1596 Zeilen + Header (29 Spalten, neu `phase`, `cloud`, `no_winner_tricks`, `estimated`); nach der E2E-Partie mit dem Neuling 136 bzw. 1599 Zeilen auf allen drei Geräten |

## Fuzz-Invarianten
- Elo-Nullsumme der Grundänderung (Wizard, Canasta, Combo): max |Σ Grund-ΔElo| = 2,1·10⁻¹⁴ über 886 Wertungs-Partien; Lernfaktor λ ∈ [1; 3] (3434 Einträge in der Einspielphase).
- Platz vor Elo: Alleinige Erste gewinnen immer Elo, alleinige Letzte verlieren immer welche; 930 alleinige Siege, 0 Ausnahmen.
- Elo-Unsicherheit: σ ∈ [σ_min, σ₀] = [139,5; 350]. Combo-Elo zählt genau die Wizard- plus Canasta-Partien.
- Elo-Beleg (inkl. Posten Einspielphase): 3810 Belege, max |Σ Posten − ΔElo| = 1,4·10⁻¹⁴; Rating − Start = Σ ΔElo bis auf 1,4·10⁻¹².
- Spielphasen zerlegen jede Partie restlos (175 Partien), 386 Bomben und 230 Wolken werden genau einmal gezählt.
- Summenerhaltung bei Punkten, Siegen und Anatomie; Σ Stiche ≤ k je Runde (Bombe erlaubt einen Stich ohne Gewinner).
- Win-Probability: Σ = 1, jeder Wert in [0, 1]; geprüft an 3484 Vektoren, max. Fehler 4,4·10⁻¹⁶.
- Alle Quoten liegen in [0, 100].
- Elf Filter-Kombinationen sind frei von NaN, Infinity und undefined.
- Grenzfälle mit 0 und 1 Spiel sind abgedeckt.
- Laufzeit-Budget wird eingehalten.

## Befunde aus dem Audit und Korrekturen
1. **Kartenzahl verzerrte Tilt und Geber-Fluch.** Bad Beats und Geber-Sperren häufen sich in Runden mit vielen Karten, und dort ist die Hit-Rate ohnehin niedriger. Beide Baselines sind jetzt nach Kartenbändern adjustiert (`KAdjAcc`).
2. **Demo-Kalibrierung war unrealistisch.** Die Hit-Rates lagen bei 71–81 %. Das Rauschen skaliert jetzt mit k; die Hit-Rates liegen danach bei 40–62 %, und alle 6 Archetypen werden aus echten Kennzahlen erkannt.
3. **Archetypen waren zu großzügig.** Fast jeder Spieler bekam einen. Die Schwellen sind jetzt gruppenrelativ (Median ± Abstand).
4. **Anzeige von Gleichständen war falsch.** Durchschnittsränge (1,5) erschienen als Platz „1.5“, und ein geteilter Sieg bekam die Silbermedaille. Die Anzeige nutzt jetzt Wettkampf-Plätze (`competitionPlaces`: 1-1-3); die Analytics rechnen weiter mit Durchschnittsrängen.
5. **Tipp auf eine Beschriftung veränderte Werte.** `NumberField` lag in einem `<label>`, dessen erstes Steuerelement der Minus-Button war. Ein Tipp auf die Beschriftung verringerte so den Wert. Jetzt gibt es eine explizite `htmlFor`-Zuordnung zum Eingabefeld.
6. **Wizard-Stiche: ein leerer Stepper ließ sich nicht auf 0 setzen.** Außerdem war „Rest →“ auch dann klickbar, wenn die Funktion nichts tun konnte. Beides ist behoben; der Button ist jetzt nur aktiv, wenn er anwendbar ist, und zeigt den richtigen Zielspieler.
7. **Achsen-Labels doppelt.** Im Elo-Chart erschien fünfmal „1,5k“. Bis 9.999 wird jetzt die volle Zahl angezeigt.
8. **Radar-Labels abgeschnitten.** Der Radius berücksichtigt jetzt die Label-Breite.
9. **Englische Zahlenformate.** Archetyp- und Rekordtexte zeigten „149.2 %“ und „8760“. Alle generierten Texte nutzen jetzt `deNum` (de-DE, typografisches Minus).
10. **iPhone-Layout.** Das Streak-Badge verdrängte im Live-Ranking den Spielernamen, und Toasts verdeckten Undo und Pause. Beides ist behoben.
11. **Reihenfolge in der Win-Probability-Leiste.** Legende und Segmente nutzen jetzt dieselbe, stabile Sitzreihenfolge.

## Bekannte Plattformgrenzen
- **Screen Wake Lock** braucht einen sicheren Kontext und iPadOS ≥ 16.4. Bei `file://` oder in App-WebViews ist es teils nicht verfügbar. Die App zeigt dann „Wake Lock n. v.“ und funktioniert sonst normal.
- **Haptik** (`navigator.vibrate`) wird von iOS Safari ignoriert. Auf Android greift sie, auf iOS gibt es ersatzweise visuelles Feedback.
- **Speicher-Fallback:** Ohne IndexedDB (z. B. Privatmodus) läuft die App im Arbeitsspeicher und zeigt einen roten Hinweis. Der Backup-Reminder greift nach 5 nicht exportierten Partien.

## Artefakt-Modus (Claude-Viewer)
Dieselbe HTML-Datei erkennt die Claude-Laufzeit (`window.claude`) und wählt Speicher und Download-Weg passend:

| Funktion | Offline-Datei | Claude-Viewer |
|---|---|---|
| Speicher | IndexedDB | privater Bereich `data/users/<id>/` der db-Capability (nur für die eigene Person lesbar) |
| Backup und CSV | Web Share bzw. Download | Download-Capability mit Bestätigung durch den Viewer; alternativ „Backup als Text kopieren“ |

Getestet mit einer nachgebildeten Laufzeit:
- 39 Dokumente (Spieler, Spielabende, Einstellungen, je Partie ein Dokument).
- Höchstens 4 parallele Schreibvorgänge und nie zwei gleichzeitig auf dasselbe Dokument.
- 0 direkte Downloads (Browser-Download per Link).
- Nach Reload ist der Stand vollständig wiederhergestellt; Demo-Daten lassen sich rückstandslos entfernen.
