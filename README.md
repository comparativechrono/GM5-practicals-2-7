# GM5 Practicals 2 to 7: from a patient's reads to a diagnosis

These are Practicals 2 to 7 of GM5 Bioinformatics (Cambridge Genomic Medicine Programme), set up as a web site so that students can do them again after the course, when they no longer have the course VM, with a page on running the same analysis in Galaxy. Each page has the instructions on the left and a workbench on the right, with the same tabs on every page: a Linux terminal with the programs of the practicals, a notebook, the Files tab, a genome browser, the Databases tab, Galaxy and an AI assistant. Everything runs in the student's browser, so there is nothing to install.

The site is at **https://comparativechrono.github.io/GM5-practicals-2-7/** once GitHub Pages is switched on (see below). Practical 1 is on a site of its own, [GM5-practical-1](https://github.com/comparativechrono/GM5-practical-1).

| Page | Practical |
| --- | --- |
| `index.html` | Start here: adding the read files, the course folder, how the site differs from the VM |
| `practical-2.html` | Quality control of the proband's reads (fastp) |
| `practical-3.html` | Alignment to the reference genome (BWA-MEM, Bowtie2, samtools) |
| `practical-4.html` | Duplicates, coverage (mosdepth) and the genome browser (igv.js) |
| `practical-5.html` | Variant calling and filtering (bcftools) |
| `practical-6.html` | Annotating variants with Ensembl VEP, through Ensembl's REST API. Written for this site: on the course, this session is run by the Ensembl team |
| `practical-7.html` | A Snakemake pipeline for the parents, then the trio analysis |
| `galaxy.html` | The steps of Practicals 2 to 5 as a Galaxy workflow, run on the proband and compared with the terminal's results, with the family as Going further. Written for this site, as the course has no Galaxy session |

All the pages share one set of files in the student's browser (IndexedDB), so what Practical 2 makes is there in Practical 3; they share Galaxy's history and workflows too. Answers are kept in the browser, and *My answers* downloads them. Nothing is sent to a server, apart from the requests to Ensembl and the other public databases, and the questions a student sends to the AI service they connect.

## The tabs

Every page has the same seven tabs. Chapters do not switch the tab by themselves: a chapter that uses a tab which is not showing marks it with a dot, and its ▶ buttons and commands (such as `igv`) open it.

- **Terminal or notebook.** The practicals are written for the terminal, but each page also has a notebook of its own, `~/GM5_family/work/practical-N.ipynb` (Python, or R for Practical 4), whose `%%bash` cells run the same commands. *Add to notebook* under each box of commands puts the box into a cell, with the `cd` and the shell variables it relies on from earlier boxes at the top, because each notebook cell starts afresh in the notebook's folder. Steps tick themselves for commands run in a notebook, and each page opens on the terminal or the notebook, whichever the student used last. Python and R are downloaded only when a cell of that language runs.
- **Galaxy** is the workbench's Galaxy, with the tools of the programs that come with this site. `build/p27/gm5-galaxy.js` adds the course reference as a built-in genome for BWA-MEM, Bowtie2 and bcftools mpileup (the alignments are moved onto the GRCh38 chromosomes, as in the terminal), the options of the course's commands that the workbench's tool forms lack, and a tool that marks duplicates as Practical 4 does. The Galaxy page's workflow is `build/p27/course/galaxy/GM5_reads_to_variants.ga`, which goes to `~/GM5_family/galaxy`.
- **AI** is the workbench's AI assistant, chat only; see below.

## The AI tab

The assistant is a chat with an AI model. Each student chooses the service and connects it with a key of their own. It works with Google Gemini, Anthropic's Claude and any OpenAI-compatible service that allows requests from web pages. The key stays in the browser tab. The site has no AI service or key of its own; the service it offers first and the models are set in `build/p27/build_p27.py`, which takes them from the workbench's `config.js`. The AI tab, its settings and the start page's chapter on the assistant use the workbench's own text, without the parts about what this site does not have or does not send.

Because the reads and every file made from them come from patients, this site's assistant differs from the workbench's:

- with a question it sends the code of the open notebook, the names of the student's files and their last three terminal commands, as the student chooses, but never what a command or a notebook cell printed (the workbench sends the end of it);
- the workbench's agent, which runs commands itself and sends their output to the model, is switched off;
- the model is told about this site, not the workbench, and told not to ask for the contents of the family's files.

## The reads are not on the site

The six FASTQ files of the TRIO-A family come from patients, so the site does not hold them, and they must not be added to this repository. Each student adds the copies they were given, on the start page: the page calculates each file's MD5 checksum, compares it with the course's checksums (`build/p27/checksums.md5`, built into `assets/js/gm5-data.js`), and puts a file that matches into `~/GM5_family/data/proband` or `data/parents` under its course name. The files stay in the student's browser; they are never uploaded.

Please share the reads with students through a secure route that your organisation approves for patient data (for example a university file-transfer service with links that expire, sent to each student by name), not through a public link, email attachments or a chat group. The start page asks students to keep their copies private, not to pass them on, and to delete them, and the site's storage, when they no longer need them.

