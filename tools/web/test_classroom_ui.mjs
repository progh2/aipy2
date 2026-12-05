/* 실제 브라우저 회귀 검사 (#88, #89, #90, #98).
   빌드 후 python3 -m http.server 8767 --directory web 실행.
   PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs node tools/web/test_classroom_ui.mjs
   기본 의존성 이름은 playwright, CLASSROOM_URL로 테스트 서버를 바꿀 수 있습니다. */
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base = process.env.CLASSROOM_URL || 'http://127.0.0.1:8767';
const browser = await chromium.launch({headless:true, args:['--no-sandbox']});
try {
 const page = await browser.newPage({viewport:{width:1280,height:900}});
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 // 계정 서버가 없어도 동작해야 하는 로컬 학습 UI를 검사합니다.
 await page.route('https://**',route=>route.abort());
 async function open(path){
  await page.goto(base+path);
  await page.waitForFunction(()=>window.aipyLearning?.ready);
 }
 for(const unit of [1,2,3,4]){
  const data=JSON.parse(await readFile(new URL(`../../web/data/unit${unit}.json`,import.meta.url)));
  // 문제는 독립 페이지로 분리됐다(#106) — 단원 전체 문제는 이제 practice.html에 있다.
  await open(`/units/unit0${unit}/practice.html`);
  assert.equal(await page.locator('#questions .question').count(),data.questions.length);
  assert.equal(await page.locator('#question-page, #previous-questions, #next-questions').count(),0);
  for(const q of data.questions){
   const hints=page.locator(`#${q.id} > details pre`);
   assert.equal(await hints.nth(0).textContent(),q.hint);
   assert.equal(await hints.nth(1).textContent(),q.hint2);
   assert.notEqual(q.hint2,q.explain);
  }
  console.log(`PASS unit ${unit}: all ${data.questions.length} questions and separate hints`);
 }
 await open('/units/unit02/widgets.html');
 await page.waitForFunction(()=>!!window.aipyUnderstanding);
 // (#131) 2·3단원 소단원은 슬라이드 기반이라 파이 안내 카드가 없을 수 있다 — 있을 때만 불변 확인.
 const tipBox=page.locator('.lesson > .pai-note');
 const originalTip=await tipBox.count()?await tipBox.first().textContent():null;
 const box=page.locator('[data-complete="u2-widgets"]');
 const badge=page.locator('.completion-badge');
 assert.equal(await badge.isVisible(),false);
 // 편집기는 소단원 페이지에서 예제 전용 페이지로 옮겨졌다(#101) — 여기서는 실습 카드 다음에 체크박스가 온다.
 assert.equal(await page.evaluate(()=>{
  const workspace=document.querySelector('#widgets-lab'),check=document.querySelector('label.completion');
  return !!(workspace.compareDocumentPosition(check)&Node.DOCUMENT_POSITION_FOLLOWING);
 }),true);
 await box.check();assert.equal(await badge.isVisible(),true);
 if(originalTip!==null)assert.equal(await tipBox.first().textContent(),originalTip);
 await page.reload();await page.waitForFunction(()=>!!window.aipyUnderstanding);
 assert.equal(await box.isChecked(),true);assert.equal(await badge.isVisible(),true);
 await box.uncheck();assert.equal(await badge.isVisible(),false);
 const hard=page.locator('[data-understanding="hard"]');
 // 의견란은 항상 보이고(#97), '어려워요'일 때만 막힌 곳을 묻는 문구로 바뀐다.
 await hard.click();assert.equal(await page.locator('.hard-comment').isVisible(),true);
 assert.equal(await page.locator('.hard-comment-field').textContent(),'어디가 막혔나요?');
 await page.locator('[data-understanding="understood"]').click();
 assert.equal(await page.locator('.hard-comment').isVisible(),true);
 assert.notEqual(await page.locator('.hard-comment-field').textContent(),'어디가 막혔나요?');
 assert.equal(await page.locator('[data-understanding="understood"]').getAttribute('aria-pressed'),'true');
 await page.reload();await page.waitForFunction(()=>!!window.aipyUnderstanding);
 assert.equal(await page.locator('[data-understanding="understood"]').getAttribute('aria-pressed'),'true');
 assert.notEqual(await page.locator('.hard-comment-field').textContent(),'어디가 막혔나요?');
 console.log('PASS completion position, badge, understanding switches and reload');
 const q=JSON.parse(await readFile(new URL('../../web/data/unit2.json',import.meta.url))).questions.find(q=>q.id==='u2-q108') // (#131) 옛 u2-q009 삭제 — 같은 소단원의 빈칸 문항;
 // 소단원 문제는 독립 페이지(q-{소단원id}.html)로 옮겨졌다(#106) — 여기서 문항이 뜨는지 확인한다.
 await open('/units/unit02/q-widgets.html');
 const topicTotal=JSON.parse(await readFile(new URL('../../web/data/unit2.json',import.meta.url))).questions.filter(x=>x.topic==='widgets').length;
 const total=await page.locator('#questions .question').count();
 assert.equal(total,topicTotal,'q-widgets.html shows exactly this topic\'s questions');
 await page.locator(`#${q.id} textarea`).fill(q.answer);
 await page.locator(`#${q.id} .primary`).click();
 assert.equal(await page.locator('#question-progress').getAttribute('value'),'1');
 assert.match(await page.locator('#question-summary').textContent(),new RegExp(`남은 ${total-1}`));
 await page.locator(`#${q.id} .primary`).click();
 assert.equal(await page.evaluate(id=>window.aipyLearning.getState().answers[id].attempts,q.id),2);
 await page.selectOption('#question-status','done');
 assert.equal(await page.locator('#questions .question').count(),1);
 await page.selectOption('#question-status','todo');
 assert.equal(await page.locator('#questions .question').count(),total-1);
 await page.selectOption('#question-status','');
 await page.fill('#question-search','존재하지않는검색어');
 assert.equal(await page.locator('#questions .question').count(),0);
 assert.match(await page.locator('#questions').textContent(),/조건에 맞는 문제가 없습니다/);
 await page.fill('#question-search','');
 // '다시 풀기' 버튼은 제거됨(답안을 다시 제출하면 됨) — 원격 병합 검사로 이어간다.
 // 원격 병합도 기존 체크와 진행 표시를 갱신해야 합니다.
 await page.evaluate(id=>{
  const state=window.aipyLearning.getState();
  window.aipyLearning.applyRemote({...state,complete:{'u2-widgets':true},answers:{[id]:{status:'done'}}});
 },q.id);
 assert.equal(await page.locator('#question-progress').getAttribute('value'),'1');
 await page.reload();await page.waitForFunction(()=>window.aipyLearning?.ready);
 assert.equal(await page.locator('#question-progress').getAttribute('value'),'1');
 console.log('PASS progress on answer/filter/remote/reload and repeated attempts');
 // 완료 체크는 소단원 설명 페이지에 있다 — 원격 병합이 그 페이지에도 반영됐는지 확인한다.
 await open('/units/unit02/widgets.html');
 assert.equal(await badge.isVisible(),true);
 console.log('PASS remote-merged completion reflected on the lesson page');
 await open('/units/unit02/q-ui.html');
 const self=page.locator('#questions .question label.completion input').first();
 await self.check();assert.equal(await page.locator('#question-progress').getAttribute('value'),'1');
 await self.uncheck();assert.equal(await page.locator('#question-progress').getAttribute('value'),'0');
 console.log('PASS written self-assessment progress');
 // 편집기가 있는 곳은 이제 예제 전용 페이지뿐이다(#101). 페이지를 열자마자 선택 UI 없이 코드가 채워져 있어야 한다.
 for(const [path,label] of [['/units/unit01/ex-reuse.html','Python 실행'],['/units/unit02/ex-layout-tk.html','문법 확인']]){
  await open(path);
  assert.match(await page.locator('#run').textContent(),new RegExp(label));
  assert.match(await page.locator('.run-mode-guide').textContent(),/Python 실행.*문법 확인.*PC/);
  assert.equal(await page.locator('#example-select').count(),0);
  const code=await page.locator('#code-editor').inputValue();
  assert.ok(code && code.trim().length>0, `#code-editor should be pre-filled on ${path}`);
  // (#135) 예측을 적어야 [실행]이 켜진다.
  assert.equal(await page.locator('#run').isDisabled(),true,`#run should start disabled on ${path}`);
  await page.fill('#predict-input','예측을 적어 봅니다');
  await page.waitForFunction(()=>!document.querySelector('#run').disabled);
  assert.equal(await page.locator('#predict-hint').isVisible(),false,'예측을 채우면 안내 문구가 숨음');
  await page.setViewportSize({width:390,height:844});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await page.setViewportSize({width:1280,height:900});
 }
 // (#135) 1단원 ex-reuse: 웹 실행 → 예측과 실제 출력 비교 노출, 새로고침에도 유지.
 await open('/units/unit01/ex-reuse.html');
 await page.fill('#predict-input','8과 8이 출력된다');
 await page.click('#run');
 await page.waitForFunction(()=>!document.querySelector('#predict-result').hidden);
 assert.match(await page.locator('#predict-shown').textContent(),/8과 8이 출력된다/);
 assert.match(await page.locator('#predict-actual').textContent(),/8/);
 // 실제 마우스 클릭으로 선택되어야 한다 — body[data-example]의 onclick이 매 클릭마다 예제를 다시 불러와 라디오가 풀리던 버그(#135) 회귀 방지.
 await page.click('#predict-match-diff');assert.equal(await page.isChecked('#predict-match-diff'),true);
 assert.equal(await page.locator('#predict-why-wrap').isVisible(),true,'달랐어요를 고르면 이유 칸이 보임');
 await page.fill('#predict-why','계산 결과를 헷갈렸다');
 // 코드 읽기: 핵심 줄 textarea가 최소 1개는 있고, 입력이 새로고침 뒤에도 남는다.
 const codeReadInputs=page.locator('#code-read-list textarea');
 assert.ok(await codeReadInputs.count()>=1,'코드 읽기에 핵심 줄 입력칸이 있어야 함');
 await codeReadInputs.first().fill('필요한 모듈을 불러온다');
 await page.reload();await page.waitForFunction(()=>window.aipyLearning?.ready);
 assert.equal(await page.locator('#predict-input').inputValue(),'8과 8이 출력된다','예측이 새로고침에도 남음');
 assert.equal(await page.locator('#predict-why').inputValue(),'계산 결과를 헷갈렸다','이유가 새로고침에도 남음');
 assert.equal(await codeReadInputs.first().inputValue(),'필요한 모듈을 불러온다','코드 읽기 답이 새로고침에도 남음');
 console.log('PASS 실행 전 예측(#run 비활성→활성)·예측 대 실제 비교·코드 읽기 입력이 새로고침에도 유지됨');
 // PC 문법 확인 예제: 예측 후 "PC에서 실행해 본 결과"를 적으면 비교 블록이 뜬다(실제 웹 실행 출력이 없으므로).
 await open('/units/unit02/ex-layout-tk.html');
 await page.fill('#predict-input','창이 하나 뜬다');
 assert.equal(await page.locator('#predict-pc-report-wrap').isVisible(),true,'PC 문법 확인 예제는 PC 실행 결과 입력칸을 보여줌');
 await page.fill('#predict-pc-report','실제로 창이 떴다');
 await page.waitForFunction(()=>!document.querySelector('#predict-result').hidden);
 console.log('PASS PC 문법 확인 예제는 PC 실행 결과 입력으로 예측을 비교함');
 // (#135-3) 변형 미션: 3단원 ex-ml-numpy-exam. 원본 코드로 [확인]을 누르면 "아직"이고,
 // 미션이 요구하는 대로 코드를 고치면 통과 기록이 남고 새로고침에도 유지된다.
 await open('/units/unit03/ex-ml-numpy-exam.html');
 const missionSection=page.locator('#mission-section');
 assert.equal(await missionSection.isVisible(),true,'미션 섹션이 보여야 함');
 const missionItems=page.locator('#mission-list .mission-item');
 assert.equal(await missionItems.count(),2,'ml-numpy-exam에는 미션 2개');
 const mission1=missionItems.nth(0);
 assert.match(await mission1.locator('.mission-level').textContent(),/쉬움/);
 await page.fill('#predict-input','바뀐 결과가 출력된다');
 await mission1.locator('button').click();
 await page.waitForFunction(()=>{
  const el=document.querySelector('#mission-list .mission-item .mission-status');
  return el && el.textContent && el.textContent.trim()!=='아직 확인하지 않았어요.' && !el.textContent.includes('검사하는 중');
 });
 assert.match(await mission1.locator('.mission-status').textContent(),/아직이에요/,'원본 코드로는 미션을 통과할 수 없음');
 await page.fill('#code-editor',`import numpy as np
my_array = np.array([10, 20, 30])
print("NumPy 배열:", my_array)

result = my_array + 10
print("5를 더한 결과:", result)

array_part1 = np.array([1, 2])
array_part2 = np.array([3, 4])
combined_array = np.concatenate((array_part1, array_part2))
print("합쳐진 배열:", combined_array)
`);
 await mission1.locator('button').click();
 await page.waitForFunction(()=>{
  const el=document.querySelector('#mission-list .mission-item .mission-status');
  return el && (el.textContent.includes('통과') || el.textContent.includes('아직이에요'));
 },{timeout:60000});
 assert.match(await mission1.locator('.mission-status').textContent(),/통과했어요/,'코드를 고치면 미션 통과');
 await page.reload();await page.waitForFunction(()=>window.aipyLearning?.ready);
 assert.match(await page.locator('#mission-list .mission-item').nth(0).locator('.mission-status').textContent(),/통과했어요/,'통과 기록이 새로고침에도 남음');
 console.log('PASS 변형 미션 확인·통과 기록·새로고침 유지');

 // (#135-2) 2단원 변형 미션(구조 검사): tkinter는 실행하지 않고 ast로 소스만 검사한다.
 await open('/units/unit02/ex-hello-tk.html');
 const missionSection2=page.locator('#mission-section');
 assert.equal(await missionSection2.isVisible(),true,'2단원 예제도 미션 섹션이 보여야 함');
 const mission2=page.locator('#mission-list .mission-item').first();
 await mission2.locator('button').click();
 await page.waitForFunction(()=>{
  const el=document.querySelector('#mission-list .mission-item .mission-status');
  return el && el.textContent && el.textContent.trim()!=='아직 확인하지 않았어요.' && !el.textContent.includes('검사하는 중');
 });
 assert.match(await mission2.locator('.mission-status').textContent(),/아직이에요/,'원본 title 그대로면 구조 검사 실패');
 await page.fill('#code-editor',(await page.locator('#code-editor').inputValue()).replace('인사 실습 · tkinter','나의 인사 앱'));
 await mission2.locator('button').click();
 await page.waitForFunction(()=>{
  const el=document.querySelector('#mission-list .mission-item .mission-status');
  return el && (el.textContent.includes('통과') || el.textContent.includes('아직이에요'));
 },{timeout:60000});
 assert.match(await mission2.locator('.mission-status').textContent(),/통과했어요/,'title을 바꾸면 구조 검사 통과');
 console.log('PASS 2단원 구조 검사 미션(ast) 확인·통과');

 // (#132) 직접 해 보세요: 항목별 입력칸 + 제출. 새로고침에도 남고, 제출 후 고치면 '수정됨'.
 await open('/units/unit01/overview.html');
 const taskBox=page.locator('.task-box[data-task-key="u1-overview"]');
 const areas=taskBox.locator('textarea[data-journal^="d-u1-overview-"]');
 assert.equal(await areas.count(),3,'overview 소단원 직접 해 보세요 항목 3개');
 const status=taskBox.locator('[data-task-status]');
 assert.equal((await status.textContent()).trim(),'','제출 전에는 상태 문구 없음');
 await taskBox.locator('[data-task-submit]').click();
 assert.match(await page.locator('#toast').textContent(),/빈 칸/,'빈 칸이면 제출을 막고 토스트로 안내');
 assert.equal((await status.textContent()).trim(),'','빈 칸 제출 시도 뒤에도 제출 표시는 그대로 없음');
 await areas.nth(0).fill('모듈이 필요한 이유를 적었다.');
 await areas.nth(1).fill('예제를 고쳐 봤다.');
 await areas.nth(2).fill('다음에 더 해볼 것.');
 await taskBox.locator('[data-task-submit]').click();
 assert.match(await status.textContent(),/제출했어요/,'모든 칸을 채우면 제출 시각 표시');
 await page.reload();await page.waitForFunction(()=>window.aipyLearning?.ready);
 assert.equal(await areas.nth(0).inputValue(),'모듈이 필요한 이유를 적었다.','새로고침에도 답이 남음');
 assert.match(await status.textContent(),/제출했어요/,'새로고침에도 제출 표시가 남음');
 await areas.nth(0).fill('모듈이 필요한 이유를 다시 적었다.');
 assert.match(await status.textContent(),/수정됨/,'제출 뒤 고치면 수정됨으로 바뀜');
 console.log('PASS 직접 해 보세요 입력·제출·새로고침 유지·수정됨 표시');

 // (#132) 연습문제·예제·튜토리얼·보강 자료 링크는 새 창(target=_blank rel=noopener)이고
 // follow.js가 판별할 ?w=1 표식을 달고 있어야 한다.
 await open('/units/unit01/overview.html');
 const practiceLink=page.locator('#practice-link a.practice-card');
 assert.equal(await practiceLink.getAttribute('target'),'_blank');
 assert.equal(await practiceLink.getAttribute('rel'),'noopener');
 assert.match(await practiceLink.getAttribute('href'),/\?w=1/);
 const exCard=page.locator('.example-links a.example-card').first();
 assert.equal(await exCard.getAttribute('target'),'_blank');
 assert.match(await exCard.getAttribute('href'),/\?w=1/);
 console.log('PASS 연습문제·예제 링크는 새 창(target=_blank)과 ?w=1 표식을 가짐');

 // (#132) 새 창 표식(?w=1)을 달고 문제 페이지를 열어도 오류 없이 정상 로드된다. 실제 교사
 // 초점을 받았을 때 이동하지 않는지는 follow-model.js의 poppedFocusDecision 표 테스트
 // (test_follow_model.mjs)로 순수 함수 단위에서 이미 확인했다 — 여기서는 그 판별에 쓰는
 // ?w=1 표식이 실제 페이지에서 그대로 유지되는지만 스모크로 본다.
 await open('/units/unit01/q-overview.html?w=1');
 assert.equal(await page.evaluate(()=>location.search.includes('w=1')),true,'팝업 표식이 URL에 남아 있음');
 console.log('PASS 새 창 표식(?w=1)을 단 문제 페이지가 오류 없이 로드됨');

 assert.deepEqual(errors,[]);
 console.log('PASS run modes, auto-filled editor, no selection UI and 390px mobile layout');

 // ── 상단 진도 막대(#137) ────────────────────────────────────────────────
 await page.setViewportSize({width:1280,height:900});
 await open('/units/unit02/widgets.html');
 await page.waitForFunction(()=>{
  const bar=document.getElementById('progress-bar');
  return bar && !bar.hidden && bar.querySelector('.progress-bar-seg');
 });
 const progressCatalog=JSON.parse(await readFile(new URL('../../web/data/catalog.json',import.meta.url)));
 const unit2Lessons=progressCatalog.progress['2'].lessons;
 assert.equal(await page.locator('#progress-bar .progress-bar-seg').count(),unit2Lessons.length,'one segment per lesson in the unit');
 assert.equal(await page.locator('#progress-bar .progress-bar-path').textContent(),unit2Lessons[2].breadcrumb,'breadcrumb matches current lesson');
 assert.equal(await page.locator('#progress-bar .progress-bar-count').textContent(),'소단원 3/8 · 중단원 2/3','counter text shows lesson/mid position');
 assert.equal(await page.locator('#progress-bar .progress-bar-seg.current').count(),1,'exactly one current segment');
 assert.equal(await page.locator('#progress-bar .progress-bar-seg[aria-current]').count(),0,'aria-current lives on the link, not the segment');
 assert.equal(await page.locator('#progress-bar .progress-bar-seg a[aria-current="page"]').count(),1,'current segment link is marked aria-current');
 assert.equal(await page.locator('#progress-bar .progress-bar-seg.done').count(),2,'segments before current are done');
 assert.equal(await page.locator('#progress-bar .progress-bar-seg.upcoming').count(),5,'segments after current are upcoming');
 assert.equal(await page.locator('#progress-bar .progress-bar-seg.boundary').count(),2,'a boundary marks each middle-section change');
 assert.equal(await page.getAttribute('#progress-bar .progress-bar-seg:nth-child(3) a','href'),'widgets.html','segment link points to its lesson page');
 // 스크롤을 끝까지 내리면 막대 예고 문구가 뜬다(소단원 끝 또는 마지막 소단원 안내).
 await page.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));
 await page.waitForFunction(()=>(document.querySelector('#progress-bar .progress-bar-end')||{}).textContent?.trim());
 const endText=await page.locator('#progress-bar .progress-bar-end').textContent();
 assert.match(endText,/이 소단원 끝|마지막 소단원/,'end-of-lesson hint appears near the bottom of the page');
 // 페이지가 없는 곳(단원 인덱스)에는 막대 자체가 없어야 한다.
 await open('/units/unit02/index.html');
 assert.equal(await page.locator('#progress-bar').count(),0,'unit index page has no progress bar container');
 // 390px 모바일: 경로 텍스트는 숨고 막대(칸)는 남는다.
 await open('/units/unit02/widgets.html');
 await page.waitForFunction(()=>{
  const bar=document.getElementById('progress-bar');
  return bar && !bar.hidden && bar.querySelector('.progress-bar-seg');
 });
 await page.setViewportSize({width:390,height:844});
 assert.equal(await page.locator('#progress-bar .progress-bar-path').isVisible(),false,'breadcrumb path hides on narrow screens');
 assert.equal(await page.locator('#progress-bar .progress-bar-track').isVisible(),true,'segment track stays visible on narrow screens');
 // 이 페이지는 실습 카드 그리드(.example-card)에 진도 막대와 무관한 기존 390px 가로 넘침이 있다
 // (git stash로 대조: 막대를 뺀 기존 빌드도 동일하게 넘친다) — 여기서는 막대 자신이 뷰포트를
 // 벗어나지 않는지만 좁혀서 확인한다.
 const barBox=await page.locator('#progress-bar').boundingBox();
 assert.ok(barBox && barBox.x>=0 && barBox.x+barBox.width<=390+0.5,'progress bar itself stays within the 390px viewport');
 await page.setViewportSize({width:1280,height:900});
 // 완료 체크 시 ✓ 표시.
 await open('/units/unit02/widgets.html');
 await page.waitForFunction(()=>window.aipyLearning?.ready);
 await page.locator('[data-complete="u2-widgets"]').check();
 await page.waitForFunction(()=>document.querySelector('#progress-bar .progress-bar-seg.current .seg-check'));
 assert.equal(await page.locator('#progress-bar .progress-bar-seg.current .seg-check').count(),1,'completed current lesson shows a checkmark');
 // ex-/q- 딸린 페이지에도 같은 소단원 막대가 뜬다.
 await open('/units/unit02/q-widgets.html');
 await page.waitForFunction(()=>{
  const bar=document.getElementById('progress-bar');
  return bar && !bar.hidden && bar.querySelector('.progress-bar-seg.current');
 });
 assert.equal(await page.locator('#progress-bar .progress-bar-path').textContent(),unit2Lessons[2].breadcrumb,'question page shows the same lesson breadcrumb');
 assert.deepEqual(errors,[]);
 console.log('PASS progress bar: segments/breadcrumb/counter/boundaries/mobile/completion/end hint');

 // ── 명시적 저장 버튼(#142) ────────────────────────────────────────────────
 // 저널은 마감(12/6 00:00 KST) 뒤 잠기므로, 이 검사 동안만 마감 전 시각으로 본다(app.js가 쓰는 서버 시각 오차 값을 조정).
 await page.evaluate(()=>localStorage.setItem('aipy-clock-offset-v1',JSON.stringify({offset:Date.parse('2026-11-20T00:00:00+09:00')-Date.now(),checkedAt:Date.now()})));
 await open('/units/unit01/overview.html');
 const journalArea=page.locator('textarea[data-journal="j-u1-overview"]');
 const journalSaveControl=page.locator('textarea[data-journal="j-u1-overview"] + div.save-control');
 const journalSaveBtn=journalSaveControl.locator('button.save-btn');
 const journalStatus=journalSaveControl.locator('span.save-status');
 assert.equal((await journalStatus.textContent()).trim(),'','빈 저널은 저장 상태 문구가 없음');
 await journalArea.fill('오늘 배운 것을 적었다.');
 assert.match(await journalStatus.textContent(),/입력 중/,'입력 중에는 "저장 안 됨 · 입력 중…" 문구');
 await journalSaveBtn.click();
 await page.waitForFunction(()=>{
  const el=document.querySelector('textarea[data-journal="j-u1-overview"] + div.save-control span.save-status');
  return el && /저장됨/.test(el.textContent);
 });
 assert.match(await journalStatus.textContent(),/저장됨/,'저장 버튼을 누르면 저장됨 문구로 바뀜');
 await page.reload();await page.waitForFunction(()=>window.aipyLearning?.ready);
 assert.equal(await journalArea.inputValue(),'오늘 배운 것을 적었다.','저장 버튼으로 저장한 저널이 새로고침에도 남음');
 console.log('PASS 명시적 저장 버튼: 입력 중 → 저장 → 새로고침 유지');

 // 저장 버튼이 붙은 칸 수 = 대상 입력칸 수(.task-box 밖의 모든 [data-journal]) — 소단원·예제 페이지 각각.
 async function assertSaveControlsMatch(label){
  const targets=await page.evaluate(()=>[...document.querySelectorAll('[data-journal]')].filter(el=>!el.closest('.task-box')).length);
  const controls=await page.locator('.save-control').count();
  assert.ok(targets>0,`${label}: 대상 입력칸이 있어야 함`);
  assert.equal(controls,targets,`${label}: 저장 버튼 수(${controls}) == 대상 입력칸 수(${targets})`);
 }
 await assertSaveControlsMatch('overview.html(소단원)');
 await open('/units/unit01/ex-reuse.html');
 await assertSaveControlsMatch('ex-reuse.html(예제)');
 console.log('PASS 저장 버튼 수 == 대상 입력칸 수(소단원·예제 페이지)');
 await page.evaluate(()=>localStorage.removeItem('aipy-clock-offset-v1'));

 // ── 따라가기 UI 항상 보이기(#142) ────────────────────────────────────────
 // 실제 세션(Firestore) 없이 CSS 고정 위치·top 계산만 확인한다: follow.js와 같은 마크업을
 // #progress-bar 뒤에 수동으로 꽂고, 스크롤 후에도 뷰포트 안에 남는지·진도 막대와 겹치지
 // 않는지를 1280px·390px에서 본다.
 await page.setViewportSize({width:1280,height:900});
 await open('/units/unit02/widgets.html');
 await page.waitForFunction(()=>{
  const bar=document.getElementById('progress-bar');
  return bar && !bar.hidden && bar.querySelector('.progress-bar-seg');
 });
 await page.evaluate(()=>{
  // follow.js가 이미 세션 없는 hidden #follow-ui를 붙여 뒀다 — 지우고 우리 테스트용으로 다시 붙인다.
  document.getElementById('follow-ui')?.remove();
  const root=document.createElement('div');
  root.id='follow-ui';root.className='follow-ui';
  root.innerHTML='<div class="follow-bar"><p class="follow-status" id="follow-status">선생님 화면을 따라가는 중</p>'
   +'<button class="follow-rejoin" id="follow-rejoin" type="button">선생님 화면으로 이동</button></div>'
   +'<p class="follow-attention" id="follow-attention" hidden>선생님이 여기를 보고 있어요</p>';
  document.body.classList.add('follow-active');
  const bar=document.getElementById('progress-bar');
  const header=document.querySelector('header.top');
  (bar||header).after(root);
  if(window.aipyOffsets)window.aipyOffsets.sync();
 });
 const followUi=page.locator('#follow-ui');
 assert.equal(await followUi.isVisible(),true,'follow UI가 보여야 함');
 const progressBarBox=await page.locator('#progress-bar').boundingBox();
 let followBox=await followUi.boundingBox();
 assert.ok(followBox.y>=progressBarBox.y+progressBarBox.height-1,'follow UI가 진도 막대 아래에 있어 겹치지 않음(1280px)');
 await page.evaluate(()=>window.scrollTo(0,1200));
 await page.waitForTimeout(80);
 followBox=await followUi.boundingBox();
 assert.ok(followBox && followBox.y>=0 && followBox.y<200,'스크롤해도 follow UI가 뷰포트 상단 근처에 고정됨(1280px)');
 // 390px 모바일 — 예전에는 top:auto로 고정이 풀렸다(#142 회귀 방지).
 await page.setViewportSize({width:390,height:844});
 await page.evaluate(()=>{if(window.aipyOffsets)window.aipyOffsets.sync();});
 await page.evaluate(()=>window.scrollTo(0,1200));
 await page.waitForTimeout(80);
 followBox=await followUi.boundingBox();
 assert.ok(followBox && followBox.y>=0 && followBox.y<200,'스크롤해도 follow UI가 뷰포트 상단 근처에 고정됨(390px)');
 assert.ok(followBox.x>=0 && followBox.x+followBox.width<=390+0.5,'follow UI가 390px 뷰포트 너비 안에 있음');
 await page.setViewportSize({width:1280,height:900});
 console.log('PASS 따라가기 UI: 진도 막대와 겹치지 않고, 스크롤 후에도 데스크톱·모바일 모두 고정');

 // 성취수준 참고 지표 화면(#145-B) — ?demo=1은 로그인 없이 5명 데모 데이터를 바로 계산해 보여준다.
 await page.goto(base+'/teacher/achievement.html?demo=1');
 await page.waitForFunction(()=>!!document.querySelector('#distribution-table table'));
 assert.equal(await page.locator('.ach-disclaimer').count(),1,'참고 지표 고정 안내 문구가 있어야 함');
 const distRows=page.locator('#distribution-table table tbody tr');
 assert.equal(await distRows.count(),13,'성취기준 13개 분포 행');
 const matrixRows=page.locator('#student-matrix table tbody tr');
 assert.equal(await matrixRows.count(),5,'데모 학생 5명 행');
 assert.equal(await page.locator('#csv-export').isDisabled(),false,'데이터가 있으면 CSV 버튼이 활성화되어야 함');
 assert.equal(await page.locator('#print-report').isDisabled(),false,'데이터가 있으면 인쇄 버튼이 활성화되어야 함');
 await page.locator('#student-matrix table tbody tr').first().locator('button.assign-sub-btn').click();
 await page.waitForFunction(()=>!!document.querySelector('.ach-report'));
 assert.ok((await page.locator('.ach-report h3').textContent()).length>0,'학생을 고르면 개인 리포트 제목이 나와야 함');
 assert.equal(await page.locator('.ach-report-item').count(),13,'개인 리포트에 성취기준 13개 항목');
 await page.screenshot({path:'/tmp/ach-screenshot.png',fullPage:true});
 await page.emulateMedia({media:'print'});
 await page.screenshot({path:'/tmp/ach-print-screenshot.png',fullPage:true});
 await page.emulateMedia({media:'screen'});
 console.log('PASS 성취수준 참고 지표(데모): 분포표 13행, 학생 5명, 개인 리포트 13항목, 인쇄 미리보기 캡처');
} finally {await browser.close();}
