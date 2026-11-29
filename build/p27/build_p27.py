#!/usr/bin/env python3
"""Build the GM5 Practicals 2-7 site.

    python3 build/p27/build_p27.py --workbench PATH [OUT_DIR]

PATH is a copy of the Bioinformatics workbench (github.com/comparativechrono/bioinformatics-workbench), from which the
terminal, the notebooks, the Files tab, the genome browser, the Databases tab, Galaxy, the AI assistant and the programs
are taken; it is only read. OUT_DIR is the site: by default the top of this repository. Everything in it is made
afresh, except .git, build/ and README.md.

The other parts come from build/kit (the GM5 kit, which began as the kit of the site of Practical 1) and this folder:
pages/*.html (the text of each page), page-gm5.js, gm5-galaxy.js (what this site's Galaxy adds), and course/ (the
reference, its indexes, the resources, the pipeline and the Galaxy workflow, which go to ~/GM5_family in the browser).
The TRIO-A reads are not part of the site: each person adds their own copies, which the page checks against
checksums.md5.
"""
import gzip
import json
import os
import re
import shutil
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.dont_write_bytecode = True  # (no __pycache__ next to the kit in the repository)
sys.path.insert(0, os.path.join(HERE, '..', 'kit'))
import sitekit as K  # noqa: E402

KEEP = {'.git', 'build', 'README.md'}
COURSE = os.path.join(HERE, 'course')

WB_FILES = [
    'assets/js/core.js', 'assets/js/icons.js', 'assets/js/vfs.js', 'assets/js/shell.js', 'assets/js/shell-lang.js',
    'assets/js/tools-wasm.js', 'assets/js/shell-extra.js', 'assets/js/shell-wb.js', 'assets/js/terminal.js',
    'assets/js/project.js', 'assets/js/kernels.js', 'assets/js/notebook.js', 'assets/js/pysync.js', 'assets/js/pdfview.js',
    'assets/js/editor.js', 'assets/js/assistant.js', 'assets/js/uniprot.js', 'assets/js/pdb.js', 'assets/js/apis.js', 'assets/js/igv-panel.js',
    'assets/js/py-worker.js', 'assets/js/python-worker.mjs', 'assets/js/threads-worker.mjs',
    'assets/py/smk.py',
    'assets/css/app.css', 'assets/css/genomics.css', 'assets/css/wb.css', 'assets/css/nb-ai.css', 'assets/css/pipe.css',
    'assets/vendor/jszip', 'assets/vendor/codemirror', 'assets/vendor/dompurify', 'assets/vendor/marked', 'assets/vendor/igv',
    'assets/vendor/viz', 'assets/vendor/pdfjs', 'assets/vendor/pyflakes',
    'assets/vendor/biowasm/aioli.js', 'assets/vendor/biowasm/LICENSE.txt', 'assets/vendor/biowasm/RUNTIME-PATCHES.txt',
    'assets/vendor/biowasm/execio-source.txt', 'assets/vendor/biowasm/SHA256SUMS',
]
BIOWASM = ['base', 'coreutils', 'gawk', 'grep', 'sed', 'diffutils', 'bwa', 'bowtie2', 'fastp', 'seqtk', 'mosdepth',
           'bedtools', 'jq']
# (SAMtools, bcftools with its plugins, and HTSlib's bgzip, tabix and htsfile: 1.21, from the genomics-wasm project)
GENOMICS = ['htslib', 'samtools', 'bcftools', 'delly', 'cutadapt', 'pyodide']
SCRIPTS = ['config.js', 'core.js', 'icons.js', 'vfs.js', 'shell.js', 'shell-lang.js', 'tools-wasm.js', 'shell-extra.js',
           'shell-wb.js', 'terminal.js', 'gm5-term.js', 'gm5-lift.js', 'md5.js',
           '../vendor/codemirror/codemirror.js', '../vendor/codemirror/python.js', '../vendor/codemirror/r.js',
           '../vendor/codemirror/yaml.js', '../vendor/codemirror/shell.js', '../vendor/codemirror/markdown.js',
           '../vendor/codemirror/javascript.js', '../vendor/codemirror/matchbrackets.js', '../vendor/codemirror/closebrackets.js',
           '../vendor/codemirror/comment.js', '../vendor/dompurify/purify.min.js', '../vendor/marked/marked.min.js',
           'project.js', 'kernels.js', 'notebook.js', 'pysync.js', 'pdfview.js', 'editor.js', 'gm5-data.js', 'gm5-cite.js',
           'gm5-galaxy.js', 'galaxy.js', 'assistant.js', 'uniprot.js', 'pdb.js', 'apis.js', 'igv-panel.js', 'practical.js',
           'page-gm5.js', 'app-gm5.js']

