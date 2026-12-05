/* 학생용 '내 학습 기록' 화면. 로그인하지 않았으면 이 브라우저의 localStorage 기록, 로그인했으면
   sync.js가 계정 기록과 합쳐 둔 같은 상태를 보여 준다(Firestore를 따로 읽지 않으므로 규칙 변경이
   필요 없고, 다른 학생의 데이터에는 접근할 수 없다). 집계는 my-record-model.js, 답안 줄 렌더링은
   교사 답변 내역과 같은 answer-view.js를 쓴다. */
import {buildMyRecord, statusBadges, percent, VIEWS, viewRecord, scopeSet, unitJournalTotals, nextTodo, journalScopeGroups} from './my-record-model.js?v=q163';
import {ready} from './firebase-config.js?v=a144';
import {load} from './auth.js?v=a144';
import {classId} from './class-picker.js';
import {renderAnswerRow} from './answer-view.js?v=q145a';
import {titlesFromCatalog} from './understanding-model.js';
import {UNIT_ROMAN} from './board-model.js?v=q135b';

const $ = (id) => document.getElementById(id);
const prefix = document.body.dataset.prefix || '';
const STORAGE_KEY = 'aipy-lab-v1';
const node = (tag, cls, text) => {
 const el = document.createElement(tag);
 if (cls) el.className = cls;
 if (text !== undefined) el.textContent = text;
 return el;
};

let catalog = null;
let titles = {};
let filter = 'journal'; // 보기 방식: all | journal | questions (기본 = 저널)
let paintedFilter = 'journal'; // 지금 화면에 그려진 보기(접힘 상태 기록용)
let lastSig = '';
let openKeys = new Set();
let scopeKeys = null; // 선생님이 게시한 '점수에 반영할 저널' 소단원 key 목록(없으면 null → 섹션 숨김)
let scopeClass = '';
let scopeFetchedAt = 0;
const drafts = new Map(); // 소단원 key → 입력 중인 저널(다시 그려도 지워지지 않게)
let myjMsg = '';
const myjOpen = new Set();
let lastRecord = null;
const DEMO = new URLSearchParams(location.search).get('demo') === '1';
// 저널 마감(12/5 토 23:59까지). 판단은 app.js(aipyLearning.journalsClosed, 서버 시각 보정)에 맡긴다.
const journalsClosed = () => Boolean(window.aipyLearning && typeof window.aipyLearning.journalsClosed === 'function' && window.aipyLearning.journalsClosed());
const DEADLINE_TEXT = '12월 5일(토) 밤 11시 59분';
// 교사 보기: my.html?student={uid} — 교사가 학생 화면을 읽기 전용으로 본다(students/{uid} 읽기는 교사·본인만 허용).
const VIEW_UID = new URLSearchParams(location.search).get('student') || '';
let viewState = null;   // 불러온 학생 기록
let viewProfile = null; // 학생 이름·학번·반
let viewMsg = '';
let viewAt = 0; // 미리보기: 가짜 반영 목록(저장은 이 브라우저에만)

function readState() {
 if (VIEW_UID) return viewState || {};
 if (window.aipyLearning && typeof window.aipyLearning.getState === 'function') {
  const live = window.aipyLearning.getState();
  if (live && typeof live === 'object') return live;
 }
 try {
  const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
  if (saved && typeof saved === 'object') return saved;
 } catch { /* 저장소를 못 읽으면 빈 기록으로 본다 */ }
 return {};
}

function signedIn() {
 return Boolean(window.aipyAccount && window.aipyAccount.user);
}

function bar(value, total, label) {
 const wrap = node('div', 'myrec-meter');
 const head = node('div', 'myrec-meter-head');
 head.append(node('span', '', label), node('b', '', `${value}/${total}`));
 const track = node('div', 'myrec-track');
 const fill = node('span', 'myrec-fill');
 fill.style.width = `${percent(value, total)}%`;
 track.append(fill);
 track.setAttribute('role', 'img');
 track.setAttribute('aria-label', `${label} ${value}/${total}`);
 wrap.append(head, track);
 return wrap;
}

