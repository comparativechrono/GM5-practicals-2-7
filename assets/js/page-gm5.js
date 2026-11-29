/* =====================================================================
   GM5 Practicals 2–7: the course folder, the reads, the tabs and the
   commands of these pages.

   ~/GM5_family is laid out as on the course VMs. The reference, its
   indexes, the resources and the pipeline come with the site (they are
   files of the site, fetched when a program reads them). The six FASTQ
   files of the TRIO-A family are not on the site: each person adds the
   copies they were given, and the page checks them against the course's
   MD5 checksums before putting them in data/proband and data/parents.
   Everything is kept in this browser; nothing is uploaded anywhere.

   All the pages of the site share one set of files (the same storePrefix):
   what Practical 2 makes is there in Practical 3.
   ===================================================================== */
(function () {
  'use strict';
  const MG = window.MG;
  const { h, esc, bus, toast, store, $, $$ } = MG;
  const CFG = MG.config;
  const B = MG.shellBuiltins;
  MG.app = MG.app || {};
  MG.page = MG.page || {};
  MG.actions = MG.actions || {};
  MG.checks = MG.checks || {};
  MG.gm5 = MG.gm5 || {};

  const HOME = '/home/user';
  const FAM = HOME + '/GM5_family';
  MG.app.HOME = HOME;
  MG.gm5.FAM = FAM;
  const abs = (u) => new URL(u, location.href).href;
  const COURSE = window.GM5_COURSE || []; // [{p, s}]: files of data/course/, which go to ~/GM5_family/p
  const COURSE_TIME = Date.parse('2026-11-23T09:00:00Z');
  const READS = window.GM5_READS || []; // [{name, dir, md5, who}]

  /* ------------------------------------------------------------------
     one name for the person on every page of the site
     ------------------------------------------------------------------ */
  const SHARED = (CFG.storePrefix || 'gm5') + ':shared:userName';
  try {
    const shared = localStorage.getItem(SHARED);
    if (shared && store.get('userName', null) == null) store.set('userName', JSON.parse(shared));
  } catch (e) {
    /* (no storage) */
  }
  bus.on('user:name', ({ name }) => {
    try {
      if (name === MG.user.DEFAULT) localStorage.removeItem(SHARED);
      else localStorage.setItem(SHARED, JSON.stringify(name));
    } catch (e) {
      /* (no storage) */
    }
  });

  /* ------------------------------------------------------------------
     the course folder
     ------------------------------------------------------------------ */
  /** the site's course files that are missing from ~/GM5_family are put back (as they come with the site) */
  function ensureCourse(fs) {
    let n = 0;
    for (const d of ['data/proband', 'data/parents', 'reference', 'resources', 'pipeline']) fs.mkdirp(FAM + '/' + d);
    for (const f of COURSE) {
      const path = FAM + '/' + f.p;
      if (fs.exists(path)) continue;
      fs.mkdirp(MG.path.dirname(path));
      fs.put(path, { kind: 'url', url: abs('data/course/' + f.p), size: f.s, mtime: COURSE_TIME });
      n++;
    }
    return n;
  }
  MG.gm5.ensureCourse = () => ensureCourse(MG.app.fs);

  async function setupFs() {
    const fs = new MG.VFS(HOME);
    await MG.project.restore(fs, [HOME]);
    fs.cwd = fs.isDir(FAM + '/work') ? FAM + '/work' : HOME;
    MG.project.watch(fs);
    ensureCourse(fs);
    return fs;
  }

  /* ------------------------------------------------------------------
     the reads: added from the person's computer, checked, named as on the VMs
     ------------------------------------------------------------------ */
  const readPath = (r) => `${FAM}/${r.dir}/${r.name}`;
  MG.gm5.readsPresent = (who) => READS.filter((r) => !who || r.who === who).every((r) => MG.app.fs && MG.app.fs.exists(readPath(r)));
  async function addReadFiles(files, report) {
    const fs = MG.app.fs;
    const done = [], refused = [];
    for (const file of files) {
      report && report(`Checking ${file.name}…`);
      let sum;
      try {
        sum = await MG.md5(file, (f) => report && report(`Checking ${file.name}: ${Math.round(f * 100)}%`));
      } catch (e) {
        refused.push({ file, why: 'it could not be read' });
        continue;
      }
      const r = READS.find((x) => x.md5 === sum);
      if (!r) {
        refused.push({ file, why: `its MD5 checksum (${sum}) is not that of any of the six course files` });
        continue;
      }
      fs.mkdirp(MG.path.dirname(readPath(r)));
      fs.put(readPath(r), { kind: 'blob', blob: file, size: file.size, mtime: file.lastModified || Date.now(), fresh: true });
      done.push({ file, r });
    }
    await MG.project.flush();
    bus.emit('gm5:reads', { added: done.map((x) => x.r.name) });
    return { done, refused };
  }
  MG.gm5.addReadFiles = addReadFiles;

  /* the box that shows the reads and takes new ones: <div class="gm5-reads"></div> */
  function renderReads() {
    $$('.gm5-reads').forEach((box) => {
      const want = box.dataset.who ? box.dataset.who.split(',') : null;
      const list = READS.filter((r) => !want || want.includes(r.who));
      const fs = MG.app.fs;
      box.innerHTML = '';
      const ul = h('ul.reads-list');
      for (const r of list) {
        const ok = fs.exists(readPath(r));
        const e = ok ? fs.get(readPath(r)) : null;
        ul.appendChild(h('li' + (ok ? '.ok' : '.missing'), { title: `~/GM5_family/${r.dir}/${r.name}` }, h('span.rl-mark', { html: MG.icon(ok ? 'check' : 'x') }), h('code', r.name), h('span.rl-who', `${r.label}, in ${r.dir}`), ok ? h('span.rl-size', MG.humanSize(fs.size(e)) + 'B') : h('span.rl-size', 'not added yet')));
      }
      box.appendChild(ul);
      const all = list.every((r) => fs.exists(readPath(r)));
      const msg = h('p.reads-msg', { 'aria-live': 'polite' });
      const input = h('input', { type: 'file', multiple: true, accept: '.gz,.fastq,.fq', style: { display: 'none' } });
      const pick = h('button.btn' + (all ? '' : '.primary'), { type: 'button', html: MG.icon('upload') + `<span>${all ? 'Add the files again' : 'Add the read files from my computer'}</span>` });
      const drop = h('div.reads-drop', pick, h('span.muted', ' or drop them here'));
      const go = async (files) => {
        if (!files.length) return;
        pick.disabled = true;
        const res = await addReadFiles(files, (t) => (msg.textContent = t));
        pick.disabled = false;
        const parts = [];
        if (res.done.length) parts.push(`Added ${res.done.map((x) => x.r.name).join(', ')}.`);
        res.refused.forEach((x) => parts.push(`${x.file.name} was not added: ${x.why}.`));
        renderReads();
        const m2 = box.querySelector('.reads-msg');
        if (m2) m2.textContent = parts.join(' ');
      };
      pick.addEventListener('click', () => input.click());
      input.addEventListener('change', () => go(Array.from(input.files || [])));
      drop.addEventListener('dragover', (e) => {
        e.preventDefault();
        drop.classList.add('over');
      });
      drop.addEventListener('dragleave', () => drop.classList.remove('over'));
      drop.addEventListener('drop', (e) => {
        e.preventDefault();
        drop.classList.remove('over');
        go(Array.from((e.dataTransfer && e.dataTransfer.files) || []));
      });
      box.append(drop, input, msg);
    });
  }
  MG.gm5.renderReads = renderReads;
  bus.on('practical:ready', renderReads);
  /* a step that needs the reads: data-check="reads:proband" (or parents, or all) */
  MG.checks.reads = (type, d, who) => MG.gm5.readsPresent(who === 'all' ? null : who);
  /* a step that needs a file: data-check="file:~/GM5_family/work/x.bam" */
  MG.checks.file = (type, d, p) => !!MG.app.fs && MG.app.fs.exists(String(p).replace(/^~/, HOME));

  /* ------------------------------------------------------------------
     commands: what this site has instead of the VM's
     ------------------------------------------------------------------ */
  const INSTEAD = {
    fastqc: 'FastQC is not on this site. Practical 2 uses fastp, which writes a quality report too (fastp … -h report.html).',
    multiqc: 'MultiQC is not on this site. Practical 2 compares fastp\'s reports with jq, and the pipeline of Practical 7 writes its own summary table.',
    trimmomatic: 'Trimmomatic is not on this site: it is a Java program. Practical 2 trims with fastp (and cutadapt, in Going further).',
    picard: 'Picard is not on this site: it is a Java program. Practical 4 marks duplicates with samtools markdup.',
    gatk: 'GATK is not on this site: it is a Java program. Practical 4 marks duplicates with samtools markdup, Practical 5 calls and filters variants with bcftools, and Practical 7 genotypes the trio with bcftools.',
    whatshap: 'WhatsHap is not on this site.',
    freebayes: 'freebayes is not on this site. Practical 5 compares the variants that bcftools calls from the BWA-MEM and the Bowtie2 alignments.',
    java: 'There is no Java on this site, and so no GATK, Picard, Trimmomatic or FastQC: the practicals use other programs that do the same jobs.'
  };
  for (const [name, why] of Object.entries(INSTEAD)) {
    B[name] = (ctx) => {
      ctx.err(`bash: ${name}: command not found\n`);
      ctx.io.note(why);
      return 127;
    };
  }
  B.conda = (ctx) => {
    if (/^(activate|deactivate)$/.test(ctx.args[0] || '')) {
      ctx.io.note('There is no conda on this site: the programs are ready to use as they are, so there is nothing to activate.');
      return 0;
    }
    ctx.err('bash: conda: command not found\n');
    ctx.io.note('There is no conda on this site: the programs are ready to use as they are.');
    return 127;
  };
  // the VM's ways of opening a report or a picture: here, the Files tab
  const openIn = (ctx) => {
    const files = ctx.args.filter((a) => !a.startsWith('-') && a !== '&');
    if (!files.length) {
      ctx.io.note(`${ctx.name} opens files here: ${ctx.name} FILE`);
      return 0;
    }
    return B.open(Object.assign({}, ctx, { name: 'open', args: files, argv: ['open', ...files] }));
  };
  if (B.open) ['firefox', 'eog', 'evince', 'display', 'google-chrome', 'chromium'].forEach((n) => (B[n] = openIn));

  /* igv: the genome browser is on the pages of Practicals 3, 4, 5 and 7 */
  const igv0 = B.igv;
  if (igv0) {
    B.igv = (ctx) => {
      if (!$('.wb-pane[data-wb="igv"]') && !ctx.args.some((a) => a === '--help' || a === '-h')) {
        ctx.err('igv: this page has no genome browser\n');
        ctx.io.note('The pages of Practicals 3, 4, 5 and 7 have a Genome browser tab. Your files are the same on every page of the site, so open one of those pages and run the command there.');
        return 1;
      }
      return igv0(ctx);
    };
  }

  /* the programs of this site */
  B.help = (ctx) => {
    const v = (MG.wasm && MG.wasm.versions) || {};
    const row = (name, text) => '  ' + name.padEnd(26) + text;
    ctx.out(
      [
        'The programs of this terminal. They run in your browser, on your computer.',
        '(man NAME shows examples; NAME --help, or NAME on its own, lists the options.)',
        '',
        'Reads, alignments and variants:',
        row(`fastp ${v.fastp || ''}`, 'quality control and trimming of FASTQ files, with an HTML and a JSON report'),
        row('cutadapt', 'remove adapter sequence'),
        row(`seqtk ${v.seqtk || ''}`, 'FASTQ and FASTA files: convert, sample, count'),
        row(`bwa ${v.bwa || ''}`, 'align short reads: bwa mem'),
        row(`bowtie2 ${v.bowtie2 || ''}`, 'align short reads'),
        row(`samtools ${v.samtools || ''}`, 'view, sort, index, flagstat, stats, markdup, depth, faidx …'),
        row(`mosdepth ${v.mosdepth || ''}`, 'read depth over regions'),
        row(`bcftools ${v.bcftools || ''}`, 'mpileup, call, merge, view, query, filter, norm, isec, annotate, csq, stats …'),
        row(`bedtools ${v.bedtools || ''}`, 'compare and combine BED, VCF and BAM files by position'),
        row('delly', 'structural variants from paired and split reads: delly sr'),
        '',
        'Pipelines, the web and the rest:',
        row('snakemake', 'run a Snakemake pipeline: snakemake -n, snakemake --cores 1, --dag'),
        row('dot', 'draw a graph: dot -Tpng graph.dot > graph.png'),
        row(`jq ${v.jq || ''}`, 'read JSON: jq .summary report.json'),
        row('curl, wget', 'download from web services that allow it, such as Ensembl'),
        row('open FILE', 'show a file in the Files tab (a report, a picture, a table)'),
        row('igv FILE…', 'show BAM, VCF and BED files in the Genome browser tab'),
        row('download FILE', 'save a file or a folder from here to your computer'),
        '',
        'The GNU text tools: cat less more head tail wc sort uniq cut paste tr grep sed awk diff zcat gzip …',
        'Files: ls cd pwd mkdir cp mv rm touch tree find du chmod ln, and nano FILE to edit a file.',
        'Keys: Tab completes a name, ↑ and ↓ bring back earlier commands, Ctrl+C stops a command, Ctrl+L clears.',
        ''
      ].join('\n')
    );
    return 0;
  };

  /* ------------------------------------------------------------------
     the page
     ------------------------------------------------------------------ */
  MG.page.firstBench = 'terminal';
  MG.page.init = async function () {
    const fs = (MG.app.fs = await setupFs());
    MG.app.term = new MG.TerminalUI(document.getElementById('termRoot'), {
      fs,
      hostname: CFG.hostname || 'gm5',
      env: {},
      askAI: false,
      welcome: 'This is a Linux terminal (bash) running in your browser, with the programs of the practicals. Your course folder is ~/GM5_family, and your working folder ~/GM5_family/work. Type  help  for the programs.'
    });
    MG.project.persist();
  };
  const once = {};
  const loadOnce = (src) => (once[src] = once[src] || MG.loadScript(src));

  /* The genome browser's own genome is the course reference that comes with the site (the five chromosomes, with
     sequence in the six regions) and the MANE Select genes of the regions: it needs nothing from elsewhere. The
     workbench calls its own genome 'examples', so that name stands for the course genome here. GRCh38 as the IGV
     team hosts it (with all its genes) is in the list too, and needs the internet. */
  const GM5_GENOME = {
    reference: {
      id: 'GRCh38_GM5',
      name: 'GRCh38, the six course regions',
      fastaURL: abs('data/course/reference/GRCh38_GM5.fa.gz'),
      indexURL: abs('data/course/reference/GRCh38_GM5.fa.gz.fai'),
      compressedIndexURL: abs('data/course/reference/GRCh38_GM5.fa.gz.gzi')
    },
    locus: 'chr17:61,452,000-61,486,000',
    tracks: [{ name: 'Genes (MANE Select)', type: 'annotation', format: 'gff3', url: abs('data/course/resources/GM5_MANE_genes.gff3.gz'), displayMode: 'EXPANDED', height: 110, order: 1e6, searchable: true }]
  };
  function patchIGV() {
    const P = MG.IGVPanel && MG.IGVPanel.prototype;
    if (!P || P._gm5) return;
    P._gm5 = true;
    const config0 = P._genomeConfig;
    P._genomeConfig = async function (id) {
      if (id === 'examples') return JSON.parse(JSON.stringify(GM5_GENOME));
      return config0.call(this, id);
    };
    const fill0 = P._fillGenomes;
    P._fillGenomes = function () {
      fill0.call(this);
      const o = this.genomeSel.querySelector('option[value="examples"]');
      if (o) o.textContent = 'GRCh38: the six course regions (comes with this site)';
    };
    /* a gene of the course regions can be found by its name (BMPR2, TBX4 …), in the search box and with igv --locus:
       the gene file names transcripts (BMPR2-201), not genes */
    const GENES = window.GM5_GENES || {};
    const where = (t) => GENES[String(t || '').trim().toUpperCase()] || t;
    const goto0 = P.goto;
    P.goto = function (locus, genome) {
      return goto0.call(this, this.genomeId === 'examples' && !genome ? where(locus) : locus, genome);
    };
    const make0 = P._make;
    P._make = async function (g) {
      const b = await make0.call(this, g);
      if (b && g && g.reference && g.reference.id === 'GRCh38_GM5' && !b._gm5) {
        b._gm5 = true;
        const search0 = b.search.bind(b);
        b.search = (t, ...rest) => search0(where(t), ...rest);
      }
      return b;
    };
  }
  MG.page.lazy = {
    terminal: () => {},
    editor: (pane) => {
      MG.app.editor = new MG.Editor(pane.querySelector('#edRoot'), { fs: MG.app.fs });
    },
    igv: async (pane) => {
      const root = pane.querySelector('#igvRoot');
      root.innerHTML = '<div class="wb-loading"><span class="spinner"></span> Loading the genome browser…</div>';
      await loadOnce('assets/vendor/igv/igv.min.js');
      root.innerHTML = '';
      patchIGV();
      MG.app.igv = new MG.IGVPanel(root, {});
    },
    apis: (pane) => {
      MG.app.apis = new MG.ApiExplorer(pane.querySelector('#apiRoot'));
    },
    notebook: async (pane) => {
      MG.app.nbApp = new MG.NotebookApp(pane.querySelector('#nbRoot'), { fs: MG.app.fs, dir: FAM + '/work' });
      const last = store.get('nbOpen', null);
      if (last && MG.app.fs.exists(last)) await MG.app.nbApp.open(last);
      else await MG.app.nbApp.newNotebook(document.body.dataset.nbLang === 'python' ? 'python' : 'r');
    }
  };
  MG.page.shown = {
    terminal: (pane, opts) => {
      if (MG.app.term && !(opts && opts.resize) && !window.matchMedia('(max-width: 900px)').matches) MG.app.term.focus();
    },
    editor: () => MG.app.editor && MG.app.editor.shown && MG.app.editor.shown(),
    igv: () => MG.app.igv && MG.app.igv.shown && MG.app.igv.shown(),
    notebook: () => MG.app.nbApp && MG.app.nbApp.shown()
  };
  MG.page.beforeReset = async () => {
    store.remove('termHistory');
    store.remove('nbOpen');
  };

  /* fastp's reports draw their charts with a script (plotly, from cdn.plot.ly). The Files tab shows HTML files
     without their scripts; a report that fastp wrote is shown with them, still in a sandbox of its own (no access to
     this page or to what the browser keeps for it). */
  const isFastpReport = (fr) => /<title>fastp report/i.test(fr.srcdoc || '') && /cdn\.plot\.ly\/plotly-[\d.]+\.min\.js/.test(fr.srcdoc || '');
  new MutationObserver((records) => {
    for (const r of records) {
      for (const n of r.addedNodes) {
        if (!(n instanceof Element)) continue;
        const frames = n.matches('iframe.ed-frame') ? [n] : Array.from(n.querySelectorAll('iframe.ed-frame'));
        for (const fr of frames) {
          if (fr.dataset.gm5 || !isFastpReport(fr)) continue;
          fr.dataset.gm5 = '1';
          fr.setAttribute('sandbox', 'allow-scripts');
          fr.srcdoc = fr.srcdoc;
          const note = fr.nextElementSibling;
          if (note && note.classList.contains('ed-note')) note.textContent = 'fastp\'s report. Its charts are drawn by a program that the report fetches from the internet (cdn.plot.ly), so they appear only when you are online.';
        }
      }
    }
  }).observe(document.body, { childList: true, subtree: true });

  /* opening files: the Files tab (a notebook in the Notebook tab, where the page has one) */
  async function waitFor(get, ms = 6000) {
    for (let t = 0; t < ms && !get(); t += 50) await new Promise((r) => setTimeout(r, 50));
    return get();
  }
  MG.app.editFile = async (path, opts = {}) => {
    if (!$('.wb-pane[data-wb="editor"]')) return toast('This page has no Files tab.', 'warn');
    await MG.app.showWorkbench('editor');
    const ed = await waitFor(() => MG.app.editor);
    if (ed) await ed.openFile(path, opts);
  };
  MG.app.openFile = async (path, opts = {}) => {
    const p = MG.app.fs.resolve(path);
    if (!opts.edit && /\.ipynb$/i.test(p) && $('.wb-pane[data-wb="notebook"]')) {
      await MG.app.showWorkbench('notebook');
      return MG.app.nbApp.open(p);
    }
    return MG.app.editFile(p, opts);
  };
  MG.app.revealFile = async (path) => {
    await MG.app.showWorkbench('editor');
    const ed = await waitFor(() => MG.app.editor);
    if (ed && ed.reveal) ed.reveal(MG.app.fs.resolve(path));
  };
  MG.app.igvLoad = async (paths) => {
    await MG.app.showWorkbench('igv');
    const I = await waitFor(() => MG.app.igv, 15000);
    if (I) await I.loadPaths(MG.app.fs, [].concat(paths));
  };
  window.addEventListener('beforeunload', (e) => {
    const ed = MG.app.editor;
    if (ed && ed.dirtyPaths && ed.dirtyPaths().length) {
      e.preventDefault();
      e.returnValue = '';
    }
  });
})();