# Every page has the same tabs, in the same order: the terminal and the notebook first, as they do the same work.
TABSET = ['terminal', 'notebook', 'editor', 'igv', 'apis', 'galaxy', 'assistant']
# (file, page id, short title, title, tabs)
PAGES = [
    ('index.html', 'start', 'Start here', 'GM5 Practicals 2 to 7', TABSET),
    ('practical-2.html', 'p2', 'Practical 2', 'Practical 2: quality control of the proband\'s reads', TABSET),
    ('practical-3.html', 'p3', 'Practical 3', 'Practical 3: alignment to the reference genome', TABSET),
    ('practical-4.html', 'p4', 'Practical 4', 'Practical 4: BAM refinement, coverage and IGV', TABSET),
    ('practical-5.html', 'p5', 'Practical 5', 'Practical 5: variant calling and filtering', TABSET),
    ('practical-6.html', 'p6', 'Practical 6', 'Practical 6: annotating variants with Ensembl VEP', TABSET),
    ('practical-7.html', 'p7', 'Practical 7', 'Practical 7: pipelines and trio analysis', TABSET),
    ('galaxy.html', 'galaxy', 'Galaxy', 'Galaxy: the analysis as a workflow', TABSET),
]
PRACTICALS = [p for p in PAGES if p[1].startswith('p')]
# the language of each page's notebook (Practical 4 plots in R; the others use Python, or only %%bash cells)
NB_LANG = {'p4': 'r'}
TABS = {
    'terminal': ('terminal', 'Terminal', 'termRoot'),
    'notebook': ('notebook', 'Notebook', 'nbRoot'),
    'editor': ('folder', 'Files', 'edRoot'),
    'igv': ('genome', 'Genome browser', 'igvRoot'),
    'apis': ('database', 'Databases', 'apiRoot'),
    'galaxy': ('workflow', 'Galaxy', 'gxRoot'),
    'assistant': ('sparkle', 'AI', 'aiRoot'),
}
TAB_TITLE = {'assistant': 'AI assistant'}

# Galaxy's tools are defined inside galaxy.js. This site adds one line to its copy, so that gm5-galaxy.js can add the
# course genome to the tools, the options of the course's commands, and a tool that marks duplicates (see there).
GALAXY_HOOK = ('  const TOOL = new Map(TOOLS.map((t) => [t.id, t]));\n',
               '  if (MG.galaxyExtend) MG.galaxyExtend(TOOLS, { L, int, shq, rgSafe, refuse, TS, DOWNLOAD_EXT }); // (GM5 sites)\n'
               '  const TOOL = new Map(TOOLS.map((t) => [t.id, t]));\n')
# the AI assistant's settings, taken from the workbench's config.js
AI_KEYS = ['liveProvider', 'geminiModel', 'geminiFallbackModels', 'aiWaitSeconds', 'anthropicModel']

