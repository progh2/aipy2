/* 학습 기록 클라우드 미러. 화면은 app.js의 localStorage를 즉시 읽고 쓰며,
   이 모듈은 로그인된 뒤에만 백그라운드로 students/{uid}/state/current 와 progress/{uid} 를 맞춥니다.
   실패·미로그인·권한 거부는 학습을 막지 않고 로컬만 사용합니다. */
import {ready} from './firebase-config.js?v=a144';
import {load} from './auth.js?v=a144';
import {
 LEARNING_KEY, CODE_IDLE_MS, CHOICE_KEY, shouldFlushNow, stampChanged, mergeStates, mapsChanged,
 progressFields, statePayload, cloudToState, cloneState, projectPreview, emptyState,
 projectConflictSignature, CLOCK_OFFSET_KEY, SYNC_PENDING_KEY,
 estimateClockOffset, shouldRefreshClockOffset, shouldApplyClockOffset, resolveClockOffset,
 correctedNow as correctedNowPure,
 JOURNAL_DEADLINE_MS, freezeJournals
} from './sync-model.js?v=q165';

const node = (tag, cls, text) => {
 const el = document.createElement(tag);
 if (cls) el.className = cls;
 if (text !== undefined) el.textContent = text;
 return el;
};

const STATUS = {
 local: '로컬만',
 pending: '동기화 대기',
 syncing: '동기화 중',
 synced: '다른 기기와 맞춤',
 error: '로컬만 · 동기화 실패',
 conflict: '코드 버전 선택'
};

let user = null;
let profile = null;
let lastLocal = emptyState();
let choices = {};
let statusMode = 'local';
let idleTimer = 0;
let writing = false;
let pendingKind = '';
let started = false;
let clockOffset = 0;

// #125-1 미전송 변경 플래그. 탭을 닫아 flush가 끝까지 못 갈 수 있으니, 다음에 열었을 때(또는
// 다음 로그인 때) 가장 먼저 다시 올리도록 로컬에 남겨 둔다.
function markPending() {
 try { localStorage.setItem(SYNC_PENDING_KEY, '1'); } catch {}
}
function clearPending() {
 try { localStorage.removeItem(SYNC_PENDING_KEY); } catch {}
}
function hasPending() {
 try { return localStorage.getItem(SYNC_PENDING_KEY) === '1'; } catch { return false; }
}

// #125-3 기기 시계 보정. 저장된 오차를 읽고, 하루에 한 번만 HEAD 요청으로 다시 확인한다.
function readClockOffsetStore() {
 try {
  const raw = JSON.parse(localStorage.getItem(CLOCK_OFFSET_KEY) || 'null');
  return raw && typeof raw === 'object' ? raw : null;
 } catch { return null; }
}
function writeClockOffsetStore(offset, checkedAt) {
 try { localStorage.setItem(CLOCK_OFFSET_KEY, JSON.stringify({offset, checkedAt})); } catch {}
}
function correctedNow() {
 return correctedNowPure(Date.now(), clockOffset);
}
async function refreshClockOffset() {
 const stored = readClockOffsetStore();
 clockOffset = resolveClockOffset(stored && stored.offset);
 if (!shouldRefreshClockOffset(stored && stored.checkedAt, Date.now())) return;
 try {
  const start = Date.now();
  const res = await fetch(location.href, {method: 'HEAD', cache: 'no-store'});
  const end = Date.now();
  const headerDate = Date.parse(res.headers.get('date') || '');
  if (!Number.isFinite(headerDate)) return;
  const offset = estimateClockOffset(start, end, headerDate);
  clockOffset = shouldApplyClockOffset(offset) ? offset : 0;
  writeClockOffsetStore(clockOffset, Date.now());
 } catch (error) {
  console.warn('[sync] clock check', error);
 }
}

function toast(text) {
 const box = document.getElementById('toast');
 if (!box) return;
 box.textContent = text;
}

function liveState() {
 if (window.aipyLearning && typeof window.aipyLearning.getState === 'function') {
  return window.aipyLearning.getState();
 }
 try {
  return JSON.parse(localStorage.getItem(LEARNING_KEY) || 'null') || emptyState();
 } catch {
  return emptyState();
 }
}

function choiceStoreKey() {
 return user ? `${CHOICE_KEY}:${user.uid}` : CHOICE_KEY;
}

function readChoiceStore() {
 try { return JSON.parse(localStorage.getItem(choiceStoreKey()) || '{}') || {}; } catch { return {}; }
}

