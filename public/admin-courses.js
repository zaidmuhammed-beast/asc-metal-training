'use strict';
// Recruiter dashboard — course editor (videos, slides and questions) and the
// weight calculator page. Uses $, $$, esc and api from admin.js.

const parseTime = v => {
  const parts = String(v ?? '').trim().split(':').map(p => p.trim());
  if (!parts[0] || parts.length > 3 || parts.some(p => !/^\d+(\.\d+)?$/.test(p))) return NaN;
  return parts.reduce((s, p) => s * 60 + Number(p), 0);
};
const fmtTime = s => {
  s = Math.max(0, Math.round(Number(s) || 0));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
};
const sourceLabel = m => !m.videoUrl ? 'Slides' : youTubeId(m.videoUrl) ? 'YouTube' : 'Video file';
const SWATCHES = ['var(--al)', 'var(--ss)', 'var(--cu)', 'var(--br)', 'var(--pb)'];

const E = { modules: [], draft: null, index: -1 };

// ------------------------------------------------------------------ list
async function renderCourses(flash) {
  const { modules } = await api('/api/admin/courses');
  E.modules = modules; E.draft = null;
  const total = modules.reduce((s, m) => s + m.checkpoints.length, 0);
  $('#view').innerHTML = `
    <p class="lead">Candidates watch these videos in order and answer the questions as the video pauses. ${modules.length} video${modules.length === 1 ? '' : 's'} · ${total} question${total === 1 ? '' : 's'} in total.</p>
    ${flash ? `<div class="alert ok">${esc(flash)}</div>` : ''}
    <div class="alert error hidden" id="c-err"></div>
    <div class="alert info">Changes apply straight away to candidates who haven't finished. Results already issued stay as they are until you use <b>Re-score everyone</b> under Scoring rules.</div>
    <div class="ed-list">${modules.map((m, i) => `
      <div class="ed-mod">
        <span class="sw" style="background:${SWATCHES[i % SWATCHES.length]}"></span>
        <div class="info"><b>${i + 1}. ${esc(m.title)}</b>
          <span>${sourceLabel(m)} · ${fmtTime(m.durationSec)} · ${m.checkpoints.length} question${m.checkpoints.length === 1 ? '' : 's'}${m.tags.length ? ' · ' + esc(m.tags.join(', ')) : ''}</span></div>
        <div class="ed-actions">
          <button class="icon-btn" data-up="${i}" ${i === 0 ? 'disabled' : ''} title="Move up" aria-label="Move up">↑</button>
          <button class="icon-btn" data-down="${i}" ${i === modules.length - 1 ? 'disabled' : ''} title="Move down" aria-label="Move down">↓</button>
          <button class="btn sm ghost" data-edit="${i}">Edit</button>
          <button class="icon-btn danger" data-del="${i}" title="Delete" aria-label="Delete ${esc(m.title)}">✕</button>
        </div>
      </div>`).join('')}</div>
    <div style="display:flex;gap:10px;margin-top:1.2rem;flex-wrap:wrap">
      <button class="btn" id="c-add">+ Add a video</button>
      <button class="btn ghost" id="c-reset">Restore the sample course</button>
    </div>`;

  const save = async (list, msg) => {
    try { await api('/api/admin/courses', { method: 'PUT', body: { modules: list } }); renderCourses(msg); }
    catch (e) { $('#c-err').textContent = e.message; $('#c-err').classList.remove('hidden'); window.scrollTo(0, 0); }
  };
  const move = (i, d) => { const l = [...E.modules]; [l[i], l[i + d]] = [l[i + d], l[i]]; save(l, 'Order saved.'); };
  $$('[data-up]').forEach(b => b.onclick = () => move(+b.dataset.up, -1));
  $$('[data-down]').forEach(b => b.onclick = () => move(+b.dataset.down, 1));
  $$('[data-edit]').forEach(b => b.onclick = () => editModule(+b.dataset.edit));
  $$('[data-del]').forEach(b => b.onclick = () => {
    const m = E.modules[+b.dataset.del];
    if (confirm(`Delete "${m.title}"?\n\nCandidates' answers to its questions will no longer count.`)) save(E.modules.filter(x => x !== m), `"${m.title}" deleted.`);
  });
  $('#c-add').onclick = () => editModule(-1);
  $('#c-reset').onclick = async () => {
    if (!confirm('Replace all videos and questions with the original sample course?')) return;
    await api('/api/admin/courses/reset', { method: 'POST' });
    renderCourses('Sample course restored.');
  };
}

// ------------------------------------------------------------------ editor
function editModule(index) {
  E.index = index;
  E.draft = index >= 0 ? structuredClone(E.modules[index]) : {
    title: '', tags: [], videoUrl: '', durationSec: 120,
    chapters: [{ at: 0, title: '', text: '' }],
    checkpoints: [{ at: 30, question: '', options: ['', ''], answerIndex: 0, explanation: '' }]
  };
  drawEditor();
}