function paintNotice() {
 const box = $('myrec-notice');
 if (!box) return;
 if (VIEW_UID) {
  box.replaceChildren();
  const who = viewProfile ? `${viewProfile.studentId || ''} ${viewProfile.name || ''}`.trim() : '';
  box.append(node('b', '', viewProfile ? `교사 보기 — ${who} 학생의 학습 기록 (읽기 전용)` : '교사 보기'));
  box.append(node('span', '', viewMsg ? ` · ${viewMsg}` : (viewAt ? ` · ${new Date(viewAt).toLocaleTimeString('ko-KR', {hour: '2-digit', minute: '2-digit'})} 기준` : '')));
  const again = node('button', 'myrec-reload', '새로 읽기'); again.type = 'button';
  again.addEventListener('click', () => loadStudentView());
  box.append(' ', again);
  return;
 }
 if (signedIn()) {
  box.textContent = '로그인한 계정에 동기화된 기록을 기준으로 보여 줍니다. 방금 한 내용이 안 보이면 잠시 뒤 새로 고침하세요.';
 } else {
  box.textContent = '로그인하지 않아 이 브라우저에 저장된 기록만 보입니다. 학교 계정으로 로그인하면 다른 기기에서 한 내용도 함께 봅니다.';
 }
}

function paintSummary(record, sc) {
 const host = $('myrec-summary');
 host.replaceChildren();
 let jw = 0, jt = 0;
 for (const u of record.units) { const t = unitJournalTotals(u, sc); jw += t.written; jt += t.total; }
 const top2 = node('div', 'myrec-overall');
 top2.append(node('p', 'myrec-rate', `${percent(jw, jt)}%`), node('p', 'myrec-rate-label', `${sc ? '선생님이 반영하는 저널' : '저널 쓴 소단원'} ${jw}/${jt}`));
 host.append(top2);
 const grid = node('div', 'myrec-unit-grid');
 for (const u of record.units) {
  const card = node('section', 'myrec-unit-card');
  card.append(node('h3', '', `${UNIT_ROMAN[u.unit] || u.unit} 단원`));
  const t = unitJournalTotals(u, sc);
  if (t.total) card.append(bar(t.written, t.total, sc ? '반영 저널' : '저널 쓴 소단원'));
  else card.append(node('p', 'small', '이 단원은 반영하는 저널이 없습니다.'));
  grid.append(card);
 }
 host.append(grid);
}

function paintTodo(record, sc) {
 const host = $('myrec-todo');
 host.replaceChildren();
 host.append(node('h2', '', '다음에 할 것'));
 const todo = sc ? nextTodo(record.units, sc).filter((t) => t.reasons.includes('반영 저널 안 씀')).map((t) => ({...t, reasons: ['저널 안 씀']})) : [];
 if (!todo.length) {
  host.append(node('p', 'myrec-empty', sc ? '선생님이 반영하는 저널을 모두 썼습니다.' : '선생님이 반영할 저널을 아직 정하지 않았습니다.'));
  return;
 }
 host.append(node('p', 'small', `선생님이 반영하는 저널 중 아직 안 쓴 소단원 ${todo.length}개입니다. 교과서 순서대로 보여 줍니다.`));
 const make = (items) => {
  const ul = node('ul', 'myrec-todo-list');
  for (const t of items) {
   const li = node('li');
   const a = node('a', 'myrec-todo-link', `${UNIT_ROMAN[t.unit] || t.unit} ${t.title}`);
   a.href = prefix + t.href;
   li.append(a, node('span', 'myrec-todo-why', t.reasons.join(' · ')));
   ul.append(li);
  }
  return ul;
 };
 const head = todo.slice(0, 6);
 host.append(make(head));
 if (todo.length > head.length) {
  const more = node('details', 'myrec-more');
  more.append(node('summary', '', `나머지 ${todo.length - head.length}개 더 보기`), make(todo.slice(head.length)));
  host.append(more);
 }
}

function paintFilters(record, sc) {
 const host = $('myrec-filters');
 host.replaceChildren();
 for (const f of VIEWS) {
  const count = viewRecord(record, f.id, sc).reduce((n, u) => n + u.subunits.length, 0);
  const btn = node('button', 'myrec-filter', `${f.label} ${count}`);
  btn.type = 'button';
  btn.setAttribute('aria-pressed', String(filter === f.id));
  btn.addEventListener('click', () => {
   filter = f.id;
   render(true);
  });
  host.append(btn);
 }
}

const inScopeSub = (sub, sc) => !sc || sc.has(sub.key);

