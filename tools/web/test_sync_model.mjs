/* 학습 기록 병합·요약 검사. node tools/web/test_sync_model.mjs */
import {
 LEARNING_KEY, CODE_IDLE_MS, shouldFlushNow, stampChanged, mergeStates, mapsChanged, mergeBucket,
 summarizeProgress, progressFields, statePayload, cloudToState, projectNeedsChoice,
 projectPreview, emptyState, normalizeState, projectCodeEqual, keepProjectRecord,
 projectConflictSignature, CHOICE_KEY, TOMBSTONE_TTL_MS, freshTombstone, pickTiedValue,
 CLOCK_SKEW_THRESHOLD_MS, CLOCK_CHECK_INTERVAL_MS, estimateClockOffset, shouldApplyClockOffset,
 shouldRefreshClockOffset, resolveClockOffset, correctedNow, SYNC_PENDING_KEY
} from '../../web/assets/sync-model.js';

function code(text, extra = {}) {
 return {files: {'main.py': text}, entry: 'main.py', stdin: '', args: '[]', ...extra};
}

function eq(actual, expected, label) {
 const left = JSON.stringify(actual), right = JSON.stringify(expected);
 if (left !== right) throw new Error(`${label}: ${left} !== ${right}`);
}

eq(LEARNING_KEY, 'aipy-lab-v1', 'storage key');
// #125-1 유휴 타이머를 25초에서 크게 줄였다(탭 강제 종료로 최근 편집이 유실되는 문제).
// complete/answer는 이미 즉시 플러시라 영향이 없다.
eq(CODE_IDLE_MS >= 5000 && CODE_IDLE_MS <= 15000, true, 'idle window shortened');
eq(shouldFlushNow('complete'), true, 'complete immediate');
eq(shouldFlushNow('answer'), true, 'answer immediate');
eq(shouldFlushNow('code'), false, 'code idle');
eq(shouldFlushNow('journal'), false, 'journal idle');
eq(SYNC_PENDING_KEY, 'aipy-sync-pending-v1', 'pending flag key');

const now = 1_700_000_100_000;
const local = normalizeState({
 complete: {'u1-overview': true, 'u2-hello': true},
 answers: {'q1-1': {value: 'A', status: 'done', attempts: 2}},
 journals: {'u1-learn': '로컬 저널'},
 projects: {
  reuse: {files: {'main.py': 'print(1)'}, entry: 'main.py', stdin: '', args: '[]'},
  math: {files: {'main.py': 'print("local")'}, entry: 'main.py', stdin: '', args: '[]'}
 },
 last: 'units/unit01/index.html#overview',
 times: {
  complete: {'u1-overview': now - 5000, 'u2-hello': now - 1000},
  answers: {'q1-1': now - 2000},
  journals: {'u1-learn': now - 8000},
  projects: {reuse: now - 1000, math: now - 3000},
  last: now - 1000
 }
});
const cloud = normalizeState({
 complete: {'u1-overview': false, 'u1-define': true},
 answers: {'q1-1': {value: 'B', status: 'retry', attempts: 1}, 'q1-2': {value: 'C', status: 'done', attempts: 1}},
 journals: {'u1-learn': '클라우드 저널', 'u1-error': '클라우드 오류'},
 projects: {
  reuse: {files: {'main.py': 'print(1)'}, entry: 'main.py', stdin: '', args: '[]'},
  math: {files: {'main.py': 'print("cloud")'}, entry: 'main.py', stdin: '', args: '[]'},
  extra: {files: {'main.py': 'print(9)'}, entry: 'main.py', stdin: '', args: '[]'}
 },
 last: 'units/unit02/index.html#hello',
 times: {
  complete: {'u1-overview': now - 1000, 'u1-define': now - 2000},
  answers: {'q1-1': now - 9000, 'q1-2': now - 1000},
  journals: {'u1-learn': now - 1000, 'u1-error': now - 1000},
  projects: {reuse: now - 4000, math: now - 2000, extra: now - 500},
  last: now - 500
 }
});

