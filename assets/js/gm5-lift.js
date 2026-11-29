/* =====================================================================
   GM5 Practicals 2–7: alignments onto the GRCh38 chromosomes.

   The course VMs align the reads to the whole of chromosomes 2, 3, 4, 8 and
   17. Their indexes (3.4 GB) are too big for a web site, so the BWA and
   Bowtie2 indexes of this site hold only the six course regions, each a
   slice of its chromosome named chrN_START_END. A file next to the index,
   PREFIX.lift.json, gives each slice's chromosome and offset.

   When bwa mem or bowtie2 aligns to such an index, what it writes is moved
   onto the chromosomes before anything else sees it: the slices' @SQ lines
   become the five chromosomes, with their real lengths, and every position
   (POS, PNEXT, and those in the SA and XA tags) becomes a GRCh38 position.
   The alignments themselves are the aligner's own. The terminal says that
   it did this.
   ===================================================================== */
(function () {
  'use strict';
  const MG = window.MG;
  const W = MG.wasm;
  if (!W) return;
  const cache = new Map();

  /** the lift table next to an index prefix, or null */
  async function liftFor(fs, prefix) {
    const tries = [prefix + '.lift.json', prefix.replace(/\.(fa|fasta|fna)(\.gz)?$/, '') + '.lift.json'];
    for (const t of tries) {
      const abs = fs.resolve(t);
      if (!fs.exists(abs) || fs.isDir(abs)) continue;
      const e = fs.get(abs);
      const key = abs + '|' + (e.mtime || 0) + '|' + (e.url || '');
      if (!cache.has(key)) {
        try {
          const j = JSON.parse(await fs.readText(abs));
          const off = new Map(Object.entries(j.slices || {}).map(([k, v]) => [k, { chrom: v[0], off: Number(v[1]) }]));
          cache.set(key, { chroms: j.chromosomes || [], off, file: abs });
        } catch (err) {
          cache.set(key, null);
        }
      }
      return cache.get(key);
    }
    return null;
  }

  // bwa mem's options that take a value (its getopt string)
  const BWA_ARG = new Set('kcvsrtRAEBOEUwLdTQDmINofWxGhyKXHFz'.split(''));
  function bwaIndex(args) {
    if (args[0] !== 'mem') return null;
    let out = null;
    for (let i = 1; i < args.length; i++) {
      const a = args[i];
      if (a === '--') return { idx: args[i + 1], out };
      if (/^-./.test(a)) {
        // -t2, -R'…' (the value glued on), or -t 2
        for (let j = 1; j < a.length; j++) {
          if (BWA_ARG.has(a[j])) {
            const v = j + 1 < a.length ? a.slice(j + 1) : args[++i];
            if (a[j] === 'o') out = v;
            break;
          }
        }
        continue;
      }
      return { idx: a, out };
    }
    return null;
  }
  function bowtie2Index(args) {
    let idx = null, out = null;
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      if (a === '-x' || a === '--index') idx = args[i + 1];
      else if (a === '-S' || a === '--output') out = args[i + 1];
      else if (/^--output=/.test(a)) out = a.slice(9);
    }
    return idx ? { idx, out } : null;
  }

  /* --- moving the SAM text onto the chromosomes --- */
  function liftTag(tag, L) {
    // SA:Z:rname,pos,strand,CIGAR,mapQ,NM;…   XA:Z:rname,[+-]pos,CIGAR,NM;…
    const sa = tag.startsWith('SA:Z:');
    const body = tag.slice(5);
    const parts = body.split(';').map((one) => {
      if (!one) return one;
      const f = one.split(',');
      const o = L.off.get(f[0]);
      if (!o) return one;
      f[0] = o.chrom;
      if (sa) f[1] = String(Number(f[1]) + o.off);
      else {
        const m = /^([+-]?)(\d+)$/.exec(f[1]);
        if (m) f[1] = m[1] + (Number(m[2]) + o.off);
      }
      return f.join(',');
    });
    return tag.slice(0, 5) + parts.join(';');
  }
  function liftLine(line, L, state) {
    if (line.charCodeAt(0) === 64 /* @ */) {
      if (line.startsWith('@SQ\t')) {
        const m = /\tSN:([^\t]+)/.exec(line);
        if (m && L.off.has(m[1])) {
          if (state.sq) return null;
          state.sq = true;
          return L.chroms.map(([c, len]) => `@SQ\tSN:${c}\tLN:${len}`).join('\n') + '\n@CO\tAligned to the six course regions of GRCh38 (slices of chromosomes 2, 3, 4, 8 and 17); every position is a GRCh38 position on the whole chromosome.';
        }
      }
      return line;
    }
    if (!line) return line;
    const f = line.split('\t');
    if (f.length < 11) return line;
    const o = L.off.get(f[2]);
    if (o) {
      f[2] = o.chrom;
      const p = Number(f[3]);
      if (p > 0) f[3] = String(p + o.off);
    }
    const n = f[6] === '=' ? o : L.off.get(f[6]);
    if (f[6] !== '=' && f[6] !== '*' && n) f[6] = n.chrom === f[2] ? '=' : n.chrom;
    if (n) {
      const q = Number(f[7]);
      if (q > 0) f[7] = String(q + n.off);
    }
    for (let k = 11; k < f.length; k++) if (f[k].startsWith('SA:Z:') || f[k].startsWith('XA:Z:')) f[k] = liftTag(f[k], L);
    return f.join('\t');
  }
  /** SAM bytes → lifted SAM bytes, a few megabytes at a time */
  function liftBytes(bytes, L) {
    const dec = new TextDecoder('utf-8');
    const enc = new TextEncoder();
    const out = [];
    const state = { sq: false };
    let at = 0, total = 0;
    const STEP = 8 << 20;
    while (at < bytes.length) {
      let end = Math.min(bytes.length, at + STEP);
      if (end < bytes.length) {
        while (end < bytes.length && bytes[end - 1] !== 10) end++;
      }
      const text = dec.decode(bytes.subarray(at, end));
      const lines = text.split('\n');
      const last = lines.pop(); // (after the final newline: '')
      const done = [];
      for (const l of lines) {
        const r = liftLine(l, L, state);
        if (r != null) done.push(r);
      }
      let chunk = done.join('\n') + (lines.length ? '\n' : '');
      if (last) {
        const r = liftLine(last, L, state);
        if (r != null) chunk += r;
      }
      const b = enc.encode(chunk);
      out.push(b);
      total += b.length;
      at = end;
    }
    const all = new Uint8Array(total);
    let o = 0;
    for (const b of out) {
      all.set(b, o);
      o += b.length;
    }
    return all;
  }
  MG.gm5 = MG.gm5 || {};
  MG.gm5.liftBytes = liftBytes;

  const run0 = W._run.bind(W);
  W._run = async function (ctx, program, args, opts = {}) {
    const which = program === 'bwa' ? bwaIndex(args) : program === 'bowtie2-align-s' ? bowtie2Index(args) : null;
    const L = which && which.idx ? await liftFor(MG.app.fs, ctx.fs.resolve(which.idx)) : null;
    const r = await run0(ctx, program, args, opts);
    if (!L || r.code) return r;
    const note = () => ctx.io.note(`${program === 'bwa' ? 'bwa mem' : 'bowtie2'} aligned to the six course regions of this site's index; the terminal has put the alignments onto the GRCh38 chromosomes (see ${MG.app.fs.pretty(L.file)}).`);
    try {
      if (which.out && which.out !== '-') {
        // (the aligner wrote the file itself: -o FILE, -S FILE)
        const abs = ctx.fs.resolve(which.out);
        if (MG.app.fs.exists(abs)) {
          const bytes = await MG.app.fs.readBytes(abs);
          await W.writeBytes(MG.app.fs, abs, liftBytes(bytes, L));
          note();
        }
        return r;
      }
      if (!r.stdoutSize) return r;
      const lifted = liftBytes(await W.readBytes(r.stdoutPath), L);
      await W.cli.fs.writeFile(r.stdoutPath, lifted);
      r.stdoutSize = lifted.length;
      r.parts = null;
      if (!opts.binaryOut) r.stdout = new TextDecoder('utf-8').decode(lifted);
      note();
    } catch (err) {
      console.error(err);
      ctx.io.note('The alignments could not be moved onto the chromosomes: ' + (err && err.message ? err.message : err));
    }
    return r;
  };
})();