function subunitBlock(sub, sc) {
 const details = node('details', 'myrec-sub');
 details.dataset.key = sub.key;
 details.open = filter === 'journal' ? !openKeys.has(`closed-${sub.key}`) : openKeys.has(sub.key);
 const summary = node('summary', 'myrec-sub-sum');
 summary.append(node('span', 'myrec-sub-title', `${sub.short} ${sub.title}`));
 const badges = node('span', 'myrec-badges');
 for (const b of statusBadges(sub, sc).filter((x) => x.text.startsWith('저널') && filter !== 'questions')) badges.append(node('span', `answer-status answer-status--${b.tone}`, b.text));
 summary.append(badges);
 details.append(summary);

 const links = node('p', 'myrec-links');
 const a1 = node('a', 'myrec-link', '소단원 페이지');
 a1.href = prefix + sub.href;
 links.append(a1);
 if (sub.qTotal > 0 && filter !== 'journal') {
  const a2 = node('a', 'myrec-link', '문제 페이지');
  a2.href = prefix + sub.practiceHref;
  links.append(a2);
 }
 details.append(links);

 const rows = sub.rows;
 if (sub.qTotal > 0 && filter !== 'journal') {
  details.append(node('h4', 'myrec-h', '문제 답안'));
  if (rows.length) {
   const ul = node('ul', 'answer-row-list');
   for (const row of rows) ul.append(renderAnswerRow(row, titles));
   details.append(ul);
  } else {
   details.append(node('p', 'myrec-none', '아직 푼 문제가 없습니다.'));
  }
 }

 const items = filter === 'all' ? [...sub.taskItems, ...sub.otherItems] : [];
 if (items.length) {
  details.append(node('h4', 'myrec-h', '직접 해 보세요 · 예제 기록'));
  const dl = node('dl', 'journal-list');
  for (const item of items) {
   let label = item.label;
   if (item.submittedAt) {
    let when = item.submittedAt;
    try { when = new Date(item.submittedAt).toLocaleString('ko-KR'); } catch { /* 원문 유지 */ }
    label += ` · 제출함 ${when}`;
   } else if (item.submitted === false) label += ' · 미제출';
   dl.append(node('dt', '', label), node('dd', '', item.text));
  }
  details.append(dl);
 }

 if (filter !== 'questions' && inScopeSub(sub, sc)) {
  details.append(node('h4', 'myrec-h', sc ? '저널 (선생님이 반영하는 저널)' : '저널'));
  details.append(sub.hasJournal ? node('p', 'myrec-journal', sub.journal) : node('p', 'myrec-none', '아직 쓰지 않았습니다.'));
 }
 return details;
}

function paintList(record, sc) {
 const host = $('myrec-list');
 host.replaceChildren();
 const units = viewRecord(record, filter, sc);
 if (!units.length) {
  host.append(node('p', 'myrec-empty', '조건에 맞는 소단원이 없습니다.'));
  return;
 }
 for (const u of units) {
  const details = node('details', 'myrec-unit');
  details.dataset.key = `unit-${u.unit}`;
  details.open = !openKeys.has(`closed-unit-${u.unit}`);
  const jt = unitJournalTotals(u, sc);
  details.append(node('summary', 'myrec-unit-sum', `${UNIT_ROMAN[u.unit] || u.unit} 단원${jt.total ? ` · 저널 ${jt.written}/${jt.total} (${percent(jt.written, jt.total)}%)` : ''}`));
  for (const sub of u.subunits) details.append(subunitBlock(sub, sc));
  details.addEventListener('toggle', () => {
   if (details.open) openKeys.delete(`closed-unit-${u.unit}`); else openKeys.add(`closed-unit-${u.unit}`);
  });
  host.append(details);
 }
}

// 선생님이 점수에 반영하는 저널(journalScopes/{반}). 문서가 없거나 읽기 거부면 조용히 숨긴다.
async function fetchScope() {
 if (DEMO && catalog) {
  scopeKeys = Object.entries(catalog.topics || {}).flatMap(([page, list]) => { const m = /unit0([1-4])/.exec(page); return m ? (list || []).filter((r) => r && r.id).slice(0, 4).map((r) => `u${m[1]}-${r.id}`) : []; });
  render(true); paintScope(true); return;
 }
 const detail = window.aipyAccount;
 const cls = VIEW_UID ? (viewProfile ? classId(viewProfile) : '') : (signedIn() ? classId(detail && detail.profile) : '');
 scopeFetchedAt = Date.now();
 if (!cls || !ready) { scopeKeys = null; scopeClass = ''; render(true); paintScope(true); return; }
 try {
  const {db, store} = await load();
  const snap = await store.getDoc(store.doc(db, 'journalScopes', cls));
  scopeClass = cls;
  const d = snap.exists() ? snap.data() : null;
  scopeKeys = d && Array.isArray(d.included) ? d.included.filter((k) => typeof k === 'string') : null;
 } catch { scopeKeys = null; }
 render(true);
 paintScope(true);
}