CONFIG = """/* =====================================================================
   Settings of the GM5 Practicals 2-7 site.
   ===================================================================== */
window.MG_CONFIG = {
  /* the prefix of what the pages keep in the browser (files, answers, settings): all the pages of this site share
     their files; sites on the same web address (github.io) must each have their own */
  storePrefix: 'gm5p27',
  hostname: 'gm5',
  biowasmBase: 'assets/vendor/biowasm',
  threadsBase: 'assets/vendor/genomics-wasm/',
  /* Python and R for the notebooks and for snakemake (loaded from these addresses when first used) */
  pyodideBase: 'https://cdn.jsdelivr.net/pyodide/v0.29.5/full/',
  pythonPreload: [],
  webrBase: 'https://webr.r-wasm.org/v0.6.0/',
  rRepos: ['https://repo.r-wasm.org', 'https://cran.r-universe.dev'],
  zipName: 'GM5_family-files',
  afreshNote: 'the read files, your results and the datasets of your Galaxy history included',
  storageWarnMB: 2500,

  /* The AI assistant (the AI tab: its chat; the agent is not on this site). Each person enters a key of their own in
     the assistant's settings; it is kept in the browser tab, never in this file or on the server. The service offered
     first ('gemini', 'anthropic' or 'openai') and the model of each, as in the Bioinformatics workbench: */
__AI__
};
"""

LICENCE_NOTES = """Licences, sources and build recipes of the bundled programs
===========================================================
This folder belongs to the WebAssembly programs in ../biowasm/ and ../genomics-wasm/. Some of them are under the GNU
General Public License, which asks whoever distributes the programs to offer their source code and build scripts in
the same place; Pyodide, the Python in which Cutadapt runs, is under the Mozilla Public License 2.0.

GPL-3.0.txt                    the GNU General Public License, version 3
Apache-2.0.txt                 the Apache License, version 2.0, for Comlink, which is part of ../biowasm/aioli.js
sources/                       the source code of the GPL programs, as released: coreutils 8.32, diffutils 3.10,
                                 gawk 5.1.0, grep 3.7 and 3.11 and sed 4.8 (GNU), PCRE2 10.42 (BSD, part of the grep
                                 that carries out "grep -P"), Bowtie 2 2.4.2, BWA 0.7.19 with zlib 1.3.1, and
                                 Pyodide 314.0.7 with hiwire (MPL 2.0)
source-archives.json           where each archive came from, its size and SHA-256
biowasm-build/                 the Biowasm recipes (scripts and patches) with which most programs were compiled, from
                                 one pinned commit
biowasm-build-manifest.json    the list of those files, with their addresses and SHA-256
bowtie2-build/                 how Bowtie 2 was compiled
genomics-wasm-build/           how BWA, mosdepth, Delly, Cutadapt (with Pyodide), SAMtools, BCFtools and HTSlib's
                                 bgzip, tabix and htsfile were compiled
diffutils-build/               how diff and cmp (GNU diffutils) were compiled: patch, build script, instructions
grep-perl-build/               how GNU grep 3.11 with PCRE2 10.42 ("grep -P") was compiled
runtime-libraries/             the licences of the libraries that are part of every program (Emscripten's runtime,
                                 musl, LLVM's libraries, zlib, bzip2, liblzma)
local-patches/                 the one-byte change made to the coreutils programs and grep (unbuffered output), and
                                 the day-of-year fix in the loaders of date and gawk
SHA256SUMS                     checksums of everything in this folder

These files come from the Bioinformatics workbench, on which this site is built. Next to each program in
../biowasm/NAME/VERSION/ and ../genomics-wasm/NAME/VERSION/ are its licence, a NOTICE.txt (origin and local changes)
and SHA256SUMS.
"""


