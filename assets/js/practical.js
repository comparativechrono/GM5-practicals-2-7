/* =====================================================================
   The practical in the left pane: chapters, ▶ "show me" buttons, tasks
   that tick themselves, questions, progress and "My answers".

   Ported from the tutorial engine of the genomics practicals
   (variant-practicals, tutorial.js) to the workbench's page (app-gm5.js
   builds the tabs and runs the ▶ buttons; this file the text around them).

   Markup:
     <section class="chapter" id="…" data-num="1" data-title="…" data-bench="terminal">
     <li data-task="id" data-auto="term:command line~ls -a code=0">  ticks itself when the event matches
     <li data-task="id" data-check="name:arg">                       … or when MG.checks.name(type, data, arg) is true
     <div class="q" data-q="id" [data-accept="regex||regex" data-hint="…"] [data-type="mcq"]>
        <div class="q-text">…</div> [<div class="mcq"><label data-correct data-why="…"><input type="radio"> …</label>…</div>]
        [<div class="q-model">…</div>]   shown with "Show answer" when the page allows it (body data-answers="show")
   ===================================================================== */
(function () {
  'use strict';
  const MG = window.MG;
  const { h, esc, bus, toast, store, $, $$ } = MG;
  MG.app = MG.app || {};
  MG.checks = MG.checks || {};
  const params = new URLSearchParams(location.search);
  const SHOW_ANSWERS = () => document.body.dataset.answers === 'show' || params.has('answers');

  /* what the browser keeps for every page of the site at once (MG.store keeps things for one page): whether the
     person works in the terminal or a notebook, and what else the pages share */
  const SITE = () => ((MG.config && MG.config.storePrefix) || 'gm5') + ':shared:';
  MG.siteStore = MG.siteStore || {
    get(key, fallback) {
      try {
        const v = localStorage.getItem(SITE() + key);
        return v == null ? fallback : JSON.parse(v);
      } catch (e) {
        return fallback;
      }
    },
    set(key, value) {
      try {
        localStorage.setItem(SITE() + key, JSON.stringify(value));
        return true;
      } catch (e) {
        return false;
      }
    },
    remove(key) {
      try {
        localStorage.removeItem(SITE() + key);
      } catch (e) {
        /* (no storage) */
      }
    }
  };

  const state = store.get('progress', null) || { tasks: {}, answers: {}, name: '' };
  if (!state.tasks) state.tasks = {};
  if (!state.answers) state.answers = {};
  const save = MG.debounce(() => store.set('progress', state), 300);
  MG.practical = { state, save: () => save() };

  /* ------------------------------------------------------------------
     Chapters
     ------------------------------------------------------------------ */
  let chapters = [];
  function initChapters() {
    chapters = $$('.chapter');
    const nav = $('.ch-nav');
    chapters.forEach((ch, k) => {
      const b = h('button.ch-tab', { type: 'button', dataset: { ch: ch.id } }, h('span.num', ch.dataset.num || String(k)), h('span', ch.dataset.title || ch.id));
      b.addEventListener('click', () => showChapter(ch.id, true));
      if (nav) nav.appendChild(b);
      const row = h('div.next-row');
      const prev = chapters[k - 1], next = chapters[k + 1];
      row.appendChild(prev ? mkNav('← ' + (prev.dataset.title || ''), prev.id) : h('span'));
      row.appendChild(next ? mkNav((next.dataset.title || '') + ' →', next.id, true) : h('span'));
      ch.appendChild(row);
    });
    window.addEventListener('hashchange', () => routeHash());
    routeHash(true);
  }
  function mkNav(label, id, primary) {
    const b = h('button.btn' + (primary ? '.primary' : ''), { type: 'button' }, label);
    b.addEventListener('click', () => showChapter(id, true));
    return b;
  }
  function routeHash(initial) {
    const id = decodeURIComponent(location.hash.replace('#', ''));
    const el = id && document.getElementById(id);
    const ch = chapters.find((c) => c.id === id) || (el && el.closest('.chapter'));
    if (ch) {
      showChapter(ch.id, false);
      if (el && el !== ch) setTimeout(() => el.scrollIntoView({ block: 'start' }), 60);
    } else if (initial) {
      const last = store.get('chapter', null);
      showChapter(chapters.some((c) => c.id === last) ? last : chapters[0] && chapters[0].id, false);
    }
  }
  const scroller = () => $('.help-body') || $('.tut');
  function showChapter(id, push) {
    chapters.forEach((c) => (c.hidden = c.id !== id));
    $$('.ch-tab').forEach((b) => {
      const on = b.dataset.ch === id;
      b.classList.toggle('on', on);
      if (on) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    });
    store.set('chapter', id);
    if (push) {
      history.replaceState(null, '', '#' + id);
      const sc = $('.tut');
      if (sc) sc.scrollTop = 0;
      const tab = $(`.ch-tab[data-ch="${id}"]`);
      if (tab && tab.scrollIntoView) tab.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
    // (the workbench stays on the tab the person chose: a chapter that uses another tab marks it, see initNudges)
    bus.emit('app:chapter', { id });
    setTimeout(() => evalTasks(null, null), 50);
  }
  MG.app.showChapter = showChapter;
  /** a ▶ button with data-goto="id": a chapter, or a place inside one */
  MG.app.gotoTarget = (id) => {
    const el = document.getElementById(id);
    if (!el) return;
    if (el.classList.contains('chapter')) return showChapter(id, true);
    const ch = el.closest('.chapter');
    if (ch) showChapter(ch.id, true);
    setTimeout(() => {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      el.classList.add('flash-attn');
      setTimeout(() => el.classList.remove('flash-attn'), 1400);
    }, 60);
  };

  /* ------------------------------------------------------------------
     Tasks: tick themselves when the matching thing happens
     ------------------------------------------------------------------ */
  const taskEls = [];
  function parseSpec(spec) {
    return spec.split('||').map((one) => {
      const parts = one.trim().split(/\s+(?=[a-zA-Z_]+[=~<>!])/);
      const ev = parts.shift();
      const conds = parts
        .map((p) => {
          const m = /^([a-zA-Z_]+)(!~|[=~<>])(.*)$/.exec(p.trim());
          return m ? { k: m[1], op: m[2], v: m[3] } : null;
        })
        .filter(Boolean);
      return { ev, conds };
    });
  }
  function matches(spec, type, d) {
    return spec.some(
      (s) =>
        s.ev === type &&
        s.conds.every((c) => {
          const val = d[c.k];
          if (c.op === '=') return String(val).toLowerCase() === c.v.toLowerCase();
          if (c.op === '~') return String(val == null ? '' : val).toLowerCase().includes(c.v.toLowerCase());
          if (c.op === '!~') return !String(val == null ? '' : val).toLowerCase().includes(c.v.toLowerCase());
          if (c.op === '>') return Number(val) > Number(c.v);
          if (c.op === '<') return Number(val) < Number(c.v);
          return false;
        })
    );
  }
  function initTasks() {
    $$('[data-task]').forEach((li) => {
      const id = li.dataset.task;
      const cb = h('input', { type: 'checkbox', 'aria-label': 'Mark as done' });
      const lab = h('label.task-check', { title: 'Tick when done' }, cb, h('span', 'done'));
      li.prepend(lab);
      if (li.dataset.auto || li.dataset.check) lab.title = 'Ticks itself when you do it, or tick it yourself';
      cb.addEventListener('change', () => setTask(id, cb.checked, false));
      const t = { id, li, cb, spec: li.dataset.auto ? parseSpec(li.dataset.auto) : null, check: li.dataset.check || null };
      taskEls.push(t);
      if (state.tasks[id]) mark(t, true, state.tasks[id] === 'auto');
    });
    bus.on('*', (d, type) => {
      if (/^(viewer:|files:|vfs:changed|wasm:)/.test(type)) return;
      evalTasks(type, d);
    });
    /* A command run in a notebook (a %%bash cell, or Python's !command) counts as the same command typed in the
       terminal: each command of the cell is checked as a term:command, with the exit status of the cell. */
    bus.on('nb:shell', (d) => {
      const nb = MG.app.nbApp && MG.app.nbApp.view;
      const cwd = nb && MG.app.fs ? MG.app.fs.pretty(MG.path.dirname(nb.path)) : '';
      for (const line of splitCommands(String((d && d.cmd) || ''))) {
        const argv = line.trim().split(/\s+/);
        evalTasks('term:command', { line: line.trim(), code: d.code, name: argv[0] || '', sub: argv[1] || '', cwd, via: 'notebook' });
      }
    });
  }
  /** the commands of a script, one by one: a command that goes on over several lines (a quote, a loop, a line that
      ends in \) stays whole; empty lines and comments are left out */
  function splitCommands(text) {
    const SL = MG.shellLang;
    const out = [];
    let acc = null;
    for (const line of text.replace(/\r/g, '').split('\n')) {
      if (acc == null && (!line.trim() || /^\s*#/.test(line))) continue;
      acc = acc == null ? line : acc + '\n' + line;
      let more = false;
      try {
        more = !!(SL && SL.incomplete && SL.incomplete(acc));
      } catch (e) {
        more = false;
      }
      if (!more) {
        out.push(acc);
        acc = null;
      }
    }
    if (acc != null) out.push(acc);
    return out;
  }
  MG.practical.splitCommands = splitCommands;
  /* A task ticks only in the chapter that is being read: the same command in a later chapter is a step of its own. */
  function evalTasks(type, d) {
    const active = chapters.find((c) => !c.hidden);
    taskEls.forEach((t) => {
      if (state.tasks[t.id]) return;
      if (active && !active.contains(t.li)) return;
      let ok = false;
      if (t.spec && type && matches(t.spec, type, d || {})) ok = true;
      if (!ok && t.check) {
        const [name, arg] = t.check.split(':');
        const fn = MG.checks[name];
        if (fn) {
          try {
            ok = !!fn(type, d || {}, arg);
          } catch (e) {
            ok = false;
          }
        }
      }
      if (ok) setTask(t.id, true, true);
    });
  }
  function mark(t, on, auto) {
    t.cb.checked = on;
    t.li.classList.toggle('task-done', on);
    const tag = t.li.querySelector('.auto-tag');
    if (auto && on && !tag) t.li.querySelector('.task-check').appendChild(h('span.auto-tag', '✓ seen'));
    if (!on && tag) tag.remove();
  }
  function setTask(id, on, auto) {
    const t = taskEls.find((x) => x.id === id);
    if (!t) return;
    if (on) state.tasks[id] = auto ? 'auto' : true;
    else delete state.tasks[id];
    mark(t, on, auto);
    save();
    updateProgress();
    if (on) bus.emit('task:done', { id, auto: !!auto });
  }
  MG.checks = MG.checks || {};

  /* ------------------------------------------------------------------
     Questions
     ------------------------------------------------------------------ */
  const qEls = [];
  function initQuestions() {
    let n = 0;
    $$('.q').forEach((q) => {
      n++;
      const id = q.dataset.q || 'q' + n;
      const text = q.querySelector('.q-text');
      const model = q.querySelector('.q-model');
      if (model) model.hidden = true;
      const chap = q.closest('.chapter');
      const num = q.dataset.label || 'Q' + (chap ? (chap.dataset.num || '') + '.' : '') + (qEls.filter((x) => x.q.closest('.chapter') === chap).length + 1);
      const head = h('div.q-h', h('span.q-n', num));
      if (text) head.appendChild(text);
      q.prepend(head);
      const body = h('div.q-body');
      const actions = h('div.q-actions');
      const fb = h('span.q-feedback', { 'aria-live': 'polite' });
      const rec = { id, q, fb, model, num, type: q.dataset.type || (q.dataset.accept ? 'short' : 'text') };
      const saved = state.answers[id] || {};
      if (rec.type === 'mcq') {
        const opts = q.querySelector('.mcq');
        if (opts) {
          opts.querySelectorAll('input').forEach((inp, k) => {
            inp.name = 'mcq-' + id;
            inp.value = String(k);
            if (saved.choice === String(k)) inp.checked = true;
            inp.addEventListener('change', () => checkMCQ(rec, true));
          });
          body.appendChild(opts);
        }
      } else {
        const label = 'Your answer to ' + num;
        const inp = rec.type === 'short' ? h('input', { type: 'text', 'aria-label': label, placeholder: q.dataset.placeholder || 'Your answer', spellcheck: 'false' }) : h('textarea', { 'aria-label': label, rows: q.dataset.rows || '3', placeholder: q.dataset.placeholder || 'Type your answer. It is saved in this browser.' });
        inp.value = saved.text || '';
        rec.input = inp;
        body.appendChild(inp);
        inp.addEventListener('input', () => {
          state.answers[id] = Object.assign(state.answers[id] || {}, { text: inp.value });
          if (rec.type !== 'short') {
            state.answers[id].done = inp.value.trim().length > 3;
            q.classList.toggle('answered', state.answers[id].done);
          }
          save();
          updateProgressSoon();
        });
        if (rec.type === 'short') {
          const chk = h('button.btn.small', { type: 'button', html: MG.icon('check') + '<span>Check</span>' });
          chk.addEventListener('click', () => checkShort(rec, true));
          inp.addEventListener('keydown', (e) => e.key === 'Enter' && (e.preventDefault(), checkShort(rec, true)));
          actions.appendChild(chk);
        }
      }
      if (model && SHOW_ANSWERS()) {
        const sb = h('button.btn.small', { type: 'button', text: 'Show answer' });
        sb.addEventListener('click', () => {
          model.hidden = !model.hidden;
          sb.textContent = model.hidden ? 'Show answer' : 'Hide answer';
          if (!model.hidden) {
            state.answers[id] = Object.assign(state.answers[id] || {}, { revealed: true });
            save();
          }
        });
        actions.appendChild(sb);
      }
      actions.appendChild(fb);
      body.appendChild(actions);
      if (model) {
        model.classList.add('q-answer');
        body.appendChild(model);
      }
      q.appendChild(body);
      qEls.push(rec);
      if (rec.type === 'short' && saved.text) checkShort(rec, false);
      if (rec.type === 'mcq' && saved.choice != null) checkMCQ(rec, false);
      if (rec.type === 'text' && saved.done) q.classList.add('answered');
    });
  }
  function norm(s) {
    return String(s || '')
      .toLowerCase()
      .replace(/[‐-―−]/g, '-')
      .replace(/\s+/g, ' ')
      .trim();
  }
  function checkShort(rec, user) {
    const v = norm(rec.input.value);
    if (!v) {
      rec.fb.textContent = '';
      return;
    }
    const accept = (rec.q.dataset.accept || '')
      .split('||')
      .map((s) => s.trim())
      .filter(Boolean);
    const ok = accept.some((a) => {
      try {
        return new RegExp(a, 'i').test(v);
      } catch (e) {
        return v === norm(a);
      }
    });
    rec.fb.className = 'q-feedback ' + (ok ? 'ok' : 'no');
    rec.fb.textContent = ok ? '✓ Correct' : '✗ Not quite: ' + (rec.q.dataset.hint || 'check again');
    rec.q.classList.toggle('answered', ok);
    state.answers[rec.id] = Object.assign(state.answers[rec.id] || {}, { text: rec.input.value, correct: ok, done: ok });
    save();
    if (user) {
      updateProgress();
      bus.emit('q:checked', { id: rec.id, ok });
    }
  }
  function checkMCQ(rec, user) {
    const inputs = Array.from(rec.q.querySelectorAll('.mcq input'));
    const chosen = inputs.find((i) => i.checked);
    if (!chosen) return;
    const label = chosen.closest('label');
    const right = label.hasAttribute('data-correct');
    rec.q.querySelectorAll('.mcq label').forEach((l) => l.classList.remove('right', 'wrong'));
    label.classList.add(right ? 'right' : 'wrong');
    rec.fb.className = 'q-feedback ' + (right ? 'ok' : 'no');
    rec.fb.textContent = (right ? '✓ Correct. ' : '✗ Not quite. ') + (label.dataset.why || '');
    rec.q.classList.toggle('answered', right);
    state.answers[rec.id] = { choice: chosen.value, correct: right, done: right, text: label.textContent.trim() };
    save();
    if (user) {
      updateProgress();
      bus.emit('q:checked', { id: rec.id, ok: right });
    }
  }

  /* ------------------------------------------------------------------
     Progress
     ------------------------------------------------------------------ */
  function updateProgress() {
    let done = 0, total = 0;
    chapters.forEach((ch) => {
      let d = 0, t = 0;
      taskEls.forEach((x) => {
        if (ch.contains(x.li) && !x.li.closest('.optional')) {
          t++;
          if (state.tasks[x.id]) d++;
        }
      });
      qEls.forEach((x) => {
        if (ch.contains(x.q) && !x.q.closest('.optional')) {
          t++;
          if ((state.answers[x.id] || {}).done) d++;
        }
      });
      done += d;
      total += t;
      const tab = $(`.ch-tab[data-ch="${ch.id}"]`);
      if (tab) {
        tab.classList.toggle('done', t > 0 && d === t);
        tab.title = t ? `${d} of ${t} done` : '';
      }
    });
    const pct = total ? Math.round((done / total) * 100) : 0;
    const bar = $('.progress > i');
    if (bar) bar.style.width = pct + '%';
    const lab = $('.progress-label');
    if (lab) lab.textContent = pct + '% done';
  }
  const updateProgressSoon = MG.debounce(updateProgress, 400);
  MG.practical.updateProgress = updateProgress;

  /* ------------------------------------------------------------------
     Download answers / start again
     ------------------------------------------------------------------ */
  const pageTitle = () => (document.body.dataset.title || document.title || 'Practical').trim();
  function exportAnswers() {
    const name = state.name || '';
    const date = new Date().toLocaleString('en-GB');
    let html = `<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><title>My answers: ${esc(pageTitle())}</title>
<style>body{font-family:Calibri,Arial,sans-serif;max-width:800px;margin:30px auto;color:#222;line-height:1.45}h1{font-size:22px}h2{font-size:17px;border-bottom:1px solid #ccc;margin-top:28px}
.q{margin:12px 0}.qt{font-weight:bold}.a{white-space:pre-wrap;background:#f4f7fa;border-left:3px solid #0b6b8a;padding:6px 10px;margin-top:4px}.none{color:#999;font-style:italic}.ok{color:#16794a}.meta{color:#666}</style></head><body>
<h1>${esc(pageTitle())}: my answers</h1><p class="meta">${name ? 'Name: <b>' + esc(name) + '</b>. ' : ''}Saved ${esc(date)}</p>`;
    chapters.forEach((ch) => {
      const qs = qEls.filter((x) => ch.contains(x.q));
      const ts = taskEls.filter((x) => ch.contains(x.li));
      if (!qs.length && !ts.length) return;
      html += `<h2>${esc(ch.dataset.num ? ch.dataset.num + '. ' : '')}${esc(ch.dataset.title || '')}</h2>`;
      if (ts.length) html += `<p class="meta">Steps done: ${ts.filter((t) => state.tasks[t.id]).length} of ${ts.length}</p>`;
      qs.forEach((x) => {
        const a = state.answers[x.id] || {};
        const qt = x.q.querySelector('.q-text');
        html += `<div class="q"><div class="qt">${esc(x.num)} ${esc(qt ? qt.textContent : '')}</div>${a.text ? `<div class="a">${esc(a.text)}</div>` : '<div class="a none">(no answer)</div>'}${a.correct ? '<div class="ok">✓ checked correct</div>' : ''}</div>`;
      });
    });
    html += '</body></html>';
    MG.downloadText(html, 'my-answers-' + (document.body.dataset.page || 'practical') + (name ? '-' + name.replace(/[^a-z0-9]+/gi, '-') : '') + '.html', 'text/html');
    toast('Saved your answers as an HTML file. Open it in a browser or in Word.');
  }
  async function copyAnswers() {
    let out = `${pageTitle()}: my answers${state.name ? ' (' + state.name + ')' : ''}\n\n`;
    chapters.forEach((ch) => {
      const qs = qEls.filter((x) => ch.contains(x.q));
      if (!qs.length) return;
      out += `== ${ch.dataset.num ? ch.dataset.num + '. ' : ''}${ch.dataset.title} ==\n`;
      qs.forEach((x) => {
        const a = state.answers[x.id] || {};
        const qt = x.q.querySelector('.q-text');
        out += `${x.num} ${qt ? qt.textContent : ''}\n${a.text || '(no answer)'}\n\n`;
      });
    });
    (await MG.copyText(out)) ? toast('Your answers are copied to the clipboard.') : toast('Could not copy.', 'error');
  }
  function resetProgress() {
    const m = MG.modal('Start the questions again?', `<p>This clears your ticks and answers on this page <b>in this browser</b>. Your files are not touched. Download your answers first if you want to keep them.</p><div class="prompt-actions"><button class="btn" data-x="no" type="button">Cancel</button><button class="btn primary" data-x="yes" type="button">Clear my ticks and answers</button></div>`);
    m.box.querySelector('[data-x="no"]').addEventListener('click', () => m.close());
    m.box.querySelector('[data-x="yes"]').addEventListener('click', () => {
      store.remove('progress');
      store.remove('chapter');
      location.hash = '';
      location.reload();
    });
  }
  function initMenus() {
    const btn = $('#answersBtn');
    if (btn)
      btn.addEventListener('click', () =>
        MG.popmenu(btn, [
          ['download', 'Download my answers (.html)', exportAnswers],
          ['copy', 'Copy my answers as text', copyAnswers],
          ['reset', 'Clear my ticks and answers…', resetProgress]
        ])
      );
    $$('[data-student-name]').forEach((inp) => {
      inp.value = state.name || '';
      inp.addEventListener('input', () => {
        state.name = inp.value;
        save();
      });
    });
    $$('[data-export-answers]').forEach((b) => b.addEventListener('click', exportAnswers));
  }

  /* A workbench tab that the chapter uses, but is not showing, is marked with a dot. The terminal and a notebook do
     the same work, so a chapter of terminal commands marks neither while one of them is showing. */
  function initNudges() {
    bus.on('app:chapter', ({ id }) => {
      $$('.wb-tab.attn').forEach((t) => t.classList.remove('attn'));
      const ch = document.getElementById(id);
      const want = ch && ch.dataset.bench;
      if (!want) return;
      const cur = MG.app.currentBench;
      if (!cur || cur === want || (want === 'terminal' && cur === 'notebook')) return;
      const tab = $(`.wb-tab[data-wb="${want}"]`);
      if (tab) tab.classList.add('attn');
    });
  }

  MG.practical.init = function () {
    $$('.tut pre.code').forEach((pre) => MG.app.decorateCode && MG.app.decorateCode(pre));
    initChapters();
    initTasks();
    initQuestions();
    initMenus();
    initNudges();
    updateProgress();
    if (!SHOW_ANSWERS()) document.body.classList.add('no-answers');
    bus.emit('practical:ready', {});
  };
  /** the tab that the chapter being read needs */
  MG.practical.bench = () => {
    const ch = chapters.find((c) => !c.hidden);
    return ch && ch.dataset.bench;
  };
  MG.practical.setTask = setTask;
  MG.practical.exportAnswers = exportAnswers;
})();
