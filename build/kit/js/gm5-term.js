/* =====================================================================
   GM5 practicals: what the course VM's terminal has and the workbench's
   terminal does not.

   - programs can ask for typed input (MG.gm5.input, like Python's input());
   - more and less show a long text one screen at a time;
   - nano is an editor inside the terminal, with nano's keys;
   - df, top, ps, kill and ping, as far as a web page can have them. A page
     cannot see the computer's disks or programs, or send ping's network
     messages, so each says what it shows instead: df the browser storage
     that keeps the files, top and ps the terminal's own programs, ping the
     server's real address and the time a web request to it takes.

   Loaded after the workbench's terminal scripts (terminal.js, shell*.js).
   ===================================================================== */
(function () {
  'use strict';
  const MG = window.MG;
  const { h, esc } = MG;
  const B = MG.shellBuiltins;
  const { userErr, inherited } = MG.shellUtil;
  const TP = MG.TerminalUI.prototype;
  MG.gm5 = MG.gm5 || {};

  /* ------------------------------------------------------------------
     Keys while a command runs: a command can take the keyboard (_grab)
     ------------------------------------------------------------------ */
  const key0 = TP._key;
  TP._key = function (e) {
    if (this._grab && this._grab(e) !== false) return;
    return key0.call(this, e);
  };
  const stop0 = TP.stop;
  TP.stop = function (force) {
    if (this._asking) {
      const a = this._asking;
      this._endAsk();
      a.reject(Object.assign(new Error('interrupted'), { interrupt: true }));
      return [];
    }
    // (ping and top end at once on Ctrl+C, and say so themselves)
    if (this.busy && this._softStop && !force) {
      this.cancelled = true;
      if (this._softStop.onStop) this._softStop.onStop();
      return [];
    }
    return stop0.call(this, force);
  };
  TP._endAsk = function () {
    this._asking = null;
    this._grab = null;
    this.root.classList.remove('asking', 'paging');
    this.input.readOnly = false;
    this.input.value = '';
    this.statusEl.innerHTML = '<span class="spinner small"></span> running…';
    this._renderPrompt();
  };
  /** One line typed at the keyboard, while a command runs. The last line of `prompt` stands in front of the input box.
      → the line (without its newline); null at Ctrl+D on an empty line (end of input); rejects at Ctrl+C. */
  TP.ask = function (prompt, opts = {}) {
    return new Promise((resolve, reject) => {
      this._asking = { resolve, reject };
      this.root.classList.add('asking');
      this.statusEl.textContent = 'waiting for input';
      this.promptEl.textContent = prompt;
      this.input.readOnly = false;
      this.input.value = '';
      this.input.type = opts.secret ? 'password' : 'text';
      this._scroll();
      this.focus();
      const done = (shown) => {
        this.input.type = 'text';
        this._endAsk();
        if (shown != null) this._append('out', shown + '\n');
      };
      this._grab = (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          const v = this.input.value;
          done(prompt + (opts.secret ? '' : v));
          resolve(v);
          return true;
        }
        if (e.ctrlKey && !e.altKey && (e.key === 'c' || e.key === 'C')) {
          if (window.getSelection && String(window.getSelection())) return true; // (copying)
          e.preventDefault();
          done(prompt + this.input.value + '^C');
          reject(Object.assign(new Error('interrupted'), { interrupt: true }));
          return true;
        }
        if (e.ctrlKey && !e.altKey && (e.key === 'd' || e.key === 'D')) {
          e.preventDefault();
          if (this.input.value) return true;
          done(prompt);
          resolve(null);
          return true;
        }
        if (e.key === 'Tab' || e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault();
          return true;
        }
        return false; // typing
      };
    });
  };
  /** One key, for a pager or top: `prompt` (HTML) stands where the command line is. → 'space', 'enter', 'q', 'b',
      'd', 'up', 'down', 'g', 'G', 'P', 'M', 'h' … or 'interrupt' (Ctrl+C) */
  TP.askKey = function (promptHTML, keys) {
    return new Promise((resolve) => {
      this._asking = { resolve, reject: () => resolve('interrupt') };
      this.root.classList.add('asking', 'paging');
      this.statusEl.textContent = 'waiting for a key';
      this.promptEl.innerHTML = promptHTML;
      this.input.value = '';
      this.input.readOnly = true;
      this._scroll();
      this.focus();
      this._grab = (e) => {
        if (['Shift', 'Control', 'Alt', 'Meta', 'CapsLock'].includes(e.key)) return true;
        if (e.ctrlKey && !e.altKey && (e.key === 'c' || e.key === 'C')) {
          if (window.getSelection && String(window.getSelection())) return true;
          e.preventDefault();
          this._endAsk();
          resolve('interrupt');
          return true;
        }
        if (e.ctrlKey || e.metaKey || e.altKey) return true; // (the browser's own keys)
        e.preventDefault();
        const k = e.key === ' ' ? 'space' : e.key === 'Enter' ? 'enter' : e.key === 'ArrowDown' ? 'down' : e.key === 'ArrowUp' ? 'up' : e.key === 'PageDown' ? 'space' : e.key === 'PageUp' ? 'b' : e.key === 'Escape' ? 'esc' : e.key;
        if (keys && !keys.includes(k)) return true;
        this._endAsk();
        resolve(k);
        return true;
      };
    });
  };

  /** Is what the command prints going straight to the terminal's screen (not into a pipe or a file)? */
  const atScreen = (ctx) => !!ctx.term && !ctx.takesBytes && !ctx.io.piped && !ctx.redirectTarget && !ctx.term.agentCmd;
  MG.gm5.atScreen = atScreen;

  /** Python's input(): the prompt goes where the output goes; the answer comes from the command's input when it has one
      (a pipe, < FILE, a here-string), else from the keyboard. → the line, or null at the end of the input */
  MG.gm5.input = async function (ctx, prompt) {
    prompt = String(prompt == null ? '' : prompt);
    let src = ctx._inText;
    if (src == null) {
      let text = null;
      if (ctx.stdin != null) text = MG.FileRef && ctx.stdin instanceof MG.FileRef ? await MG.wasm.readText(ctx.stdin.apath) : String(ctx.stdin);
      else {
        const inh = inherited(ctx);
        if (inh) text = inh;
      }
      src = ctx._inText = text == null ? false : { text, pos: 0 };
    }
    if (src) {
      ctx.out(prompt);
      if (src.pos >= src.text.length) return null;
      let end = src.text.indexOf('\n', src.pos);
      if (end < 0) end = src.text.length;
      const line = src.text.slice(src.pos, end);
      src.pos = end + 1;
      return line;
    }
    if (!ctx.term) return null;
    const nl = prompt.lastIndexOf('\n');
    if (atScreen(ctx)) {
      if (nl >= 0) ctx.out(prompt.slice(0, nl + 1));
      return ctx.term.ask(prompt.slice(nl + 1));
    }
    ctx.out(prompt); // (output to a file: the question goes there, as with Python)
    return ctx.term.ask('');
  };

  /* ------------------------------------------------------------------
     more and less: one screen at a time
     ------------------------------------------------------------------ */
  function screenRows(T) {
    const probe = T.outEl.querySelector('.tl.out') || T.outEl.firstElementChild;
    let lh = 19;
    if (probe) {
      const v = parseFloat(getComputedStyle(probe).lineHeight);
      if (v > 8) lh = v;
    }
    return Math.max(6, Math.floor((T.screen.clientHeight - 30) / lh) - 1);
  }
  async function pager(ctx, text, name, label) {
    const T = ctx.term;
    const lines = text.split('\n');
    if (lines.length && lines[lines.length - 1] === '') lines.pop();
    const rows = screenRows(T);
    const less = name === 'less';
    if (lines.length <= rows && !less) {
      ctx.out(text);
      return 0;
    }
    let at = Math.min(rows, lines.length);
    ctx.out(lines.slice(0, at).join('\n') + '\n');
    const keys = ['space', 'enter', 'q', 'Q', 'b', 'd', 'down', 'up', 'f', 'j', 'k', 'g', 'G', 'esc', 'interrupt'];
    for (;;) {
      const end = at >= lines.length;
      if (end && !less) break;
      const pct = Math.min(100, Math.floor((at / lines.length) * 100));
      const prompt = less ? (end ? '(END)' : at === rows && label ? esc(label) : ':') : `--More--(${pct}%)`;
      const k = await T.askKey(`<span class="term-more">${prompt}</span>`, keys);
      if (k === 'q' || k === 'Q' || k === 'interrupt' || (k === 'esc' && !less)) break;
      let n = rows;
      if (k === 'enter' || k === 'down' || k === 'j') n = 1;
      else if (k === 'd') n = Math.ceil(rows / 2);
      else if (k === 'G') n = lines.length - at;
      else if (k === 'b' || k === 'up' || k === 'k' || k === 'g') {
        // (back: the screen shows the earlier lines again)
        const back = k === 'g' ? at : k === 'b' ? rows * 2 : rows + 1;
        const from = Math.max(0, at - back);
        at = from;
        n = rows;
      }
      if (at >= lines.length) continue;
      ctx.out(lines.slice(at, at + n).join('\n') + '\n');
      at = Math.min(lines.length, at + n);
    }
    return 0;
  }
  const less0 = B.less;
  async function moreLess(ctx) {
    if (!atScreen(ctx)) return less0(ctx);
    const files = ctx.args.filter((a) => !/^[-+]/.test(a) || a === '-');
    if (!files.length) {
      if (ctx.stdin == null && !inherited(ctx)) {
        ctx.err(ctx.name === 'less' ? 'Missing filename ("less --help" for help)\n' : 'more: bad usage\nTry \'more --help\' for more information.\n');
        return 1;
      }
      return pager(ctx, await MG.shellUtil.inputOf(ctx, [], ctx.name), ctx.name, null);
    }
    let text = '', status = 0;
    for (const f of files) {
      const e = ctx.fs.get(f);
      if (!e) {
        ctx.err(`${ctx.name}: cannot open ${f}: No such file or directory\n`);
        status = 1;
        continue;
      }
      if (e.kind === 'dir') {
        ctx.err(ctx.name === 'less' ? `${f} is a directory\n` : `\n*** ${f}: directory ***\n\n`);
        status = 1;
        continue;
      }
      const t = await ctx.fs.readText(f);
      text += files.length > 1 ? `::::::::::::::\n${f}\n::::::::::::::\n${t}` : t;
    }
    if (text) await pager(ctx, text, ctx.name, files.length === 1 ? files[0] : null);
    return status;
  }
  B.more = moreLess;
  B.less = moreLess;

  /* ------------------------------------------------------------------
     nano: an editor inside the terminal
     ------------------------------------------------------------------ */
  const NANO_KEYS = [
    ['^G', 'Help'], ['^O', 'Write Out'], ['^W', 'Where Is'], ['^K', 'Cut'], ['^T', 'Execute'], ['^C', 'Location'],
    ['^X', 'Exit'], ['^R', 'Read File'], ['^\\', 'Replace'], ['^U', 'Paste'], ['^J', 'Justify'], ['^/', 'Go To Line']
  ];
  const NANO_HELP = `Main nano help text

 The nano editor is designed to emulate the functionality and ease-of-use of
 the UW Pico text editor. The bottom lines of the screen show the most
 commonly used shortcuts: ^ is the Ctrl key, so ^O is Ctrl+O.

 ^O   Write Out: save the file (it asks for the name: press Enter)
 ^S   Save the file under its name, without asking
 ^X   Exit (it asks first whether to save your changes)
 ^K   Cut the line the cursor is on
 ^U   Paste the cut line(s) where the cursor is
 ^W   Where Is: search for text (some browsers keep ^W for themselves)
 ^C   Location: where the cursor is
 ^G   This help

 On this page the browser keeps a few keys for itself: Ctrl+W, Ctrl+T and
 Ctrl+N belong to the browser in Chrome and Edge. Use the arrow keys, Home,
 End, Page Up and Page Down to move about.

                      (press ^X or Esc to close this help)`;
  function nanoOpen(T, opts) {
    return new Promise((resolve) => {
      const fs = opts.fs;
      let path = opts.path; // absolute, or null for a new buffer
      let saved = opts.text;
      let modified = false;
      let cut = [], lastWasCut = false;
      const name = () => (path ? MG.path.basename(path) : 'New Buffer');
      const title = h('div.nano-top', h('span.nano-ver', '  GNU nano 7.2'), h('span.nano-name'), h('span.nano-mod'));
      const ta = h('textarea.nano-text', { spellcheck: 'false', autocomplete: 'off', autocapitalize: 'off', 'aria-label': 'nano: the text of the file' });
      ta.value = opts.text;
      const status = h('div.nano-status', { 'aria-live': 'polite' });
      const keysEl = h('div.nano-keys');
      const helpEl = h('pre.nano-help', { hidden: true }, NANO_HELP);
      const box = h('div.nano', { role: 'dialog', 'aria-label': 'nano editor' }, title, ta, helpEl, status, keysEl);
      const body = T.root.querySelector('.term-body');
      body.classList.add('has-nano');
      body.appendChild(box);
      const showKeys = (list) => {
        keysEl.innerHTML = '';
        list.forEach(([k, l]) => keysEl.appendChild(h('span.nk', h('b', k), ' ' + l)));
      };
      showKeys(NANO_KEYS);
      const setTitle = () => {
        title.querySelector('.nano-name').textContent = name();
        title.querySelector('.nano-mod').textContent = modified ? 'Modified  ' : '';
      };
      setTitle();
      let msgTimer = null;
      const say = (text) => {
        status.innerHTML = '';
        if (text) status.appendChild(h('span.nano-msg', text));
        clearTimeout(msgTimer);
        msgTimer = setTimeout(() => {
          if (status.firstChild && status.firstChild.classList.contains('nano-msg')) status.innerHTML = '';
        }, 4000);
      };
      const lineCount = (t) => (t === '' ? 0 : t.split('\n').length - (t.endsWith('\n') ? 1 : 0));
      say(opts.message || '');
      let prompting = null; // the prompt that is open: Enter and ^C go to it
      const unload = (e) => {
        if (modified) {
          e.preventDefault();
          e.returnValue = '';
        }
      };
      window.addEventListener('beforeunload', unload);
      const close = () => {
        window.removeEventListener('beforeunload', unload);
        box.remove();
        body.classList.remove('has-nano');
        T._nano = null;
        resolve({ path, modified });
      };
      T._nano = { close };
      /** a question on the status line: a text to type (kind 'text') or Y/N (kind 'yn') → the answer, or null (^C) */
      const ask = (label, kind, def) =>
        new Promise((done) => {
          status.innerHTML = '';
          const lab = h('span.nano-q', label);
          status.appendChild(lab);
          let inp = null;
          if (kind === 'text') {
            inp = h('input.nano-in', { type: 'text', spellcheck: 'false', autocomplete: 'off', value: def || '' });
            status.appendChild(inp);
            showKeys([['^G', 'Help'], ['^C', 'Cancel'], ['Enter', 'Accept']]);
            setTimeout(() => {
              inp.focus();
              inp.setSelectionRange(inp.value.length, inp.value.length);
            }, 0);
          } else {
            showKeys([[' Y', 'Yes'], [' N', 'No'], ['^C', 'Cancel']]);
            status.tabIndex = -1;
            setTimeout(() => status.focus(), 0);
          }
          prompting = (answer) => {
            prompting = null;
            showKeys(NANO_KEYS);
            status.innerHTML = '';
            ta.focus();
            done(answer);
          };
          const onKey = (e) => {
            if (!prompting) return;
            if (e.ctrlKey && (e.key === 'c' || e.key === 'C')) {
              e.preventDefault();
              e.stopPropagation();
              prompting(null);
              say('[ Cancelled ]');
              return;
            }
            if (kind === 'text' && e.key === 'Enter') {
              e.preventDefault();
              e.stopPropagation();
              prompting(inp.value);
              return;
            }
            if (kind === 'yn' && /^[yYnN]$/.test(e.key)) {
              e.preventDefault();
              e.stopPropagation();
              prompting(e.key.toLowerCase());
            } else if (kind === 'yn' && !e.ctrlKey) {
              e.preventDefault();
              e.stopPropagation();
            }
          };
          (inp || status).addEventListener('keydown', onKey);
        });
      /** write the text to a file → true when written */
      const write = (target) => {
        let text = ta.value;
        if (text !== '' && !text.endsWith('\n')) text += '\n'; // (nano ends the file with a newline)
        const abs = fs.resolve(target);
        const shown = target;
        const parent = MG.path.dirname(abs);
        const e = fs.get(abs);
        let why = null;
        if (e && e.kind === 'dir') why = 'Is a directory';
        else if (!fs.isDir(parent)) why = fs.exists(parent) ? 'Not a directory' : 'No such file or directory';
        else if ((e && (e.protected || e.readonly || (e.perm != null && !(e.perm & 0o200)))) || (!e && fs.lockedDir && fs.lockedDir(parent))) why = 'Permission denied';
        if (why) {
          say(`[ Error writing ${shown}: ${why} ]`);
          return false;
        }
        try {
          fs.rewrite(abs, text);
        } catch (err) {
          say(`[ Error writing ${shown}: ${err.message || err} ]`);
          return false;
        }
        MG.bus.emit('vfs:created', { path: abs, program: 'nano' });
        MG.bus.emit('nano:saved', { path: abs, text });
        path = abs;
        saved = ta.value;
        modified = false;
        setTitle();
        const n = lineCount(text);
        say(`[ Wrote ${n} line${n === 1 ? '' : 's'} ]`);
        return true;
      };
      const writeOut = async () => {
        // (the name as nano shows it: the file's name alone when it is in the directory where nano was started)
        const target = await ask('File Name to Write: ', 'text', !path ? '' : MG.path.dirname(path) === fs.cwd ? MG.path.basename(path) : fs.pretty(path));
        if (target == null) return false;
        if (!target.trim()) {
          say('[ Cancelled ]');
          return false;
        }
        const abs = fs.resolve(target.replace(/^~(?=\/|$)/, fs.home));
        if (abs !== path && fs.exists(abs) && !fs.isDir(abs)) {
          const yn = await ask(`File "${target}" exists; OVERWRITE? `, 'yn');
          if (yn !== 'y') {
            if (yn === 'n') say('[ Cancelled ]');
            return false;
          }
        }
        return write(target.replace(/^~(?=\/|$)/, fs.home));
      };
      const exit = async () => {
        if (!modified) return close();
        const yn = await ask('Save modified buffer?  ', 'yn');
        if (yn === 'n') return close();
        if (yn !== 'y') return;
        if (await writeOut()) close();
      };
      const lineBounds = () => {
        const v = ta.value, p = ta.selectionStart;
        const s = v.lastIndexOf('\n', p - 1) + 1;
        let e = v.indexOf('\n', p);
        e = e < 0 ? v.length : e + 1;
        return [s, e];
      };
      const changed = () => {
        modified = ta.value !== saved;
        setTitle();
      };
      ta.addEventListener('input', () => {
        lastWasCut = false;
        changed();
      });
      const showHelp = (on) => {
        helpEl.hidden = !on;
        ta.hidden = on;
        if (on) showKeys([['^X', 'Close'], ['Esc', 'Close']]);
        else {
          showKeys(NANO_KEYS);
          ta.focus();
        }
      };
      const searchFor = async () => {
        const q = await ask('Search: ', 'text', ta._lastSearch || '');
        if (q == null || !q) return;
        ta._lastSearch = q;
        const v = ta.value;
        let at = v.indexOf(q, ta.selectionEnd);
        if (at < 0) at = v.indexOf(q);
        if (at < 0) return say(`[ "${q}" not found ]`);
        ta.focus();
        ta.setSelectionRange(at, at + q.length);
      };
      box.addEventListener('keydown', async (e) => {
        if (prompting) return;
        if (!helpEl.hidden) {
          if (e.key === 'Escape' || (e.ctrlKey && /^[xXgG]$/.test(e.key)) || e.key === 'q') {
            e.preventDefault();
            showHelp(false);
          }
          return;
        }
        if (!e.ctrlKey || e.altKey || e.metaKey) {
          if (e.key === 'F1') {
            e.preventDefault();
            showHelp(true);
          }
          return;
        }
        const k = e.key.toLowerCase();
        if (k === 'o') {
          e.preventDefault();
          await writeOut();
        } else if (k === 's') {
          e.preventDefault();
          if (path) write(path);
          else await writeOut();
        } else if (k === 'x') {
          e.preventDefault();
          await exit();
        } else if (k === 'k') {
          e.preventDefault();
          const [s, en] = lineBounds();
          const piece = ta.value.slice(s, en);
          if (!piece) return;
          cut = lastWasCut ? cut.concat([piece]) : [piece];
          ta.setRangeText('', s, en, 'start');
          lastWasCut = true;
          changed();
        } else if (k === 'u') {
          e.preventDefault();
          if (!cut.length) return say('[ Cutbuffer is empty ]');
          const [s] = lineBounds();
          let text = cut.join('');
          if (!text.endsWith('\n') && s < ta.value.length) text += '\n';
          ta.setRangeText(text, s, s, 'end');
          lastWasCut = false;
          changed();
        } else if (k === 'g') {
          e.preventDefault();
          showHelp(true);
        } else if (k === 'c') {
          if (window.getSelection && String(window.getSelection()) && ta.selectionStart !== ta.selectionEnd) return;
          e.preventDefault();
          const v = ta.value, p = ta.selectionStart;
          const lines = v.split('\n'), line = v.slice(0, p).split('\n').length;
          const col = p - (v.lastIndexOf('\n', p - 1) + 1) + 1;
          const lineLen = (lines[line - 1] || '').length + 1;
          const pc = (a, b) => (b ? Math.round((a / b) * 100) : 0);
          say(`[ line ${line}/${lines.length} (${pc(line, lines.length)}%), col ${col}/${lineLen} (${pc(col, lineLen)}%), char ${p}/${v.length} (${pc(p, v.length)}%) ]`);
        } else if (k === 'w' || k === 'f') {
          e.preventDefault();
          await searchFor();
        } else if (k === 'r' || k === 't' || k === 'j' || k === '\\' || k === '/' || k === '_') {
          e.preventDefault();
          say('[ Not available on this page: use ^O, ^X, ^K, ^U, ^W, ^C and ^G ]');
        }
      });
      ta.focus();
      if (opts.line) {
        const lines = ta.value.split('\n');
        const n = Math.max(1, Math.min(lines.length, opts.line));
        const at = lines.slice(0, n - 1).join('\n').length + (n > 1 ? 1 : 0);
        ta.setSelectionRange(at, at);
      } else ta.setSelectionRange(0, 0);
    });
  }
  async function nano(ctx) {
    const T = ctx.term;
    if (!T || !atScreen(ctx)) {
      ctx.err('Too many errors from stdin\n');
      ctx.io.note('nano works on the screen of the terminal only (not in a pipe or with its output in a file).');
      return 1;
    }
    let file = null, line = 0;
    for (const a of ctx.args) {
      if (/^\+\d+/.test(a)) line = parseInt(a.slice(1), 10);
      else if (a === '--help' || a === '-h') {
        ctx.out('Usage: nano [OPTIONS] [[+LINE[,COLUMN]] FILE]...\n\nTo save a file: Ctrl+O, then Enter. To leave nano: Ctrl+X.\n');
        return 0;
      } else if (a === '--version' || a === '-V') {
        ctx.out(' GNU nano, version 7.2 (the keys of nano, in this web page)\n');
        return 0;
      } else if (/^-/.test(a)) continue;
      else if (file == null) file = a;
    }
    const fs = ctx.fs;
    let text = '', message = '', abs = null;
    if (file != null) {
      abs = fs.resolve(file.replace(/^~(?=\/|$)/, fs.home));
      const e = fs.get(abs);
      if (e && e.kind === 'dir') {
        message = `[ "${file}" is a directory ]`;
        abs = null;
      } else if (e) {
        try {
          text = await fs.readText(abs);
        } catch (err) {
          ctx.err(`nano: cannot read ${file}: ${err.message || err}\n`);
          return 1;
        }
        if (/[\x00-\x08\x0e-\x1f]/.test(text.slice(0, 4000))) {
          ctx.err(`nano: ${file} is not a text file: it holds binary data (open it with less, or look at it with xxd)\n`);
          return 1;
        }
        const n = text === '' ? 0 : text.split('\n').length - (text.endsWith('\n') ? 1 : 0);
        message = e.protected || e.readonly ? `[ File '${file}' is unwritable ]` : `[ Read ${n} line${n === 1 ? '' : 's'} ]`;
      } else message = '[ New File ]';
    }
    T.statusEl.textContent = 'nano';
    await nanoOpen(T, { fs, path: abs, text, message, line });
    return 0;
  }
  B.nano = nano;
  B.pico = nano;
  MG.gm5.nanoOpen = nanoOpen;

  /* ------------------------------------------------------------------
     df: the disk here is the browser's storage for this site
     ------------------------------------------------------------------ */
  async function storage() {
    let quota = 0, usage = 0;
    try {
      const e = await navigator.storage.estimate();
      quota = e.quota || 0;
      usage = e.usage || 0;
    } catch (err) {
      /* (not available) */
    }
    if (!quota) {
      // (no estimate: what the files of the page take, out of nothing known)
      for (const [, e] of (MG.app && MG.app.fs ? MG.app.fs.entries : [])) if (e.kind !== 'dir') usage += (MG.app.fs.size(e) || 0);
      quota = Math.max(usage, 1);
    }
    return { size: quota, used: usage, avail: Math.max(0, quota - usage) };
  }
  /** Use% as df works it out: used / (used + available), rounded up */
  const usePct = (d) => (d.used + d.avail ? Math.ceil((d.used * 100) / (d.used + d.avail)) : 0);
  MG.gm5.diskUse = async () => usePct(await storage());
  /** a size as df -h writes it: powers of 1024 (-H: 1000), rounded up, one decimal below 10 */
  function human(bytes, si) {
    const base = si ? 1000 : 1024;
    const units = ['', 'K', 'M', 'G', 'T', 'P'];
    let v = bytes, u = 0;
    while (v >= base && u < units.length - 1) {
      v /= base;
      u++;
    }
    if (u === 0) return String(Math.ceil(v));
    if (v < 10) {
      const r = Math.ceil(v * 10) / 10;
      return (r >= 10 ? String(r) : r.toFixed(1)) + units[u];
    }
    const r = Math.ceil(v);
    return (r >= base ? '1.0' + units[u + 1] : String(r)) + units[u];
  }
  B.df = async (ctx) => {
    let hum = false, si = false, type = false, inodes = false;
    const paths = [];
    for (const a of ctx.args) {
      if (a === '-h' || a === '--human-readable') hum = true;
      else if (a === '-H' || a === '--si') si = hum = true;
      else if (a === '-T' || a === '--print-type') type = true;
      else if (a === '-i' || a === '--inodes') inodes = true;
      else if (/^-[hHTka]+$/.test(a)) {
        if (a.includes('h')) hum = true;
        if (a.includes('H')) si = hum = true;
        if (a.includes('T')) type = true;
      } else if (a === '--help') {
        ctx.out('Usage: df [OPTION]... [FILE]...\nShow information about the file system on which each FILE resides,\nor all file systems by default.\n\n  -h, --human-readable  print sizes in powers of 1024 (e.g., 1023M)\n  -H, --si              print sizes in powers of 1000 (e.g., 1.1G)\n  -T, --print-type      print file system type\n');
        return 0;
      } else if (/^-/.test(a)) throw userErr(`invalid option -- '${a.replace(/^-+/, '')[0]}'`);
      else paths.push(a);
    }
    for (const p of paths)
      if (!ctx.fs.exists(p)) {
        ctx.err(`df: ${p}: No such file or directory\n`);
        if (paths.length === 1) return 1;
      }
    if (inodes) {
      const n = MG.app && MG.app.fs ? MG.app.fs.entries.size : 0;
      ctx.out(`Filesystem      Inodes IUsed IFree IUse% Mounted on\nbrowser              -  ${String(n).padStart(4)}     -     - /\n`);
      return 0;
    }
    const d = await storage();
    const pct = usePct(d) + '%';
    const rows = [];
    if (hum) {
      rows.push(['Filesystem', type ? 'Type' : null, 'Size', 'Used', 'Avail', 'Use%', 'Mounted on']);
      rows.push(['browser', type ? 'idb' : null, human(d.size, si), human(d.used, si), human(d.avail, si), pct, '/']);
    } else {
      rows.push(['Filesystem', type ? 'Type' : null, '1K-blocks', 'Used', 'Available', 'Use%', 'Mounted on']);
      rows.push(['browser', type ? 'idb' : null, String(Math.ceil(d.size / 1024)), String(Math.ceil(d.used / 1024)), String(Math.floor(d.avail / 1024)), pct, '/']);
    }
    const cols = rows.map((r) => r.filter((x) => x != null));
    const w = cols[0].map((_, i) => Math.max(...cols.map((r) => r[i].length)));
    ctx.out(cols.map((r) => r.map((c, i) => (i === 0 || i === r.length - 1 ? c.padEnd(i === r.length - 1 ? 0 : Math.max(w[i], 14)) : c.padStart(w[i]))).join(' ')).join('\n') + '\n');
    if (atScreen(ctx)) ctx.io.note('On this page the disk is the storage that your browser gives the site, where it keeps your files: it is shown as one disk, mounted at /.');
    return 0;
  };

  /* ------------------------------------------------------------------
     top, ps, kill: the terminal's own programs
     ------------------------------------------------------------------ */
  const SHELL_PID = 4242; // (what $$ says in this shell)
  let lastPid = SHELL_PID + 10;
  const nextPid = () => (lastPid += 1 + Math.floor(Math.random() * 3));
  const started = Date.now() - performance.now();
  MG.bus.on('term:command', () => nextPid());
  /* how busy the page's main thread is – where the shell and its own commands run: a timer that should fire every
     250 ms, and how late it is */
  const load = { busy: 0, l1: 0, l5: 0, l15: 0, last: performance.now(), total: 0 };
  setInterval(() => {
    const now = performance.now();
    const late = Math.max(0, now - load.last - 250);
    const frac = Math.min(1, late / (now - load.last));
    load.total += late;
    load.busy = load.busy * 0.8 + frac * 0.2;
    const dt = (now - load.last) / 1000;
    load.l1 += (frac - load.l1) * (1 - Math.exp(-dt / 60));
    load.l5 += (frac - load.l5) * (1 - Math.exp(-dt / 300));
    load.l15 += (frac - load.l15) * (1 - Math.exp(-dt / 900));
    load.last = now;
  }, 250);
  const clock = (d) => d.toTimeString().slice(0, 8);
  function uptime() {
    const s = Math.floor((Date.now() - started) / 1000);
    if (s < 3600) return `${Math.max(0, Math.floor(s / 60))} min`;
    const hh = Math.floor(s / 3600), mm = Math.floor((s % 3600) / 60);
    return `${hh}:${String(mm).padStart(2, '0')}`;
  }
  const cpuTime = (ms) => {
    const cs = Math.floor(ms / 10), s = Math.floor(cs / 100), m = Math.floor(s / 60);
    return `${m}:${String(s % 60).padStart(2, '0')}.${String(cs % 100).padStart(2, '0')}`;
  };
  function memInfo() {
    const pm = performance.memory;
    if (pm && pm.jsHeapSizeLimit) return { total: pm.jsHeapSizeLimit, used: pm.usedJSHeapSize, heap: pm.totalJSHeapSize };
    return null;
  }
  /* The terminal's programs: bash – the page itself, whose memory and main thread the shell and its commands use – and
     top, which only draws its screen. (Memory: Chrome and Edge tell a page about its own; other browsers do not: -) */
  function procs(topPid, top) {
    const user = MG.user.name();
    const mem = memInfo();
    const kb = (b) => (b == null ? '-' : String(Math.round(b / 1024)));
    const pmem = (b) => (b == null || !mem ? '-' : ((b / mem.total) * 100).toFixed(1));
    const page = mem ? { virt: mem.heap, res: mem.used } : { virt: null, res: null };
    return [
      { pid: topPid, user, s: 'R', cpu: top.cpu, virt: mem ? 0 : null, res: mem ? 0 : null, time: top.ms, cmd: 'top' },
      { pid: SHELL_PID, user, s: 'S', cpu: Math.max(0, Math.round((load.busy * 100 - top.cpu) * 10) / 10), virt: page.virt, res: page.res, time: Math.max(0, load.total - top.ms), cmd: 'bash' }
    ].map((p) => Object.assign(p, { virtS: kb(p.virt), resS: kb(p.res), shr: p.res == null ? '-' : '0', mem: pmem(p.res) }));
  }
  function topText(topPid, top, sortBy) {
    const ps = procs(topPid, top);
    if (sortBy === 'M') ps.sort((a, b) => (b.res || 0) - (a.res || 0));
    else ps.sort((a, b) => b.cpu - a.cpu);
    const mem = memInfo();
    const f2 = (x) => x.toFixed(2);
    const us = (load.busy * 100).toFixed(1), id = (100 - load.busy * 100).toFixed(1);
    const mib = (b) => (b / 1048576).toFixed(1).padStart(8);
    const head = [
      `top - ${clock(new Date())} up ${uptime()},  1 user,  load average: ${f2(load.l1)}, ${f2(load.l5)}, ${f2(load.l15)}`,
      `Tasks:   ${ps.length} total,   1 running,   ${ps.length - 1} sleeping,   0 stopped,   0 zombie`,
      `%Cpu(s): ${us.padStart(4)} us,  0.0 sy,  0.0 ni, ${id.padStart(4)} id,  0.0 wa,  0.0 hi,  0.0 si,  0.0 st`,
      mem ? `MiB Mem : ${mib(mem.total)} total, ${mib(mem.total - mem.heap)} free, ${mib(mem.used)} used, ${mib(mem.heap - mem.used)} buff/cache` : 'MiB Mem :        - total,        - free,        - used,        - buff/cache',
      'MiB Swap:      0.0 total,      0.0 free,      0.0 used.        - avail Mem',
      ''
    ];
    const bar = '    PID USER      PR  NI    VIRT    RES    SHR S  %CPU  %MEM     TIME+ COMMAND';
    const rows = ps.map((p) => `${String(p.pid).padStart(7)} ${p.user.slice(0, 8).padEnd(8)}  20   0 ${p.virtS.padStart(7)} ${p.resS.padStart(6)} ${p.shr.padStart(6)} ${p.s} ${p.cpu.toFixed(1).padStart(5)} ${p.mem.padStart(5)} ${cpuTime(p.time).padStart(9)} ${p.cmd}`);
    return { head, bar, rows };
  }
  const TOP_NOTE = 'A web page cannot see the other programs on your computer: top here lists the terminal\'s own programs (the shell, bash, and top itself), and the load and memory of this page.';
  B.top = async (ctx) => {
    let batch = false, n = Infinity, delay = 3;
    const a = ctx.args.slice();
    for (let i = 0; i < a.length; i++) {
      const x = a[i];
      if (x === '-b' || x === '--batch') batch = true;
      else if (x === '-n') n = parseInt(a[++i], 10);
      else if (/^-n\d+$/.test(x)) n = parseInt(x.slice(2), 10);
      else if (x === '-d') delay = parseFloat(a[++i]);
      else if (/^-d[\d.]+$/.test(x)) delay = parseFloat(x.slice(2));
      else if (/^-b?n\d+$/.test(x)) {
        batch = batch || x.includes('b');
        n = parseInt(x.replace(/\D/g, ''), 10);
      } else if (x === '-h' || x === '-v' || x === '--version') {
        ctx.out('  procps-ng 4.0.4 (top, as far as a web page can have it)\nUsage:\n  top -hv | -bcEeHiOSs1 -d secs -n max -u|U user -p pid(s) -o field -w [cols]\n');
        return 0;
      }
    }
    if (!isFinite(delay) || delay <= 0) delay = 3;
    if (!isFinite(n) || n <= 0) n = batch ? Infinity : Infinity;
    const T = ctx.term;
    const myPid = nextPid();
    // (top's own time: the time it takes to work out and draw its screen)
    const me = { ms: 0, cpu: 0, last: performance.now() };
    const timed = (fn) => {
      const a = performance.now();
      const out = fn();
      const took = performance.now() - a;
      me.ms += took;
      const since = performance.now() - me.last;
      me.cpu = since > 0 ? Math.round(((took * 100) / since) * 10) / 10 : 0;
      me.last = performance.now();
      return out;
    };
    if (batch || !atScreen(ctx)) {
      for (let k = 0; k < n; k++) {
        if (k) {
          await new Promise((r) => setTimeout(r, delay * 1000));
          if (T && T.cancelled) break;
        }
        const s = timed(() => topText(myPid, me, 'P'));
        ctx.out(s.head.join('\n') + '\n' + s.bar + '\n' + s.rows.join('\n') + '\n\n');
        if (!isFinite(n) && !batch) break;
        if (!isFinite(n) && k > 1000) break;
      }
      return 0;
    }
    // full screen, updated every few seconds until q
    const body = T.root.querySelector('.term-body');
    const pre = h('pre.top-screen');
    const box = h('div.top-box', { tabindex: '0', role: 'region', 'aria-label': 'top: the programs that are running' }, pre, h('div.top-foot', 'Press q to quit, Shift+P to sort by %CPU, Shift+M to sort by %MEM, and the space bar to update now.'));
    body.classList.add('has-nano');
    body.appendChild(box);
    let sortBy = 'P', note = '';
    const draw = () =>
      timed(() => {
        const s = topText(myPid, me, sortBy);
        pre.innerHTML = s.head.map(esc).join('\n') + (note ? esc(note) : '') + '\n' + `<span class="top-bar">${esc(s.bar.padEnd(Math.max(s.bar.length, 96)))}</span>` + '\n' + s.rows.map(esc).join('\n');
        note = '';
      });
    draw();
    box.focus();
    let count = 0;
    await new Promise((resolve) => {
      const timer = setInterval(() => {
        draw();
        if (++count >= n) finish();
      }, delay * 1000);
      const finish = () => {
        clearInterval(timer);
        box.removeEventListener('keydown', onKey);
        box.remove();
        body.classList.remove('has-nano');
        T._softStop = null;
        resolve();
      };
      const onKey = (e) => {
        if (e.ctrlKey && (e.key === 'c' || e.key === 'C')) {
          e.preventDefault();
          return finish();
        }
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        e.preventDefault();
        if (e.key === 'q' || e.key === 'Q' || e.key === 'Escape') return finish();
        if (e.key === 'P') sortBy = 'P';
        else if (e.key === 'M') sortBy = 'M';
        else if (e.key === 'h' || e.key === '?') note = '\n(Help: q quit, P sort by %CPU, M sort by %MEM, space update. The other keys of top are not here.)';
        else if (e.key !== ' ') note = `\nUnknown command - try 'h' for help`;
        draw();
      };
      box.addEventListener('keydown', onKey);
      box.addEventListener('mousedown', () => setTimeout(() => box.focus(), 0));
      T._softStop = { onStop: finish };
    });
    T.focus();
    ctx.io.note(TOP_NOTE);
    return 0;
  };
  B.ps = (ctx) => {
    const full = ctx.args.some((a) => /^(-e|-A|aux|-ef|-aux|ax|-a|a)$/.test(a) || /^-?[a-z]*[ex]/.test(a));
    const pid = nextPid();
    if (ctx.args.some((a) => /u/.test(a.replace(/^-/, '')) && !a.startsWith('--'))) {
      const user = MG.user.name();
      ctx.out(`USER         PID %CPU %MEM    VSZ   RSS TTY      STAT START   TIME COMMAND\n${user.padEnd(8)}    ${SHELL_PID}  0.0    -      -     - pts/0    Ss   ${clock(new Date(started)).slice(0, 5)}   ${cpuTime(load.total).split('.')[0]} bash\n${user.padEnd(8)}    ${pid}  0.0    -      -     - pts/0    R+   ${clock(new Date()).slice(0, 5)}   0:00 ps ${ctx.args.join(' ')}\n`);
    } else ctx.out(`    PID TTY          TIME CMD\n   ${SHELL_PID} pts/0    00:00:00 bash\n   ${pid} pts/0    00:00:00 ps\n`);
    if (full && atScreen(ctx)) ctx.io.note('A web page cannot see the other programs on your computer: ps here lists the terminal\'s own.');
    return 0;
  };
  const SIGNALS = ['HUP', 'INT', 'QUIT', 'ILL', 'TRAP', 'ABRT', 'BUS', 'FPE', 'KILL', 'USR1', 'SEGV', 'USR2', 'PIPE', 'ALRM', 'TERM'];
  B.kill = (ctx) => {
    const a = ctx.args.filter((x) => x !== '--');
    if (!a.length) {
      ctx.err('kill: usage: kill [-s sigspec | -n signum | -sigspec] pid | jobspec ... or kill -l [sigspec]\n');
      return 2;
    }
    if (a[0] === '-l' || a[0] === '-L') {
      ctx.out(SIGNALS.map((s, i) => `${String(i + 1).padStart(2)}) SIG${s}`).join('\t').replace(/((?:[^\t]*\t){4}[^\t]*)\t/g, '$1\n') + '\n');
      return 0;
    }
    let sig = 'TERM';
    const pids = [];
    for (let i = 0; i < a.length; i++) {
      const x = a[i];
      if (x === '-s' || x === '-n') sig = String(a[++i] || '').toUpperCase().replace(/^SIG/, '');
      else if (/^-\w+$/.test(x)) sig = x.slice(1).toUpperCase().replace(/^SIG/, '');
      else pids.push(x);
    }
    let status = 0;
    for (const p of pids) {
      if (!/^-?\d+$/.test(p)) {
        ctx.err(`bash: kill: ${p}: arguments must be process or job IDs\n`);
        status = 1;
      } else if (Number(p) === SHELL_PID) {
        // (an interactive bash does not stop for SIGTERM; SIGKILL would close the terminal)
        if (sig === 'KILL' || sig === '9' || sig === 'HUP' || sig === '1') ctx.io.note(`On Linux, kill -${sig} ${p} would end the shell and close this terminal window. Here the terminal stays open.`);
      } else {
        ctx.err(`bash: kill: (${p}) - No such process\n`);
        status = 1;
      }
    }
    return status;
  };

  /* ------------------------------------------------------------------
     ping: the address is real (looked up through DNS over HTTPS); each
     line times a web request to the server, not one of ping's messages
     ------------------------------------------------------------------ */
  async function lookup(name) {
    const tries = [
      ['https://dns.google/resolve?type=A&name=' + encodeURIComponent(name), {}],
      ['https://cloudflare-dns.com/dns-query?type=A&name=' + encodeURIComponent(name), { headers: { accept: 'application/dns-json' } }]
    ];
    let lastErr = null;
    for (const [url, init] of tries) {
      try {
        const r = await fetch(url, Object.assign({ cache: 'no-store', credentials: 'omit' }, init));
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const j = await r.json();
        if (j.Status === 3) return { nx: true };
        const a = (j.Answer || []).filter((x) => x.type === 1).map((x) => x.data);
        if (a.length) return { addr: a[0] };
        if (j.Status === 0) return { nx: true };
      } catch (e) {
        lastErr = e;
      }
    }
    return { fail: lastErr || true };
  }
  MG.gm5.lookup = lookup;
  B.ping = async (ctx) => {
    let count = Infinity, interval = 1, wait = 10, host = null, quiet = false;
    const a = ctx.args.slice();
    for (let i = 0; i < a.length; i++) {
      const x = a[i];
      if (x === '-c') count = parseInt(a[++i], 10);
      else if (/^-c\d+$/.test(x)) count = parseInt(x.slice(2), 10);
      else if (x === '-i') interval = parseFloat(a[++i]);
      else if (x === '-W' || x === '-w') wait = parseFloat(a[++i]);
      else if (x === '-q') quiet = true;
      else if (x === '-4' || x === '-n' || x === '-v') continue;
      else if (x === '-V') {
        ctx.out('ping from iputils 20240117 (the address is looked up for real; the times are of web requests)\n');
        return 0;
      } else if (/^-/.test(x)) {
        ctx.err(`ping: invalid option -- '${x.replace(/^-+/, '')[0]}'\n`);
        return 2;
      } else host = x;
    }
    if (!host) {
      ctx.err('ping: usage error: Destination address required\n');
      return 1;
    }
    if (!(count > 0)) {
      if (Number.isNaN(count)) {
        ctx.err(`ping: invalid argument: '${a[a.indexOf('-c') + 1]}'\n`);
        return 1;
      }
      count = Infinity;
    }
    if (!(interval >= 0.2)) interval = 1;
    const T = ctx.term;
    let addr;
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) addr = host;
    else {
      const r = await lookup(host);
      if (r.nx) {
        ctx.err(`ping: ${host}: Name or service not known\n`);
        return 2;
      }
      if (!r.addr) {
        ctx.err(`ping: ${host}: Temporary failure in name resolution\n`);
        if (atScreen(ctx)) ctx.io.note('The address could not be looked up: is this computer on the internet?');
        return 2;
      }
      addr = r.addr;
    }
    ctx.out(`PING ${host} (${addr}) 56(84) bytes of data.\n`);
    if (atScreen(ctx)) ctx.io.note(`A web page cannot send ping's messages, so each line below times a web request to ${host} instead. The address above is real.`);
    const times = [];
    let sent = 0;
    const t0 = performance.now();
    if (T) T._softStop = { onStop: () => {} };
    try {
      while (sent < count) {
        if (T && T.cancelled) break;
        sent++;
        const start = performance.now();
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), wait * 1000);
        const tick = setInterval(() => T && T.cancelled && ctrl.abort(), 100);
        let ok = false;
        try {
          await fetch(`https://${host}/favicon.ico?gm5ping=${Date.now()}`, { mode: 'no-cors', cache: 'no-store', credentials: 'omit', signal: ctrl.signal });
          ok = true;
        } catch (e) {
          ok = false;
        } finally {
          clearTimeout(timer);
          clearInterval(tick);
        }
        if (T && T.cancelled) {
          sent--;
          break;
        }
        const ms = performance.now() - start;
        if (ok) {
          times.push(ms);
          if (!quiet) ctx.out(`reply from ${host}: request ${sent} time=${ms < 10 ? ms.toFixed(2) : ms < 100 ? ms.toFixed(1) : Math.round(ms)} ms\n`);
        } else if (!quiet) ctx.out(`no reply from ${host}: request ${sent}\n`);
        if (sent < count) {
          const left = interval * 1000 - (performance.now() - start);
          for (let w = 0; w < left && !(T && T.cancelled); w += 100) await new Promise((r) => setTimeout(r, Math.min(100, left - w)));
        }
      }
    } finally {
      if (T) T._softStop = null;
    }
    if (T && T.cancelled) ctx.out('^C\n');
    const total = Math.round(performance.now() - t0);
    const lost = sent ? Math.round(((sent - times.length) / sent) * 100) : 0;
    ctx.out(`\n--- ${host} ping statistics ---\n${sent} requests sent, ${times.length} answered, ${lost}% lost, time ${total}ms\n`);
    if (times.length) {
      const min = Math.min(...times), max = Math.max(...times), avg = times.reduce((x, y) => x + y, 0) / times.length;
      const mdev = Math.sqrt(times.reduce((x, y) => x + (y - avg) ** 2, 0) / times.length);
      ctx.out(`rtt min/avg/max/mdev = ${min.toFixed(3)}/${avg.toFixed(3)}/${max.toFixed(3)}/${mdev.toFixed(3)} ms\n`);
    }
    if (T) T.cancelled = false;
    return times.length ? 0 : 1;
  };

  /* ------------------------------------------------------------------
     man pages of these commands
     ------------------------------------------------------------------ */
  const OWN = {
    nano: 'nano – a simple text editor, inside the terminal.\n\n  nano FILE          open FILE (a new file if it is not there)\n  nano +12 FILE      open it at line 12\n\nKeys (^ is Ctrl): ^O save (then Enter), ^X exit, ^K cut a line, ^U paste it, ^W search, ^C where am I, ^G help.\nIn Chrome and Edge, Ctrl+W, Ctrl+T and Ctrl+N belong to the browser.',
    more: 'more – show a text one screen at a time.\n\n  more FILE\n  sort FILE | more\n\nKeys: space the next screen, Enter the next line, b back, q quit.',
    less: 'less – show a text one screen at a time, and go back and forth in it.\n\n  less FILE\n\nKeys: space or Page Down the next screen, b or Page Up back, ↑ and ↓ a line, g the start, G the end, q quit.',
    df: 'df – how full the disks are.\n\n  df        sizes in blocks of 1,024 bytes\n  df -h     sizes in K, M, G (powers of 1,024)\n  df -H     sizes in powers of 1,000\n\nOn this page the disk is the storage your browser gives the site for its files, mounted at /.',
    top: 'top – the programs that are running, updated every 3 seconds.\n\n  top              full screen: q quits, Shift+P sorts by %CPU, Shift+M by %MEM\n  top -b -n 1      once, as text (for a pipe or a file)\n  top -d 1         update every second\n\nOn this page top lists the terminal\'s own programs: a web page cannot see the other programs on your computer.',
    ps: 'ps – the programs that are running.\n\n  ps        those of this terminal\n  ps aux    all, with their users (here: the terminal\'s own)',
    kill: 'kill – send a signal to a program, by its PID (the number in the first column of top or ps).\n\n  kill PID        ask it to stop (SIGTERM)\n  kill -9 PID     stop it at once (SIGKILL)\n  kill -l         the signals\n\nYou can only stop your own programs.',
    ping: 'ping – is a server there, and how long does it take to answer?\n\n  ping -c 4 www.google.com\n\nThe first line shows the server\'s IP address. A web page cannot send ping\'s own messages (ICMP): on this page each line times a web request to the server instead. Without -c, Ctrl+C stops it.'
  };
  const man0 = B.man;
  B.man = (ctx) => {
    const name = ctx.args.filter((a) => !a.startsWith('-'))[0];
    if (OWN[name]) {
      ctx.out(OWN[name] + '\n');
      return 0;
    }
    return man0(ctx);
  };
  MG.gm5.manPages = OWN;
})();