function rememberedChoice(id, localProject, cloudProject) {
 const value = readChoiceStore()[projectConflictSignature(id, localProject, cloudProject)];
 return value === 'local' || value === 'cloud' ? value : '';
}

function rememberChoice(id, localProject, cloudProject, choice) {
 if (choice !== 'local' && choice !== 'cloud') return;
 try {
  const store = readChoiceStore();
  store[projectConflictSignature(id, localProject, cloudProject)] = choice;
  localStorage.setItem(choiceStoreKey(), JSON.stringify(store));
 } catch {}
}

function clearChoiceStore() {
 try { if (user) localStorage.removeItem(choiceStoreKey()); } catch {}
}

function applyRememberedChoices(local, cloud) {
 const ids = new Set([...Object.keys(local.projects || {}), ...Object.keys(cloud.projects || {})]);
 for (const id of ids) {
  if (choices[id]) continue;
  const remembered = rememberedChoice(id, local.projects?.[id], cloud.projects?.[id]);
  if (remembered) choices[id] = remembered;
 }
}

function persist(state) {
 try { localStorage.setItem(LEARNING_KEY, JSON.stringify(state)); } catch {}
 if (window.aipyLearning && window.aipyLearning.getState) {
  const live = window.aipyLearning.getState();
  if (live && live.times) {
   live.times = state.times;
   if (state.last !== undefined) live.last = state.last;
  }
 }
}

function applyToUi(state) {
 if (window.aipyLearning && typeof window.aipyLearning.applyRemote === 'function') {
  window.aipyLearning.applyRemote(state);
 } else persist(state);
}

function ensureStatus() {
 const slot = document.getElementById('account');
 if (!slot) return null;
 let el = document.getElementById('sync-status');
 if (!el) {
  el = node('span', 'account-sync', STATUS[statusMode]);
  el.id = 'sync-status';
 }
 if (el.parentNode !== slot) slot.append(el);
 return el;
}

function setStatus(mode, detail) {
 statusMode = mode;
 const el = ensureStatus();
 if (!el) return;
 el.dataset.sync = mode;
 el.textContent = STATUS[mode] || STATUS.local;
 el.title = detail || STATUS[mode] || '';
 // 정상(맞춤)·로컬 상태는 굳이 헤더에 띄우지 않는다(#95). 대기·동기화 중·실패·충돌만 보인다.
 el.hidden = mode === 'synced' || mode === 'local';
}

function stampNow(kind) {
 if (kind === 'remote') return liveState();
 const current = liveState();
 const stamped = stampChanged(lastLocal, current, correctedNow());
 persist(stamped);
 lastLocal = cloneState(stamped);
 return stamped;
}

function schedule(kind) {
 if (!user || !profile) return;
 if (kind === 'remote') return;
 // #125-1 편집한 순간 바로 세운다 — 유휴 타이머가 끝나기 전에 탭이 닫혀도 "보낼 것이 있었다"가 남는다.
 markPending();
 pendingKind = kind;
 if (shouldFlushNow(kind)) {
  clearTimeout(idleTimer);
  flush();
  return;
 }
 clearTimeout(idleTimer);
 idleTimer = setTimeout(() => { flush(); }, CODE_IDLE_MS);
 setStatus(statusMode === 'synced' ? 'pending' : statusMode, '코드·저널은 잠시 후 또는 페이지를 나갈 때 동기화합니다.');
}

// #122 로그아웃이 flush()를 await할 때 실제 쓰기가 끝날 때까지 기다리게 한다.
// 이미 진행 중이면(writing) 그 완료를 기다렸다가, 그 사이 또 변경이 쌓였으면(pendingKind)
// 한 번 더 플러시한다. writingDone은 충돌 대화상자가 뜨는 동안은 이미 resolve되어 있어
// (아래 conflict 분기) 다른 저장이 그 모달까지 기다리지는 않는다.
let writingDone = null;

function flush() {
 if (!user || !profile) return Promise.resolve();
 if (writing) return writingDone.then(() => (pendingKind ? flush() : undefined));
 return runFlush();
}

let forceFreeze = false; // 마감 직후 기기 시계가 조금 늦어 거부되면 저널을 고정해 한 번 더 저장한다

