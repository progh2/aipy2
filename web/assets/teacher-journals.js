/* 교사용 저널 점검. 반을 고르고 [불러오기]를 누르면 teacher-progress.js와 같은 방식으로
   그 학년의 roster·progress와 학생 state/current를 1회씩만 읽는다(실시간 구독 아님).
   교사 확인·교사 점수는 Firestore가 아니라 이 브라우저 localStorage에만 저장한다.
   ?demo=1은 가짜 학생 6명으로 미리보기한다. */
import {ready} from './firebase-config.js?v=a144';
import {load} from './auth.js?v=a144';
import {parseClassId} from './class-picker.js';
import {buildStudentCards, sortStudentCards} from './board-model.js?v=q135b';
import {loadStatesForUids} from './class-state-loader.js';
import {buildClassProgress} from './teacher-progress-model.js?v=q149';
import {
 SCOPES, SCORE_RULE_TEXT, scopeSubunits, buildJournalRows, summarize, journalsCsv, withBom, activeSubunits, columnCounts, isIncluded, includedSubunits, SCORE_GROUPS, scoreSummary, scoreSummaryCsv, effectiveIncludedKeys, publishDiff, includeFromPublished, lateJournalKeys, LATE_EDIT_CUTOFF_MS, journalEditTimes, lateEdits, fmtKst, lateEditsText} from './teacher-journals-model.js?v=q167';

const $ = (id) => document.getElementById(id);
const prefix = document.body.dataset.prefix || '';
const DEMO = new URLSearchParams(location.search).get('demo') === '1';
const node = (tag, cls, text) => {
 const el = document.createElement(tag);
 if (cls) el.className = cls;
 if (text !== undefined) el.textContent = text;
 return el;
};

let catalog = null;
let titles = {};
let classIdValue = '';
let rosterRows = [];
let progressRows = [];
let entries = new Map();
let model = null;
let loading = false;
let scope = 'all';
let selStudent = '';
let saved = {};
let include = {};
let allSubs = [];
let activeKeys = new Set();
let allCounts = [];
let sumRows = [];
let published = null; // {keys, at} 또는 null(없음/읽기 실패)
let publishing = false;

function note(text) { const el = $('tjr-note'); if (el) el.textContent = text || ''; }
function cards() {
 return sortStudentCards(buildStudentCards({roster: rosterRows, progress: progressRows, classId: classIdValue, topics: [], titles}));
}
const storeKey = () => `aipy-journal-check:${DEMO ? 'demo' : classIdValue}:${scope}`;
function readSavedFor(sc) {
 try { return JSON.parse(localStorage.getItem(`aipy-journal-check:${DEMO ? 'demo' : classIdValue}:${sc}`) || '{}') || {}; } catch { return {}; }
}
function readSaved() {
 try { saved = JSON.parse(localStorage.getItem(storeKey()) || '{}') || {}; } catch { saved = {}; }
}
function writeSaved() {
 try { localStorage.setItem(storeKey(), JSON.stringify(saved)); } catch { note('이 브라우저에 저장하지 못했습니다.'); }
}
// 반영 여부는 반 단위로 저장(범위를 바꿔도 같은 소단원은 같은 선택).
const includeKey = () => `aipy-journal-include:${DEMO ? 'demo' : classIdValue}`;
function readInclude() {
 try { include = JSON.parse(localStorage.getItem(includeKey()) || '{}') || {}; } catch { include = {}; }
}
function writeInclude() {
 try { localStorage.setItem(includeKey(), JSON.stringify(include)); } catch { note('이 브라우저에 저장하지 못했습니다.'); }
}
function scopeLabel() { return (SCOPES.find((s) => s.id === scope) || SCOPES[0]).label; }

let subunits = [];
let rows = [];
function recompute() {
 model = catalog ? buildClassProgress(cards(), entries, catalog) : null;
 const all = model ? scopeSubunits(model, catalog, scope) : [];
 allSubs = all;
 activeKeys = new Set(activeSubunits(model, all).active.map((x) => x.key));
 allCounts = model ? columnCounts(model, all) : [];
 readInclude();
 subunits = includedSubunits(all, include, activeKeys);
 sumRows = [];
 if (model && scope === 'all') {
  const groupRows = {}, teacher = {};
  for (const g of SCORE_GROUPS) {
   const subs = scopeSubunits(model, catalog, g.id);
   const act = new Set(activeSubunits(model, subs).active.map((x) => x.key));
   groupRows[g.id] = buildJournalRows(model, includedSubunits(subs, include, act));
   teacher[g.id] = readSavedFor(g.id);
  }
  sumRows = scoreSummary(groupRows, teacher);
 }
 rows = model ? buildJournalRows(model, subunits) : [];
 readSaved();
 paint();
}