const merged = mergeStates(local, cloud, {}, now);
eq(merged.state.complete['u1-overview'], false, 'complete newer cloud uncheck');
eq(merged.state.complete['u2-hello'], true, 'complete local-only kept');
eq(merged.state.complete['u1-define'], true, 'complete cloud-only kept');
eq(merged.state.answers['q1-1'].value, 'A', 'answer newer local');
eq(merged.state.answers['q1-2'].status, 'done', 'answer cloud-only');
eq(merged.state.journals['u1-learn'], '클라우드 저널', 'journal newer cloud');
eq(merged.state.journals['u1-error'], '클라우드 오류', 'journal cloud-only');
eq(merged.state.last, 'units/unit02/index.html#hello', 'last newer cloud');
eq(merged.state.projects.reuse.files['main.py'], 'print(1)', 'same project no conflict');
eq(merged.state.projects.extra.files['main.py'], 'print(9)', 'project cloud-only');
eq(merged.unresolved, [], 'newer cloud project auto-picked');
eq(merged.state.projects.math.files['main.py'], 'print("cloud")', 'newer cloud project wins');

const sameTimeLocal = normalizeState({
 projects: {math: code('print("local")')},
 times: {projects: {math: now}}
});
const sameTimeCloud = normalizeState({
 projects: {math: code('print("cloud")')},
 times: {projects: {math: now}}
});
const tied = mergeStates(sameTimeLocal, sameTimeCloud, {}, now);
eq(tied.unresolved.map((item) => item.id), ['math'], 'same-time project asks once');
eq(tied.state.projects.math.files['main.py'], 'print("local")', 'unresolved keeps local');

const pickedCloud = mergeStates(sameTimeLocal, sameTimeCloud, {math: 'cloud'}, now);
eq(pickedCloud.unresolved, [], 'choice resolves');
eq(pickedCloud.state.projects.math.files['main.py'], 'print("cloud")', 'keep cloud project');
const pickedLocal = mergeStates(sameTimeLocal, sameTimeCloud, {math: 'local'}, now);
eq(pickedLocal.state.projects.math.files['main.py'], 'print("local")', 'keep local project');
eq(pickedLocal.unresolved, [], 'same choice stays resolved');

const untimedLocal = normalizeState({
 projects: {math: {files: {'main.py': 'print("old")'}, entry: 'main.py', stdin: '', args: '[]'}}
});
const timedCloud = normalizeState({
 projects: {math: {files: {'main.py': 'print("new")'}, entry: 'main.py', stdin: '', args: '[]'}},
 times: {projects: {math: now}}
});
const auto = mergeStates(untimedLocal, timedCloud, {}, now);
eq(auto.unresolved, [], 'untimed local loses to timed cloud without prompt');
eq(auto.state.projects.math.files['main.py'], 'print("new")', 'timed cloud project wins');

eq(projectNeedsChoice(code('a'), code('a'), 1, 2), false, 'equal values no choice');
eq(projectNeedsChoice(code('a'), code('b'), 0, 5), false, 'one-sided time no choice');
eq(projectNeedsChoice(code('a'), code('b'), 5, 6), false, 'newer cloud no prompt');
eq(projectNeedsChoice(code('a'), code('b'), 6, 5), false, 'newer local no prompt');
eq(projectNeedsChoice(code('a'), code('b'), 0, 0), true, 'both untimed differ');
eq(projectNeedsChoice(code('a'), code('b'), 5, 5), true, 'same time differ asks');
eq(projectNeedsChoice(code('print(1)'), code('print(1)', {lastOk: true, attempts: 2}), 5, 6), false, 'check metadata is not a source conflict');
eq(projectCodeEqual(code('print(1)'), {files: {'main.py': 'print(1)'}, entry: 'main.py', stdin: '', args: '[]', lastOutput: 'ok'}), true, 'code equal ignores extra fields');
eq(keepProjectRecord(code('print(1)'), code('print(1)', {attempts: 3, lastOk: true})).attempts, 3, 'keep richer project record');
eq(projectConflictSignature('math', code('a'), code('b')), projectConflictSignature('math', code('a'), code('b')), 'conflict signature stable');
eq(CHOICE_KEY, 'aipy-sync-choices-v1', 'choice store key');

