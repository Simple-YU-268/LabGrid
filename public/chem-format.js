/* Plain-text chemical notation. No markup, dependencies or network calls. */
(function (root) {
  'use strict';
  const plain = '0123456789+-=()';
  const lower = '₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎';
  const upper = '⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾';
  const source = plain + lower + upper + '０１２３４５６７８９＋－＝（）';
  function script(text, chars) {
    return String(text ?? '').replace(/[0-9+\-=()₀-₎⁰¹²³⁴-⁾０-９＋－＝（）−]/gu, c => {
      const i = source.indexOf(c === '−' ? '-' : c);
      return i < 0 ? c : chars[i % plain.length];
    });
  }
  const sub = text => script(text, lower);
  const sup = text => script(text, upper);
  const elements = new Set(('H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn Fr Ra Ac Th Pa U Np Pu Am Cm Bk Cf Es Fm Md No Lr Rf Db Sg Bh Hs Mt Ds Rg Cn Nh Fl Mc Lv Ts Og').split(' '));
  const common = /^(?:(?:H|N|O|F|Cl|Br|I)2|O3|P4|S8|C60|C70)$/;
  const unquote = s => s.replace(/_\{([0-9]+)\}|_([0-9]+)/g, (_, a, b) => sub(a || b))
    .replace(/\^\{([0-9+\-−]+)\}|\^([0-9+\-−]+)/g, (_, a, b) => sup(a || b));
  const pairs = { '(': ')', '[': ']', '{': '}', '（': '）' };
  function formula(raw, labeled) {
    // Unicode sub/superscripts and explicitly marked digits take precedence.
    let core = unquote(raw);
    const lead = core.match(/^(?:[1-9][0-9]*(?:\.[0-9]+)?|0\.[0-9]+)?[⁰¹²³⁴⁵⁶⁷⁸⁹]*/)[0];
    core = core.slice(lead.length);
    let charge = '';
    const explicit = core.match(/[⁰¹²³⁴⁵⁶⁷⁸⁹]+[⁺⁻+−-]?$|[⁺⁻]+$/);
    const sign = core.match(/[+−-]+$/);
    if (explicit) {
      charge = sup(explicit[0]);
      core = core.slice(0, -explicit[0].length);
    } else if (sign) {
      charge = sup(sign[0]);
      core = core.slice(0, -sign[0].length);
      // For a single element or a bracketed complex, digits before a sign
      // normally give charge. Molecular ions can specify O2^+ or O₂+.
      if (charge.length === 1 && /^(?:[A-Z][a-z]?|\[.+\])[1-9][0-9]*$/.test(core)) {
        const n = core.match(/[0-9]+$/)[0];
        core = core.slice(0, -n.length);
        charge = sup(n) + charge;
      }
    }
    if (!core) return null;
    // A single letter and number often identify a well or a sample.
    if (!charge && /^[A-Z][a-z]?\d+$/.test(core) && (labeled || !common.test(core))) return null;
    if (core === 'D2O') return lead + 'D₂O' + charge;
    let out = '', atom = false, any = false;
    const stack = [];
    for (let i = 0; i < core.length;) {
      const ch = core[i];
      if (pairs[ch]) {
        stack.push(pairs[ch]);
        out += ch;
        atom = false;
        i++;
      } else if (/[)\]}）]/.test(ch)) {
        if (!atom || stack.pop() !== ch) return null;
        out += ch;
        i++;
      } else if (/[A-Z]/.test(ch)) {
        const el = ch + (/[a-z]/.test(core[i+1] || '') ? core[i+1] : '');
        if (!elements.has(el)) return null;
        out += el;
        atom = any = true;
        i += el.length;
      } else {
        if (!atom || !/[0-9₀-₉]/.test(ch)) return null;
        let j = i + 1;
        while (j < core.length && /[0-9₀-₉]/.test(core[j])) j++;
        if (ch === '0' || ch === '₀') return null;
        out += sub(core.slice(i,j));
        i = j;
      }
    }
    return any && !stack.length ? lead + out + charge : null;
  }
  function token(s, labeled) {
    // Retain ordinary punctuation rather than consuming it as an abbreviation.
    if (s.endsWith('.')) return tokenCore(s.slice(0,-1), labeled) + '.';
    return tokenCore(s, labeled);
  }
  function tokenCore(s, labeled) {
    if (!/[A-Z]/.test(s) || !/[0-9+⁺⁻−-]/.test(s)) return s;
    // Only parse an entire candidate. Never salvage isolated pieces of an ID.
    const pieces = s.split(/^[0-9]+\./.test(s)
      ? /([·⋅∙]|\+(?=[A-Z[(]))/
      : /([·⋅∙]|\.(?=[1-9]\d*H2O$)|\+(?=[A-Z[(]))/);
    let output = '';
    for (let i=0; i<pieces.length; i++) {
      if (i%2) { output += pieces[i]; continue; }
      const piece = formula(pieces[i], labeled);
      if (piece === null) return s;
      output += piece;
    }
    return output;
  }
  function format(text) {
    return String(text ?? '').replace(/[A-Za-z0-9+.^_\-−‐‑–—()[\]{}·⋅∙₀-₉⁰¹²³⁴-⁹⁺⁻（）]+/gu,
      (s, pos, all) => {
        const before = all.slice(Math.max(0, pos-50), pos);
        const labeled = /(?:样品|样本|编号|孔位|批次|标签|孔号|sample|well|batch|ID|#)[ :：#]*(?:[a-zA-Z]\d+[、,，/ ]*)*$/i.test(before);
        return token(s, labeled);
      });
  }
  root.ChemFormat = Object.freeze({format,sub,sup});
})(typeof window !== 'undefined' ? window : globalThis);
