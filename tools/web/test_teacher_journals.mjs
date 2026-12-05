/* 교사용 저널 점검 모델 검사. node tools/web/test_teacher_journals.mjs */
import {readFileSync} from 'node:fs';
import {buildClassProgress} from '../../web/assets/teacher-progress-model.js';
import {scopeSubunits, scopeAnchors, referenceScore, buildJournalRows, summarize, journalsCsv, withBom} from '../../web/assets/teacher-journals-model.js';

function eq(actual, expected, label) {
 const l = JSON.stringify(actual), r = JSON.stringify(expected);
 if (l !== r) throw new Error(`${label}: ${l} !== ${r}`);
}
const T = (id, title) => ({id, title, href: `x/${id}.html`, practiceHref: `x/q-${id}.html`, tasks: [], examples: []});
const catalog = {
 topics: {
  'units/unit01/index.html': [T('a1', '가')],
  'units/unit02/index.html': [T('g1', 'GUI1'), T('g2', 'GUI2')],
  'units/unit03/index.html': [T('m1', 'ML1')],
  'units/unit04/index.html': [T('cv-overview', '개요'), T('cv-pixels', '픽셀'), T('cv-libraries', '라이브러리'), T('cv-project', '프로젝트')]
 },
 examples: {}, questions: [],
 progress: {'4': {lessons: [{id: 'cv-overview', mid: 0}, {id: 'cv-pixels', mid: 0}, {id: 'cv-libraries', mid: 1}, {id: 'cv-project', mid: 2}]}}
};
const cards = [
 {key: 'a', uid: 'a', label: '20301 가'},
 {key: 'b', uid: 'b', label: '20302 "나", 다'},
 {key: 'c', uid: 'c', label: '20303 오류'},
 {key: 'd', label: '20304 미접속'},
 {key: 'e', uid: 'e', label: '20305 없음'}
];
const entries = new Map([
 ['a', {status: 'ready', data: {journals: {'j-u2-g1': '12345', 'j-u2-g2': '  가나다  ', 'j-u4-cv-overview': 'abc', 'j-u4-cv-pixels': 'x', 'j-u3-m1': 'ml'}}}],
 ['b', {status: 'ready', data: {journals: {'j-u2-g1': '글', 'j-u4-cv-libraries': '라이브러리 저널'}}}],
 ['c', {status: 'error'}],
 ['e', {status: 'empty'}]
]);
const model = buildClassProgress(cards, entries, catalog);

// 범위 필터
eq(scopeSubunits(model, catalog, 'p1').map((s) => s.key), ['u1-a1', 'u2-g1', 'u2-g2'], '수행① = 1·2단원 합산');
eq(scopeSubunits(model, catalog, 'p2').map((s) => s.key), ['u3-m1'], '수행② = 3단원 전체');
eq(scopeSubunits(model, catalog, 'p3').map((s) => s.key), ['u4-cv-overview', 'u4-cv-pixels', 'u4-cv-libraries', 'u4-cv-project'], '수행③ = 4단원 전체');
eq(scopeSubunits(model, catalog, 'all').length, 8, '전체');
eq(scopeAnchors(catalog, 'p1'), null, '수행① 앵커 제한 없음');

// 점수 경계
eq([100, 90, 89.9, 80, 79.9, 70, 69.9, 1, 0].map(referenceScore), [5, 5, 4, 4, 3, 3, 2, 2, 2], '점수 경계(90/80/70)');
eq(referenceScore((9 / 10) * 100), 5, '9/10=90% → 5');
eq(referenceScore((4 / 5) * 100), 4, '4/5=80% → 4');
eq(referenceScore((7 / 10) * 100), 3, '7/10=70% → 3');
eq(referenceScore((2 / 3) * 100), 2, '2/3 → 2');

