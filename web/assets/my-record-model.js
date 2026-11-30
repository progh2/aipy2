/* 학생용 '내 학습 기록' 순수 집계 함수. DOM·Firebase 없이 node로 검사한다.
   입력은 학생 한 명의 학습 상태(localStorage 'aipy-lab-v1' 또는 students/{uid}/state/current와
   같은 모양)와 data/catalog.json이다. 답안·저널 가공은 교사 화면과 같은 함수를 재사용한다. */
import {answerRows} from './board-model.js?v=q135b';
import {titlesFromCatalog, tasksFromCatalog} from './understanding-model.js';
import {exampleIndexFromCatalog, topicListFromCatalog} from './board-model.js?v=q135b';
import {buildStudentDetailSections} from './teacher-answers-model.js?v=q145a';

export const FILTERS = [
 {id: 'all', label: '전체'},
 {id: 'todo', label: '안 한 것만'},
 {id: 'nojournal', label: '저널 안 쓴 곳'},
 {id: 'wrong', label: '틀린 문제 다시 보기'}
];

// 소단원별 기록 보기 방식(2026-12-01): 완료 체크는 쓰지 않는다.
export const VIEWS = [
 {id: 'all', label: '전체'},
 {id: 'journal', label: '저널'},
 {id: 'questions', label: '문제 풀기'}
];

// 교사가 게시한 '점수에 반영할 저널' 목록 → Set. 게시 전(null)이면 모든 소단원의 저널을 보여 준다.
export function scopeSet(included) {
 return Array.isArray(included) ? new Set(included.filter((k) => typeof k === 'string')) : null;
}
export function inScope(sub, scope) {
 return !scope || scope.has(sub.key);
}

// 보기 방식에 맞는 소단원만 남긴다. 저널 = 반영 대상 소단원, 문제 풀기 = 문제가 있는 소단원.
export function viewRecord(record, view, scope = null) {
 const units = [];
 for (const u of (record && record.units) || []) {
  const subunits = u.subunits.filter((s) => view === 'journal' ? inScope(s, scope) : view === 'questions' ? s.qTotal > 0 : true);
  if (subunits.length) units.push({...u, subunits});
 }
 return units;
}

// 단원의 반영 대상 저널 수(쓴 것/대상).
export function unitJournalTotals(unit, scope = null) {
 const subs = ((unit && unit.subunits) || []).filter((s) => inScope(s, scope));
 return {written: subs.filter((s) => s.hasJournal).length, total: subs.length};
}