function saveJournal(sub, value) {
 if (journalsClosed()) { myjMsg = `저널은 ${DEADLINE_TEXT}에 마감되어 저장할 수 없습니다.`; paintScope(true); return; }
 const text = String(value || '').trim();
 const api = window.aipyLearning;
 if (!text) { myjMsg = '내용을 적은 뒤 저장하세요.'; paintScope(true); return; }
 if (!api || typeof api.setJournal !== 'function') { myjMsg = '저장 기능을 불러오지 못했습니다. 새로 고침하세요.'; paintScope(true); return; }
 api.setJournal(`j-u${sub.unit}-${sub.anchor}`, text);
 drafts.delete(sub.key);
 const done = async () => {
  try { if (window.aipySync && typeof window.aipySync.flush === 'function') await window.aipySync.flush(); } catch { /* 자동 동기화가 이어서 처리 */ }
  const signed = signedIn();
  myjMsg = `${sub.short} ${sub.title} 저널을 저장했습니다 · ${new Date().toLocaleTimeString('ko-KR', {hour: '2-digit', minute: '2-digit'})}${signed ? ' · 선생님 화면에 반영됩니다' : ' · 이 브라우저에 저장됨'}`;
  render(true);
 };
 done();
}

function paintScope(force) {
 const host = $('myj');
 if (!host) return;
 if (!force && host.contains(document.activeElement) && document.activeElement.tagName === 'TEXTAREA') return; // 입력 중에는 다시 그리지 않는다
 const groups = lastRecord && (signedIn() || DEMO) && scopeKeys ? journalScopeGroups(lastRecord, scopeKeys) : [];
 host.hidden = !groups.length;
 host.replaceChildren();
 if (!groups.length) return;
 host.append(node('h2', '', '선생님이 점수에 반영하는 저널'));
 const closed = journalsClosed();
 host.append(node('p', `small${closed ? ' myj-closed' : ''}`, closed ? `저널은 ${DEADLINE_TEXT}에 마감되었습니다. 이제 쓰거나 고칠 수 없습니다.` : `저널 마감: ${DEADLINE_TEXT}까지 쓰고 고칠 수 있습니다.`));
 host.append(node('p', 'small', VIEW_UID ? '교사 보기에서는 학생이 보는 화면을 그대로 보여 주며, 입력칸은 표시하지 않습니다.' : closed ? '아래는 마감 때까지 쓴 결과입니다.' : '빠진 저널을 여기서 바로 쓰거나 소단원 페이지에서 쓸 수 있습니다. 저장하면 선생님 화면에 반영됩니다.'));
 for (const g of groups) {
  const card = node('div', 'myj-group');
  card.append(node('h3', '', g.label), node('p', 'myj-line', `쓴 저널 ${g.written} / ${g.total} (제출률 ${g.ratePct}%)`));
  const boxes = node('div', 'myj-boxes');
  for (const s of g.subs) {
   const has = s.hasJournal;
   const b = node('span', `myj-box ${has ? 'is-yes' : 'is-no'}`, `${has ? '○' : '✕'} ${s.short}`);
   b.title = `${s.short} ${s.title} · ${has ? '썼음' : '아직 안 씀'}`;
   boxes.append(b);
  }
  card.append(boxes);
  host.append(card);
 }
 const missing = groups.flatMap((g) => g.missing);
 const status = node('p', 'small myj-msg', myjMsg);
 status.setAttribute('role', 'status');
 status.setAttribute('aria-live', 'polite');
 if (!missing.length) {
  host.append(status, node('p', 'myj-allok', '반영 대상 저널을 모두 썼습니다.'));
  return;
 }
 if (VIEW_UID || closed) {
  host.append(node('h3', 'myj-todo-h', closed ? `마감 때 쓰지 않은 저널 ${missing.length}개` : `아직 쓰지 않은 저널 ${missing.length}개`));
  const ul0 = node('ul', 'myj-list');
  for (const s of missing) ul0.append(node('li', 'myj-ro', `✕ ${s.short} ${s.title}`));
  host.append(ul0);
  return;
 }
 host.append(node('h3', 'myj-todo-h', `아직 쓰지 않은 저널 ${missing.length}개`), node('p', 'small', '제목을 누르면 입력칸이 열립니다.'), status);
 const ul = node('ul', 'myj-list');
 for (const s of missing) {
  const li = node('li', 'myj-item');
  const det = node('details', 'myj-det');
  det.open = myjOpen.has(s.key) || Boolean(drafts.get(s.key));
  det.addEventListener('toggle', () => { if (det.open) myjOpen.add(s.key); else myjOpen.delete(s.key); });
  const sum = node('summary', 'myj-sum', `✕ ${s.short} ${s.title}`);
  const a = node('a', 'myj-link', '소단원 페이지에서 쓰기 →');
  a.href = prefix + s.href;
  const ta = node('textarea');
  ta.rows = 3;
  ta.value = drafts.get(s.key) || '';
  ta.placeholder = '오늘 이해한 것 · 막힌 오류와 해결 · 더 해 보고 싶은 것';
  ta.setAttribute('aria-label', `${s.short} ${s.title} 저널`);
  ta.addEventListener('input', () => drafts.set(s.key, ta.value));
  const btn = node('button', 'save-btn', '저장');
  btn.type = 'button';
  btn.addEventListener('click', () => saveJournal(s, ta.value));
  det.append(sum, ta, btn, a);
  li.append(det);
  ul.append(li);
 }
 host.append(ul);
}