def third_party():
    progs = K.third_party_rows(['| fastp |', 'Cutadapt, with', '| seqtk |', '**Bowtie 2**', '**BWA**', 'mosdepth (Nim', 'Delly (`delly`',
                                'SAMtools (`samtools`)', 'BCFtools (`bcftools`', "HTSlib's programs", '| bedtools |', '| jq |', 'GNU coreutils',
                                'GNU Awk', '**GNU grep**', 'GNU grep with PCRE2', '**GNU sed**', 'GNU diffutils', 'Biowasm base module'])
    js = K.third_party_rows(['igv.js (', 'CodeMirror 5 (', 'marked (', 'DOMPurify (', 'JSZip (', 'PDF.js (', '– with it: the Foxit',
                             'Viz.js (', '– Graphviz, compiled', '– Expat, compiled', 'pyflakes ('])
    smk = K.third_party_rows(['`assets/py/smk.py`'])
    head = '| Program | Version | Licence | Folder | Upstream source |\n| --- | --- | --- | --- | --- |'
    jhead = '| Library | Version | Licence | Files |\n| --- | --- | --- | --- |'
    shead = '| File | Imitates | Licence of the real program |\n| --- | --- | --- |'
    nl = chr(10)
    return f"""# Third-party software and data

This site bundles independently licensed programs, libraries and data. Each keeps its own licence: the MIT licence of the Biowasm build framework does not relicense the programs it compiled, and none of these licences applies to the site's own text and code. Keep each component's notices and licence files when copying or redistributing its files.

## Command-line programs (WebAssembly, run in the browser)

These are the real programs, compiled to WebAssembly. Each folder `assets/vendor/biowasm/NAME/VERSION/` or `assets/vendor/genomics-wasm/NAME/VERSION/` holds the program, its licence, a `NOTICE.txt` (origin and local changes) and `SHA256SUMS`. The programs that are under the GNU General Public License have their source code, and the recipes they were built with, in [assets/vendor/licenses](assets/vendor/licenses/) (see its README.txt).

{head}
{nl.join(progs)}

Every `.wasm` file also contains parts of the Emscripten runtime and its C libraries (musl, compiler-rt: MIT; Apache 2.0 with LLVM exception), and, where compressed files are read, zlib (HTSlib also bzip2 and liblzma). Their licences are in [assets/vendor/licenses/runtime-libraries](assets/vendor/licenses/runtime-libraries/). The changes made to the programs and to the Aioli runner are listed in [assets/vendor/biowasm/RUNTIME-PATCHES.txt](assets/vendor/biowasm/RUNTIME-PATCHES.txt) and in each program's `NOTICE.txt`.

## JavaScript libraries (bundled)

{jhead}
{nl.join(js)}

## Loaded at run time, not bundled

- **Pyodide 0.29.5** (MPL 2.0), CPython 3.13 compiled to WebAssembly, is downloaded by the browser from the jsDelivr CDN (`https://cdn.jsdelivr.net/pyodide/v0.29.5/full/`) when `snakemake` first runs or a Python notebook first runs Python code, and then taken from the browser's cache. CPython: PSF licence; the packages a notebook imports keep their own licences (see the [Pyodide package list](https://pyodide.org/en/stable/usage/packages-in-pyodide.html)).
- **webR 0.6.0**, R 4.6.0 compiled to WebAssembly, is downloaded from `https://webr.r-wasm.org/v0.6.0/` when an R notebook first runs R code (Practical 4). The webR binaries are distributed under the GNU GPL 3 (R itself: GNU GPL 2 and 3); webR's JavaScript is MIT-licensed.
- **plotly.js 1.2.0** (MIT) is loaded by fastp's HTML reports from `cdn.plot.ly` to draw their charts.
- The genome browser's **hosted genomes** (such as GRCh38 with its genes) are listed by the IGV team (`igv.org`), and their files come from there and from UCSC. The **Databases** tab and the `curl` commands of Practical 6 use public web services, Ensembl's REST API among them, each under its own terms of use.
- The **AI tab** sends questions to the AI service that each person connects with a key of their own (Google Gemini, Anthropic, or a service that works like OpenAI's), under that service's terms. The site has no key and no AI service of its own.

## Re-implementations written for the workbench

This file contains no code from the program it imitates. Its name, options and messages follow the real program, so that what students learn transfers:

{shead}
{nl.join(smk)}

## The terminal and the page

The terminal, its shell, the notebooks, the Files tab, the genome browser panel, the Databases tab, Galaxy and the AI assistant (`assets/js`, `assets/css`) come from the Bioinformatics workbench (comparativechrono/bioinformatics-workbench). This site's copy of `galaxy.js` has one line added, which hands its list of tools to `gm5-galaxy.js`; `gm5-cite.js` holds the workbench's list of papers to cite, which Galaxy's tool forms show. `gm5-term.js`, `gm5-lift.js`, `md5.js`, `app-gm5.js`, `practical.js`, `page-gm5.js`, `gm5-galaxy.js` and `gm5.css` were written for the GM5 sites; `practical.js` is adapted from the tutorial engine of the genomics practicals (comparativechrono/variant-practicals).

## Data (`data/course/`)

The course files are cut down to the six regions of the practicals. The reads of the TRIO-A family are not part of the site.

| File | What it is | Source | Terms |
| --- | --- | --- | --- |
| `reference/GRCh38_GM5.fa.gz` (+ `.fai`, `.gzi`) | GRCh38 chromosomes 2, 3, 4, 8 and 17, with the sequence of the six regions and N elsewhere | UCSC hg38 | [UCSC conditions of use](https://genome.ucsc.edu/conditions.html); the Genome Reference Consortium's assembly is in the public domain |
| `reference/GRCh38_GM5.fa.gz.{{amb,ann,bwt,pac,sa}}`, `GRCh38_GM5.*.bt2`, `GRCh38_GM5.lift.json` | BWA and Bowtie 2 indexes of the six regions (each gene with 105 kb either side), and their offsets on the chromosomes | made for the site from the sequence above | as above |
| `resources/regions_GRCh38.bed` | the six regions | the course's region list, lifted to GRCh38 with UCSC liftOver | made for the course |
| `resources/dbsnp157_GM5.vcf.gz` (+ `.tbi`) | dbSNP build 157 in the six regions | NCBI dbSNP | public domain (NCBI) |
| `resources/Mills_1000G_indels_GM5.vcf.gz` (+ `.tbi`) | the Mills and 1000 Genomes gold-standard indels in the six regions | GATK resource bundle (Broad Institute) | public |
| `resources/TruSeq3-PE-2.fa` | Illumina TruSeq adapter sequences | Trimmomatic 0.40, unchanged | Oligonucleotide sequences © 2007–2013 Illumina, Inc.; Trimmomatic: GNU GPL 3 |
| `resources/GM5_MANE_genes.gff3.gz`, `GM5_coding_exons.bed` | MANE Select gene models of the protein-coding genes in the regions, and the coding exons of the six genes | Ensembl release 116 | [Ensembl: no restrictions on use](https://www.ensembl.org/info/about/legal/disclaimer.html) |
| `resources/PAH_PanelApp_green_genes.txt` | the 13 green genes of the PanelApp panel for pulmonary arterial hypertension (panel 193, version 4.15) | Genomics England PanelApp | [PanelApp terms](https://panelapp.genomicsengland.co.uk) |
| `pipeline/Snakefile`, `config.yaml` | the pipeline of Practical 7 | written for the course and this site | as the site |
| `galaxy/GM5_reads_to_variants.ga` | the Galaxy workflow of the Galaxy page | written for this site | as the site |
"""