function map(value) {
 return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

function hasValue(value) {
 return Array.isArray(value) ? value.length > 0 : value != null && String(value).trim() !== '';
}

// 문항 하나를 푼 것으로 보는 기준: 답이 비어 있지 않거나 시도 기록이 있다(board-model unitAnswerTotals와 같음).
export function isAnswered(rec) {
 return Boolean(rec && typeof rec === 'object' && (hasValue(rec.value) || Number(rec.attempts) > 0));
}

export function buildMyRecord(state, catalog) {
 const st = state && typeof state === 'object' ? state : {};
 const complete = map(st.complete);
 const answers = map(st.answers);
 const journals = map(st.journals);
 const titles = titlesFromCatalog(catalog);
 const tasks = tasksFromCatalog(catalog);
 const exampleIndex = exampleIndexFromCatalog(catalog);
 const topics = topicListFromCatalog(catalog);
 const questions = Array.isArray(catalog && catalog.questions) ? catalog.questions : [];
 const rowTopics = new Map();
 for (const [page, rows] of Object.entries((catalog && catalog.topics) || {})) {
  for (const row of rows || []) if (row && row.id) rowTopics.set(`${page}::${row.id}`, row);
 }
 const sections = buildStudentDetailSections(st, {titles, tasks, exampleIndex, questions, topics});
 const sectionByKey = new Map();
 for (const u of sections) for (const s of u.subunits) sectionByKey.set(`${u.unit}::${s.topic}`, s);
 const allRows = answerRows(st, questions);

 const units = [];
 for (const t of topics) {
  let unit = units.find((u) => u.unit === t.unit);
  if (!unit) {
   unit = {unit: t.unit, subunits: [], totals: {topics: 0, done: 0, questions: 0, answered: 0, correct: 0, journals: 0}};
   units.push(unit);
  }
  const meta = rowTopics.get(`${t.page}::${t.anchor}`) || {};
  const qs = questions.filter((q) => q && q.unit === t.unit && q.topic === t.anchor);
  const qIds = new Set(qs.map((q) => q.id));
  const answered = qs.filter((q) => isAnswered(answers[q.id]));
  const correct = answered.filter((q) => answers[q.id].status === 'done');
  const rows = allRows.filter((r) => qIds.has(r.id));
  const wrongRows = rows.filter((r) => r.status !== 'done');
  const journalText = typeof journals[`j-u${t.unit}-${t.anchor}`] === 'string' ? journals[`j-u${t.unit}-${t.anchor}`].trim() : '';
  const section = sectionByKey.get(`${t.unit}::${t.anchor}`);
  const ownKey = `u${t.unit}-${t.anchor}`;
  const extraItems = section ? section.journalItems.filter((it) => it.topicId !== ownKey) : [];
  const taskItems = extraItems.filter((it) => /-task\d+$/.test(it.topicId || ''));
  const otherItems = extraItems.filter((it) => !/-task\d+$/.test(it.topicId || ''));
  const done = Boolean(complete[ownKey]);
  const sub = {
   unit: t.unit,
   anchor: t.anchor,
   key: ownKey,
   title: t.title,
   short: t.short,
   href: meta.href || `units/unit0${t.unit}/${t.anchor}.html`,
   practiceHref: meta.practiceHref || `units/unit0${t.unit}/q-${t.anchor}.html`,
   done,
   qTotal: qs.length,
   qAnswered: answered.length,
   qCorrect: correct.length,
   qUnanswered: qs.length - answered.length,
   rows,
   wrongRows,
   journal: journalText,
   hasJournal: journalText !== '',
   taskTotal: Array.isArray(meta.tasks) ? meta.tasks.length : 0,
   taskItems,
   otherItems
  };
  sub.needsWork = sub.qUnanswered > 0;
  unit.subunits.push(sub);
  const tot = unit.totals;
  tot.topics += 1;
  if (done) tot.done += 1;
  tot.questions += qs.length;
  tot.answered += answered.length;
  tot.correct += correct.length;
  if (sub.hasJournal) tot.journals += 1;
 }
 units.sort((a, b) => a.unit - b.unit);
 const overall = {topics: 0, done: 0, questions: 0, answered: 0, correct: 0, journals: 0};
 for (const u of units) for (const k of Object.keys(overall)) overall[k] += u.totals[k];
 overall.rate = overall.topics ? Math.round((overall.done / overall.topics) * 100) : 0;
 return {units, overall, todo: nextTodo(units), empty: overall.done === 0 && overall.answered === 0 && overall.journals === 0 &&
  !units.some((u) => u.subunits.some((s) => s.taskItems.length || s.otherItems.length))};
}

// 할 일(안 푼 문제, 반영 대상인데 안 쓴 저널)이 남은 소단원을 교과서 순서대로 모은다. 완료 체크는 보지 않는다.
// scope가 없으면(교사가 반영 저널을 게시하기 전) 저널은 할 일로 세지 않는다.
export function nextTodo(units, scope = null) {
 const list = [];
 for (const u of units || []) {
  for (const s of u.subunits) {
   const reasons = [];
   if (s.qUnanswered > 0) reasons.push(`안 푼 문제 ${s.qUnanswered}개`);
   if (scope && scope.has(s.key) && !s.hasJournal) reasons.push('반영 저널 안 씀');
   if (!reasons.length) continue;
   list.push({unit: s.unit, anchor: s.anchor, title: s.title, href: s.href, practiceHref: s.practiceHref, done: s.done, reasons});
  }
 }
 return list;
}

export function subunitMatches(sub, mode) {
 if (mode === 'todo') return sub.needsWork;
 if (mode === 'nojournal') return !sub.hasJournal;
 if (mode === 'wrong') return sub.wrongRows.length > 0;
 return true;
}

// 필터에 맞는 소단원만 남긴 새 목록. 소단원이 하나도 없는 단원은 뺀다.
export function filterRecord(record, mode) {
 const units = [];
 for (const u of record.units) {
  const subunits = u.subunits.filter((s) => subunitMatches(s, mode));
  if (subunits.length) units.push({...u, subunits});
 }
 return units;
}

export function percent(part, whole) {
 return whole > 0 ? Math.round((part / whole) * 100) : 0;
}

// 인쇄·화면 공용 상태 배지 문구.
export function statusBadges(sub, scope = null) {
 const out = [];
 if (sub.qTotal > 0) out.push({tone: sub.qUnanswered === 0 ? 'good' : 'muted', text: `문제 ${sub.qAnswered}/${sub.qTotal}`});
 if (inScope(sub, scope)) out.push({tone: sub.hasJournal ? 'good' : 'warn', text: sub.hasJournal ? '저널 있음' : '저널 없음'});
 return out;
}

// ── 선생님이 점수에 반영하는 저널(journalScopes) ──
export const JOURNAL_GROUPS = [
 {id: 'p1', label: 'Ⅰ·Ⅱ단원', units: [1, 2]},
 {id: 'p2', label: 'Ⅲ단원', units: [3]},
 {id: 'p3', label: 'Ⅳ단원', units: [4]}
];

// record = buildMyRecord 결과, included = 교사가 게시한 소단원 key 목록.
// 반영 대상 소단원만 묶음(p1·p2·p3)별로 센다. 대상이 없는 묶음은 건너뛴다.
export function journalScopeGroups(record, included) {
 const want = new Set(Array.isArray(included) ? included.filter((k) => typeof k === 'string') : []);
 const groups = [];
 for (const g of JOURNAL_GROUPS) {
  const subs = [];
  for (const u of (record && record.units) || []) {
   if (!g.units.includes(u.unit)) continue;
   for (const s of u.subunits) if (want.has(s.key)) subs.push(s);
  }
  if (!subs.length) continue;
  const written = subs.filter((s) => s.hasJournal).length;
  groups.push({
   id: g.id, label: g.label, subs, written, total: subs.length,
   ratePct: Math.round((written / subs.length) * 100),
   missing: subs.filter((s) => !s.hasJournal)
  });
 }
 return groups;
}
