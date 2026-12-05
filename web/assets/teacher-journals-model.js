/* 교사용 저널 점검 순수 모델. DOM·Firebase 없이 node로 검사한다.
   teacher-progress-model.js의 buildClassProgress() 결과(model)를 받아, 수행평가 범위별로
   학생의 저널 작성 현황과 참고 점수(5~2)를 계산한다. */
import {countable, withBom} from './teacher-progress-model.js?v=q149';

export {withBom, countable};

export const SCOPES = [
 {id: 'p1', label: '수행① 저널 (Ⅰ·Ⅱ단원)'},
 {id: 'p2', label: '수행② 저널 (Ⅲ단원)'},
 {id: 'p3', label: '수행③ 저널 (Ⅳ단원)'},
 {id: 'all', label: '전체'}
];

// 저널 점수 범위(2026-11-30 교사 지정): 수행① = Ⅰ·Ⅱ단원 합산, 수행② = Ⅲ단원, 수행③ = Ⅳ단원 전체.
// 단원 안에서 수업하지 않은 소단원은 '점수에 반영할 저널' 체크로 뺀다. 소단원 단위 제한은 없다.
export function scopeAnchors() {
 return null;
}

// 범위에 속한 소단원 목록: [{key, unit, anchor, title, short}] (교과서 순서)
export function scopeSubunits(model, catalog, scopeId) {
 const out = [];
 const anchors = scopeAnchors(catalog, scopeId);
 const want = {p1: [1, 2], p2: [3], p3: [4], all: null}[scopeId];
 for (const u of (model && model.units) || []) {
  if (want && !want.includes(u.unit)) continue;
  for (const s of u.subunits) {
   if (anchors && !anchors.includes(s.anchor)) continue;
   out.push({key: s.key, unit: u.unit, anchor: s.anchor, title: s.title, short: s.short || s.title});
  }
 }
 return out;
}

// 참고 점수 = 평가계획 '저널 기록·제출 충실도'의 제출률 기준: 90% 이상 5, 80% 이상 4, 70% 이상 3, 70% 미만 2(최하점).
// 기록 수준(구체적·성찰·단순 요약·형식적)은 교사가 내용을 보고 교사 점수에서 조정한다.
export function referenceScore(ratePct) {
 if (ratePct >= 90) return 5;
 if (ratePct >= 80) return 4;
 if (ratePct >= 70) return 3;
 return 2;
}

export const SCORE_RULE_TEXT = '참고 점수(평가계획 저널 기록·제출 충실도의 제출률 기준): 제출률 90% 이상 5점, 80% 이상 4점, 70% 이상 3점, 70% 미만 2점(미제출·백지·미응시 포함). 기록 수준(구체적·성찰 / 단순 요약 / 형식적)은 저널 내용을 보고 교사 점수에서 정합니다. 제출률 = 점수에 반영할 저널 중 쓴 비율. 조회 오류는 점수 없음.';

// 학생별 행. 조회 오류·대기 학생은 counted=false, score=null.
export function buildJournalRows(model, subunits) {
 const rows = [];
 for (const st of (model && model.students) || []) {
  const counted = countable(st);
  const written = [], missing = [], texts = [];
  let chars = 0;
  for (const s of subunits) {
   const c = st.cells[s.key];
   const has = Boolean(counted && c && c.hasJournal);
   if (has) {
    written.push(s);
    const t = String(c.journal || '').trim();
    chars += t.length;
    texts.push({key: s.key, short: s.short, title: s.title, text: t});
   } else {
    missing.push(s);
    texts.push({key: s.key, short: s.short, title: s.title, text: ''});
   }
  }
  const total = subunits.length;
  const ratePct = counted && total ? Math.round((written.length / total) * 100) : 0;
  // 점수 규칙은 반올림 전 비율로 판정(79.6% → 80이 되어 5점이 되는 일을 막는다).
  const exact = counted && total ? (written.length / total) * 100 : 0;
  rows.push({
   key: st.key, uid: st.uid || '', label: st.label, status: st.status, counted,
   written: written.length, total, ratePct, chars,
   missing: missing.map((s) => `${s.short} ${s.title}`), texts,
   missingShort: missing.map((s) => String(s.short)),
   score: counted && total ? referenceScore(exact) : null
  });
 }
 return rows;
}

// 반 전체에서 한 명이라도 저널을 쓴 소단원만 "수업에서 한 것"으로 본다.
// 아무도 쓰지 않은 소단원은 수업에서 다루지 않은 것으로 보고 skipped로 돌려준다.
export function activeSubunits(model, subunits) {
 const students = ((model && model.students) || []).filter(countable);
 const active = [], skipped = [];
 for (const s of subunits || []) {
  (students.some((st) => st.cells[s.key] && st.cells[s.key].hasJournal) ? active : skipped).push(s);
 }
 return {active, skipped};
}

