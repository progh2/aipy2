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
eq(scopeSubunits(model, catalog, 'p1').map((s) => s.key), ['u2-g1', 'u2-g2'], '수행① = 2단원 전체');
eq(scopeSubunits(model, catalog, 'p2').map((s) => s.key), ['u3-m1'], '수행② = 3단원 전체');
eq(scopeSubunits(model, catalog, 'p3').map((s) => s.key), ['u4-cv-overview', 'u4-cv-pixels'], '수행③ = Ⅳ 01(mid 0)만');
eq(scopeSubunits(model, catalog, 'all').length, 8, '전체');
eq(scopeAnchors(catalog, 'p1'), null, '수행① 앵커 제한 없음');

// 점수 경계
eq([100, 80, 79, 50, 49, 1, 0].map(referenceScore), [5, 5, 4, 4, 3, 3, 2], '점수 경계');
eq(referenceScore((4 / 5) * 100), 5, '4/5=80% → 5');
eq(referenceScore((1 / 3) * 100), 3, '1/3 → 3');

// 학생별 행
const p1 = buildJournalRows(model, scopeSubunits(model, catalog, 'p1'));
eq(p1.map((r) => [r.written, r.total, r.ratePct, r.chars, r.score]), [[2, 2, 100, 8, 5], [1, 2, 50, 1, 4], [0, 2, 0, 0, null], [0, 2, 0, 0, 2], [0, 2, 0, 0, 2]], '수행① 행');
eq(p1[1].missing, ['2.2 GUI2'], '미작성 소단원');
eq(p1[2].counted, false, '오류 학생 제외');
const p3 = buildJournalRows(model, scopeSubunits(model, catalog, 'p3'));
eq(p3.map((r) => [r.written, r.score]), [[2, 5], [0, 2], [0, null], [0, 2], [0, 2]], '수행③ 행(b의 02 저널은 범위 밖)');
const all = buildJournalRows(model, scopeSubunits(model, catalog, 'all'));
eq(all[0].written, 5, '전체 작성 수');
eq(all[0].texts.filter((t) => t.text).length, 5, '패널용 본문');

// 요약
eq(summarize(p1), {size: 5, counted: 4, writers: 2, avgRate: 38}, '요약');
eq(summarize([]), {size: 0, counted: 0, writers: 0, avgRate: 0}, '빈 요약');

// CSV
const csv = journalsCsv(p1, {a: {checked: true, score: '5'}, b: {checked: false, score: ''}}).split('\r\n');
eq(csv[0], '학생,작성 수,대상 수,작성률,총 글자 수,참고 점수,교사 확인,교사 점수,미작성 소단원', 'CSV 머리');
eq(csv[1], '20301 가,2,2,100%,8,5,O,5,', 'CSV 행 1');
eq(csv[2], '"20302 ""나"", 다",1,2,50%,1,4,,,2.2 GUI2', 'CSV 이스케이프');
eq(csv[3], '20303 오류,,2,조회 오류,,,,,', 'CSV 오류 행');
eq(csv[4], '20304 미접속,0,2,0%,0,2,,,2.1 GUI1; 2.2 GUI2', 'CSV 미접속');
eq(withBom('x').charCodeAt(0), 0xFEFF, 'BOM');

// 실제 catalog.json 수행③ 규칙
try {
 const real = JSON.parse(readFileSync(new URL('../../web/data/catalog.json', import.meta.url), 'utf8'));
 eq(scopeAnchors(real, 'p3'), ['cv-overview', 'cv-pixels', 'cv-pipeline'], '실제 catalog 수행③');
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
