# GM5 Practicals 2 to 7: from a patient's reads to a diagnosis

These are Practicals 2 to 7 of GM5 Bioinformatics (Cambridge Genomic Medicine Programme), set up as a web site so that students can do them again after the course, when they no longer have the course VM. Each page has the instructions on the left and a workbench on the right: a Linux terminal with the programs of the practicals, a Files tab, and, where a practical needs them, a genome browser, a notebook or a Databases tab. Everything runs in the student's browser, so there is nothing to install.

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

All the pages share one set of files in the student's browser (IndexedDB), so what Practical 2 makes is there in Practical 3. Answers are kept in the browser too, and *My answers* downloads them. Nothing is sent to a server, apart from the requests to Ensembl in Practical 6.

## The reads are not on the site

The six FASTQ files of the TRIO-A family come from patients, so the site does not hold them, and they must not be added to this repository. Each student adds the copies they were given, on the start page: the page calculates each file's MD5 checksum, compares it with the course's checksums (`build/p27/checksums.md5`, built into `assets/js/gm5-data.js`), and puts a file that matches into `~/GM5_family/data/proband` or `data/parents` under its course name. The files stay in the student's browser; they are never uploaded.

Please share the reads with students through a secure route that your organisation approves for patient data (for example a university file-transfer service with links that expire, sent to each student by name), not through a public link, email attachments or a chat group. The start page asks students to keep their copies private, not to pass them on, and to delete them, and the site's storage, when they no longer need them.

## How the site differs from the VM

Most programs are the same ones, compiled to WebAssembly. The programs of the VM that cannot run in a browser are replaced by others that do the same jobs, and each page says so where it matters:

| On the VM | On this site |
| --- | --- |
| FastQC, MultiQC, Trimmomatic | fastp, its reports read with jq |
| Picard MarkDuplicates | samtools collate, fixmate, sort and markdup |
| GATK BQSR | explained, not run |
| GATK HaplotypeCaller (gVCF), GenotypeGVCFs, CombineGVCFs | bcftools mpileup `-g`, bcftools call, bcftools merge `-g` |
| a second caller to compare with (bcftools) | bcftools on the Bowtie2 alignments |
| GATK VariantFiltration | bcftools filter |
| bcftools +mendelian2 | bcftools expressions |
| +trio-dnm3, WhatsHap | not on the site |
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

The build writes the pages, `assets/`, `data/`, `THIRD_PARTY.md` and `serve.py` afresh, and leaves `build/` and this README alone. To change the text of a practical, edit `build/p27/pages/practical-N.html` and build again. `build/p27/page-gm5.js` holds what is particular to this site: the course folder, the read files and their checksums, the genome browser's genome, and the messages for the VM's programs that are not here. `build/kit` is shared with the site of Practical 1.

Every command in the pages was run in a browser with the TRIO-A reads, from the start page to the end of Practical 7; Practical 6's request to Ensembl was sent with public example variants in place of the family's.

## Licences

The text of the practicals is © 2026 Department of Medical Genetics. The programs, libraries and data that the site bundles keep their own licences: see [THIRD_PARTY.md](THIRD_PARTY.md). The programs under the GNU GPL have their source code and build recipes in `assets/vendor/licenses`.