READS = [
    ('TRIO-A_2-1_R1.fastq.gz', 'data/proband', 'proband', 'the proband, read 1'),
    ('TRIO-A_2-1_R2.fastq.gz', 'data/proband', 'proband', 'the proband, read 2'),
    ('TRIO-A_1-1_R1.fastq.gz', 'data/parents', 'parents', 'the mother, read 1'),
    ('TRIO-A_1-1_R2.fastq.gz', 'data/parents', 'parents', 'the mother, read 2'),
    ('TRIO-A_1-2_R1.fastq.gz', 'data/parents', 'parents', 'the father, read 1'),
    ('TRIO-A_1-2_R2.fastq.gz', 'data/parents', 'parents', 'the father, read 2'),
]


def data_js(out):
    sums = {}
    for line in open(os.path.join(HERE, 'checksums.md5')):
        if line.strip():
            s, p = line.split()
            sums[os.path.basename(p)] = s
    reads = [{'name': n, 'dir': d, 'who': w, 'label': l, 'md5': sums[n]} for n, d, w, l in READS]
    course = []
    for root, dirs, files in os.walk(os.path.join(out, 'data/course')):
        dirs.sort()
        for f in sorted(files):
            p = os.path.join(root, f)
            course.append({'p': os.path.relpath(p, os.path.join(out, 'data/course')), 's': os.path.getsize(p)})
    # the genes of the course regions, for finding them by name in the genome browser
    genes = {}
    with gzip.open(os.path.join(COURSE, 'resources', 'GM5_MANE_genes.gff3.gz'), 'rt') as fh:
        for line in fh:
            f = line.rstrip('\n').split('\t')
            if len(f) == 9 and f[2] == 'gene':
                name = dict(kv.split('=', 1) for kv in f[8].split(';') if '=' in kv).get('Name')
                if name:
                    genes[name.upper()] = f'{f[0]}:{int(f[3]):,}-{int(f[4]):,}'
    programs = [p for p in BIOWASM + GENOMICS if p not in ('base', 'htslib', 'pyodide')]
    return ('/* The course files of the site (data/course → ~/GM5_family), the six read files that each person adds,\n'
            '   with their MD5 checksums, where the genes of the six regions are, and the programs that come with the\n'
            '   site (Galaxy offers only their tools). Written by the build: do not edit. */\n'
            f'window.GM5_COURSE = {json.dumps(course, separators=(",", ":"))};\n'
            f'window.GM5_READS = {json.dumps(reads, separators=(",", ":"))};\n'
            f'window.GM5_GENES = {json.dumps(genes, separators=(",", ":"))};\n'
            f'window.GM5_PROGRAMS = {json.dumps(programs, separators=(",", ":"))};\n')