function paintScopes() {
 const host = $('tjr-scopes');
 host.replaceChildren();
 for (const s of SCOPES) {
  const b = node('button', `tprog-mode${s.id === scope ? ' is-active' : ''}`, s.label);
  b.type = 'button';
  b.setAttribute('aria-pressed', String(s.id === scope));
  b.addEventListener('click', () => { scope = s.id; selStudent = ''; recompute(); });
  host.append(b);
 }
}

function paintSummary() {
 const sm = summarize(rows);
 $('tjr-summary').textContent = rows.length
  ? `반 인원 ${sm.size}명 · 저널을 하나라도 쓴 학생 ${sm.writers}명 · 평균 작성률 ${sm.avgRate}% (대상 소단원 ${subunits.length}개${sm.counted < sm.size ? `, 조회 오류·대기 ${sm.size - sm.counted}명 제외` : ''})`
  : '';
}

function paintInclude() {
 const host = $('tjr-include');
 const info = $('tjr-include-info');
 host.replaceChildren();
 if (!model || !allSubs.length) { info.textContent = ''; return; }
 const off = allSubs.filter((x) => !isIncluded(x.key, include, activeKeys));
 info.textContent = `반영 ${allSubs.length - off.length}개 / 제외 ${off.length}개` + (off.length ? ` (제외: ${off.map((x) => x.short).join(', ')})` : '');
 allSubs.forEach((x, i) => {
  const on = isIncluded(x.key, include, activeKeys);
  const c = allCounts[i] || {written: 0, n: 0};
  const lab = node('label', `tjr-chip${on ? ' is-on' : ''}${c.written ? '' : ' is-empty'}`);
  lab.title = `${x.short} ${x.title} · 반 작성 ${c.written}/${c.n}명${c.written ? '' : ' (아무도 안 씀)'}`;
  const cb = node('input'); cb.type = 'checkbox'; cb.checked = on;
  cb.setAttribute('aria-label', `${x.short} ${x.title} 반영`);
  cb.addEventListener('change', () => { include[x.key] = cb.checked; writeInclude(); recompute(); });
  lab.append(cb, node('span', 'tjr-chip-no', String(x.short)), node('span', 'tjr-chip-n', `${c.written}명`));
  host.append(lab);
 });
}
function setAllInclude(mode) {
 for (const x of allSubs) {
  if (mode === 'auto') delete include[x.key];
  else include[x.key] = mode === 'all';
 }
 writeInclude(); recompute();
}

// 마감 뒤 시각으로 기록된 저널(동기화 항목 시각 기준). 서버 규칙이 마감 뒤 변경을 막으므로 보통은 없다. 표시만 한다.
function entryData(r) {
 const e = r && r.uid ? entries.get(r.uid) : null;
 return e && e.status === 'ready' ? e.data : null;
}
function lateOf(r) {
 return lateJournalKeys(entryData(r), LATE_EDIT_CUTOFF_MS);
}
function editTimesOf(r) {
 return journalEditTimes(entryData(r));
}
// 학생 key → 반영 범위(지금 화면의 subunits) 안에서 12/5 13:00 이후 수정한 저널 목록
function lateMapFor(list, subs) {
 const m = new Map();
 for (const r of list) m.set(r.key, r.counted ? lateEdits(entryData(r), subs) : []);
 return m;
}

