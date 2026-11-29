/* =====================================================================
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
     the assistant's settings; it is kept in the browser tab, never in this file or on the server. The default model of
     each service, as in the Bioinformatics workbench. (liveProvider is the workbench's first service; on this site the
     settings show no service until the student chooses one.) */
  liveProvider: 'gemini',
  geminiModel: 'gemini-3.8-flash',
  geminiFallbackModels: ['gemini-3.7-flash', 'gemini-3.6-flash', 'gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'],
  aiWaitSeconds: 60,
  anthropicModel: 'claude-sonnet-5-5'
};