def tabs_html(tabs):
    btn = ['        <button class="wb-tab rail-btn" type="button" id="helpRail" title="Show the instructions (Ctrl+\\)" hidden><!--ICON:sidebarOpen--><span>Instructions</span></button>']
    panes = []
    for k, t in enumerate(tabs):
        icon, label, root = TABS[t]
        btn.append(f'        <button class="wb-tab{" on" if k == 0 else ""}" type="button" role="tab" data-wb="{t}" title="{TAB_TITLE.get(t, label)}"><!--ICON:{icon}--><span class="lbl">{label}</span><span class="dot"></span></button>')
        panes.append(f'        <div class="wb-pane" data-wb="{t}"{" hidden" if k else ""}><div id="{root}"></div></div>')
    return '\n'.join(btn), '\n'.join(panes)


def config_js():
    """the site's config.js, with the AI assistant's settings of the workbench's config.js"""
    src = open(os.path.join(K.WB, 'assets/js/config.js'), encoding='utf-8').read()
    lines = []
    for key in AI_KEYS:
        m = re.search(rf'^\s*{key}:\s*(.+?),?\s*$', src, re.M)
        if not m:
            raise SystemExit(f"the workbench's config.js has no {key}")
        lines.append(f'  {key}: {m.group(1)}')
    return CONFIG.replace('__AI__', ',\n'.join(lines))


def cite_js():
    """the papers to cite, which Galaxy's tool forms show: window.WB_CITATIONS, as the workbench's page has it"""
    page = open(os.path.join(K.WB, 'index.html'), encoding='utf-8').read()
    m = re.search(r'^window\.WB_CITATIONS = (\{.*?\});</script>', page, re.M)
    if not m:
        raise SystemExit("the workbench's index.html has no window.WB_CITATIONS")
    json.loads(m.group(1).replace('<\\/', '</'))  # (it is JSON)
    return ('/* The papers to cite for each program, shown at the end of Galaxy\'s tool forms: taken from the Bioinformatics\n'
            '   workbench (its build/citations.json), as its page has them. Written by the build: do not edit. */\n'
            f'window.WB_CITATIONS = {m.group(1)};\n')


