// Pair by time, never by subtitle text or array index. Raw ASR rows can
// overlap because YouTube keeps the preceding line in its scrolling window.
(() => {
  'use strict';
  function rows(cues) {
    return cues
      .map((cue, i) => ({
        a: cue.startMs,
        b: Math.min(cue.endMs, cues[i + 1]?.startMs ?? Infinity),
        text: cue.text,
        e: cue.rawEvent,
      }))
      .filter((x) => x.b > x.a);
  }

  // Preserve all characters. Prefer sentence and word boundaries near each weighted cut.
  const segmenter = new Intl.Segmenter('zh-Hant', { granularity: 'word' });
  function splitText(text, weights) {
    const tokens = [...segmenter.segment(text)].map((s) => s.segment);
    let total = weights.reduce((a, b) => a + b, 0),
      pos = 0;
    return weights.map((weight, i) => {
      if (i === weights.length - 1) return tokens.slice(pos).join('');
      const target = (tokens.slice(pos).join('').length * weight) / total;
      total -= weight;
      let best = Infinity,
        cut = pos,
        len = 0;
      for (let k = pos; k < tokens.length - (weights.length - i - 1); k++) {
        len += tokens[k].length;
        if (/^[，。！？；、：,.!?;）」]/.test(tokens[k + 1] || '')) continue;
        const cost =
          Math.abs(len - target) +
          (/^[。！？!?]$/.test(tokens[k]) ? -3 : /^[，；、,]$/.test(tokens[k]) ? -1.5 : 0);
        if (cost < best) {
          cut = k + 1;
          best = cost;
        }
      }
      const part = tokens.slice(pos, cut).join('');
      pos = cut;
      return part;
    });
  }
  function units(x) {
    const segs = x.e.segs;
    if (x.b - x.a < 4300 || !segs.some((s) => s.tOffsetMs > 0)) return [x];
    const out = [];
    let a = x.a,
      text = '';
    for (const s of segs) {
      const t = x.a + s.tOffsetMs;
      if (t - a >= 1700 && x.b - t >= 1100 && text.trim() && (t - a >= 3200 || /[.!?,;]\s*$/.test(text))) {
        out.push({ a, b: t, text: text.trim() });
        a = t;
        text = '';
      }
      text += s.utf8 || '';
    }
    if (text.trim()) out.push({ a, b: x.b, text: text.trim() });
    return out.length ? out : [x];
  }
  function pair(original, translated) {
    const source = rows(original);
    const target = rows(translated);
    const cues = [];
    let cursor = 0;
    function emit(row, translation = '') {
      cues.push({ startMs: row.a, endMs: row.b, text: row.text, translation, key: row.a + '|' + row.text });
    }
    for (let i = 0; i < target.length; i++) {
      const z = target[i];
      while (cursor < source.length && source[cursor].a < z.a - 100) emit(source[cursor++]);
      if (cursor === source.length || source[cursor].a > z.a + 100) continue;
      // Never spread a short translation over a long hole in the source.
      const end = Math.min((target[i + 1]?.a ?? Infinity) - 100, Math.max(z.b, z.a + 10000));
      const chunks = [];
      do {
        const row = source[cursor++];
        for (const part of units(row)) {
          const last = chunks.at(-1);
          if (last && part.a - last.b < 300 && (part.b - last.a < 2400 || last.b - last.a < 900)) {
            last.b = part.b;
            last.text += ' ' + part.text;
          } else chunks.push({ ...part });
        }
      } while (
        cursor < source.length &&
        source[cursor].a < end &&
        source[cursor].a - source[cursor - 1].b <= 650
      );
      // Keep short phrases intact. Longer ones can be split near punctuation
      // in proportion to both spoken duration and source length.
      const weights = chunks.map((x) => Math.sqrt((x.b - x.a) * x.text.length));
      const slices =
        chunks.length > 1 && z.text.length >= 5 * chunks.length ? splitText(z.text, weights) : [];
      if (slices.length && slices.every((s) => s.trim())) {
        chunks.forEach((row, k) => emit(row, slices[k].trim()));
      } else {
        for (const row of chunks) emit(row, z.text);
      }
    }
    while (cursor < source.length) emit(source[cursor++]);
    return cues.some((cue) => cue.translation) ? cues : null;
  }
  globalThis.YTBBIYouTubePair = pair;
})();
