Licences, sources and build recipes of the bundled programs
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