const stamped = stampChanged(
 {complete: {'u1-overview': true}, times: {complete: {'u1-overview': 10}}},
 {complete: {'u1-overview': true, 'u1-define': true}},
 now
);
eq(stamped.times.complete['u1-overview'], 10, 'unchanged keeps time');
eq(stamped.times.complete['u1-define'], now, 'new item stamped');

const stampedProject = stampChanged(
 {projects: {math: code('print(1)', {attempts: 2, lastOk: true})}, times: {projects: {math: 10}}},
 {projects: {math: code('print(1)')}},
 now
);
eq(stampedProject.times.projects.math, 10, 'same source does not restamp');
eq(stampedProject.projects.math.attempts, 2, 'stash without check fields keeps richer record');

// #119 원본으로 되돌리기(프로젝트 삭제) 후 stampChanged가 툼스톤을 남기는지.
const deletedStamp = stampChanged(
 {projects: {math: code('print(1)')}, times: {projects: {math: 10}}},
 {projects: {}},
 now
);
eq(deletedStamp.projects.math, undefined, 'deleted project removed from map');
eq(deletedStamp.times.projects.math, undefined, 'deleted project has no time entry');
eq(deletedStamp.times.tombstones.projects.math, now, 'deleted project stamped as tombstone');

// 다시 만들면(되돌리기 취소 등) 낡은 툼스톤을 지운다.
const revivedStamp = stampChanged(
 {projects: {}, times: {tombstones: {projects: {math: now - 1000}}}},
 {projects: {math: code('print(2)')}},
 now
);
eq(revivedStamp.times.tombstones.projects.math, undefined, 'recreated project clears its tombstone');

// 되돌리기 후 병합해도 클라우드 값이 부활하지 않는다: 로컬이 방금 지웠고(툼스톤 now),
// 클라우드는 그보다 오래된 버전을 그대로 들고 있다.
const resetLocal = normalizeState({
 projects: {},
 times: {tombstones: {projects: {math: now}}}
});
const staleCloud = normalizeState({
 projects: {math: code('print("old")')},
 times: {projects: {math: now - 5000}}
});
const afterReset = mergeStates(resetLocal, staleCloud, {}, now);
eq(afterReset.state.projects.math, undefined, 'reset keeps project deleted after merge');
eq(afterReset.state.times.tombstones.projects.math, now, 'merge keeps tombstone to resist stale cloud');

// 다른 기기가 삭제 이후에 더 늦게 다시 만들었다면 그 수정은 유지된다.
const newerCloud = normalizeState({
 projects: {math: code('print("new device")')},
 times: {projects: {math: now + 5000}}
});
const afterLaterEdit = mergeStates(resetLocal, newerCloud, {}, now + 5000);
eq(afterLaterEdit.state.projects.math.files['main.py'], 'print("new device")', 'later edit on another device survives a stale local tombstone');
eq(afterLaterEdit.state.times.tombstones.projects.math, undefined, 'tombstone drops once a later edit wins');

// 툼스톤은 TTL이 지나면 무시된다(무한 누적 방지).
eq(freshTombstone({math: now}, 'math', now + TOMBSTONE_TTL_MS - 1), now, 'tombstone fresh just inside ttl');
eq(freshTombstone({math: now}, 'math', now + TOMBSTONE_TTL_MS + 1), 0, 'tombstone expires past ttl');
const expiredResetLocal = normalizeState({
 projects: {},
 times: {tombstones: {projects: {math: now}}}
});
const expiredMerge = mergeStates(expiredResetLocal, staleCloud, {}, now + TOMBSTONE_TTL_MS + 1);
eq(expiredMerge.state.projects.math.files['main.py'], 'print("old")', 'expired tombstone no longer blocks revival');
eq(expiredMerge.state.times.tombstones.projects.math, undefined, 'expired tombstone is dropped from merged state');