// Copy what's on screen back into the draft (before re-rendering or saving).
function collect() {
  const d = E.draft;
  d.title = $('#e-title').value;
  d.tags = $('#e-tags').value.split(',').map(t => t.trim()).filter(Boolean);
  d.videoUrl = $('#e-url').value.trim();
  d.durationSec = parseTime($('#e-len').value);
  d.chapters = $$('.ed-ch').map(el => ({ at: parseTime($('[data-f=at]', el).value), title: $('[data-f=title]', el).value, text: $('[data-f=text]', el).value }));
  d.checkpoints = $$('.ed-q').map(el => ({
    id: el.dataset.id || undefined,
    at: parseTime($('[data-f=at]', el).value),
    question: $('[data-f=question]', el).value,
    options: $$('[data-f=opt]', el).map(i => i.value),
    answerIndex: $$('[data-f=correct]', el).findIndex(r => r.checked),
    explanation: $('[data-f=explanation]', el).value
  }));
}

function drawEditor(error) {
  const d = E.draft, isNew = E.index < 0;
  $('#tb-title').textContent = isNew ? 'Add a video' : `Edit: ${d.title || 'video'}`;
  $('#view').innerHTML = `
    ${error ? `<div class="alert error">${esc(error)}</div>` : ''}
    <div class="card">
      <h3>Details</h3>
      <div class="row2" style="margin-top:10px">
        <div class="field"><label for="e-title">Title</label><input id="e-title" value="${esc(d.title)}" maxlength="80" placeholder="e.g. Aluminium"/></div>
        <div class="field"><label for="e-tags">Topics (comma separated)</label><input id="e-tags" value="${esc(d.tags.join(', '))}" placeholder="Sheet, Bar, Tube"/></div>
      </div>
    </div>

    <div class="card">
      <h3>Video</h3>
      <p class="hint" style="margin-bottom:12px">Paste a <b>YouTube</b> link (public or unlisted) or a direct link to a video file (<b>.mp4</b>). Leave it empty to show the slides below instead of a video.</p>
      <div class="field"><label for="e-url">Video link</label><input id="e-url" value="${esc(d.videoUrl)}" placeholder="https://www.youtube.com/watch?v=…" inputmode="url"/></div>
      <div class="row3">
        <div class="field"><label for="e-len">Length (m:ss)</label><input id="e-len" value="${fmtTime(d.durationSec)}" placeholder="12:30"/></div>
        <div class="field"><label>&nbsp;</label><div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">
          <button class="btn sm ghost" id="e-detect" type="button">Check link &amp; detect length</button><span class="hint" id="e-detect-msg"></span></div></div>
      </div>
    </div>

    <div class="card">
      <h3>Questions</h3>
      <p class="hint">The video pauses at each time and the candidate must answer before it continues. Tick the correct answer.</p>
      ${d.checkpoints.map((q, qi) => `
        <div class="ed-item ed-q" data-id="${esc(q.id || '')}">
          <div class="ed-item-head"><span>Question ${qi + 1}</span><button class="icon-btn danger" data-rm-q="${qi}" type="button" title="Remove question" aria-label="Remove question ${qi + 1}">✕</button></div>
          <div class="row3">
            <div class="field"><label>Pause at (m:ss)</label><input data-f="at" value="${Number.isFinite(q.at) ? fmtTime(q.at) : ''}" placeholder="1:30"/></div>
            <div class="field"><label>Question</label><input data-f="question" value="${esc(q.question)}" maxlength="300"/></div>
          </div>
          <div class="field" style="margin-bottom:6px"><label>Answers <span style="text-transform:none;letter-spacing:0;font-weight:500">(tick the correct one)</span></label></div>
          ${q.options.map((o, oi) => `
            <div class="ed-opt">
              <input type="radio" name="correct-${qi}" data-f="correct" ${q.answerIndex === oi ? 'checked' : ''} aria-label="Answer ${oi + 1} is correct"/>
              <input type="text" data-f="opt" value="${esc(o)}" maxlength="200" placeholder="Answer ${oi + 1}"/>
              <button class="icon-btn" data-rm-opt="${qi}:${oi}" type="button" ${q.options.length <= 2 ? 'disabled' : ''} title="Remove answer" aria-label="Remove answer ${oi + 1}">−</button>
            </div>`).join('')}
          ${q.options.length < 6 ? `<button class="btn sm ghost" data-add-opt="${qi}" type="button" style="margin:2px 0 10px">+ Add answer</button>` : ''}
          <div class="field" style="margin-bottom:0"><label>Explanation (shown after answering, optional)</label><input data-f="explanation" value="${esc(q.explanation || '')}" maxlength="400"/></div>
        </div>`).join('')}
      <button class="btn sm" id="e-add-q" type="button" style="margin-top:12px">+ Add question</button>
    </div>

    <div class="card">
      <h3>Slides</h3>
      <p class="hint">Shown full-screen in place of a video when there is no video link. Each slide appears from its start time.</p>
      ${d.chapters.map((c, ci) => `
        <div class="ed-item ed-ch">
          <div class="ed-item-head"><span>Slide ${ci + 1}</span><button class="icon-btn danger" data-rm-ch="${ci}" type="button" title="Remove slide" aria-label="Remove slide ${ci + 1}">✕</button></div>
          <div class="row3">
            <div class="field"><label>Starts at (m:ss)</label><input data-f="at" value="${Number.isFinite(c.at) ? fmtTime(c.at) : ''}"/></div>
            <div class="field"><label>Heading</label><input data-f="title" value="${esc(c.title)}" maxlength="100"/></div>
          </div>
          <div class="field" style="margin-bottom:0"><label>Text</label><input data-f="text" value="${esc(c.text)}" maxlength="600"/></div>
        </div>`).join('')}
      <button class="btn sm ghost" id="e-add-ch" type="button" style="margin-top:12px">+ Add slide</button>
    </div>

    <div class="sticky-save">
      <button class="btn" id="e-save" type="button">${isNew ? 'Add video' : 'Save changes'}</button>
      <button class="btn ghost" id="e-cancel" type="button">Cancel</button>
    </div>`;
  window.scrollTo(0, 0);

  const change = fn => () => { collect(); fn(); drawEditor(); };
  $$('[data-rm-q]').forEach(b => b.onclick = change(() => E.draft.checkpoints.splice(+b.dataset.rmQ, 1)));
  $$('[data-rm-ch]').forEach(b => b.onclick = change(() => E.draft.chapters.splice(+b.dataset.rmCh, 1)));
  $$('[data-add-opt]').forEach(b => b.onclick = change(() => E.draft.checkpoints[+b.dataset.addOpt].options.push('')));
  $$('[data-rm-opt]').forEach(b => b.onclick = change(() => {
    const [qi, oi] = b.dataset.rmOpt.split(':').map(Number);
    const q = E.draft.checkpoints[qi];
    q.options.splice(oi, 1);
    if (q.answerIndex === oi) q.answerIndex = -1; else if (q.answerIndex > oi) q.answerIndex--;
  }));
  $('#e-add-q').onclick = change(() => {
    const qs = E.draft.checkpoints, last = qs.length ? qs[qs.length - 1].at : 0;
    const len = Number.isFinite(E.draft.durationSec) ? E.draft.durationSec : 120;
    qs.push({ at: Math.min(len - 1, (Number.isFinite(last) ? last : 0) + 30), question: '', options: ['', ''], answerIndex: 0, explanation: '' });
  });
  $('#e-add-ch').onclick = change(() => {
    const cs = E.draft.chapters, last = cs.length ? cs[cs.length - 1].at : -30;
    cs.push({ at: (Number.isFinite(last) ? last : 0) + 30, title: '', text: '' });
  });
  $('#e-detect').onclick = async () => {
    const url = $('#e-url').value.trim(), out = $('#e-detect-msg');
    if (!url) { out.textContent = 'Paste a video link first.'; return; }
    out.textContent = 'Checking…';
    try { const d = await detectVideoDuration(url); $('#e-len').value = fmtTime(d); out.textContent = `✓ Video found · ${fmtTime(d)} long`; }
    catch (e) { out.textContent = e.message; }
  };
  $('#e-cancel').onclick = () => { go('courses'); };
  $('#e-save').onclick = async () => {
    collect();
    const d = E.draft;
    if (!Number.isFinite(d.durationSec)) return drawEditor('Enter the video length as minutes:seconds, e.g. 12:30.');
    const bad = d.checkpoints.findIndex(q => !Number.isFinite(q.at));
    if (bad >= 0) return drawEditor(`Question ${bad + 1}: enter the pause time as minutes:seconds, e.g. 1:30.`);
    const list = [...E.modules];
    if (E.index >= 0) list[E.index] = d; else list.push(d);
    $('#e-save').disabled = true;
    try {
      await api('/api/admin/courses', { method: 'PUT', body: { modules: list } });
      $('#tb-title').textContent = 'Courses';
      renderCourses(`"${d.title}" saved.`);
    } catch (e) { drawEditor(e.message.replace(/^Video \d+(: |, )/, '').replace(/^./, ch => ch.toUpperCase())); }
  };
}

// ------------------------------------------------------------------ calculator
function renderAdminCalculator() {
  $('#view').innerHTML = `
    <p class="lead">Look up the weight of any stocked size. Bars are priced by weight per metre, sheets by weight per sheet.</p>
    <div class="card" style="max-width:760px"><div id="calc"></div></div>`;
  renderWeightCalculator($('#calc'));
}