def copy_galaxy(out):
    """galaxy.js of the workbench, with the line that lets gm5-galaxy.js add to its tools"""
    src = open(os.path.join(K.WB, 'assets/js/galaxy.js'), encoding='utf-8').read()
    old, new = GALAXY_HOOK
    if src.count(old) != 1:
        raise SystemExit("galaxy.js has changed: the line that builds its map of tools is not there once (see GALAXY_HOOK)")
    open(os.path.join(out, 'assets/js/galaxy.js'), 'w', encoding='utf-8').write(src.replace(old, new))


def page(fname, pid, short, title, tabs):
    content = open(os.path.join(HERE, 'pages', fname), encoding='utf-8').read()
    scripts = '\n'.join(f'<script src="assets/js/{s}"></script>' if not s.startswith('../') else f'<script src="assets/{s[3:]}"></script>' for s in SCRIPTS)
    tb, tp = tabs_html(tabs)
    def link(f, s, t):
        on = f == fname
        label = 'Start' if f == 'index.html' else s.split()[-1]
        return (f'<a class="pn-link{" on" if on else ""}" href="{f}" title="{t}"'
                f'{" aria-current=\"page\"" if on else ""} aria-label="{t}">{label}</a>')
    nav = link(PAGES[0][0], PAGES[0][2], 'Start here: adding the reads, the tabs, and how this site differs from the course VM')
    nav += '<span class="pn-lead">Practical</span>' + ''.join(link(f, s, t) for f, _, s, t, _ in PRACTICALS)
    nav += '<span class="pn-gap" aria-hidden="true"></span>' + ''.join(link(f, s, t) for f, p, s, t, _ in PAGES if p == 'galaxy')
    return f"""<!doctype html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{'GM5 Practicals 2 to 7' if pid == 'start' else 'GM5 ' + title}</title>
<meta name="description" content="GM5 Bioinformatics: the practicals from the proband's reads to the trio analysis, in a terminal, notebooks and Galaxy that run in your browser, for revision after the course.">
<link rel="icon" href="{K.FAVICON}">
<link rel="stylesheet" href="assets/vendor/codemirror/codemirror.css">
<link rel="stylesheet" href="assets/css/app.css">
<link rel="stylesheet" href="assets/css/genomics.css">
<link rel="stylesheet" href="assets/css/nb-ai.css">
<link rel="stylesheet" href="assets/css/pipe.css">
<link rel="stylesheet" href="assets/css/wb.css">
<link rel="stylesheet" href="assets/css/gm5.css">
</head>
<body class="gm5 gm5-27 has-ai" data-page="{pid}" data-title="{title}" data-answers="show" data-nb-lang="{NB_LANG.get(pid, 'python')}">
<div class="app">

  <header class="topbar">
    <button class="tbtn top-toggle" id="helpToggle" type="button" title="Show or hide the instructions (Ctrl+\\)" aria-controls="helpPane" aria-expanded="true"><!--ICON:sidebar--></button>
    <a class="brand" href="index.html" title="GM5 Practicals 2 to 7: start here">
      {K.BRAND_SVG}
      <div>
        <div class="brand-title">GM5 Practicals 2 to 7</div>
        <div class="brand-sub">{title if pid != 'start' else 'From a patient\'s reads to a diagnosis'}</div>
      </div>
    </a>
    <nav class="page-nav" aria-label="The practicals">{nav}</nav>
    <div class="spacer"></div>
    <div class="progress-wrap" title="Steps and questions done on this page (saved in this browser)"><span class="progress-label">0% done</span><div class="progress"><i></i></div></div>
    <span class="store-status" id="storeStatus" title="Your files are kept in this browser, on this computer"></span>
    <button class="btn" id="answersBtn" type="button" title="Download or copy your answers"><!--ICON:download--><span>My answers</span></button>
    <button class="btn" id="userBtn" type="button" title="Your name in the terminal"><!--ICON:user--><span class="user-name">user</span></button>
    <button class="btn" id="projectBtn" type="button" title="Download all your files, add files, or start afresh"><!--ICON:folder--><span>My files</span></button>
    <button class="btn" id="fullBtn" type="button" title="Full screen"><!--ICON:expand--><span>Full screen</span></button>
  </header>

  <div class="main">
    <aside class="tut help-pane" id="helpPane" aria-label="Instructions">
      <nav class="ch-nav" aria-label="Chapters"><button class="icon-btn help-collapse" id="helpCollapse" type="button" title="Hide the instructions, so that the workbench fills the window (Ctrl+\\)"><!--ICON:sidebarClose--></button></nav>
{content}
    </aside>

    <div class="splitter" role="separator" aria-orientation="vertical" title="Drag to change the width; double-click to reset it"></div>

    <section class="bench" aria-label="Workbench">
      <div class="wb-tabs" role="tablist">
{tb}
      </div>
      <div class="wb-body">
{tp}
      </div>
    </section>
  </div>
</div>

<noscript><p style="padding:20px">This page needs JavaScript.</p></noscript>

{scripts}
</body>
</html>
"""