const counts = summarizeProgress({
 complete: {'u1-overview': true, 'u1-define': false, 'u3-ml': true, 'skip': true},
 answers: {
  a: {status: 'done', attempts: 3, value: '모듈은 파일입니다.'},
  b: {status: 'retry', attempts: 2},
  c: {status: 'done'}
 }
}, now);
eq(counts.complete, {1: 1, 2: 0, 3: 1, 4: 0}, 'unit complete counts');
eq(counts.questions, {attempts: 5, correct: 2}, 'question attempts and correct');
eq(counts.done, ['u1-overview', 'u3-ml'], 'done topic ids');
eq(counts.answers.a, {attempts: 3, correct: 1, choice: '모듈은 파일입니다.'}, 'answer summary done');
eq(counts.answers.b, {attempts: 2, correct: 0}, 'answer summary retry');
eq(counts.lastActivity, now, 'last activity');

const profile = {
 uid: 'u1', email: '20314@e-mirim.hs.kr', studentId: '20314', admissionYear: 2025,
 name: '홍길동', grade: 2, classroom: 3, number: 14
};
const progress = progressFields(profile, {complete: {'u1-overview': true}, answers: {}}, now, {'u1-overview': 'hard', skip: 'nope'});
eq(Object.keys(progress).sort(), ['admissionYear', 'classroom', 'counts', 'email', 'grade', 'name', 'number', 'studentId', 'uid', 'understanding'], 'progress keys');
eq(progress.understanding, {'u1-overview': 'hard'}, 'normalize understanding');
eq(progress.counts.complete[1], 1, 'progress unit count');

const payload = statePayload(local);
eq(payload.version, 1, 'payload version');
eq('updatedAt' in payload, false, 'payload leaves updatedAt to caller');
eq(cloudToState({...payload, updatedAt: {seconds: 1}}).projects.reuse.files['main.py'], 'print(1)', 'strip extra cloud fields');
eq(mapsChanged(local, merged.state), true, 'maps changed after merge');
eq(mapsChanged(local, local), false, 'same maps');
eq(projectPreview(local.projects.reuse).entry, 'main.py', 'preview entry');
eq(emptyState().version, 1, 'empty version');

// #125-2 시각이 같거나(또는 둘 다 0) 값이 다를 때 결정론 규칙 — 사용자에게 묻지 않는다.
eq(pickTiedValue('complete', true, false), true, 'complete: true wins over false');
eq(pickTiedValue('complete', false, true), true, 'complete: cloud true wins when local false');
eq(
 pickTiedValue('answers', {status: 'done', attempts: 1}, {status: 'retry', attempts: 5}),
 {status: 'done', attempts: 1},
 'answers: done status wins over more attempts'
);
eq(
 pickTiedValue('answers', {status: 'retry', attempts: 3, value: 'a'}, {status: 'retry', attempts: 5, value: 'b'}),
 {status: 'retry', attempts: 5, value: 'b'},
 'answers: more attempts wins when neither done'
);
eq(
 pickTiedValue('answers', {status: 'retry', attempts: 2, value: '짧음'}, {status: 'retry', attempts: 2, value: '더 긴 답안입니다'}),
 {status: 'retry', attempts: 2, value: '더 긴 답안입니다'},
 'answers: longer value wins when status and attempts tie'
);
eq(pickTiedValue('journals', '짧은 글', '이건 훨씬 더 긴 저널 글입니다'), '이건 훨씬 더 긴 저널 글입니다', 'journals: longer text wins');
eq(pickTiedValue('journals', '똑같이 짧음12', '똑같이 짧음12'), '똑같이 짧음12', 'journals: equal length keeps either (local returned)');

// mergeBucket이 실제로 같은 시각(또는 0/0) 충돌에 위 규칙을 적용하는지.
const tieNow = 1_700_000_500_000;
const tiedComplete = mergeBucket(
 {'u1-overview': true}, {'u1-overview': false},
 {complete: {'u1-overview': tieNow}}, {complete: {'u1-overview': tieNow}},
 'complete', tieNow, {}, {}
);
eq(tiedComplete.map['u1-overview'], true, 'mergeBucket complete tie: true wins');

const tiedAnswers = mergeBucket(
 {q1: {status: 'retry', attempts: 1, value: 'x'}}, {q1: {status: 'done', attempts: 1, value: 'y'}},
 {answers: {q1: tieNow}}, {answers: {q1: tieNow}},
 'answers', tieNow, {}, {}
);
eq(tiedAnswers.map.q1.status, 'done', 'mergeBucket answers tie: done wins');