async function runFlush() {
 clearTimeout(idleTimer);
 const local = stampNow(pendingKind || 'save');
 pendingKind = '';
 writing = true;
 let resolveWriting;
 writingDone = new Promise((resolve) => { resolveWriting = resolve; });
 const finishWriting = () => { if (writing) { writing = false; resolveWriting(); } };
 setStatus('syncing');
 try {
  const {db, store} = await load();
  const stateRef = store.doc(db, 'students', user.uid, 'state', 'current');
  const progressRef = store.doc(db, 'progress', user.uid);
  const result = await store.runTransaction(db, async (tx) => {
   const snap = await tx.get(stateRef);
   const prev = await tx.get(progressRef);
   const cloud = snap.exists() ? cloudToState(snap.data()) : emptyState();
   applyRememberedChoices(local, cloud);
   const merged = mergeStates(local, cloud, choices, correctedNow());
   if (merged.unresolved.length) return {merged, wrote: false};
   if (forceFreeze || correctedNow() >= JOURNAL_DEADLINE_MS) freezeJournals(merged.state, cloud);
   const payload = statePayload(merged.state);
   payload.updatedAt = store.serverTimestamp();
   tx.set(stateRef, payload);
   const liveUnderstanding = (window.aipyUnderstanding && typeof window.aipyUnderstanding.snapshot === 'function')
    ? window.aipyUnderstanding.snapshot()
    : (prev.exists() ? prev.data().understanding : {});
   const progress = progressFields(profile, merged.state, correctedNow(), liveUnderstanding);
   progress.updatedAt = store.serverTimestamp();
   tx.set(progressRef, progress);
   return {merged, wrote: true};
  });
  if (mapsChanged(local, result.merged.state)) applyToUi(result.merged.state);
  lastLocal = cloneState(result.merged.state);
  if (!result.wrote) {
   finishWriting();
   setStatus('conflict', '같은 예제 코드가 기기마다 다릅니다. 남길 버전을 고르세요.');
   await resolveConflicts(result.merged.unresolved, local);
   return;
  }
  clearPending();
  setStatus('synced');
 } catch (error) {
  console.warn('[sync]', error);
  const denied = error && (error.code === 'permission-denied' || /permission/i.test(String(error.message || '')));
  if (denied && !forceFreeze && correctedNow() >= JOURNAL_DEADLINE_MS - 15 * 60 * 1000) {
   forceFreeze = true;
   finishWriting();
   return runFlush();
  }
  setStatus('error', denied ? '로그인은 유지됩니다. 저장 권한이 없어 이 브라우저에만 기록합니다.' : '네트워크를 확인하세요. 학습은 이 브라우저에서 이어집니다.');
 } finally {
  finishWriting();
 }
}

async function pullAndMerge() {
 if (!user || !profile) return;
 setStatus('syncing');
 try {
  const {db, store} = await load();
  const snap = await store.getDoc(store.doc(db, 'students', user.uid, 'state', 'current'));
  const cloud = snap.exists() ? cloudToState(snap.data()) : emptyState();
  const local = stampNow('save');
  applyRememberedChoices(local, cloud);
  const merged = mergeStates(local, cloud, choices, correctedNow());
  if (mapsChanged(local, merged.state)) applyToUi(merged.state);
  lastLocal = cloneState(merged.state);
  if (merged.unresolved.length) {
   setStatus('conflict');
   await resolveConflicts(merged.unresolved, local);
   return;
  }
  await flush();
 } catch (error) {
  console.warn('[sync]', error);
  setStatus('error', '계정에 저장한 기록을 읽지 못했습니다. 이 브라우저 기록으로 학습하세요.');
 }
}

function conflictCard(id, side, project, time) {
 const preview = projectPreview(project);
 const card = node('article', 'sync-choice');
 const when = time ? new Date(time).toLocaleString('ko-KR') : '시각 없음';
 card.append(
  node('h3', '', side === 'local' ? '이 브라우저' : '다른 기기'),
  node('p', 'small', `${preview.entry || '파일 없음'} · 파일 ${preview.files}개 · ${when}`),
  node('pre', '', preview.snippet || '(비어 있음)')
 );
 return card;
}

function askConflict(id, localProject, cloudProject, localTime, cloudTime) {
 return new Promise((resolve) => {
  const overlay = node('div', 'sync-overlay');
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-labelledby', 'sync-conflict-title');
  const box = node('div', 'sync-dialog');
  box.append(node('h2', '', '어느 코드를 남길까요?'));
  const title = node('p', '', `예제 “${id}” 코드가 이 브라우저와 다른 기기에서 같은 시각에 서로 다릅니다. 고르지 않은 쪽은 이 기록에서 사라집니다.`);
  title.id = 'sync-conflict-title';
  box.append(title);
  const grid = node('div', 'sync-choices');
  grid.append(conflictCard(id, 'local', localProject, localTime), conflictCard(id, 'cloud', cloudProject, cloudTime));
  box.append(grid);
  const actions = node('div', 'actions');
  const keepLocal = node('button', 'primary', '이 브라우저 코드');
  const keepCloud = node('button', '', '다른 기기 코드');
  keepLocal.type = 'button';
  keepCloud.type = 'button';
  keepLocal.onclick = () => { overlay.remove(); resolve('local'); };
  keepCloud.onclick = () => { overlay.remove(); resolve('cloud'); };
  actions.append(keepLocal, keepCloud);
  box.append(actions);
  overlay.append(box);
  document.body.append(overlay);
  keepLocal.focus();
 });
}

