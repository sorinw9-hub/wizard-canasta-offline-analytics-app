import { describe, expect, it } from 'vitest';
import { texToMathML, texToMathMLInner, safeMathML } from '../src/ui/mathml';

describe('Mini-TeX → MathML', () => {
  it('Bruch, Index, Exponent', () => {
    expect(texToMathMLInner(String.raw`\frac{a}{b}`)).toBe('<mfrac><mi>a</mi><mi>b</mi></mfrac>');
    expect(texToMathMLInner('x_i^2')).toBe('<msubsup><mi>x</mi><mi>i</mi><mn>2</mn></msubsup>');
    expect(texToMathMLInner('x_{i,j}')).toBe('<msub><mi>x</mi><mrow><mi>i</mi><mo>,</mo><mi>j</mi></mrow></msub>');
  });
  it('Summe mit Grenzen als munderover', () => {
    const s = texToMathMLInner(String.raw`\sum_{r=1}^{R} x_r`);
    expect(s).toContain('<munderover><mo largeop="true" movablelimits="false">∑</mo>');
    expect(s).toContain('<mi>R</mi>');
  });
  it('Zahlen mit deutschem Komma, Minus als U+2212', () => {
    expect(texToMathMLInner('z = 1,96')).toBe('<mrow><mi>z</mi><mo>=</mo><mn>1,96</mn></mrow>');
    expect(texToMathMLInner('a - b')).toBe('<mrow><mi>a</mi><mo>−</mo><mi>b</mi></mrow>');
  });
  it('Text, griechisch, Operatoren, Akzente', () => {
    expect(texToMathMLInner(String.raw`\text{Siege} \cdot \sigma`)).toBe('<mrow><mtext>Siege</mtext><mo>·</mo><mi>σ</mi></mrow>');
    expect(texToMathMLInner(String.raw`\Delta`)).toBe('<mi mathvariant="normal">Δ</mi>');
    expect(texToMathMLInner(String.raw`\hat{p}`)).toContain('<mover accent="true"><mi>p</mi>');
    expect(texToMathMLInner(String.raw`\mathrm{WR}`)).toBe('<mi>WR</mi>');
    expect(texToMathMLInner(String.raw`\text{a<b & c}`)).toBe('<mtext>a&lt;b &amp; c</mtext>');
    // Rand-Leerzeichen werden zu geschützten Leerzeichen (sonst verschluckt der Renderer sie)
    expect(texToMathMLInner(String.raw`\text{ falls } x`)).toBe('<mrow><mtext>\u00A0falls\u00A0</mtext><mi>x</mi></mrow>');
  });
  it('\\left … \\right und Fallunterscheidung', () => {
    const s = texToMathMLInner(String.raw`\left( \frac{a}{b} \right)`);
    expect(s.startsWith('<mrow><mo fence="true" stretchy="true" symmetric="true">(</mo><mfrac>')).toBe(true);
    const c = texToMathMLInner(String.raw`P = \cases{20 + 10a & \text{wenn } b = a \\ -10|b-a| & \text{sonst}}`);
    expect(c).toContain('<mtable>');
    expect((c.match(/<mtr>/g) ?? []).length).toBe(2);
    expect((c.match(/<mtd /g) ?? []).length).toBe(4);
  });
  it('max mit Index unten, \\left. ohne Begrenzer', () => {
    expect(texToMathMLInner(String.raw`\max_{j} S_j`)).toContain('<munder><mi>max</mi><mi>j</mi></munder>');
    expect(texToMathMLInner(String.raw`\left. x \right|`)).toBe('<mrow><mi>x</mi><mo fence="true" stretchy="true" symmetric="true">|</mo></mrow>');
  });
  it('wirft bei Syntaxfehlern, safeMathML fällt auf Text zurück', () => {
    expect(() => texToMathML(String.raw`\foo`)).toThrow(/Unbekanntes Makro/);
    expect(() => texToMathML(String.raw`\frac{a}{b`)).toThrow();
    expect(() => texToMathML('x^^2')).toThrow();
    expect(() => texToMathML('a & b')).toThrow();
    expect(safeMathML(String.raw`\foo`)).toBe('<math display="block"><mtext>\\foo</mtext></math>');
  });
  it('Block vs. inline', () => {
    expect(texToMathML('x')).toBe('<math display="block"><mi>x</mi></math>');
    expect(texToMathML('x', 'inline')).toBe('<math><mi>x</mi></math>');
  });
});
