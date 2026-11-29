/* =====================================================================
   GM5 Practicals 2–7: what this site's Galaxy adds to the workbench's.

   Galaxy's tools are defined in galaxy.js. This site's copy of it calls
   MG.galaxyExtend(TOOLS, helpers) once they are defined, just before it
   makes its map of tools (the one line the site adds to galaxy.js). This
   file then:

   - gives BWA-MEM, Bowtie2 and bcftools mpileup the course reference as
     a built-in genome, "GRCh38: the six course regions (GRCh38_GM5)", as
     a Galaxy server offers the genomes its administrators have installed.
     The aligners use the site's indexes of the six regions, and their
     alignments are moved onto the GRCh38 chromosomes as in the terminal
     (gm5-lift.js). A genome from the history works as before;
   - adds the options of the practicals' commands that the forms lack:
     fastp's adapter file, -A, -Q, -G and trimming windows; the read group's
     LB, PL and PU; mpileup's gVCF bands, regions and more BAM files;
     call's FORMAT fields (-a GQ); and soft filters in bcftools filter;
   - adds a tool that marks duplicates as the practicals do: samtools
     collate, fixmate -m, sort and markdup, in one job.
   ===================================================================== */
(function () {
  'use strict';
  const MG = window.MG;
  const GENOME = 'GRCh38_GM5';
  const HOME = () => (MG.app && MG.app.HOME) || '/home/user';
  // the course reference: the FASTA file, which is also the prefix of the BWA index, and the Bowtie2 index
  const REF = () => HOME() + '/GM5_family/reference/GRCh38_GM5.fa.gz';
  const BT2 = () => HOME() + '/GM5_family/reference/GRCh38_GM5';

  MG.galaxyExtend = function (TOOLS, X) {
    const { L, int, shq, rgSafe, refuse } = X;
    // only the tools whose programs come with this site (gm5-data.js lists them): the workbench has many more
    const here = new Set(window.GM5_PROGRAMS || []);
    if (here.size) for (let k = TOOLS.length - 1; k >= 0; k--) if (TOOLS[k].needs && !here.has(TOOLS[k].needs)) TOOLS.splice(k, 1);
    const tool = (id) => {
      const t = TOOLS.find((x) => x.id === id);
      if (!t) throw new Error('gm5-galaxy.js: galaxy.js has no tool ' + id);
      return t;
    };
    const input = (t, name) => t.inputs.find((i) => i.name === name);
    const param = (t, name) => t.params.findIndex((p) => p.name === name);
    const source = (what) => ({
      name: 'reference_source',
      short: 'reference',
      label: `Will you select a reference genome from your history or use a built-in ${what}?`,
      type: 'select',
      default: 'cached',
      options: [['cached', `Use a built-in ${what}`], ['history', what === 'index' ? 'Use a genome from the history and build index' : 'Use a genome from the history']],
      help: 'This Galaxy has one built-in genome, the course reference. A FASTA dataset of your history works too.'
    });
    const builtin = () => ({
      name: 'genome',
      short: 'genome',
      label: 'Using reference genome',
      type: 'select',
      default: GENOME,
      options: [[GENOME, 'GRCh38: the six course regions (GRCh38_GM5)']],
      help: 'The course reference, ~/GM5_family/reference/GRCh38_GM5.fa.gz: GRCh38 chromosomes 2, 3, 4, 8 and 17, with the sequence of the six regions of the practicals. The aligners use the indexes of the six regions, and the site moves their alignments onto the GRCh38 chromosomes, as in the terminal.'
    });
    const own = (p) => p.reference_source === 'history';

    /* ---------------- fastp: the options of Practical 2 ---------------- */
    const fp = tool('fastp');
    fp.inputs.push({ name: 'adapter_fasta', short: 'adapters', label: 'Adapter sequences: a FASTA file of the adapters to trim (--adapter_fasta)', ext: ['fasta'], nice: 'adapters.fa', optional: true });
    const win = (end, label) => [
      { name: 'cut_' + end + '_window_size', short: end + ' window', label: `Window size for --cut_${end} (--cut_${end}_window_size)`, type: 'int', default: 4 },
      { name: 'cut_' + end + '_mean_quality', short: end + ' quality', label: `Mean quality for --cut_${end} (--cut_${end}_mean_quality)`, type: 'int', default: 20, help: label }
    ];
    const tail = param(fp, 'cut_tail');
    fp.params.splice(
      tail,
      1,
      { name: 'disable_adapter_trimming', short: '-A', label: 'Disable adapter trimming (-A): leave the adapters alone, as the second fastp step of Practical 2 does', type: 'bool', default: false },
      { name: 'disable_quality_filtering', short: '-Q', label: 'Disable quality filtering (-Q): keep reads whatever their base qualities (-q and -u are then not used)', type: 'bool', default: false },
      { name: 'disable_trim_poly_g', short: '-G', label: 'Disable polyG tail trimming (-G)', type: 'bool', default: false },
      { name: 'cut_front', short: 'cut front', label: 'Cut low-quality bases from the 5′ end, window by window (--cut_front)', type: 'bool', default: false },
      ...win('front', 'Windows with a mean quality below this are cut, until a window reaches it.'),
      fp.params[tail],
      ...win('tail', 'The same from the 3′ end.'),
      { name: 'cut_right', short: 'cut right', label: 'Cut the rest of the read from the first window of low quality, scanning from the 5′ end (--cut_right)', type: 'bool', default: false },
      ...win('right', 'The first window, from the 5′ end, with a mean quality below this is cut, with everything after it.')
    );
    fp.command = (i, p) => {
      const opt = [];
      if (p.disable_adapter_trimming) opt.push('-A');
      if (p.disable_quality_filtering) opt.push('-Q');
      else opt.push(`-q ${int(p.q, 15)} -u ${int(p.u, 40)}`);
      opt.push(`-l ${int(p.l, 15)}`);
      if (p.disable_trim_poly_g) opt.push('-G');
      for (const end of ['front', 'tail', 'right']) {
        if (p['cut_' + end]) opt.push(`--cut_${end} --cut_${end}_window_size ${int(p[`cut_${end}_window_size`], 4)} --cut_${end}_mean_quality ${int(p[`cut_${end}_mean_quality`], 20)}`);
      }
      if (i.adapter_fasta && !p.disable_adapter_trimming) opt.push(`--adapter_fasta ${i.adapter_fasta}`);
      if (i.in2 && p.pe_adapters && !p.disable_adapter_trimming) opt.push('--detect_adapter_for_pe');
      return `fastp -i ${i.in1}${i.in2 ? ` -I ${i.in2}` : ''} -o out1.fastq${i.in2 ? ' -O out2.fastq' : ''} ${opt.join(' ')} -h report.html -j report.json`;
    };

    /* ---------------- BWA-MEM: the built-in genome, the whole read group ---------------- */
    const bw = tool('bwa_mem');
    Object.assign(input(bw, 'reference'), { optional: true, label: 'Use the following dataset as the reference sequence (with “Use a genome from the history”; it is indexed first)' });
    bw.params.unshift(source('index'), builtin());
    bw.params.splice(
      param(bw, 'rg_sm') + 1,
      0,
      { name: 'rg_lb', short: 'library (LB)', label: 'Read group library (LB; empty for none)', type: 'text', default: '' },
      { name: 'rg_pl', short: 'platform (PL)', label: 'Read group platform (PL)', type: 'select', default: '', options: [['', 'none'], ['ILLUMINA', 'ILLUMINA'], ['ONT', 'ONT'], ['PACBIO', 'PACBIO'], ['IONTORRENT', 'IONTORRENT']] },
      { name: 'rg_pu', short: 'platform unit (PU)', label: 'Read group platform unit (PU: the flowcell and lane; empty for none)', type: 'text', default: '' }
    );
    bw.command = (i, p) => {
      if (own(p) && !i.reference) return refuse('BWA-MEM: choose the reference genome from the history (a fasta dataset), or use the built-in genome.');
      if (!String(p.rg_id == null ? '' : p.rg_id).trim()) return refuse('BWA-MEM: the read group has no identifier (ID). Fill in its ID (and PU) in the form, or in the workflow editor: click the BWA-MEM step.');
      const rg = [`ID:${rgSafe(p.rg_id)}`, `SM:${rgSafe(p.rg_sm)}`]
        .concat(String(p.rg_lb || '').trim() ? [`LB:${rgSafe(p.rg_lb)}`] : [], p.rg_pl ? [`PL:${rgSafe(p.rg_pl)}`] : [], String(p.rg_pu || '').trim() ? [`PU:${rgSafe(p.rg_pu)}`] : [])
        .join('\\t');
      const index = own(p) ? `bwa index -p localref.fa ${i.reference} && ` : '';
      return `${index}bwa mem -t 1 -v 1 -k ${int(p.min_seed, 19)} -T ${int(p.min_score, 30)} -R '@RG\\t${rg}' ${own(p) ? 'localref.fa' : shq(REF())} ${i.fastq1}${i.fastq2 ? ' ' + i.fastq2 : ''} | samtools sort -o output.bam -`;
    };
    bw.help += '<p>The built-in genome is the course reference: BWA-MEM aligns to the site\'s index of the six regions, and the alignments are moved onto the GRCh38 chromosomes before they are sorted, as in the terminal.</p>';

    /* ---------------- Bowtie2: the built-in genome ---------------- */
    const bt = tool('bowtie2');
    Object.assign(input(bt, 'reference'), { optional: true, label: 'Select reference genome (with “Use a genome from the history”; it is indexed first)' });
    bt.params.unshift(source('index'), builtin());
    bt.command = (i, p) => {
      if (own(p) && !i.reference) return refuse('Bowtie2: choose the reference genome from the history (a fasta dataset), or use the built-in genome.');
      const index = own(p) ? `bowtie2-build ${i.reference} genome > /dev/null && ` : '';
      return `${index}bowtie2 -x ${own(p) ? 'genome' : shq(BT2())} ${i.fastq2 ? `-1 ${i.fastq1} -2 ${i.fastq2}` : `-U ${i.fastq1}`} ${p.preset} --rg-id ${rgSafe(p.rg_id)} --rg SM:${rgSafe(p.rg_sm)} 2> mapping_stats.txt | samtools sort -o output.bam -`;
    };

    /* ---------------- bcftools mpileup: the built-in genome, gVCF, regions, up to three BAM files ---------------- */
    const mp = tool('bcftools_mpileup');
    Object.assign(input(mp, 'reference'), { optional: true, label: 'Reference genome from the history (with “Use a genome from the history”)' });
    input(mp, 'input_bam').label = 'Input BAM/CRAM (sorted by position)';
    mp.inputs.push(
      { name: 'input_bam2', short: 'BAM 2', label: 'A second BAM file, whose sample is called together with the first', ext: ['bam'], nice: 'input2.bam', optional: true },
      { name: 'input_bam3', short: 'BAM 3', label: 'A third BAM file', ext: ['bam'], nice: 'input3.bam', optional: true },
      { name: 'regions', short: 'regions', label: 'Regions: only the positions in the intervals of a BED file (-R)', ext: ['bed'], nice: 'regions.bed', optional: true }
    );
    mp.params.unshift(source('genome'), builtin());
    mp.params.splice(param(mp, 'annotate') + 1, 0, {
      name: 'gvcf',
      short: '-g',
      label: 'Output a gVCF (-g): the positions where the reads match the reference, in blocks of these bands of minimum depth (e.g. 10; empty: no gVCF)',
      type: 'text',
      default: ''
    });
    mp.command = (i, p) => {
      if (own(p) && !i.reference) return refuse('bcftools mpileup: choose the reference genome from the history (a fasta dataset), or use the built-in genome.');
      const bands = String(p.gvcf == null ? '' : p.gvcf).replace(/\s+/g, '');
      const g = /^\d+(,\d+)*$/.test(bands) ? ` -g ${bands}` : '';
      const bams = [i.input_bam, i.input_bam2, i.input_bam3].filter(Boolean).join(' ');
      return `bcftools mpileup${g}${p.annotate ? ' -a AD,DP' : ''} -f ${own(p) ? i.reference : shq(REF())} -d ${int(p.max_depth, 250)}${i.regions ? ' -R ' + i.regions : ''} ${bams} -O${p.output_type} -o output`;
    };
    mp.help += '<p>With a second or third BAM file, the samples are called together, each as a column of its own, named after the SM of its read group: read groups must name the samples apart.</p>';

    /* ---------------- bcftools call: FORMAT fields ---------------- */
    const cl = tool('bcftools_call');
    cl.params.splice(param(cl, 'variants_only') + 1, 0, { name: 'format_fields', short: '-a', label: 'Output format fields: FORMAT fields to add to each genotype (-a, e.g. GQ or GQ,GP; empty for none)', type: 'text', default: '' });
    cl.command = (i, p) => {
      const f = String(p.format_fields || '').trim();
      return `bcftools call -${p.method}${p.variants_only ? 'v' : ''}${/^[A-Za-z]+(,[A-Za-z]+)*$/.test(f) ? ' -a ' + f : ''} -O${p.output_type} -o output ${i.input_file}`;
    };

    /* ---------------- bcftools filter: soft filters, as in Practical 5 ---------------- */
    const fl = tool('bcftools_filter');
    fl.params.splice(
      param(fl, 'include') + 1,
      0,
      { name: 'exclude', short: 'exclude', label: 'Exclude (expression): the sites for which it is true fail (-e; when given, Include is not used)', type: 'text', default: '', help: "e.g. QUAL<30, or INFO/DP<10" },
      { name: 'soft_filter', short: 'soft filter', label: 'Soft filter: keep the sites that fail, with this name in their FILTER column (-s; empty: remove them)', type: 'text', default: '' },
      { name: 'mode', short: 'mode', label: 'Sites that already have filters (-m)', type: 'select', default: '', options: [['', 'replace the filters of the sites that fail'], ['+', 'add to the filters already there (-m +)'], ['x', 'replace them, and set the sites that pass back to PASS (-m x)']] }
    );
    fl.command = (i, p) => {
      const ex = String(p.exclude || '').trim(), inc = String(p.include || '').trim();
      if (!ex && !inc) return refuse('bcftools filter: give an expression to include or to exclude.');
      const s = String(p.soft_filter || '').trim();
      const m = p.mode === '+' || p.mode === 'x' ? ' -m' + p.mode : '';
      return `bcftools filter${m}${s ? ' -s ' + shq(s) : ''} ${ex ? '-e ' + shq(ex) : '-i ' + shq(inc)} -O${p.output_type} -o output ${i.input_file}`;
    };
    fl.help = '<p>Applies a filter expression (QUAL, INFO/DP, FORMAT/GT …) to the variant sites. Without a soft filter, the sites that fail are removed; with one (<b>-s NAME</b>), they are kept, with NAME in their FILTER column, and the sites that pass keep PASS. Several filters, one after another with <b>-m +</b>, each add their name. See <code>bcftools filter --help</code> in the terminal for the syntax.</p>';

    /* ---------------- duplicates, as in Practicals 4 and 5 ---------------- */
    TOOLS.push({
      id: 'gm5_markdup',
      toolId: 'gm5_samtools_markdup',
      name: 'Mark duplicates',
      desc: 'with samtools collate, fixmate, sort and markdup',
      version: '1.21',
      section: 'SAM/BAM',
      needs: 'samtools',
      requirements: [['samtools', '1.21']],
      cite: ['samtools_bcftools2021'],
      inputs: [{ name: 'input', short: 'BAM', label: 'Alignments (BAM)', ext: ['bam'], nice: 'input.bam' }],
      params: [{ name: 'remove', short: '-r', label: 'Remove the duplicates instead of marking them (-r)', type: 'bool', default: false }],
      outputs: [
        { name: 'output', short: 'BAM', ext: 'bam', file: 'output.bam', label: (ins) => L('Mark duplicates', ins, 'BAM with the duplicates marked') },
        { name: 'metrics', short: 'statistics', ext: 'txt', file: 'markdup_stats.txt', label: (ins) => L('Mark duplicates', ins, 'statistics') }
      ],
      command: (i, p) => `samtools collate -O ${i.input} | samtools fixmate -m - - | samtools sort - | samtools markdup -s -f markdup_stats.txt${p.remove ? ' -r' : ''} - output.bam`,
      help: '<p>The four steps of Practical 4 in one job, as in the pipeline of Practical 7: <b>samtools collate</b> puts the two reads of each pair next to each other, <b>fixmate -m</b> adds where each read\'s mate aligned and its score, <b>sort</b> puts the reads back in order of position, and <b>markdup</b> flags all but the best pair of each set of duplicates. The second output is markdup\'s statistics (-s). A Galaxy server has tools for this job too, such as Picard\'s MarkDuplicates; this one is the site\'s own.</p>'
    });
  };
})();