## How the site differs from the VM

Most programs are the same ones, compiled to WebAssembly. samtools and bcftools are version 1.21 here (1.25 on the VM), and bcftools has all its plugins built in. The programs of the VM that cannot run in a browser are replaced by others that do the same jobs, and each page says so where it matters:

| On the VM | On this site |
| --- | --- |
| FastQC, MultiQC, Trimmomatic | fastp, its reports read with jq |
| Picard MarkDuplicates | samtools collate, fixmate, sort and markdup |
| GATK BQSR | explained, not run |
| GATK HaplotypeCaller (gVCF), GenotypeGVCFs, CombineGVCFs | bcftools mpileup `-g`, bcftools call, bcftools merge `-g` |
| a second caller to compare with (bcftools) | bcftools on the Bowtie2 alignments |
| GATK VariantFiltration | bcftools filter |
| bcftools +trio-dnm3 | +trio-dnm2, the earlier version of the same plugin |
| WhatsHap | not on the site |
| IGV | igv.js in the Genome browser tab, with the course reference and its MANE Select genes |
| the Ensembl VEP session | VEP through Ensembl's REST API (curl, jq and the Databases tab) |
| Snakemake with the GATK pipeline | the workbench's Snakemake, with the pipeline rewritten for the site's programs (`build/p27/course/pipeline`) |

**The reference.** The VM's BWA and Bowtie2 indexes cover the whole of chromosomes 2, 3, 4, 8 and 17 (2.6 GB). The site's indexes hold only the six course regions, each gene with 105 kb either side. After `bwa mem` or `bowtie2`, the terminal moves every alignment onto the GRCh38 chromosome, with the offsets in `data/course/reference/GRCh38_GM5.lift.json` (`assets/js/gm5-lift.js`), and says so; positions in the students' files are therefore GRCh38 positions, as on the VM. `GRCh38_GM5.fa.gz` has the five chromosomes at full length, with the sequence of the six regions and N elsewhere, compressed with bgzip.

**Answers.** The questions follow the course books, renumbered where a step changed. *Show answer* gives the conceptual answers, and, for questions about the family's results, says where to find them; the site gives none of TRIO-A's results or findings. The expected results of a run through the site, for demonstrators, are in the private repository PAH-trio-answers.

## Switching on GitHub Pages

In the repository's **Settings → Pages**, choose *Deploy from a branch*, the branch `main` and the folder `/ (root)`, and save. The site appears at the address above a minute or two later. The file `.nojekyll` tells GitHub Pages to serve the files as they are.

## Running it on your own computer

```
python3 serve.py 8000
```

then open http://localhost:8000 in Chrome, Edge, Firefox or Safari. (Opening `index.html` straight from the disk does not work: browsers do not run WebAssembly programs from `file://` pages.)

## Changing the practicals

The pages are built by `build/p27/build_p27.py` from the text in `build/p27/pages/`, the scripts in `build/p27` and `build/kit`, the course files in `build/p27/course/`, and a copy of the Bioinformatics workbench, which it only reads:

```
git clone https://github.com/comparativechrono/bioinformatics-workbench ../bioinformatics-workbench
python3 build/p27/build_p27.py --workbench ../bioinformatics-workbench
```

The build writes the pages, `assets/`, `data/`, `THIRD_PARTY.md` and `serve.py` afresh, and leaves `build/` and this README alone. To change the text of a practical, edit `build/p27/pages/practical-N.html` and build again. `build/p27/page-gm5.js` holds what is particular to this site: the course folder, the read files and their checksums, the genome browser's genome, the pages' notebooks, how the AI assistant is set up, and the messages for the VM's programs that are not here; `build/p27/gm5-galaxy.js` holds Galaxy's additions. The build adds one line to its copy of the workbench's `galaxy.js`, so that `gm5-galaxy.js` can add to its tools, and stops if that line of `galaxy.js` has changed. `build/kit` began as the kit of the site of Practical 1, and this copy has the additions for the tabs and the notebooks.

Every command in the pages was run in a browser with the TRIO-A reads, from the start page to the end of Practical 7; Practical 6's request to Ensembl was sent with public example variants in place of the family's. The Galaxy workflow was run on the proband's reads in the same way, and gave the same variant records as the commands of Practicals 2 to 5. It trims in two fastp steps, as Practical 2 does, and so do the catch-up boxes of the later pages. The pipeline of Practical 7 trims in one command, as the course book's pipeline does, so on the Galaxy page the family's VCF differs from Practical 7's at a few sites, which the page explains. With all three people's datasets kept, Galaxy can run out of memory on a computer with 8 GB; the page tells students to delete and purge each finished run's reads before the next.

## Licences

The text of the practicals is © 2026 Department of Medical Genetics. The programs, libraries and data that the site bundles keep their own licences: see [THIRD_PARTY.md](THIRD_PARTY.md). The programs under the GNU GPL have their source code and build recipes in `assets/vendor/licenses`.