// 교사가 고른 반영 여부. include = {소단원 key: true|false} (교사가 바꾼 것만 저장).
// 저장된 값이 없으면 기본값 = 반에서 한 명이라도 쓴 소단원(activeKeys)만 반영.
// 반영하지 않기로 한 소단원은 학생이 썼더라도 작성 수·작성률·점수에서 무시한다.
export function isIncluded(key, include, activeKeys) {
 const v = include ? include[key] : undefined;
 return typeof v === 'boolean' ? v : Boolean(activeKeys && activeKeys.has(key));
}
export function includedSubunits(subunits, include, activeKeys) {
 return (subunits || []).filter((s) => isIncluded(s.key, include, activeKeys));
}

// 소단원별 반 작성 인원(조회 가능한 학생 기준).
export function columnCounts(model, subunits) {
 const students = ((model && model.students) || []).filter(countable);
 return (subunits || []).map((s) => ({key: s.key, n: students.length, written: students.filter((st) => st.cells[s.key] && st.cells[s.key].hasJournal).length}));
}

export function summarize(rows) {
 const counted = rows.filter((r) => r.counted);
 const writers = counted.filter((r) => r.written > 0).length;
 const avgRate = counted.length ? Math.round(counted.reduce((a, r) => a + r.ratePct, 0) / counted.length) : 0;
 return {size: rows.length, counted: counted.length, writers, avgRate};
}