function paintMatrix() {
 const host = $('tjr-matrix');
 host.replaceChildren();
 paintInclude();
 if (!model || !rows.length) return;
 if (!subunits.length) { host.append(node('p', 'small', '이 범위에서 저널을 쓴 학생이 아직 없습니다.')); return; }
 const counts = columnCounts(model, subunits);
 const table = node('table', 'tjr-matrix');
 const thead = node('thead');
 const h1 = node('tr');
 h1.append(node('th', 'tjr-mname', '학생'));
 for (const s of subunits) { const th = node('th', 'tjr-col', String(s.short)); th.title = s.title; h1.append(th); }
 h1.append(node('th', 'tjr-col', '작성'));
 const h2 = node('tr', 'tjr-mcount');
 h2.append(node('th', 'tjr-mname', '반 작성 인원'));
 for (const c of counts) h2.append(node('th', 'tjr-col', `${c.written}/${c.n}`));
 h2.append(node('th', 'tjr-col', ''));
 thead.append(h1, h2);
 const tbody = node('tbody');
 for (const r of rows) {
  const st = model.students.find((x) => (x.key || x.uid || x.label) === r.key) || model.students.find((x) => x.label === r.label);
  const tr = node('tr', r.key === selStudent ? 'is-selected' : '');
  const th = node('th', 'tjr-mname');
  const b = node('button', 'tjr-open', r.label); b.type = 'button';
  b.addEventListener('click', () => { selStudent = r.key; paintTable(); paintMatrix(); paintDetail(); $('tjr-detail')?.scrollIntoView({block: 'nearest'}); });
  th.append(b); tr.append(th);
  for (const s of subunits) {
   let cls = 'is-err', mark = '?', tip = '조회 오류';
   if (r.counted) {
    const has = Boolean(st && st.cells[s.key] && st.cells[s.key].hasJournal);
    cls = has ? 'is-yes' : 'is-no'; mark = has ? '○' : '✕'; tip = has ? '씀' : '안 씀';
   }
   const late = r.counted && lateOf(r).has(s.key);
   const td = node('td', `tjr-box ${cls}${late ? ' is-late' : ''}`, late ? `${mark}!` : mark);
   const at = r.counted ? editTimesOf(r).get(s.key) : null;
   td.title = `${r.label} · ${s.short} ${s.title} · ${tip}${at ? ` · 마지막 수정 ${fmtKst(at)}` : ''}${late ? ' · ⚠ 12/5 13:00 이후 수정' : ''}`;
   tr.append(td);
  }
  tr.append(node('td', 'tjr-mtotal', r.counted ? `${r.written}/${r.total}` : '-'));
  tbody.append(tr);
 }
 table.append(thead, tbody);
 host.append(table);
}

// 전체 보기: 저널 점수 3개(Ⅰ·Ⅱ / Ⅲ / Ⅳ, 각 2~5점)와 합계.
// 학생 '내 학습 기록' 화면을 교사 보기(읽기 전용)로 새 창에서 연다.
function studentLink(r) {
 if (!r.uid || DEMO) return null;
 const a = node('a', 'tjr-stu-link', '학생 화면 ↗');
 a.href = `${prefix}my.html?student=${encodeURIComponent(r.uid)}`;
 a.target = '_blank'; a.rel = 'noopener';
 a.title = `${r.label} 학생의 내 학습 기록을 교사 보기로 엽니다(읽기 전용)`;
 return a;
}
// '13시 이후 수정' 칸: 개수(주황) + 마우스를 올리면 소단원·마지막 수정 시각.
function lateCell(r, list) {
 if (!r.counted) return node('td', '', '-');
 const n = (list || []).length;
 const td = node('td', `tjr-latecount${n ? ' is-late' : ''}`, n ? `${n}개` : '없음');
 if (n) td.title = list.map((x) => `${x.short} ${x.title} · ${fmtKst(x.at)}`).join('\n');
 return td;
}

