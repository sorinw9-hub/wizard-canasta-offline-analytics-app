const formats = new Map<string, Intl.NumberFormat>();
/** Deutsches Zahlenformat mit `min` bis `max` Nachkommastellen; einmal angelegt, weil toLocaleString() in Safari jedes Mal neu aufbaut */
export const deFormat = (max: number, min = max): Intl.NumberFormat => {
  const key = `${min}|${max}`;
  let f = formats.get(key);
  if (!f) formats.set(key, (f = new Intl.NumberFormat('de-DE', { minimumFractionDigits: min, maximumFractionDigits: max })));
  return f;
};
/** Deutsche Zahlendarstellung für erzeugte Texte (Dezimalkomma, Tausenderpunkt, typografisches Minus). */
export const deNum = (x: number, digits = 0): string => deFormat(digits).format(x).replace('-', '−');

/** Kalenderdatum in ORTSZEIT als 'YYYY-MM-DD' (toISOString wäre UTC und kippt nachts auf den Vortag). */
export const localDate = (t: number): string => {
  const d = new Date(t);
  const p = (x: number) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

/** 'YYYY-MM-DD' → '17.11.26' (unverändert, falls kein gültiges Datum) */
export const fmtDayDate = (iso: string): string => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return m ? `${m[3]}.${m[2]}.${m[1]!.slice(2)}` : iso;
};

/** „1 Partie“ / „3 Partien“ */
export const count = (n: number, one: string, many: string): string => `${deNum(n)} ${n === 1 ? one : many}`;

/** Automatisch vergebene Namen einheitlich: „Spielabend 25.12“ → „Spielabend 25.12.“ */
export const sessionName = (name: string): string => name.replace(/^(Spielabend \d{2}\.\d{2})$/, '$1.');

/** Heißt der Abend nur nach seinem Datum („Spielabend 25.12.“ am 25.12.)? Dann braucht das Datum nicht noch einmal dazustehen. */
export const namedByDate = (s: { name: string; date: string }): boolean => sessionName(s.name) === `Spielabend ${fmtDayDate(s.date).slice(0, 6)}`;

/** Spielabend in einer Zeile: „Spielabend 25.12.26“ oder „25.12.26 · Silvesterrunde“ */
export const sessionLine = (s: { name: string; date: string }): string =>
  namedByDate(s) ? `Spielabend ${fmtDayDate(s.date)}` : `${fmtDayDate(s.date)} · ${sessionName(s.name)}`;

/** Datum als Zusatz zum Abendnamen – leer, wenn der Name es schon enthält („Spielabend 25.12.“) */
export const nightDay = (label: string, date: string): string => (sessionName(label).includes(fmtDayDate(date).slice(0, 6)) ? '' : fmtDayDate(date));

/** „2026“ → „Saison 2026“, „Saison 2“ bleibt */
export const seasonName = (season: string): string => (/saison/i.test(season) ? season : `Saison ${season}`);