function csvCell(v) {
 const s = String(v == null ? '' : v);
 return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

// saved: {studentKey: {checked: bool, score: '' | '5'..'2'}} (교사 입력, localStorage). BOM 없음.
// lateMap(선택): 학생 key → lateEdits 결과. 주면 '12/5 13:00 이후 수정' 열을 붙인다.
export function journalsCsv(rows, saved = {}, lateMap = null) {
 const head = ['학생', '작성 수', '대상 수', '작성률', '총 글자 수', '참고 점수', '교사 확인', '교사 점수', '미작성 소단원'];
 if (lateMap) head.push('12/5 13:00 이후 수정 수', '12/5 13:00 이후 수정(마지막 수정 시각)');
 const lines = [head.map(csvCell).join(',')];
 for (const r of rows) {
  const t = saved[r.key] || {};
  lines.push([
   r.label, r.counted ? r.written : '', r.total, r.counted ? `${r.ratePct}%` : '조회 오류', r.counted ? r.chars : '',
   r.score == null ? '' : r.score, t.checked ? 'O' : '', t.score || '', r.counted ? r.missing.join('; ') : '',
   ...(lateMap ? [r.counted ? (lateMap.get(r.key) || []).length : '', r.counted ? lateEditsText(lateMap.get(r.key)) : ''] : [])
  ].map(csvCell).join(','));
 }
 return lines.join('\r\n');
}

// 저널 점수 3개(평가계획: Ⅰ·Ⅱ단원 / Ⅲ단원 / Ⅳ단원, 각 2~5점)를 한 표로.
export const SCORE_GROUPS = [
 {id: 'p1', label: 'Ⅰ·Ⅱ단원'},
 {id: 'p2', label: 'Ⅲ단원'},
 {id: 'p3', label: 'Ⅳ단원'}
];
// groupRows: {p1: buildJournalRows 결과, ...}, teacher: {p1: {학생key: {score:'5'..}}, ...}
// 최종 점수 = 교사 점수가 있으면 그것, 없으면 참고 점수. 합계는 세 점수가 모두 있을 때만.
export function scoreSummary(groupRows, teacher = {}) {
 const base = groupRows.p1 || groupRows.p2 || groupRows.p3 || [];
 return base.map((b, i) => {
  const groups = {};
  let sum = 0, complete = true;
  for (const g of SCORE_GROUPS) {
   const r = (groupRows[g.id] || [])[i] || {};
   const t = teacher[g.id] && teacher[g.id][b.key] && teacher[g.id][b.key].score;
   const tScore = t ? Number(t) : null;
   const final = tScore != null ? tScore : (r.score == null ? null : r.score);
   groups[g.id] = {written: r.written || 0, total: r.total || 0, ratePct: r.ratePct || 0, ref: r.score == null ? null : r.score, teacher: tScore, final};
   if (final == null) complete = false; else sum += final;
  }
  return {key: b.key, uid: b.uid || '', label: b.label, status: b.status, counted: b.counted, groups, total: complete ? sum : null};
 });
}

export function scoreSummaryCsv(rows, lateMap = null) {
 const head = ['학생'];
 for (const g of SCORE_GROUPS) head.push(`${g.label} 제출`, `${g.label} 제출률`, `${g.label} 참고 점수`, `${g.label} 교사 점수`, `${g.label} 저널 점수`);
 head.push('저널 합계');
 if (lateMap) head.push('12/5 13:00 이후 수정 수', '12/5 13:00 이후 수정(마지막 수정 시각)');
 const lines = [head.map(csvCell).join(',')];
 for (const r of rows) {
  const row = [r.label];
  for (const g of SCORE_GROUPS) {
   const x = r.groups[g.id];
   row.push(r.counted ? `${x.written}/${x.total}` : '', r.counted ? `${x.ratePct}%` : '조회 오류', x.ref == null ? '' : x.ref, x.teacher == null ? '' : x.teacher, x.final == null ? '' : x.final);
  }
  row.push(r.total == null ? '' : r.total);
  if (lateMap) row.push(r.counted ? (lateMap.get(r.key) || []).length : '', r.counted ? lateEditsText(lateMap.get(r.key)) : '');
  lines.push(row.map(csvCell).join(','));
 }
 return lines.join('\r\n');
}

// ── 학생 화면에 반영(journalScopes/{반}) ──
// 모든 소단원(allSubs: 1~4단원 전체) 중 지금 교사 선택으로 반영되는 key 목록(교과서 순서).
export function effectiveIncludedKeys(allSubs, include, activeKeys) {
 return includedSubunits(allSubs, include, activeKeys).map((s) => s.key);
}

// 게시된 목록과 현재 선택 비교: {same, added(새로 반영), removed(빠짐)}
export function publishDiff(current, published) {
 const cur = new Set(current || []);
 const pub = new Set(published || []);
 const added = [...cur].filter((k) => !pub.has(k));
 const removed = [...pub].filter((k) => !cur.has(k));
 return {same: !added.length && !removed.length, added, removed};
}

// 게시된 목록에서 이 컴퓨터의 include 맵 만들기(게시된 것 true, 나머지 소단원 false).
export function includeFromPublished(allSubs, publishedKeys) {
 const pub = new Set(publishedKeys || []);
 const out = {};
 for (const s of allSubs || []) out[s.key] = pub.has(s.key);
 return out;
}

// 저널 마감(2026-12-05 토 23:59까지, 12/6 00:00 KST부터 잠금). 학생 화면은 이때부터 저널을 잠근다(app.js).
// 동기화 기록의 항목별 시각(times.journals['j-…'])이 마감 뒤면 '마감 뒤 변경'으로 표시한다(점수 자동 제외는 하지 않음).
export const JOURNAL_DEADLINE_MS = Date.parse('2026-12-06T00:00:00+09:00');
export function lateJournalKeys(data, deadline = JOURNAL_DEADLINE_MS) {
 const t = data && data.times && data.times.journals;
 const out = new Set();
 if (!t || typeof t !== 'object') return out;
 for (const [k, v] of Object.entries(t)) {
  if (/^j-u\d+-/.test(k) && Number(v) > deadline) out.add(k.slice(2));
 }
 return out;
}

// 감점 기준 시각 = 원래 마감 12/5(토) 13:00 KST. 마감은 23:59까지 연장했지만 13:00 이후 수정은 교사가 감점 판단한다.
// 시각은 동기화 기록의 저널별 마지막 수정 시각(times.journals['j-…'], 서버 시각으로 보정된 학생 브라우저 시각)이다.
export const LATE_EDIT_CUTOFF_MS = Date.parse('2026-12-05T13:00:00+09:00');

// 소단원 key(u1-overview) → 마지막 수정 시각(ms).
export function journalEditTimes(data) {
 const t = data && data.times && data.times.journals;
 const out = new Map();
 if (!t || typeof t !== 'object') return out;
 for (const [k, v] of Object.entries(t)) {
  const n = Number(v);
  if (/^j-u\d+-/.test(k) && Number.isFinite(n) && n > 0) out.set(k.slice(2), n);
 }
 return out;
}

// subunits(순서대로) 중 cutoff 뒤에 마지막으로 고친 저널 [{key, short, title, at}].
export function lateEdits(data, subunits, cutoff = LATE_EDIT_CUTOFF_MS) {
 const times = journalEditTimes(data);
 const out = [];
 for (const s of subunits || []) {
  const at = times.get(s.key);
  if (at != null && at > cutoff) out.push({key: s.key, short: s.short, title: s.title, at});
 }
 return out;
}

// 한국 시각 'M/D HH:MM'(기기 시간대와 무관).
export function fmtKst(ms) {
 if (!Number.isFinite(Number(ms))) return '';
 const d = new Date(Number(ms) + 9 * 3600 * 1000);
 const p = (n) => String(n).padStart(2, '0');
 return `${d.getUTCMonth() + 1}/${d.getUTCDate()} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
}

export function lateEditsText(list) {
 return (list || []).map((x) => `${x.short} ${fmtKst(x.at)}`).join('; ');
}
