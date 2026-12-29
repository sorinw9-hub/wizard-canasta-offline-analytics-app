/** Eintrag der Formel-Lupe (ⓘ): einmal mathematisch, einmal in Worten. */
export interface FormulaDef {
  title: string;
  /** Formelzeilen in Mini-TeX (→ MathML, siehe ui/mathml.ts); jede Zeile wird als eigener Block gesetzt. */
  math: string[];
  /** Symbol-Legende: [Mini-TeX-Symbol, Bedeutung in Worten] */
  where?: [string, string][];
  /** Erklärung in Worten (Absätze durch Leerzeile getrennt) */
  words: string;
  /** Rechenbeispiel mit konkreten Zahlen */
  example?: string;
  /** Einordnung: woran man gute/schlechte Werte erkennt, typische Fallstricke */
  read?: string;
}
