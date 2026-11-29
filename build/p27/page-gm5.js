/* =====================================================================
   GM5 Practicals 2–7: the course folder, the reads, the tabs and the
   commands of these pages.

   ~/GM5_family is laid out as on the course VMs. The reference, its
   indexes, the resources, the pipeline and the Galaxy workflow come with
   the site (they are files of the site, fetched when a program reads
   them). The six FASTQ files of the TRIO-A family are not on the site:
   each person adds the copies they were given, and the page checks them
   against the course's MD5 checksums before putting them in data/proband
   and data/parents. Everything is kept in this browser; nothing is
   uploaded anywhere.

   All the pages of the site share one set of files (the same storePrefix):
   what Practical 2 makes is there in Practical 3. They share Galaxy's
   history and workflows and the AI assistant's settings too.

   Every page has the same tabs. The terminal and a notebook do the same
   work: each page has a notebook of its own in ~/GM5_family/work, whose
   %%bash cells run the practical's commands. The AI tab is the
   workbench's assistant without its agent, and what it sends with a
   question never includes what a command or a cell printed: the files
   come from patients.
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

  /* Galaxy's history and workflows, and the AI assistant's settings, are the same on every page: MG.store keeps
     these keys for the whole site (MG.siteStore), not for one page */
  const SITE_KEYS = new Set(['galaxy', 'galaxy:history', 'ai:settings', 'ai:context']);
  ['get', 'set', 'remove'].forEach((m) => {
    const f0 = store[m].bind(store);
    store[m] = (key, ...rest) => (SITE_KEYS.has(key) ? MG.siteStore[m](key, ...rest) : f0(key, ...rest));
  });

  /* ------------------------------------------------------------------
     the course folder
     ------------------------------------------------------------------ */
  /** the site's course files that are missing from ~/GM5_family are put back (as they come with the site) */
  function ensureCourse(fs) {
    let n = 0;
    for (const d of ['data/proband', 'data/parents', 'reference', 'resources', 'pipeline', 'galaxy']) fs.mkdirp(FAM + '/' + d);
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

  MG.app.PROJECT = HOME; // (Galaxy and the assistant save things relative to this)
  async function setupFs() {
    const fs = new MG.VFS(HOME);
    // (what the browser keeps: the home folder, and the datasets of Galaxy's history in /galaxy)
    await MG.project.restore(fs, [HOME, '/galaxy']);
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
        '',
        'The same programs run in a notebook (the Notebook tab), in a cell whose first line is %%bash, and in Galaxy.',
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
      // (Python or R starts when a cell of its language runs: %%bash cells do not need it)
      await MG.app.nbApp.open(last && MG.app.fs.exists(last) ? last : pageNotebook(), { noStart: true });
    },
    galaxy: (pane) => {
      patchGalaxy();
      MG.app.galaxy = new MG.GalaxyApp(pane.querySelector('#gxRoot'), { fs: MG.app.fs });
    },
    assistant: (pane) => {
      patchAssistant();
      const A = (MG.app.ai = new MG.Assistant(pane.querySelector('#aiRoot'), { notebook: MG.app.nbApp }));
      // (the Notebook tab may be made after the assistant: the assistant looks for it each time)
      Object.defineProperty(A, 'nb', { get: () => MG.app.nbApp, configurable: true });
    }
  };
  MG.page.shown = {
    terminal: (pane, opts) => {
      if (MG.app.term && !(opts && opts.resize) && !window.matchMedia('(max-width: 900px)').matches) MG.app.term.focus();
    },
    editor: () => MG.app.editor && MG.app.editor.shown && MG.app.editor.shown(),
    igv: () => MG.app.igv && MG.app.igv.shown && MG.app.igv.shown(),
    notebook: () => MG.app.nbApp && MG.app.nbApp.shown(),
    galaxy: () => MG.app.galaxy && MG.app.galaxy.shown && MG.app.galaxy.shown()
  };
  MG.page.beforeReset = async () => {
    store.remove('termHistory');
    store.remove('nbOpen');
    // (Galaxy's datasets go with the files; its workflows stay, as the answers do)
    store.remove('galaxy:history');
  };

  /* ------------------------------------------------------------------
     each page's notebook
     ------------------------------------------------------------------ */
  /* ~/GM5_family/work/practical-N.ipynb (start.ipynb on the start page, galaxy.ipynb on the Galaxy page), made the
     first time the Notebook tab opens on the page. Its cells run in its folder, ~/GM5_family/work, where the
     practicals run their commands. */
  const PAGE = document.body.dataset.page || 'page';
  const NB_STEM = /^p\d$/.test(PAGE) ? 'practical-' + PAGE.slice(1) : PAGE;
  function pageNotebook() {
    const fs = MG.app.fs;
    const path = `${FAM}/work/${NB_STEM}.ipynb`;
    if (fs.exists(path)) return path;
    const lang = document.body.dataset.nbLang === 'r' ? 'r' : 'python';
    const intro = [
      `# ${document.body.dataset.title || 'GM5'}`,
      '',
      'This notebook is yours, for this page. It is kept with your files, in `~/GM5_family/work`.',
      '',
      'A cell whose first line is `%%bash` runs terminal commands, so you can do the practical here instead of in the Terminal tab. **Add to notebook** under a box of commands in the instructions puts the commands into a new cell; Shift+Enter runs the cell.',
      '',
      `Each cell starts in the notebook's folder, \`~/GM5_family/work\`, as if it began with \`cd ~/GM5_family/work\`. Other cells are ${lang === 'r' ? 'R' : 'Python'}, which is downloaded the first time such a cell runs.`
    ].join('\n');
    fs.mkdirp(MG.path.dirname(path));
    fs.writeText(path, JSON.stringify(MG.nbformat.make(lang, [{ type: 'markdown', source: intro }, { type: 'code', source: '%%bash\npwd\nls' }]), null, 1));
    return path;
  }

  /* The notebooks' help buttons open the workbench's help pages, which this site does not have: a few words instead */
  const HELP = {
    'h-notebook': ['Notebooks', '<p>A notebook is a list of cells. A code cell runs with Shift+Enter, and what it prints appears under it; a text cell holds notes, written in Markdown. The notebook is saved as you work, as an .ipynb file among your files, and ⋯ downloads it.</p><p>A cell whose first line is <code>%%bash</code> runs terminal commands, with the programs of the Terminal tab, in the notebook\'s folder. The other cells run Python or R, which the page downloads the first time such a cell runs.</p>'],
    'h-python': ['Python here', '<p>Python 3.13 (Pyodide) runs in your browser. The page downloads it the first time a Python cell runs and the browser keeps it, so later it starts in a few seconds. numpy, pandas and matplotlib load when a cell imports them, and <code>%pip install NAME</code> adds other packages.</p><p>Python cannot start the programs of the terminal itself: put the commands in a <code>%%bash</code> cell, or after <code>!</code> in a Python cell.</p>'],
    'h-r': ['R here', '<p>R 4.6 (webR) runs in your browser. The page downloads it the first time an R cell runs and the browser keeps it; <code>library(NAME)</code> downloads a package the first time it is used.</p><p>R cannot start the programs of the terminal itself: put the commands in a <code>%%bash</code> cell.</p>']
  };
  MG.app.showHelp = (id) => {
    const x = HELP[id];
    if (!x) return;
    const m = MG.modal(x[0], x[1] + '<div class="prompt-actions"><span class="grow"></span><button class="btn primary" data-x="ok" type="button">OK</button></div>');
    m.box.querySelector('[data-x="ok"]').addEventListener('click', () => m.close());
  };

  /* ------------------------------------------------------------------
     the AI tab: the workbench's assistant, chat only
     ------------------------------------------------------------------ */
  /* The reads, and every file made from them, come from patients. The workbench's chat sends, with a question, the
     end of what the last terminal commands printed, and what a notebook cell printed; here it sends the commands and
     the error messages only. Its agent, which reads files and sends what its commands print, is not on this site.
     The model is told about this site rather than the workbench. */
  const STARTERS = ['What does the output of samtools flagstat tell me?', 'Why are duplicates marked before variants are called?', 'What is the difference between a gVCF and a VCF?', 'How do I count the variants that passed every filter in a VCF file?'];
  const NOTE_AI = 'The TRIO-A reads come from patients, and so does every file made from them. Ask about commands, error messages and methods; never paste reads, variant records or genotypes here.';
  function siteLines() {
    // (the workbench's lines on Python, R and the internet; its own lines on the terminal's programs and the files are
    // about the workbench, which has many more programs and example data)
    const env = (MG.aiUtil && MG.aiUtil.envLines ? MG.aiUtil.envLines() : []).filter((l) => !/^- (Files|Terminal):/.test(l));
    const T = MG.shellTools || {};
    const v = (n) => (T[n] && T[n].version ? `${n} ${T[n].version}` : n);
    const progs = ['fastp', 'cutadapt', 'seqtk', 'bwa', 'bowtie2', 'samtools', 'mosdepth', 'bcftools', 'bedtools', 'delly', 'jq'].map(v).join(', ');
    env.unshift(`- Terminal: a bash-like shell (pipes, redirection, variables, $( ), loops, functions, here-documents; no background jobs, sudo, apt, conda or docker: the programs are installed already). The programs, the real ones compiled to WebAssembly, each on one thread: ${progs}; the GNU tools (coreutils, grep, sed, gawk, diff, gzip, zcat); snakemake (a browser edition), dot (Graphviz), curl and wget, python and Rscript; nano, less and more; open FILE (shows a file in the Files tab), igv FILE (the Genome browser tab) and download FILE. Not here: GATK, Picard, FastQC, MultiQC, Trimmomatic, FreeBayes, Java.`);
    return env.concat([
      "- Files: the student's files are in ~ (= /home/user), kept in the browser and shared by every page of the site, the terminal, the notebooks, Galaxy and the Files tab. The course folder is ~/GM5_family: data/proband and data/parents hold the six FASTQ files of the TRIO-A family (whole-genome reads of real patients, kept to six regions), which the student added; reference/GRCh38_GM5.fa.gz is GRCh38 chromosomes 2, 3, 4, 8 and 17 with sequence only in the six regions, with BWA and Bowtie2 indexes of the regions (after bwa mem or bowtie2 the site moves the alignments onto the GRCh38 chromosomes); resources/ has regions_GRCh38.bed, dbSNP and the Mills indels of the regions, the TruSeq3-PE-2.fa adapters, GM5_MANE_genes.gff3.gz and PAH_PanelApp_green_genes.txt; pipeline/ is the Snakemake pipeline of Practical 7; galaxy/ has a Galaxy workflow; work/ is the student's working folder, where the practicals run their commands and where the notebooks are.",
      "- The tabs: Terminal; Notebook (Python or R notebooks, one for each page, in ~/GM5_family/work; a cell that begins with %%bash runs terminal commands in the notebook's folder); Files; Genome browser (igv.js with the course reference and its MANE Select genes); Databases (Ensembl, with VEP, and other public databases); Galaxy (a small Galaxy in the page that runs the same programs, with the course reference as a built-in genome); and this assistant, the AI tab.",
      '- The practicals: 2, quality control and trimming with fastp; 3, alignment with BWA-MEM and Bowtie2, and samtools; 4, duplicates (samtools collate, fixmate, sort and markdup), coverage (mosdepth) and the genome browser; 5, variant calling with bcftools mpileup (a gVCF) and bcftools call, and filtering with bcftools filter; 6, annotation with Ensembl VEP through its REST API (curl and jq); 7, a Snakemake pipeline for the parents and the trio analysis with bcftools merge, call and expressions, and Delly for structural variants; and a Galaxy page, where the same analysis runs as a workflow. On the course VM some steps used GATK, Picard, FastQC, MultiQC, Trimmomatic and the desktop IGV, which are not on this site.'
    ]);
  }
  function patchAssistant() {
    const P = MG.Assistant && MG.Assistant.prototype;
    if (!P || P._gm5) return;
    P._gm5 = true;
    const pretty = (p) => (MG.app.fs ? MG.app.fs.pretty(p) : p);
    // the agent's tab and its setting go
    const build0 = P._build;
    P._build = function () {
      build0.call(this);
      if (this.tabBtns && this.tabBtns.agent) this.tabBtns.agent.hidden = true;
    };
    const showTab0 = P.showTab;
    P.showTab = function (k, quiet) {
      return showTab0.call(this, 'chat', quiet);
    };
    const settings0 = P.settingsDialog;
    P.settingsDialog = function (...args) {
      const r = settings0.apply(this, args);
      const cb = document.querySelector('.modal input[data-k="agentWeb"]');
      if (cb && cb.closest('label')) cb.closest('label').hidden = true;
      // the site recommends no service: the list names each one plainly, and none is chosen until the student picks one
      const sel = document.querySelector('.modal select[data-k="provider"]');
      if (sel) {
        const g = sel.querySelector('option[value="gemini"]');
        if (g) g.textContent = 'Google Gemini';
        const saved = MG.siteStore.get('ai:settings', null);
        if (!(saved && saved.provider)) {
          const none = document.createElement('option');
          none.value = '';
          none.textContent = 'Choose a service';
          none.disabled = true;
          sel.insertBefore(none, sel.firstChild);
          none.selected = true;
          sel.dispatchEvent(new Event('change'));
          const box = sel.closest('.ai-set');
          if (box)
            box.addEventListener(
              'click',
              (e) => {
                if (sel.value !== '' || !e.target.closest('[data-x="test"], [data-x="save"]')) return;
                e.stopPropagation();
                const out = box.querySelector('.ai-test-out');
                if (out) out.textContent = 'Choose a service first.';
              },
              true
            );
        }
      }
      return r;
    };
    // (the workbench's answer to a notebook's Explain button, when no model is connected, names one service)
    const bubble0 = P.addBubble;
    P.addBubble = function (role, text, ...rest) {
      if (typeof text === 'string') text = text.replace(' (Google Gemini has a free tier)', '');
      return bubble0.call(this, role, text, ...rest);
    };
    // what goes with a question: no output of commands or cells
    const ctx0 = P.contextFor;
    P.contextFor = async function (extra = {}) {
      const e = Object.assign({}, extra);
      if (e.error) e.error = Object.assign({}, e.error, { output: String(e.error.error || '') });
      if (e.cell) e.cell = Object.assign({}, e.cell, { output: '' });
      const term = this.ctxOpts.term;
      this.ctxOpts.term = false;
      let text;
      try {
        text = await ctx0.call(this, e);
      } finally {
        this.ctxOpts.term = term;
      }
      if (term && this.lastBench() === 'terminal' && !extra.error && !extra.cell) {
        const recent = ((MG.app.term && MG.app.term.transcript) || []).slice(-3);
        if (recent.length)
          text += MG.user.mask('The last commands in the terminal (what they printed is not sent, as the files on this site come from patients):\n```text\n' + recent.map((x) => `${pretty(x.cwd)}$ ${x.line}${x.code ? `   (exit status ${x.code})` : ''}`).join('\n') + '\n```') + '\n\n';
      }
      return text;
    };
    const ctxRow0 = P.renderCtx;
    P.renderCtx = function () {
      ctxRow0.call(this);
      const t = this.ctxRow.querySelector('label[title^="When you come from the Terminal"]');
      if (t) t.title = 'When you come from the Terminal: your last three commands, without what they printed';
      // (the Networks and IDE tabs of the workbench are not on this site)
      this.ctxRow.querySelectorAll('label[title^="When you come from the Networks"], label[title^="When you come from the IDE"]').forEach((l) => l.remove());
      this.ctxRow.appendChild(h('p.ai-gm5-note', NOTE_AI));
    };
    P.setupCard = function (tab) {
      const b = this.addBubble(
        'assistant',
        [
          '**Connect an AI model to use the assistant.** The site has no AI service of its own, so the assistant needs a key for a service that you choose.',
          '',
          'Click **Connect a model**, choose your service and paste your key. The assistant works with Google Gemini, Anthropic\'s Claude and services that work like OpenAI\'s, and once you choose one the settings say how to connect it. Read the terms of the service you use, in particular what it does with what you send.',
          '',
          'The key stays in this browser tab. It is never saved in a file, and it is sent only to the service you choose. The TRIO-A data come from patients, so never paste reads, variants or genotypes into an AI tool.'
        ].join('\n'),
        { intro: true, tab }
      );
      b.classList.add('ai-setup');
      b.appendChild(this.setupActs());
      return b;
    };
    P.renderSuggestions = function () {
      this.sugg.innerHTML = '';
      if (this.msgs.chat.length) return;
      this.sugg.appendChild(h('span.muted.small', 'Try:'));
      STARTERS.forEach((p) => {
        const b = h('button.chip', { type: 'button', title: 'Put this in the box – change it if you like, then press Enter' }, p);
        b.addEventListener('click', () => {
          this.input.value = p;
          this.input.focus();
        });
        this.sugg.appendChild(b);
      });
    };
    // what the model is told
    P.systemPrompt = function () {
      return [
        'You are the AI assistant of the GM5 practicals site: the practicals of GM5 Bioinformatics, a module of the Cambridge Genomic Medicine Programme, set up as web pages so that students can do them again after the course. The students come from healthcare and the life sciences, and many of them are new to the command line. Everything runs in their web browser; nothing is installed.',
        '',
        'The site:',
        ...siteLines(),
        '',
        'How to answer:',
        '- Be brief, clear and friendly. Explain in plain words what a command or code does and why: the students are learning, so help them understand and do the work themselves.',
        '- Put terminal commands in ```bash blocks, Python in ```python blocks and R in ```r blocks: each block gets a button that puts it into the terminal or a notebook. Use the paths of the course folder (~/GM5_family/…).',
        '- The reads and every file made from them come from real patients. Never ask the student to paste reads, variant records, genotypes or other contents of these files: work from commands, error messages and summaries such as counts. If they paste such data, tell them not to, and do not repeat it.',
        '- Explain methods, outputs and evidence, but leave the conclusions about the family, and any diagnosis, to the student and their course.',
        '- Never invent program options, functions, results or file contents. If you are not sure, say so, and say how to check (PROGRAM --help, man PROGRAM).',
        '- Do not claim to have run commands or seen results that the student has not shown you.'
      ].join('\n');
    };
    P.buildPrompt = async function (question, extra) {
      const q = question || this.input.value.trim() || '[write your question here]';
      const ctx = await this.contextFor(extra || {});
      return [
        'I am revising the GM5 Bioinformatics practicals on a web site that runs in the browser: a bash-like terminal with the programs of the practicals compiled to WebAssembly, notebooks in Python (Pyodide) and R (webR), and a small Galaxy.',
        ...siteLines(),
        '',
        ctx.trim(),
        '',
        'My question: ' + q,
        '',
        'Please answer briefly, explain the commands or code you give, and use only options and functions that really exist.'
      ].join('\n');
    };
  }

  /* ------------------------------------------------------------------
     Galaxy
     ------------------------------------------------------------------ */
  /* Galaxy's welcome page names the workbench's programs and its help pane: here, this site's */
  function patchGalaxy() {
    const P = MG.GalaxyApp && MG.GalaxyApp.prototype;
    if (!P || P._gm5) return;
    P._gm5 = true;
    const home0 = P.showHome;
    P.showHome = function (...args) {
      const r = home0.apply(this, args);
      const ps = Array.from(this.center.querySelectorAll('p'));
      const first = ps.find((p) => /usegalaxy\.org/.test(p.textContent));
      if (first) first.innerHTML = 'This Galaxy works like <b>usegalaxy.org</b> and its sister servers: <b>tools</b> on the left, your <b>history</b> of datasets on the right, forms and results in the middle. Its jobs run the programs of the Terminal – fastp, BWA-MEM, Bowtie 2, samtools, bcftools and the rest – compiled to WebAssembly, in this browser, and its built-in genome is the course reference. The Galaxy page of this site takes you through it.';
      const last = ps.find((p) => /Help pane/.test(p.textContent));
      if (last) last.textContent = 'Your history is kept in this browser, with its files, and every page of the site shows the same one. Download what you want to keep elsewhere.';
      return r;
    };
  }
  const home = (p) => String(p).trim().replace(/^~(?=\/|$)/, HOME);
  /** files → Galaxy's history (the Files tab's "Upload to Galaxy", and the ▶ buttons of the Galaxy page) */
  MG.app.toGalaxy = async (paths) => {
    await MG.app.showWorkbench('galaxy');
    const G = await waitFor(() => MG.app.galaxy, 8000);
    if (G && G.uploadPaths) await G.uploadPaths([].concat(paths).map(home));
  };
  /* ▶ data-gx-upload="~/GM5_family/…,~/GM5_family/…": files into the history */
  MG.actions.gxUpload = async (list) => {
    const paths = String(list).split(',').map(home).filter(Boolean);
    const missing = paths.filter((p) => !MG.app.fs.exists(p));
    if (missing.length) throw new Error(`${missing.map((p) => MG.app.fs.pretty(p)).join(', ')} ${missing.length === 1 ? 'is' : 'are'} not in your files yet. The read files are added on the start page.`);
    await MG.app.toGalaxy(paths);
  };
  /* ▶ data-gx-workflow="~/GM5_family/galaxy/NAME.ga": the workflow into Galaxy's list of workflows, opened in its
     editor (one already there of the same name is opened instead) */
  MG.actions.gxWorkflow = async (path) => {
    const p = home(path);
    await MG.app.showWorkbench('galaxy');
    const G = await waitFor(() => MG.app.galaxy, 8000);
    if (!G) return;
    const w = MG.galaxyUtil.fromGa(JSON.parse(await MG.app.fs.readText(p)));
    const i = G.workflows.findIndex((x) => x.name === w.name);
    if (i >= 0) {
      toast(`You have the workflow <b>${esc(w.name)}</b> already: here it is. (To start again from the course's version, delete yours in Galaxy's list of workflows and import it again.)`, null, 7000);
      return G.showEditor(i);
    }
    G.workflows.push(w);
    G.save();
    toast(`Imported <b>${esc(w.name)}</b> into Galaxy.`, 'ok');
    G.showEditor(G.workflows.length - 1);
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