function paintScoreTable(host) {
 host.append(node('p', 'small', '저널 점수 = 범위마다 교사 점수가 있으면 그 점수, 없으면 제출률 참고 점수입니다. 교사 점수는 각 수행 범위 버튼(수행①·②·③)에서 고릅니다. 반영할 소단원 선택도 그대로 적용됩니다.'));
 const table = node('table', 'tjr-table tjr-sum');
 const thead = node('thead');
 const h1 = node('tr');
 const th0 = node('th', 'tjr-name', '학생'); th0.rowSpan = 2; h1.append(th0);
 for (const g of SCORE_GROUPS) { const th = node('th', 'tjr-grp', `${g.label} (2~5점)`); th.colSpan = 3; h1.append(th); }
 const thT = node('th', 'tjr-grp', '합계'); thT.rowSpan = 2; h1.append(thT);
 const thL = node('th', 'tjr-grp', '13시 이후 수정'); thL.rowSpan = 2; thL.title = '12/5(토) 13:00(원래 마감) 이후에 마지막으로 고친 반영 저널 수'; h1.append(thL);
 const allSubs = SCORE_GROUPS.flatMap((g) => includedSubunits(scopeSubunits(model, catalog, g.id), include, activeKeys));
 const late = lateMapFor(sumRows, allSubs);
 const h2 = node('tr');
 for (const g of SCORE_GROUPS) h2.append(node('th', 'tjr-num', '제출'), node('th', 'tjr-num', '제출률'), node('th', 'tjr-num', '점수'));
 thead.append(h1, h2);
 const tbody = node('tbody');
 for (const r of sumRows) {
  const tr = node('tr', r.key === selStudent ? 'is-selected' : '');
  const th = node('th', 'tjr-name');
  const open = node('button', 'tjr-open', r.label); open.type = 'button';
  open.addEventListener('click', () => { selStudent = r.key; paintTable(); paintMatrix(); paintDetail(); $('tjr-detail')?.scrollIntoView({block: 'nearest'}); });
  th.append(open); const sl = studentLink(r); if (sl) th.append(sl); tr.append(th);
  for (const g of SCORE_GROUPS) {
   const x = r.groups[g.id];
   if (!r.counted) { const td = node('td', 'tjr-err', r.status === 'error' ? '조회 오류' : '-'); td.colSpan = 3; tr.append(td); continue; }
   const sc = node('td', `tjr-score tjr-s${x.final == null ? 'n' : x.final}`, x.final == null ? '-' : `${x.final}점`);
   if (x.teacher != null) { sc.append(node('span', 'tjr-by', ' 교사')); sc.title = `참고 점수 ${x.ref == null ? '-' : x.ref + '점'} → 교사 점수 ${x.teacher}점`; }
   tr.append(node('td', '', `${x.written}/${x.total}`), node('td', '', `${x.ratePct}%`), sc);
  }
  tr.append(node('td', 'tjr-score tjr-total', r.total == null ? '-' : `${r.total}점`));
  tr.append(lateCell(r, late.get(r.key)));
  tbody.append(tr);
 }
 table.append(thead, tbody);
 host.append(table);
}

function paintTable() {
 const host = $('tjr-table');
 host.replaceChildren();
 if (!model) { host.append(node('p', 'small', '불러오는 중입니다…')); return; }
 if (!rows.length) { host.append(node('p', 'small', classIdValue ? '이 반 명단이 없습니다.' : '위에서 반을 먼저 선택하세요.')); return; }
 if (scope === 'all') { paintScoreTable(host); return; }
 const table = node('table', 'tjr-table');
 const thead = node('thead');
 const hr = node('tr');
 for (const h of ['학생', '작성/대상', '작성률', '글자 수', '미작성 소단원', '참고 점수', '13시 이후 수정', '교사 확인', '교사 점수']) hr.append(node('th', h === '미작성 소단원' ? 'tjr-missing-col' : 'tjr-num', h));
 const late = lateMapFor(rows, subunits);
 thead.append(hr);
 const tbody = node('tbody');
 for (const r of rows) {
  const tr = node('tr', r.key === selStudent ? 'is-selected' : '');
  const th = node('th', 'tjr-name');
  const open = node('button', 'tjr-open', r.label);
  open.type = 'button';
  open.setAttribute('aria-pressed', String(r.key === selStudent));
  open.addEventListener('click', () => { selStudent = r.key; paintTable(); paintDetail(); $('tjr-detail')?.scrollIntoView({block: 'nearest'}); });
  th.append(open);
  { const sl = studentLink(r); if (sl) th.append(sl); }
  if (r.status === 'nouid') th.append(node('span', 'tprog-flag', ' 미접속'));
  else if (r.status === 'empty') th.append(node('span', 'tprog-flag', ' 기록 없음'));
  tr.append(th);
  if (!r.counted) {
   const td = node('td', 'tjr-err', r.status === 'error' ? '조회 오류' : '불러오기 전');
   td.colSpan = 4;
   tr.append(td, node('td', '', '-'), node('td', '', '-'));
  } else {
   tr.append(node('td', '', `${r.written} / ${r.total}`), node('td', '', `${r.ratePct}%`), node('td', '', String(r.chars)),
    Object.assign(node('td', 'tjr-missing-col', r.missing.length ? r.missingShort.join(', ') : '없음'), {title: r.missing.join('\n')}), node('td', 'tjr-score', r.score == null ? '-' : `${r.score}점`), lateCell(r, late.get(r.key)));
  }
  const cur = saved[r.key] || {};
  const tdC = node('td');
  const cb = node('input');
  cb.type = 'checkbox'; cb.checked = Boolean(cur.checked);
  cb.setAttribute('aria-label', `${r.label} 교사 확인`);
  cb.addEventListener('change', () => { saved[r.key] = {...(saved[r.key] || {}), checked: cb.checked}; writeSaved(); tdC.querySelector('.tjr-print-only').textContent = cb.checked ? '확인' : ''; });
  tdC.append(cb, node('span', 'tjr-print-only', cur.checked ? '확인' : ''));
  const tdS = node('td');
  const sel = node('select');
  sel.setAttribute('aria-label', `${r.label} 교사 점수`);
  for (const v of ['', '5', '4', '3', '2']) { const o = node('option', '', v ? `${v}점` : '－'); o.value = v; sel.append(o); }
  sel.value = cur.score || '';
  sel.addEventListener('change', () => { saved[r.key] = {...(saved[r.key] || {}), score: sel.value}; writeSaved(); paintPrintScore(tdS, sel.value); });
  tdS.append(sel);
  paintPrintScore(tdS, sel.value);
  tr.append(tdC, tdS);
  tbody.append(tr);
 }
 table.append(thead, tbody);
 host.append(table);
}
// 인쇄 때는 select·checkbox 대신 글자로 보이게 한다.
function paintPrintScore(td, v) {
 td.querySelector('.tjr-print-only')?.remove();
 td.append(node('span', 'tjr-print-only', v ? `${v}점` : ''));
}

