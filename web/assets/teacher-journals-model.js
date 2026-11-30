/* 교사용 저널 점검 순수 모델. DOM·Firebase 없이 node로 검사한다.
   teacher-progress-model.js의 buildClassProgress() 결과(model)를 받아, 수행평가 범위별로
   학생의 저널 작성 현황과 참고 점수(5~2)를 계산한다. */
import {countable, withBom} from './teacher-progress-model.js?v=q149';

export {withBom, countable};

export const SCOPES = [
 {id: 'p1', label: '수행① (Ⅱ GUI)'},
 {id: 'p2', label: '수행② (Ⅲ 머신러닝)'},
 {id: 'p3', label: '수행③ (Ⅳ 01 컴퓨터 비전 개요)'},
 {id: 'all', label: '전체'}
];

// 수행③ 범위 규칙: catalog.progress['4'].lessons 각 소단원의 mid(중단원 순번)가 0인 것 =
// 「Ⅳ 01 컴퓨터 비전 개요」(교과서 134~146쪽: cv-overview, cv-pixels, cv-pipeline).
// mid 1 = 02 라이브러리 활용, mid 2 = 복습·추가 실습은 제외한다.
export function scopeAnchors(catalog, scopeId) {
 if (scopeId !== 'p3') return null;
 const lessons = catalog && catalog.progress && catalog.progress['4'] && catalog.progress['4'].lessons;
 return (lessons || []).filter((l) => l.mid === 0).map((l) => l.id);
}

// 범위에 속한 소단원 목록: [{key, unit, anchor, title, short}] (교과서 순서)
export function scopeSubunits(model, catalog, scopeId) {
 const out = [];
 const anchors = scopeAnchors(catalog, scopeId);
 const want = {p1: [2], p2: [3], p3: [4], all: null}[scopeId];
 for (const u of (model && model.units) || []) {
  if (want && !want.includes(u.unit)) continue;
  for (const s of u.subunits) {
   if (anchors && !anchors.includes(s.anchor)) continue;
   out.push({key: s.key, unit: u.unit, anchor: s.anchor, title: s.title, short: s.short || s.title});
  }
 }
 return out;
}

// 참고 점수. 작성률(0~100) 기준: >=80 → 5, >=50 → 4, >0 → 3, 0 → 2(최하점).
export function referenceScore(ratePct) {
 if (ratePct >= 80) return 5;
 if (ratePct >= 50) return 4;
 if (ratePct > 0) return 3;
 return 2;
}

export const SCORE_RULE_TEXT = '참고 점수: 작성률 80% 이상 5점, 50% 이상 4점, 0% 초과 3점, 0%(미접속·기록 없음 포함) 2점(최하점). 조회 오류는 점수 없음. 최종 점수는 교사가 정합니다.';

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
    texts.push({key: s.key, title: s.title, text: t});
   } else {
    missing.push(s);
    texts.push({key: s.key, title: s.title, text: ''});
   }
  }
  const total = subunits.length;
  const ratePct = counted && total ? Math.round((written.length / total) * 100) : 0;
  // 점수 규칙은 반올림 전 비율로 판정(79.6% → 80이 되어 5점이 되는 일을 막는다).
  const exact = counted && total ? (written.length / total) * 100 : 0;
  rows.push({
   key: st.key, label: st.label, status: st.status, counted,
   written: written.length, total, ratePct, chars,
   missing: missing.map((s) => `${s.short} ${s.title}`), texts,
   missingShort: missing.map((s) => String(s.short)),
   score: counted ? referenceScore(exact) : null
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
export function journalsCsv(rows, saved = {}) {
 const lines = [['학생', '작성 수', '대상 수', '작성률', '총 글자 수', '참고 점수', '교사 확인', '교사 점수', '미작성 소단원'].map(csvCell).join(',')];
 for (const r of rows) {
  const t = saved[r.key] || {};
  lines.push([
   r.label, r.counted ? r.written : '', r.total, r.counted ? `${r.ratePct}%` : '조회 오류', r.counted ? r.chars : '',
   r.score == null ? '' : r.score, t.checked ? 'O' : '', t.score || '', r.counted ? r.missing.join('; ') : ''
  ].map(csvCell).join(','));
 }
 return lines.join('\r\n');
}