function collectOpen() {
 for (const d of document.querySelectorAll('#myrec-list details.myrec-sub')) {
  if (paintedFilter === 'journal') { if (d.open) openKeys.delete(`closed-${d.dataset.key}`); else openKeys.add(`closed-${d.dataset.key}`); continue; }
  if (d.open) openKeys.add(d.dataset.key); else openKeys.delete(d.dataset.key);
 }
}

function render(force) {
 if (!catalog) return;
 const state = readState();
 const sig = JSON.stringify([state.answers, state.journals, signedIn(), scopeKeys, filter, journalsClosed()]);
 if (!force && sig === lastSig) return;
 lastSig = sig;
 collectOpen();
 const record = buildMyRecord(state, catalog);
 paintNotice();
 $('myrec-empty-all').hidden = !record.empty;
 const sc = scopeSet(scopeKeys);
 paintSummary(record, sc);
 paintTodo(record, sc);
 paintFilters(record, sc);
 paintList(record, sc);
 paintedFilter = filter;
 lastRecord = record;
 paintScope(false);
}

// 인쇄할 때는 접힌 칸을 모두 펼치고, 끝나면 원래대로 되돌린다.
let printed = [];
window.addEventListener('beforeprint', () => {
 printed = [...document.querySelectorAll('#myrec-list details')].filter((d) => !d.open);
 for (const d of printed) d.open = true;
});
window.addEventListener('afterprint', () => {
 for (const d of printed) d.open = false;
 printed = [];
});

async function loadStudentView() {
 if (!VIEW_UID) return;
 if (!signedIn()) { viewMsg = '교사 계정으로 로그인하면 학생 기록을 불러옵니다.'; paintNotice(); return; }
 viewMsg = '불러오는 중…'; paintNotice();
 try {
  const {db, store} = await load();
  const [p, st] = await Promise.all([
   store.getDoc(store.doc(db, 'students', VIEW_UID)),
   store.getDoc(store.doc(db, 'students', VIEW_UID, 'state', 'current'))
  ]);
  viewProfile = p.exists() ? p.data() : {};
  viewState = st.exists() ? st.data() : {};
  viewAt = Date.now(); viewMsg = '';
  const h1 = document.querySelector('main h1'); if (h1) h1.textContent = '학생 학습 기록 (교사 보기)';
 } catch (error) {
  viewState = {}; viewProfile = null;
  viewMsg = /permission/i.test(String(error && (error.code || error.message))) ? '교사 계정만 볼 수 있습니다.' : '불러오지 못했습니다. [새로 읽기]를 눌러 보세요.';
 }
 render(true);
 fetchScope();
}

async function start() {
 try {
  catalog = await (await fetch(`${prefix}data/catalog.json`)).json();
  titles = titlesFromCatalog(catalog);
 } catch (error) {
  console.warn('[my-record] catalog', error);
  $('myrec-list').replaceChildren(node('p', 'myrec-empty', '학습 목록을 불러오지 못했습니다. 새로 고침하세요.'));
  return;
 }
 $('myrec-print').addEventListener('click', () => window.print());
 render(true);
 fetchScope();
 document.addEventListener('aipy:learning-ready', () => render(true));
 if (VIEW_UID) {
  document.body.classList.add('myrec-teacher-view');
  document.addEventListener('aipy:account', () => loadStudentView());
  if (window.aipyAccount) loadStudentView(); else paintNotice();
  return;
 }
 document.addEventListener('aipy:account', () => { render(true); fetchScope(); });
 if (window.aipyAccount) fetchScope();
 window.addEventListener('focus', () => { if (Date.now() - scopeFetchedAt > 60000) fetchScope(); });
 // 동기화가 늦게 끝나 상태가 바뀌어도 따라가도록 가볍게 확인한다(바뀔 때만 다시 그림).
 setInterval(() => render(false), 1500);
}

start();