function paintDetail() {
 const host = $('tjr-detail-body');
 host.replaceChildren();
 const r = rows.find((x) => x.key === selStudent);
 if (!r) { host.append(node('p', 'small', '표에서 학생 이름을 누르면 그 학생의 저널이 범위 안의 소단원별로 여기에 나옵니다.')); return; }
 host.append(node('h3', '', `${r.label} · ${scopeLabel()}`));
 { const sl = studentLink(r); if (sl) host.append(sl); }
 if (!r.counted) { host.append(node('p', 'small', r.status === 'error' ? '조회 오류로 저널을 읽지 못했습니다.' : '아직 불러오지 않았습니다.')); return; }
 host.append(node('p', 'tprog-badges', `작성 ${r.written}/${r.total} · ${r.ratePct}% · ${r.chars}자`));
 for (const t of r.texts) {
  const h4 = node('h4', '', t.short ? `${t.short} ${t.title}` : t.title);
  const at = editTimesOf(r).get(t.key);
  if (at) h4.append(node('span', `tjr-edit-at${at > LATE_EDIT_CUTOFF_MS ? ' is-late' : ''}`, ` 마지막 수정 ${fmtKst(at)}${at > LATE_EDIT_CUTOFF_MS ? ' · 13:00 이후 수정' : ''}`));
  host.append(h4);
  host.append(t.text ? node('pre', 'answer-value', t.text) : node('p', 'small tjr-none', '미작성'));
 }
}