async function resolveConflicts(conflicts, local) {
 for (const item of conflicts) {
  if (choices[item.id]) continue;
  const remembered = rememberedChoice(item.id, item.local, item.cloud);
  if (remembered) {
   choices[item.id] = remembered;
   continue;
  }
  choices[item.id] = await askConflict(item.id, item.local, item.cloud, item.localTime, item.cloudTime);
  rememberChoice(item.id, item.local, item.cloud, choices[item.id]);
 }
 // 고른 뒤 클라우드 원본을 다시 읽어 같은 선택으로 병합합니다.
 try {
  const {db, store} = await load();
  const snap = await store.getDoc(store.doc(db, 'students', user.uid, 'state', 'current'));
  const cloud = snap.exists() ? cloudToState(snap.data()) : emptyState();
  const again = mergeStates(local, cloud, choices, correctedNow());
  applyToUi(again.state);
  lastLocal = cloneState(again.state);
 } catch {
  const again = mergeStates(local, emptyState(), choices, correctedNow());
  applyToUi(again.state);
  lastLocal = cloneState(again.state);
 }
 await flush();
}

async function onAccount(detail) {
 const nextUser = detail && detail.user;
 const nextProfile = detail && detail.profile;
 if (!nextUser || !nextProfile) {
  clearChoiceStore();
  user = null;
  profile = null;
  choices = {};
  clearTimeout(idleTimer);
  setStatus('local', '로그인하면 다른 기기와 학습 기록을 맞춥니다.');
  return;
 }
 user = nextUser;
 profile = nextProfile;
 lastLocal = cloneState(liveState());
 await pullAndMerge();
}

function onLocalChange(kind) {
 try { schedule(kind || 'save'); } catch (error) { console.warn('[sync]', error); }
}

function confirmClearLocal() {
 return confirm('이 브라우저의 학습 기록을 지울까요? 계정에 저장한 기록은 그대로 남아요.\n\n확인: 이 컴퓨터 기록만 지우기\n취소: 이 브라우저에 기록 남기기');
}

function hookLearning() {
 lastLocal = cloneState(liveState());
 if (window.aipyLearning) window.aipyLearning.onLocalChange = onLocalChange;
}

function start() {
 if (started) return;
 started = true;
 window.aipySync = {flush, confirmClearLocal, status: () => statusMode};
 refreshClockOffset();
 // #125-1(b) 이전 세션에서 못 보낸 변경이 있었다면, 계정 정보가 오기 전이라도 우선 표시해 둔다.
 // 실제 전송은 onAccount → pullAndMerge → flush가 로그인 뒤 가장 먼저 하는 일이다.
 if (hasPending()) setStatus('pending', '이전에 못 보낸 변경이 있습니다. 로그인하면 먼저 올립니다.');
 hookLearning();
 if (window.aipyLearning && window.aipyLearning.ready) hookLearning();
 document.addEventListener('aipy:learning-ready', hookLearning);
 document.addEventListener('aipy:account', (event) => {
  onAccount(event.detail);
  requestAnimationFrame(() => setStatus(statusMode));
 });
 if (window.aipyAccount) onAccount(window.aipyAccount);
 window.addEventListener('pagehide', () => { try { flush(); } catch {} });
 // #125-1(a) visibilitychange의 hidden은 탭을 닫거나 다른 앱으로 전환할 때 pagehide보다
 // 먼저, 더 안정적으로 온다(pagehide는 일부 브라우저에서 비동기 작업을 끝까지 못 기다린다).
 document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') { try { flush(); } catch {} }
 });
 window.addEventListener('online', () => {
  if (user && (statusMode === 'error' || statusMode === 'pending')) flush();
 });
 setStatus(user ? 'pending' : 'local');
}

if (!document.getElementById('account')) {
 console.info('[sync] 계정 영역이 없는 페이지입니다.');
} else if (!ready) {
 console.info('[sync] Firebase 설정이 없어 로컬 기록만 사용합니다.');
} else {
 start();
}