// 학생별 행
const p1 = buildJournalRows(model, scopeSubunits(model, catalog, 'p1'));
eq(p1.map((r) => [r.written, r.total, r.ratePct, r.chars, r.score]), [[2, 3, 67, 8, 2], [1, 3, 33, 1, 2], [0, 3, 0, 0, null], [0, 3, 0, 0, 2], [0, 3, 0, 0, 2]], '수행① 행');
eq(p1[1].missing, ['1.1 가', '2.2 GUI2'], '미작성 소단원');
eq(p1[2].counted, false, '오류 학생 제외');
const p3 = buildJournalRows(model, scopeSubunits(model, catalog, 'p3'));
eq(p3.map((r) => [r.written, r.total, r.score]), [[2, 4, 2], [1, 4, 2], [0, 4, null], [0, 4, 2], [0, 4, 2]], '수행③ 행(4단원 전체)');
const all = buildJournalRows(model, scopeSubunits(model, catalog, 'all'));
eq(all[0].written, 5, '전체 작성 수');
eq(all[0].texts.filter((t) => t.text).length, 5, '패널용 본문');

// 요약
eq(summarize(p1), {size: 5, counted: 4, writers: 2, avgRate: 25}, '요약');
eq(summarize([]), {size: 0, counted: 0, writers: 0, avgRate: 0}, '빈 요약');

// CSV
const csv = journalsCsv(p1, {a: {checked: true, score: '5'}, b: {checked: false, score: ''}}).split('\r\n');
eq(csv[0], '학생,작성 수,대상 수,작성률,총 글자 수,참고 점수,교사 확인,교사 점수,미작성 소단원', 'CSV 머리');
eq(csv[1], '20301 가,2,3,67%,8,2,O,5,1.1 가', 'CSV 행 1');
eq(csv[2], '"20302 ""나"", 다",1,3,33%,1,2,,,1.1 가; 2.2 GUI2', 'CSV 이스케이프');
eq(csv[3], '20303 오류,,3,조회 오류,,,,,', 'CSV 오류 행');
eq(csv[4], '20304 미접속,0,3,0%,0,2,,,1.1 가; 2.1 GUI1; 2.2 GUI2', 'CSV 미접속');
eq(withBom('x').charCodeAt(0), 0xFEFF, 'BOM');

// 실제 catalog.json 수행③ 규칙
try {
 const real = JSON.parse(readFileSync(new URL('../../web/data/catalog.json', import.meta.url), 'utf8'));
 eq(scopeAnchors(real, 'p3'), null, '소단원 단위 제한 없음');
} catch (e) { if (e.code !== 'ENOENT') throw e; }
console.log('test_teacher_journals OK');

// 수업에서 안 한 소단원(반 전체 아무도 안 씀) 제외
{
 const {activeSubunits, columnCounts} = await import('../../web/assets/teacher-journals-model.js');
 const model = {units: [], students: [
  {key: 'a', label: 'A', status: 'ready', cells: {x: {hasJournal: true}, y: {hasJournal: false}}},
  {key: 'b', label: 'B', status: 'empty', cells: {}},
  {key: 'c', label: 'C', status: 'error', cells: {y: {hasJournal: true}}}
 ]};
 const subs = [{key: 'x', short: '1.1'}, {key: 'y', short: '1.2'}, {key: 'z', short: '1.3'}];
 const r = activeSubunits(model, subs);
 if (r.active.map((s) => s.key).join() !== 'x') throw new Error('active: 조회 오류 학생은 판정에 쓰지 않아야 함 ' + r.active.map((s) => s.key));
 if (r.skipped.map((s) => s.key).join() !== 'y,z') throw new Error('skipped');
 const c = columnCounts(model, subs);
 if (c[0].written !== 1 || c[0].n !== 2 || c[1].written !== 0) throw new Error('columnCounts ' + JSON.stringify(c));
 console.log('test_teacher_journals active OK');
}