// 학생 화면 반영(journalScopes/{반}): 1~4단원 전체 소단원 기준 현재 선택.
function effectiveNow() {
 if (!model || !catalog) return null;
 const all = scopeSubunits(model, catalog, 'all');
 const act = new Set(activeSubunits(model, all).active.map((x) => x.key));
 return {all, keys: effectiveIncludedKeys(all, include, act)};
}
function paintPublish() {
 const btn = $('tjr-publish'), st = $('tjr-publish-status');
 if (!btn || !st) return;
 if (DEMO) { btn.disabled = true; st.textContent = '데모에서는 학생 화면에 반영하지 않습니다.'; return; }
 const eff = effectiveNow();
 btn.disabled = publishing || !classIdValue || !eff;
 if (!classIdValue) { st.textContent = '반을 고르면 학생에게 보이는 상태를 확인합니다.'; return; }
 const when = published && published.at ? published.at.toLocaleString('ko-KR') : '';
 if (!published) {
  st.textContent = eff ? '아직 학생 화면에 반영하지 않았습니다.' : '아직 반영하지 않았거나 읽지 못했습니다. [불러오기] 후 반영할 수 있습니다.';
  return;
 }
 const base = `마지막 반영 ${when} · ${published.keys.length}개`;
 if (!eff) { st.textContent = base; return; }
 st.textContent = publishDiff(eff.keys, published.keys).same ? `${base} · 현재 선택과 같습니다.` : `${base} · 선택이 바뀌었습니다 — 다시 반영하세요.`;
}
async function readPublished() {
 published = null;
 if (DEMO || !classIdValue || !ready) { paintPublish(); return; }
 const wanted = classIdValue;
 try {
  const {db, store} = await load();
  const snap = await store.getDoc(store.doc(db, 'journalScopes', wanted));
  if (wanted !== classIdValue) return;
  if (snap.exists()) {
   const d = snap.data() || {};
   const at = d.updatedAt && typeof d.updatedAt.toDate === 'function' ? d.updatedAt.toDate() : null;
   published = {keys: Array.isArray(d.included) ? d.included.filter((k) => typeof k === 'string') : [], at};
  }
 } catch (error) { console.warn('[teacher-journals] journalScopes 읽기', error); }
 paintPublish();
 initFromPublished();
}
// 이 컴퓨터에 선택이 없고 게시된 선택이 있으면 그대로 가져온다(다른 컴퓨터와 같은 선택).
function initFromPublished() {
 if (!published || DEMO || Object.keys(include).length) return;
 const eff = effectiveNow();
 if (!eff || !eff.all.length) return;
 include = includeFromPublished(eff.all, published.keys);
 writeInclude();
 recompute();
}
async function publishNow() {
 const eff = effectiveNow();
 if (DEMO || !eff || !classIdValue || publishing) return;
 publishing = true; paintPublish();
 const st = $('tjr-publish-status');
 try {
  const {db, store} = await load();
  const email = (window.aipyAccount && window.aipyAccount.user && window.aipyAccount.user.email) || '';
  await store.setDoc(store.doc(db, 'journalScopes', classIdValue), {included: eff.keys, updatedAt: store.serverTimestamp(), updatedBy: email});
  published = {keys: eff.keys, at: new Date()};
 } catch (error) {
  console.error('[teacher-journals] 반영', error);
  publishing = false; paintPublish();
  st.textContent = '반영하지 못했습니다. 규칙이 게시되지 않았거나 권한이 없을 수 있습니다.';
  return;
 }
 publishing = false; paintPublish();
}

function paint() {
 paintPublish();
 $('tjr-demo').hidden = !DEMO;
 paintScopes();
 $('tjr-print-title').textContent = `${DEMO ? '[데모] ' : ''}저널 점검 — ${classIdValue ? `${classIdValue}반` : ''} ${scopeLabel()}`;
 paintSummary();
 paintMatrix();
 paintTable();
 paintDetail();
 $('tjr-csv').disabled = !rows.length;
 $('tjr-print').disabled = !rows.length;
 $('tjr-reload').disabled = !classIdValue || DEMO;
}

function download(name, text) {
 const url = URL.createObjectURL(new Blob([text], {type: 'text/csv;charset=utf-8'}));
 const a = node('a');
 a.href = url; a.download = name;
 document.body.append(a); a.click(); a.remove();
 setTimeout(() => URL.revokeObjectURL(url), 5000);
}

async function loadClass() {
 if (loading || DEMO) return;
 if (!classIdValue) { note('위에서 반을 먼저 선택하세요.'); return; }
 const parsed = parseClassId(classIdValue);
 if (!parsed) { note('반 정보를 읽지 못했습니다.'); return; }
 loading = true;
 note('명단을 불러오는 중…');
 try {
  const {db, store} = await load();
  const read = async (name) => {
   const snap = await store.getDocs(store.query(store.collection(db, name), store.where('grade', '==', parsed.grade)));
   const out = [];
   snap.forEach((d) => out.push({id: d.id, ...d.data()}));
   return out;
  };
  [rosterRows, progressRows] = await Promise.all([read('roster'), read('progress')]);
  const uids = cards().map((c) => c.uid).filter(Boolean);
  entries = new Map();
  const result = await loadStatesForUids(uids, (uid) => store.getDoc(store.doc(db, 'students', uid, 'state', 'current')), {
   concurrency: 5, onProgress: ({done, total}) => note(`${done}/${total}명 불러오는 중…`)
  });
  for (const [uid, e] of result.entries()) entries.set(uid, e);
  const failed = [...result.values()].filter((e) => e.status === 'error').length;
  note(`${new Date().toLocaleTimeString('ko-KR')} 기준 ${uids.length}명${failed ? ` (${failed}명 실패)` : ''}.`);
 } catch (error) {
  console.error('[teacher-journals]', error);
  note('불러오지 못했습니다. 잠시 뒤 [새로 읽기]를 눌러 보세요.');
 } finally {
  loading = false;
  recompute();
  initFromPublished();
 }
}