const untimedJournals = mergeBucket(
 {'u1-learn': '짧게'}, {'u1-learn': '이건 훨씬 더 긴 저널입니다'},
 {journals: {}}, {journals: {}},
 'journals', tieNow, {}, {}
);
eq(untimedJournals.map['u1-learn'], '이건 훨씬 더 긴 저널입니다', 'mergeBucket journals both-untimed: longer wins');

// #125-3 기기 시계 보정 순수 함수.
eq(estimateClockOffset(1000, 1200, 1500), 400, 'clock offset uses request midpoint');
eq(estimateClockOffset(1000, 1000, 1000), 0, 'clock offset zero when server matches local');
eq(estimateClockOffset(NaN, 1000, 1000), 0, 'clock offset ignores invalid input');
eq(shouldApplyClockOffset(CLOCK_SKEW_THRESHOLD_MS + 1), true, 'clock offset applies past threshold');
eq(shouldApplyClockOffset(CLOCK_SKEW_THRESHOLD_MS - 1), false, 'clock offset ignored under threshold');
eq(shouldApplyClockOffset(-(CLOCK_SKEW_THRESHOLD_MS + 1)), true, 'clock offset applies for negative skew too');
eq(shouldRefreshClockOffset(0, tieNow), true, 'clock refresh due when never checked');
eq(shouldRefreshClockOffset(tieNow, tieNow + CLOCK_CHECK_INTERVAL_MS - 1), false, 'clock refresh not due within a day');
eq(shouldRefreshClockOffset(tieNow, tieNow + CLOCK_CHECK_INTERVAL_MS + 1), true, 'clock refresh due after a day');
eq(resolveClockOffset('not a number'), 0, 'clock offset ignores garbage');
eq(resolveClockOffset(5000), 5000, 'clock offset keeps finite number');
eq(correctedNow(tieNow, 5000), tieNow + 5000, 'correctedNow adds stored offset');
eq(correctedNow(tieNow, undefined), tieNow, 'correctedNow no-op without stored offset');

console.log('PASS: sync-model helpers');

// 저널 마감: 병합 결과의 저널 키만 클라우드 값으로 고정
{
 const {freezeJournals, isFrozenJournalKey, JOURNAL_DEADLINE_MS} = await import('../../web/assets/sync-model.js');
 if (JOURNAL_DEADLINE_MS !== Date.UTC(2026, 11, 5, 15, 0, 0)) throw new Error('deadline = 12/6 00:00 KST(12/5 23:59까지)');
 if (!isFrozenJournalKey('j-u3-ml-overview') || !isFrozenJournalKey('u2-learn') || isFrozenJournalKey('d-u1-overview-1') || isFrozenJournalKey('p-ex1')) throw new Error('key rule');
 const st = {journals: {'j-u1-a': '새로 고침', 'j-u1-b': '로컬만', 'd-u1-a-1': '직접', 'u1-learn': 'x'}, times: {journals: {'j-u1-a': 9, 'j-u1-b': 9, 'd-u1-a-1': 9, 'u1-learn': 9}}};
 const cloud = {journals: {'j-u1-a': '원래', 'u1-next': '클라우드'}, times: {journals: {'j-u1-a': 1, 'u1-next': 2}}};
 freezeJournals(st, cloud);
 const want = {'j-u1-a': '원래', 'd-u1-a-1': '직접', 'u1-next': '클라우드'};
 if (JSON.stringify(Object.keys(st.journals).sort()) !== JSON.stringify(Object.keys(want).sort()) || Object.entries(want).some(([k, v]) => st.journals[k] !== v)) throw new Error('freeze ' + JSON.stringify(st.journals));
 if (st.times.journals['j-u1-a'] !== 1 || st.times.journals['d-u1-a-1'] !== 9 || 'j-u1-b' in st.times.journals) throw new Error('freeze times ' + JSON.stringify(st.times.journals));
 console.log('test_sync_model freeze OK');
}