def main():
    args = sys.argv[1:]
    if '--workbench' not in args or args.index('--workbench') + 1 >= len(args):
        raise SystemExit(__doc__)
    i = args.index('--workbench')
    K.WB = os.path.abspath(args[i + 1])
    del args[i:i + 2]
    if not os.path.exists(os.path.join(K.WB, 'assets/js/terminal.js')):
        raise SystemExit(f'{K.WB} is not a copy of the Bioinformatics workbench')
    out = os.path.abspath(args[0]) if args else os.path.abspath(os.path.join(HERE, '..', '..'))
    os.makedirs(out, exist_ok=True)
    for name in os.listdir(out):
        if name in KEEP:
            continue
        p = os.path.join(out, name)
        shutil.rmtree(p) if os.path.isdir(p) and not os.path.islink(p) else os.remove(p)
    for rel in WB_FILES:
        K.copy(rel, out)
    for t in BIOWASM:
        K.copy('assets/vendor/biowasm/' + t, out)
    for t in GENOMICS:
        K.copy('assets/vendor/genomics-wasm/' + t, out)
    for f in ['gm5-term.js', 'gm5-lift.js', 'md5.js', 'app-gm5.js', 'practical.js']:
        K.copy('js/' + f, out, K.KIT, 'assets/js/' + f)
    K.copy('css/gm5.css', out, K.KIT, 'assets/css/gm5.css')
    K.copy('serve.py', out, K.KIT, 'serve.py')
    K.copy('page-gm5.js', out, HERE, 'assets/js/page-gm5.js')
    K.copy('gm5-galaxy.js', out, HERE, 'assets/js/gm5-galaxy.js')
    copy_galaxy(out)
    open(os.path.join(out, 'assets/js/gm5-cite.js'), 'w', encoding='utf-8').write(cite_js())
    open(os.path.join(out, 'assets/js/config.js'), 'w', encoding='utf-8').write(config_js())
    shutil.copytree(COURSE, os.path.join(out, 'data/course'))
    open(os.path.join(out, 'assets/js/gm5-data.js'), 'w').write(data_js(out))
    for spec in PAGES:
        if not os.path.exists(os.path.join(HERE, 'pages', spec[0])):
            print('(no page yet:', spec[0], ')')
            continue
        open(os.path.join(out, spec[0]), 'w', encoding='utf-8').write(K.with_icons(page(*spec)))
    K.licenses(out, ['coreutils', 'diffutils', 'gawk', 'grep', 'sed', 'bowtie2', 'bwa', 'mosdepth', 'delly', 'cutadapt', 'pyodide'], LICENCE_NOTES)
    open(os.path.join(out, 'THIRD_PARTY.md'), 'w', encoding='utf-8').write(third_party())
    open(os.path.join(out, '.nojekyll'), 'w').close()
    K.check_links(out)
    n = sum(len(fs) for r, _, fs in os.walk(out) if '/.git' not in r)
    size = sum(os.path.getsize(os.path.join(r, f)) for r, _, fs in os.walk(out) if '/.git' not in r for f in fs)
    print(f'built {out}: {n} files, {size / 1e6:.1f} MB')


if __name__ == '__main__':
    main()