// 교사 반영 선택: 저장값 우선, 없으면 반에서 쓴 것만
{
 const {isIncluded, includedSubunits} = await import('../../web/assets/teacher-journals-model.js');
 const subs = [{key: 'x'}, {key: 'y'}, {key: 'z'}];
 const act = new Set(['x', 'y']);
 if (includedSubunits(subs, {}, act).map((s) => s.key).join() !== 'x,y') throw new Error('기본값은 쓴 것만');
 if (includedSubunits(subs, {y: false, z: true}, act).map((s) => s.key).join() !== 'x,z') throw new Error('교사 선택 우선');
 if (isIncluded('q', undefined, null) !== false) throw new Error('빈 입력');
 // 제외한 소단원은 학생이 썼어도 무시: buildJournalRows는 넘긴 소단원만 센다
 const {buildJournalRows} = await import('../../web/assets/teacher-journals-model.js');
 const model = {units: [], students: [{key: 'a', label: 'A', status: 'ready', cells: {x: {hasJournal: true, journal: 'aa'}, y: {hasJournal: true, journal: 'b'}}}]};
 const rows = buildJournalRows(model, includedSubunits(subs, {y: false}, act));
 if (rows[0].written !== 1 || rows[0].total !== 1 || rows[0].ratePct !== 100 || rows[0].chars !== 2) throw new Error('제외 무시 ' + JSON.stringify(rows[0]));
 console.log('test_teacher_journals include OK');
}

// 저널 점수 3개 + 합계
{
 const {scoreSummary, scoreSummaryCsv} = await import('../../web/assets/teacher-journals-model.js');
 const mk = (score, written, total, counted = true) => ({key: 'a', label: 'A', status: counted ? 'ready' : 'error', counted, written, total, ratePct: total ? Math.round(written / total * 100) : 0, score});
 const g = {p1: [mk(5, 9, 10)], p2: [mk(3, 7, 10)], p3: [mk(2, 1, 10)]};
 let r = scoreSummary(g, {});
 if (r[0].total !== 10 || r[0].groups.p2.final !== 3) throw new Error('합계 ' + JSON.stringify(r[0]));
 r = scoreSummary(g, {p3: {a: {score: '4'}}});
 if (r[0].groups.p3.final !== 4 || r[0].groups.p3.ref !== 2 || r[0].total !== 12) throw new Error('교사 점수 우선');
 r = scoreSummary({p1: [mk(5, 9, 10)], p2: [mk(null, 0, 0)], p3: [mk(2, 1, 10)]}, {});
 if (r[0].total !== null) throw new Error('하나라도 없으면 합계 없음');
 const csv = scoreSummaryCsv(scoreSummary(g, {})).split('\r\n');
 if (!csv[0].startsWith('학생,Ⅰ·Ⅱ단원 제출') || !csv[0].endsWith('저널 합계') || csv[1] !== 'A,9/10,90%,5,,5,7/10,70%,3,,3,1/10,10%,2,,2,10') throw new Error('CSV ' + csv.join(' / '));
 console.log('test_teacher_journals summary OK');
}

// 학생 화면 반영(journalScopes)
{
 const {effectiveIncludedKeys, publishDiff, includeFromPublished} = await import('../../web/assets/teacher-journals-model.js');
 const subs = [{key: 'u1-a'}, {key: 'u1-b'}, {key: 'u3-c'}];
 const act = new Set(['u1-a']);
 const eff = effectiveIncludedKeys(subs, {'u3-c': true}, act);
 if (eff.join() !== 'u1-a,u3-c') throw new Error('유효 목록 ' + eff);
 if (!publishDiff(eff, ['u3-c', 'u1-a']).same) throw new Error('순서 무관 동일');
 const d = publishDiff(['u1-a', 'u1-b'], ['u1-a', 'u3-c']);
 if (d.same || d.added.join() !== 'u1-b' || d.removed.join() !== 'u3-c') throw new Error('diff ' + JSON.stringify(d));
 if (!publishDiff([], null).same) throw new Error('빈 값');
 const inc = includeFromPublished(subs, ['u1-b']);
 if (JSON.stringify(inc) !== JSON.stringify({'u1-a': false, 'u1-b': true, 'u3-c': false})) throw new Error('include 복원');
 console.log('test_teacher_journals publish OK');
}