function demoState(count, seed) {
 const journals = {}, times = {};
 let n = 0;
 for (const [page, list] of Object.entries(catalog.topics || {})) {
  const m = /unit0([1-4])/.exec(page);
  if (!m) continue;
  for (const r of list || []) {
   if (!r || !r.id) continue;
   n += 1;
   if (n % 5 !== 4 && (n * 7 + seed) % 10 < count) {
    const k = `j-u${m[1]}-${r.id}`;
    journals[k] = '오늘 배운 내용을 내 말로 정리했다(데모).';
    // 데모: 대부분 13:00 전, 일부는 13:00 이후 수정
    times[k] = LATE_EDIT_CUTOFF_MS + ((n + seed) % 6 === 0 ? 95 : -60 * (1 + (n % 30))) * 60000;
   }
  }
 }
 return {journals, times: {journals: times}};
}
function renderDemo() {
 classIdValue = '2-3';
 const names = ['김가온', '이나래', '박다솜', '최라온', '정마루', '한서율'];
 rosterRows = names.map((name, i) => ({email: `d${i + 1}@demo`, name, studentId: `2030${i + 1}`, grade: 2, classroom: 3}));
 progressRows = rosterRows.map((r, i) => ({email: r.email, uid: i === 5 ? '' : `demo-${i + 1}`, grade: 2, classroom: 3, counts: {}}));
 entries = new Map([10, 8, 6, 3, 0].map((c, i) => [`demo-${i + 1}`, {status: c ? 'ready' : 'empty', data: demoState(c, i)}]));
 entries.set('demo-4', {status: 'error'});
 document.querySelector('[data-class-label]')?.replaceChildren('2학년 3반 (데모 데이터)');
 note('데모 데이터입니다. 실제 학생 기록이 아닙니다.');
 recompute();
}

async function start() {
 if (!$('tjr-table')) return;
 $('tjr-rule').textContent = SCORE_RULE_TEXT;
 $('tjr-inc-auto')?.addEventListener('click', () => setAllInclude('auto'));
 $('tjr-inc-all')?.addEventListener('click', () => setAllInclude('all'));
 $('tjr-inc-none')?.addEventListener('click', () => setAllInclude('none'));
 try {
  catalog = await (await fetch(`${prefix}data/catalog.json`)).json();
  const {titlesFromCatalog} = await import('./understanding-model.js');
  titles = titlesFromCatalog(catalog);
 } catch (error) { console.warn('[teacher-journals] catalog', error); }
 $('tjr-reload').addEventListener('click', loadClass);
 $('tjr-csv').addEventListener('click', () => {
  if (!rows.length || !window.confirm('학생 개인정보가 포함됩니다. 내려받으시겠습니까?')) return;
  download(`저널점검_${classIdValue}_${scope === 'all' ? '저널점수3개' : scope}.csv`, withBom(scope === 'all' ? scoreSummaryCsv(sumRows, lateMapFor(sumRows, SCORE_GROUPS.flatMap((g) => includedSubunits(scopeSubunits(model, catalog, g.id), include, activeKeys)))) : journalsCsv(rows, saved, lateMapFor(rows, subunits))));
 });
 $('tjr-print').addEventListener('click', () => window.print());
 $('tjr-publish')?.addEventListener('click', publishNow);
 if (DEMO) { renderDemo(); return; }
 if (!ready) note('로그인 설정이 없어 불러올 수 없습니다.');
 const onClass = (detail) => {
  const id = (detail && detail.classId) || '';
  if (id === classIdValue) return;
  classIdValue = id; entries = new Map(); rosterRows = []; progressRows = []; selStudent = '';
  recompute();
  if (id) note('[불러오기]를 누르면 이 반의 저널을 읽어 옵니다.');
  published = null;
  readPublished();
 };
 document.addEventListener('aipy:class', (e) => onClass(e.detail));
 if (window.aipyClass) onClass(window.aipyClass);
 recompute();
}

start();
