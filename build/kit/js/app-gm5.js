/* =====================================================================
   A GM5 practical page: the workbench's tabs on the right (built the
   first time they are shown), the practical's instructions on the left
   (practical.js), hiding the instructions and full screen, the ▶ buttons,
   the "My files" menu, the storage indicator and the button with the
   person's name.

   Adapted from workbench.js of the Bioinformatics workbench: the help
   pages and their search are left out (the left pane holds the practical),
   and the ▶ buttons that lead to another place in the text go to the
   practical's chapters.
   ===================================================================== */
(function () {
  'use strict';
  const MG = window.MG;
  const { h, esc, bus, toast, store, $, $$ } = MG;
  const CFG = MG.config || {};
  MG.app = MG.app || {};
  MG.page = MG.page || {};
  MG.actions = MG.actions || {};

  const narrow = () => window.matchMedia('(max-width: 900px)').matches;
  let ready = false;

  const TAB_NAME = { terminal: 'Terminal', editor: 'Files', notebook: 'Notebook', igv: 'Genome browser', apis: 'Databases', galaxy: 'Galaxy', assistant: 'AI assistant' };
  MG.app.tabName = TAB_NAME;
  /* the terminal and a notebook do the same work: the one the person used last opens first on every page */
  const WORK = ['terminal', 'notebook'];
  const site = () => MG.siteStore || { get: (k, d) => d, set() {} };

  /* ------------------------------------------------------------------
     the tabs of the workbench
     ------------------------------------------------------------------ */
  function initTabs() {
    const tabs = $$('.wb-tab[data-wb]');
    const panes = $$('.wb-pane');
    const built = new Set();
    const building = new Map();
    /** show a tab; the first time, build it. → a promise that resolves when it is built */
    MG.app.showWorkbench = (name, opts = {}) => {
      if (name === 'uniprot' || name === 'pdb') name = 'apis';
      const pane = panes.find((p) => p.dataset.wb === name);
      if (!pane) return Promise.resolve();
      tabs.forEach((t) => {
        const on = t.dataset.wb === name;
        t.classList.toggle('on', on);
        t.setAttribute('aria-selected', on ? 'true' : 'false');
        t.tabIndex = on ? 0 : -1;
        if (on) t.classList.remove('attn');
      });
      panes.forEach((p) => (p.hidden = p !== pane));
      const prev = MG.app.currentBench;
      if (prev && prev !== name) MG.app.prevBench = prev;
      MG.app.currentBench = name;
      if (narrow() && !opts.keepHelp) document.body.classList.remove('help-open');
      let p = Promise.resolve();
      if (!built.has(name) && MG.page.lazy && MG.page.lazy[name]) {
        built.add(name);
        p = Promise.resolve()
          .then(() => MG.page.lazy[name](pane))
          .catch((e) => {
            console.error(e);
            pane.firstElementChild.innerHTML = `<div class="wb-failed"><h3>${esc(TAB_NAME[name] || name)} could not start</h3><p>${esc(e.message || String(e))}</p><p>Reload the page to try again.</p></div>`;
          });
        building.set(name, p);
      } else if (building.has(name)) p = building.get(name);
      p.then(() => {
        if (MG.app.currentBench !== name) return;
        const hook = MG.page.shown && MG.page.shown[name];
        if (hook) setTimeout(() => hook(pane, opts), 20);
      });
      if (prev !== name) {
        store.set('bench', name);
        if (WORK.includes(name)) site().set('work', name);
        bus.emit('app:bench', { name });
      }
      return p;
    };
    MG.app.tabBuilt = (name) => built.has(name);
    tabs.forEach((t) => t.addEventListener('click', () => MG.app.showWorkbench(t.dataset.wb)));
    const list = $('.wb-tabs');
    if (list)
      list.addEventListener('keydown', (e) => {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        const i = tabs.indexOf(document.activeElement);
        if (i < 0) return;
        e.preventDefault();
        const t = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
        t.focus();
        MG.app.showWorkbench(t.dataset.wb);
      });
  }

  /* ------------------------------------------------------------------
     the instructions pane: show and hide, resize, full screen
     ------------------------------------------------------------------ */
  function setHelpOpen(open, opts = {}) {
    if (narrow()) document.body.classList.toggle('help-open', open);
    else {
      document.body.classList.toggle('help-off', !open);
      if (!opts.noSave) store.set('helpOff', !open);
    }
    const t = $('#helpToggle');
    if (t) {
      t.setAttribute('aria-expanded', open ? 'true' : 'false');
      t.title = open ? 'Hide the instructions, so that the workbench fills the window (Ctrl+\\)' : 'Show the instructions (Ctrl+\\)';
      t.innerHTML = MG.icon(open ? 'sidebarClose' : 'sidebarOpen');
    }
    const rail = $('#helpRail');
    if (rail) rail.hidden = open || narrow();
    resized();
    bus.emit('app:help', { open });
  }
  const helpOpen = () => (narrow() ? document.body.classList.contains('help-open') : !document.body.classList.contains('help-off'));
  MG.app.toggleHelp = (open) => setHelpOpen(open == null ? !helpOpen() : !!open);

  const resized = MG.debounce(() => {
    window.dispatchEvent(new Event('resize'));
    const hook = MG.page.shown && MG.page.shown[MG.app.currentBench];
    if (hook) hook($(`.wb-pane[data-wb="${MG.app.currentBench}"]`), { resize: true });
  }, 60);

  function initHelpPane() {
    const toggle = $('#helpToggle'), collapse = $('#helpCollapse'), rail = $('#helpRail');
    if (toggle) toggle.addEventListener('click', () => MG.app.toggleHelp());
    if (collapse) collapse.addEventListener('click', () => setHelpOpen(false));
    if (rail) rail.addEventListener('click', () => setHelpOpen(true));
    const scrim = h('div.help-scrim', { 'aria-hidden': 'true' });
    scrim.addEventListener('click', () => setHelpOpen(false));
    document.body.appendChild(scrim);
    document.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === '\\' || e.code === 'Backslash')) {
        e.preventDefault();
        MG.app.toggleHelp();
      } else if (e.key === 'Escape' && narrow() && document.body.classList.contains('help-open') && !document.querySelector('.modal-back')) {
        setHelpOpen(false);
      }
    });
    // on a phone the instructions come first; on a wide screen, as the person left them
    if (narrow()) setHelpOpen(true, { noSave: true });
    else setHelpOpen(!store.get('helpOff', false), { noSave: true });
    let wasNarrow = narrow();
    window.addEventListener('resize', () => {
      if (narrow() === wasNarrow) return;
      wasNarrow = narrow();
      document.body.classList.remove('help-open');
      setHelpOpen(wasNarrow ? true : !store.get('helpOff', false), { noSave: true });
    });

    const full = $('#fullBtn');
    if (!full) return;
    let helpBefore = null;
    const label = () => {
      const on = !!document.fullscreenElement;
      full.innerHTML = MG.icon(on ? 'shrink' : 'expand') + `<span>${on ? 'Exit full screen' : 'Full screen'}</span>`;
      full.title = on ? 'Leave full screen (Esc)' : 'Full screen: the workbench fills the whole screen';
    };
    if (!document.documentElement.requestFullscreen) full.hidden = true;
    full.addEventListener('click', async () => {
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else {
          helpBefore = helpOpen();
          await document.documentElement.requestFullscreen();
        }
      } catch (e) {
        toast('This browser did not allow full screen here. Press F11 (or ⌃⌘F on a Mac) instead.', 'warn');
        helpBefore = null;
      }
    });
    document.addEventListener('fullscreenchange', () => {
      label();
      if (!document.fullscreenElement && helpBefore != null) {
        setHelpOpen(helpBefore, { noSave: true });
        helpBefore = null;
      }
      resized();
    });
    label();
  }

  function initSplitter() {
    const sp = $('.splitter');
    const saved = store.get('helpWidth', null);
    if (saved) document.documentElement.style.setProperty('--tut-w', saved);
    if (!sp) return;
    let drag = false;
    sp.addEventListener('pointerdown', (e) => {
      drag = true;
      sp.classList.add('drag');
      sp.setPointerCapture(e.pointerId);
      document.body.classList.add('dragging');
    });
    sp.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const w = MG.clamp((e.clientX / window.innerWidth) * 100, 22, 65);
      document.documentElement.style.setProperty('--tut-w', w.toFixed(1) + '%');
    });
    const end = () => {
      if (!drag) return;
      drag = false;
      sp.classList.remove('drag');
      document.body.classList.remove('dragging');
      store.set('helpWidth', getComputedStyle(document.documentElement).getPropertyValue('--tut-w').trim());
      resized();
    };
    sp.addEventListener('pointerup', end);
    sp.addEventListener('pointercancel', end);
    sp.addEventListener('dblclick', () => {
      document.documentElement.style.removeProperty('--tut-w');
      store.remove('helpWidth');
      resized();
    });
    sp.tabIndex = 0;
    sp.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      const cur = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--tut-w')) || 40;
      const w = MG.clamp(cur + (e.key === 'ArrowRight' ? 2 : -2), 22, 65);
      document.documentElement.style.setProperty('--tut-w', w + '%');
      store.set('helpWidth', w + '%');
      resized();
    });
  }

  /* code boxes in the instructions: Copy, and for terminal code a button that runs it */
  function decorateCode(pre) {
    const kind = pre.dataset.run || '';
    const bar = h('div.code-bar');
    const code = () => (pre.querySelector('code') ? pre.querySelector('code').textContent : pre.textContent);
    const copy = h('button.code-btn', { type: 'button', title: 'Copy to the clipboard', html: MG.icon('copy') + '<span>Copy</span>' });
    copy.addEventListener('click', async () => {
      const ok = await MG.copyText(code().replace(/\n$/, ''));
      copy.querySelector('span').textContent = ok ? 'Copied' : 'Copy failed';
      setTimeout(() => (copy.querySelector('span').textContent = 'Copy'), 1500);
    });
    if (kind === 'term') {
      const type = h('button.code-btn', { type: 'button', title: 'Type this command into the terminal, without running it: press Enter there to run it', html: MG.icon('terminal') + '<span>Type it</span>' });
      type.addEventListener('click', () => runInTerminal(code(), false));
      bar.appendChild(type);
    } else if (kind === 'term-run') {
      const run = h('button.code-btn', { type: 'button', title: 'Type these commands into the terminal and run them', html: MG.icon('terminal') + '<span>Run in the terminal</span>' });
      run.addEventListener('click', () => runInTerminal(code()));
      bar.appendChild(run);
    }
    if ((kind === 'term' || kind === 'term-run') && $('.wb-pane[data-wb="notebook"]')) {
      // the same commands as a %%bash cell of the open notebook, for whoever works in a notebook
      const nb = h('button.code-btn', { type: 'button', title: 'Put these commands into the open notebook as a %%bash cell, without running them: run the cell there with Shift+Enter', html: MG.icon('notebook') + '<span>Add to notebook</span>' });
      nb.addEventListener('click', async () => {
        await MG.app.showWorkbench('notebook');
        const v = MG.app.nbApp && MG.app.nbApp.view;
        const folder = v && MG.app.fs ? MG.app.fs.pretty(MG.path.dirname(v.path)) : '~';
        await toNotebook(notebookCell(pre, folder), v ? v.lang : null, false);
      });
      bar.appendChild(nb);
    } else if (kind === 'py' || kind === 'r') {
      const ins = h('button.code-btn', { type: 'button', title: 'Add this code to the open notebook as a new cell', html: MG.icon('notebook') + '<span>Add to notebook</span>' });
      ins.addEventListener('click', () => toNotebook(code(), kind === 'r' ? 'r' : 'python', false));
      bar.appendChild(ins);
    }
    bar.appendChild(copy);
    pre.parentNode.insertBefore(h('div.code-box', bar), pre);
    pre.previousSibling.appendChild(pre);
  }
  MG.app.decorateCode = decorateCode;

  /* A notebook cell starts in the notebook's folder and forgets the shell variables of the cells before it, where the
     terminal keeps both from one box of commands to the next. So that a box works as a cell of its own, the cd and
     the variables it relies on from the boxes before it (on this page, in order) go at the top of the cell. */
  const SHELL_VARS = new Set(['HOME', 'USER', 'PWD', 'OLDPWD', 'PATH', 'SHELL', 'LANG']);
  const boxText = (p) => (p.querySelector('code') ? p.querySelector('code').textContent : p.textContent).replace(/\n+$/, '');
  const commands = (text) => (MG.practical && MG.practical.splitCommands ? MG.practical.splitCommands(text) : text.split('\n'));
  function joinDir(dir, arg) {
    const a = arg.replace(/\/+$/, '') || '/';
    if (a === '-') return dir;
    const parts = /^[~/]/.test(a) ? a.split('/') : dir.split('/').concat(a.split('/'));
    const out = [];
    for (const p of parts) {
      if ((p === '' && out.length) || p === '.') continue;
      if (p === '..') {
        if (out.length > 1) out.pop();
        continue;
      }
      out.push(p);
    }
    return out.join('/') || '/';
  }
  function notebookCell(pre, folder) {
    const mine = boxText(pre);
    const all = $$('.tut pre.code').filter((p) => /^term/.test(p.dataset.run || ''));
    const before = all.slice(0, Math.max(0, all.indexOf(pre)));
    const top = [];
    // the folder that the boxes before it leave the terminal in
    if (!/^\s*cd\b/.test(commands(mine)[0] || '')) {
      let dir = folder;
      for (const p of before) for (const l of commands(boxText(p))) for (const m of l.matchAll(/(?:^|&&|;)\s*cd\s+([^\s;&|]+)/g)) dir = joinDir(dir, m[1]);
      if (dir !== folder) top.push(`cd ${dir}`);
    }
    // the variables it uses and does not set (what is in single quotes is awk's or jq's, not the shell's)
    const bare = mine.replace(/'[^']*'/g, "''");
    const set = new Set(Array.from(bare.matchAll(/(?:^|[\s;&|(])([A-Za-z_]\w*)=/gm)).map((m) => m[1]));
    Array.from(bare.matchAll(/\bfor\s+([A-Za-z_]\w*)\s+in\b/g)).forEach((m) => set.add(m[1]));
    const used = new Set(Array.from(bare.matchAll(/\$\{?([A-Za-z_]\w*)/g)).map((m) => m[1]).filter((n) => !set.has(n) && !SHELL_VARS.has(n)));
    for (const name of used) {
      const re = new RegExp(`^\\s*${name}=`);
      for (let k = before.length - 1; k >= 0; k--) {
        const hit = commands(boxText(before[k])).find((l) => re.test(l));
        if (hit) {
          top.push(hit.trim());
          break;
        }
      }
    }
    return '%%bash\n' + (top.length ? top.join('\n') + '\n' : '') + mine;
  }
  MG.app.notebookCell = notebookCell;

  /* ------------------------------------------------------------------
     the ▶ buttons: data-term, data-term-run, data-nb, data-nb-run,
     data-bench, data-goto, data-igv, data-api, data-open + MG.actions
     ------------------------------------------------------------------ */
  async function runInTerminal(text, run = true) {
    await MG.app.showWorkbench('terminal');
    const T = MG.app.term;
    if (!T) return;
    const SL = MG.shellLang;
    const cmds = [];
    let acc = null;
    for (const line of text.replace(/\r/g, '').replace(/\n+$/, '').split('\n')) {
      if (acc == null && (!line.trim() || /^\s*#/.test(line))) continue;
      acc = acc == null ? line : acc + '\n' + line;
      let more = false;
      try {
        more = !!(SL && SL.incomplete && SL.incomplete(acc));
      } catch (e) {
        more = false;
      }
      if (!more) {
        cmds.push(acc);
        acc = null;
      }
    }
    if (acc != null) cmds.push(acc);
    for (const c of cmds) {
      if (T.busy)
        await new Promise((r) => {
          const t = setInterval(() => {
            if (!T.busy) {
              clearInterval(t);
              r();
            }
          }, 120);
        });
      if (!run && c.includes('\n')) {
        toast('This command has several lines: use Run instead of typing it.', 'warn');
        return;
      }
      await T.type(c, run);
      if (!run) return;
    }
  }
  MG.app.runInTerminal = runInTerminal;

  async function toNotebook(code, lang, run) {
    await MG.app.showWorkbench('notebook');
    const app = MG.app.nbApp;
    if (!app) return;
    await app.insertCode(code, { lang, run });
  }
  MG.app.toNotebook = toNotebook;

  function initActions() {
    const keys = () => ['term', 'termRun', 'nb', 'nbRun', 'bench', 'goto', 'igv', 'api', 'open'].concat(Object.keys(MG.actions));
    document.addEventListener('click', async (e) => {
      const sel = keys()
        .map((k) => '[data-' + k.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase()) + ']')
        .map((a) => `button${a},a${a},[role="button"]${a}`)
        .join(',');
      const b = e.target.closest(sel);
      if (!b || b.closest('.wb-tabs')) return;
      if (!b.closest('.help-pane, .modal, .bench, .popmenu')) return;
      e.preventDefault();
      const ds = b.dataset;
      const busy = async (fn) => {
        b.classList.add('running');
        try {
          await fn();
        } catch (err) {
          console.error(err);
          toast(esc(err.message || String(err)), 'error');
        } finally {
          b.classList.remove('running');
        }
      };
      if (ds.goto) {
        if (MG.app.gotoTarget) MG.app.gotoTarget(ds.goto);
        return;
      }
      if (ds.bench) await MG.app.showWorkbench(ds.bench);
      if (ds.term != null) await busy(() => runInTerminal(ds.term, false));
      if (ds.termRun != null) await busy(() => runInTerminal(ds.termRun, true));
      if (ds.nb != null || ds.nbRun != null) {
        const src = ds.nb != null ? ds.nb : ds.nbRun;
        await busy(() => toNotebook(src.replace(/\\n/g, '\n'), ds.lang || 'python', ds.nbRun != null));
      }
      if (ds.igv) {
        await MG.app.showWorkbench('igv');
        await busy(() => MG.app.igv.goto(ds.igv));
      }
      if (ds.api) {
        await MG.app.showWorkbench('apis');
        await busy(() => MG.app.apis.go(ds.api));
      }
      if (ds.open) await busy(() => MG.app.openFile(ds.open));
      for (const k of Object.keys(MG.actions)) {
        if (ds[k] != null) await busy(() => MG.actions[k](ds[k], b));
      }
    });
  }

  /* ------------------------------------------------------------------
     "My files": download everything, add files, start afresh
     ------------------------------------------------------------------ */
  function whereKept() {
    const m = MG.modal(
      'Where are my files kept?',
      `<p>Everything you make here is kept <b>in this browser, on this computer</b>: nothing is sent to a server. The files are there the next time you open this page in the same browser, but not on another computer or in another browser, and a private window forgets them when it closes.</p>
       <p>Clearing the browser's data for this site deletes them too. To keep a copy, use <b>My files → Download all my files</b>, or type <code>download FILE</code> in the terminal.</p>
       <div class="prompt-actions"><span class="grow"></span><button class="btn primary" data-x="ok" type="button">OK</button></div>`
    );
    m.box.querySelector('[data-x="ok"]').addEventListener('click', () => m.close());
  }
  MG.app.whereKept = whereKept;
  function initFilesMenu() {
    const btn = $('#projectBtn');
    if (!btn) return;
    const HOME = () => MG.app.HOME;
    btn.addEventListener('click', async () => {
      const u = await MG.project.usage();
      const used = u && u.usage ? `${MG.humanSize(u.usage)}B used of about ${MG.humanSize(u.quota)}B` : '';
      const items = [['zip', 'Download all my files (.zip)', () => MG.project.download(HOME(), (CFG.zipName || 'my-files') + '.zip')]];
      if (CFG.uploads !== false) {
        items.push(['upload', 'Add files from my computer…', () => MG.app.pickFiles(HOME(), false)]);
        items.push(['folder', 'Add a folder from my computer…', () => MG.app.pickFiles(HOME(), true)]);
      }
      if ($('.wb-pane[data-wb="editor"]')) items.push(['folder', 'Show my files', () => MG.app.showWorkbench('editor')]);
      items.push(['info', 'Where are my files kept?' + (used ? ' (' + used + ')' : ''), whereKept]);
      items.push(['trash', 'Start afresh: delete all my files…', () => startAfresh()]);
      MG.popmenu(btn, items);
    });
  }

  /** a file picker that puts what is chosen into a folder */
  MG.app.pickFiles = (folder, dir) =>
    new Promise((resolve) => {
      const inp = h('input', { type: 'file', multiple: true, style: { display: 'none' } });
      if (dir) inp.webkitdirectory = true;
      document.body.appendChild(inp);
      inp.addEventListener('change', async () => {
        const files = Array.from(inp.files || []);
        inp.remove();
        if (!files.length) return resolve([]);
        const paths = await MG.project.addFiles(MG.app.fs, folder, files);
        if (paths.length) toast(`Added <b>${paths.length}</b> file${paths.length === 1 ? '' : 's'} to ${esc(MG.app.fs.pretty(folder))}.`, 'ok');
        resolve(paths);
      });
      inp.click();
    });

  function startAfresh() {
    const m = MG.modal(
      'Start afresh?',
      `<p>This deletes <b>every file</b> in your home folder (${esc(MG.app.fs.pretty(MG.app.HOME))}) from this browser${CFG.afreshNote ? ': ' + CFG.afreshNote : ''}. It cannot be undone. Your answers to the questions are kept.</p>
       <p>Download your files first if you want to keep any of them.</p>
       <p><label class="check"><input type="checkbox" data-x="sure"> I have downloaded what I want to keep</label></p>
       <div class="prompt-actions"><button class="btn" data-x="dl" type="button">${MG.icon('zip')}<span>Download all my files</span></button><span class="grow"></span><button class="btn" data-x="no" type="button">Cancel</button><button class="btn danger" data-x="yes" type="button" disabled>Delete everything</button></div>`
    );
    const yes = m.box.querySelector('[data-x="yes"]');
    m.box.querySelector('[data-x="sure"]').addEventListener('change', (e) => (yes.disabled = !e.target.checked));
    m.box.querySelector('[data-x="dl"]').addEventListener('click', () => MG.project.download(MG.app.HOME, (CFG.zipName || 'my-files') + '.zip'));
    m.box.querySelector('[data-x="no"]').addEventListener('click', () => m.close());
    yes.addEventListener('click', async () => {
      m.close();
      try {
        if (MG.page.beforeReset) await MG.page.beforeReset();
      } catch (e) {
        console.error(e);
      }
      await MG.project.reset(MG.app.fs);
      const keep = new Set(['helpOff', 'helpWidth', 'userName', 'progress', 'chapter']);
      try {
        const pfx = (CFG.storePrefix || 'genomics') + ':' + document.body.dataset.page + ':';
        Object.keys(localStorage)
          .filter((k) => k.startsWith(pfx) && !keep.has(k.slice(pfx.length)))
          .forEach((k) => localStorage.removeItem(k));
      } catch (e) {
        /* ignore */
      }
      location.reload();
    });
  }

  /* ------------------------------------------------------------------
     the button with the person's name: the terminal is user@HOST until they put in a name of their own
     ------------------------------------------------------------------ */
  function initUser() {
    const btn = $('#userBtn');
    if (!btn) return;
    const label = btn.querySelector('.user-name');
    const show = () => {
      const n = MG.user.name(), plain = n === MG.user.DEFAULT;
      if (label) label.textContent = n;
      btn.title = plain ? 'Put your name into the terminal: it shows it in place of user' : `Your name in the terminal: ${n} (click to change it)`;
      btn.setAttribute('aria-label', plain ? 'Your name in the terminal: user (click to put in yours)' : `Your name in the terminal: ${n}`);
    };
    show();
    bus.on('user:name', show);
    btn.addEventListener('click', nameDialog);
  }
  function nameDialog() {
    const D = MG.user.DEFAULT, cur = MG.user.name();
    const host = (MG.app.term && MG.app.term.hostname) || CFG.hostname || 'workbench';
    const m = MG.modal('Your name in the terminal', '');
    const input = h('input.prompt-input#userNameIn', { type: 'text', value: cur === D ? '' : cur, placeholder: D, maxlength: '40', spellcheck: 'false', autocomplete: 'off', autocapitalize: 'off', 'aria-describedby': 'userNameNote' });
    const preview = h('code.user-prompt');
    const note = h('p.user-note#userNameNote', { 'aria-live': 'polite' });
    const save = h('button.btn.primary', { type: 'submit' }, 'Save');
    const reset = h('button.btn', { type: 'button' }, `Use “${D}”`);
    const cancel = h('button.btn', { type: 'button' }, 'Cancel');
    const form = h(
      'form.user-form',
      h('p', 'The terminal shows your name in its prompt, in place of ', h('code', D), '; ', h('code', 'whoami'), ', ', h('code', '$USER'), ' and ', h('code', 'ls -l'), ' use it too. It is kept in this browser only. Your home folder stays ', h('code', MG.app.HOME || '/home/user'), '.'),
      h('label.user-label', { for: 'userNameIn' }, 'Your name'),
      input,
      h('p.user-prev', h('span.muted', 'The prompt: '), preview),
      note,
      h('div.prompt-actions', reset, h('span.grow'), cancel, save)
    );
    m.box.querySelector('.modal-b').appendChild(form);
    let chosen = cur;
    const update = () => {
      const v = input.value.trim();
      const n = v === '' ? D : v === 'root' ? '' : MG.user.valid(v) ? v : MG.user.suggest(v);
      note.classList.toggle('bad', !n);
      if (v === 'root') note.textContent = 'root is the name of the administrator: choose another name.';
      else if (!n) note.textContent = 'A name here begins with a letter and has letters, digits, dots, hyphens or underscores, and no spaces: ada, ada.lovelace or a_lovelace, for example.';
      else if (v && n !== v) note.textContent = `A name here has no spaces or other signs: it will be ${n}.`;
      else note.textContent = '';
      chosen = n;
      preview.textContent = `${n || '…'}@${host}:~$`;
      save.disabled = !n;
    };
    input.addEventListener('input', update);
    update();
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!chosen || !MG.user.set(chosen)) return;
      m.close();
      toast(chosen === D ? `The terminal shows <b>${D}</b> again.` : `Saved: the terminal shows <b>${esc(chosen)}</b>@${esc(host)}.`, 'ok', 3500);
    });
    reset.addEventListener('click', () => {
      input.value = '';
      update();
      input.focus();
    });
    cancel.addEventListener('click', () => m.close());
    setTimeout(() => {
      input.focus();
      input.select();
    }, 30);
  }
  MG.app.nameDialog = nameDialog;
  MG.actions.username = () => nameDialog();

  /* the indicator in the top bar: are the files kept? */
  function initStoreStatus() {
    const el = $('#storeStatus');
    if (!el) return;
    const set = (state, text, title) => {
      el.dataset.state = state;
      el.innerHTML = `<i></i><span>${esc(text)}</span>`;
      if (title) el.title = title;
    };
    if (!MG.project.ok) {
      set('off', 'Not kept', 'This browser does not let the page keep files (a private window?). Download your work before you close the page.');
      return;
    }
    const OK_TITLE = 'Your files are kept in this browser on this computer. Use My files → Download to take them elsewhere.';
    let warned = false;
    const saved = () => {
      const limit = Number(CFG.storageWarnMB) || 0;
      let bytes = 0;
      // (what the browser keeps: the home folder, and Galaxy's datasets where the page has Galaxy)
      const roots = (MG.project.roots && MG.project.roots.length ? MG.project.roots : [MG.app.HOME]).map((r) => r + '/');
      if (limit && MG.app.fs) for (const [p, e] of MG.app.fs.entries) if (e.kind !== 'dir' && e.kind !== 'url' && roots.some((r) => p.startsWith(r))) bytes += MG.app.fs.size(e) || 0;
      if (!limit || bytes <= limit * 1048576) return set('ok', 'Saved in this browser', OK_TITLE);
      const much = MG.humanSize(bytes) + 'B';
      set('busy', `Saved · ${much}`, `Your files take ${much} in this browser. Download what you want to keep, and delete large files you no longer need.`);
      if (!warned) {
        warned = true;
        toast(`Your files take <b>${much}</b> in this browser, more than ${limit} MB. Download what you want to keep, and delete large intermediate files you no longer need (SAM files, unsorted BAM files): browsers limit how much a site may keep.`, 'warn', 12000);
      }
    };
    saved();
    let t;
    bus.on('files:saving', () => set('busy', 'Saving…'));
    bus.on('files:saved', () => {
      clearTimeout(t);
      t = setTimeout(saved, 250);
    });
    bus.on('files:notsaved', () => set('off', 'Not saved', 'The browser has no room left: download your files and delete some.'));
  }

  /* the same page in two tabs: both would write the same files */
  function initTabsWarning() {
    if (!window.BroadcastChannel) return;
    const ch = new BroadcastChannel((CFG.storePrefix || 'wb') + '-tabs');
    const me = Math.random().toString(36).slice(2);
    let warned = false;
    ch.onmessage = (e) => {
      const m = e.data || {};
      if (m.from === me) return;
      if (m.type === 'hello') ch.postMessage({ type: 'here', from: me });
      if ((m.type === 'hello' || m.type === 'here') && !warned) {
        warned = true;
        toast('This practical is open in another tab or window too. Use one at a time: both keep files in the same place, and one can overwrite what the other saved.', 'warn', 12000);
      }
    };
    ch.postMessage({ type: 'hello', from: me });
  }

  /* ------------------------------------------------------------------
     start
     ------------------------------------------------------------------ */
  async function init() {
    initTabs();
    initSplitter();
    initHelpPane();
    initActions();
    initFilesMenu();
    initUser();
    try {
      if (MG.page.init) await MG.page.init();
    } catch (e) {
      console.error(e);
      toast('The page did not start properly: ' + esc(e.message || String(e)), 'error', 15000);
    }
    initStoreStatus();
    initTabsWarning();
    if (MG.practical) MG.practical.init();
    // the first tab: one asked for in the address (?tab=…); else the tab of a chapter about the genome browser,
    // Galaxy or the like; else the terminal or the notebook, whichever the person used last on the site
    const has = (n) => !!(n && TAB_NAME[n] && $(`.wb-pane[data-wb="${n}"]`));
    const want = new URLSearchParams(location.search).get('tab');
    const chapter = MG.practical && MG.practical.bench && MG.practical.bench();
    const work = site().get('work', null);
    const first = (has(want) && want) || (has(chapter) && !WORK.includes(chapter) && chapter) || (has(work) && work) || (has(chapter) && chapter) || MG.page.firstBench || 'terminal';
    await MG.app.showWorkbench(first, { keepHelp: true });
    ready = true;
    document.body.classList.add('ready');
    window.MG_READY = true;
    bus.emit('app:ready');
  }
  MG.app.isReady = () => ready;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