// 학생 화면 링크용 uid 전달
{
 const {buildJournalRows, scoreSummary} = await import('../../web/assets/teacher-journals-model.js');
 const m = {units: [], students: [{key: 'k1', uid: 'U1', label: 'A', status: 'ready', cells: {}}, {key: 'k2', label: 'B', status: 'nouid', cells: {}}]};
 const r = buildJournalRows(m, []);
 if (r[0].uid !== 'U1' || r[1].uid !== '') throw new Error('rows uid');
 const s = scoreSummary({p1: r, p2: r, p3: r}, {});
 if (s[0].uid !== 'U1') throw new Error('summary uid');
 console.log('test_teacher_journals uid OK');
}

// 마감 뒤 시각 표시
{
 const {lateJournalKeys, JOURNAL_DEADLINE_MS} = await import('../../web/assets/teacher-journals-model.js');
 const d = {times: {journals: {'j-u1-a': JOURNAL_DEADLINE_MS + 1, 'j-u1-b': JOURNAL_DEADLINE_MS - 1, 'd-u1-a-1': JOURNAL_DEADLINE_MS + 9}}};
 const s = lateJournalKeys(d);
 if (s.size !== 1 || !s.has('u1-a')) throw new Error('late ' + [...s]);
 if (lateJournalKeys(null).size !== 0) throw new Error('late null');
 console.log('test_teacher_journals late OK');
}

// 마지막 수정 시각·12/5 13:00 이후 수정
{
 const {journalEditTimes, lateEdits, fmtKst, LATE_EDIT_CUTOFF_MS, journalsCsv, scoreSummaryCsv} = await import('../../web/assets/teacher-journals-model.js');
 if (LATE_EDIT_CUTOFF_MS !== Date.UTC(2026, 11, 5, 4, 0, 0)) throw new Error('cutoff 12/5 13:00 KST');
 const C = LATE_EDIT_CUTOFF_MS;
 const data = {times: {journals: {'j-u1-a': C - 60000, 'j-u1-b': C + 95 * 60000, 'd-u1-a-1': C + 1, 'j-u2-c': C, 'j-u3-x': 'bad'}}};
 const t = journalEditTimes(data);
 if (t.size !== 3 || t.get('u1-b') !== C + 95 * 60000 || t.has('u3-x')) throw new Error('times ' + [...t]);
 const subs = [{key: 'u1-a', short: '1.1', title: 'A'}, {key: 'u1-b', short: '1.2', title: 'B'}, {key: 'u2-c', short: '2.1', title: 'C'}];
 const late = lateEdits(data, subs);
 if (late.length !== 1 || late[0].short !== '1.2') throw new Error('late ' + JSON.stringify(late));
 if (fmtKst(C + 95 * 60000) !== '12/5 14:35' || fmtKst(C - 60000) !== '12/5 12:59') throw new Error('fmt ' + fmtKst(C + 95 * 60000));
 const rows = [{key: 'k', label: 'A', counted: true, written: 2, total: 3, ratePct: 67, chars: 5, score: 2, missing: []}];
 const csv = journalsCsv(rows, {}, new Map([['k', late]])).split('\r\n');
 if (!csv[0].endsWith('12/5 13:00 이후 수정 수,12/5 13:00 이후 수정(마지막 수정 시각)') || !csv[1].endsWith(',1,1.2 12/5 14:35')) throw new Error('csv ' + csv.join(' / '));
 if (journalsCsv(rows, {}).split('\r\n')[0].includes('이후 수정')) throw new Error('lateMap 없으면 열 없음');
 const sum = [{key: 'k', label: 'A', counted: true, groups: {p1: {written: 1, total: 1, ratePct: 100, ref: 5, teacher: null, final: 5}, p2: {written: 0, total: 0, ratePct: 0, ref: null, teacher: null, final: null}, p3: {written: 0, total: 0, ratePct: 0, ref: null, teacher: null, final: null}}, total: null}];
 const s2 = scoreSummaryCsv(sum, new Map([['k', late]])).split('\r\n');
 if (!s2[1].endsWith(',,1,1.2 12/5 14:35')) throw new Error('sum csv ' + s2[1]);
 console.log('test_teacher_journals edit-times OK');
}
