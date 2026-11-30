import hashlib
import re
"""Build static GitHub Pages site: python3 tools/web/build.py"""
from pathlib import Path
from html import escape as esc
import json, zipfile
from content import units, examples, questions
import questions as question_bank
import mascot
import later_units
import learning_design as design
import textbook
import slots
import deck_u2
import deck_u3
import deck_u4
import key_lines
import missions
from focus_blocks import mark_focus_blocks
textbook.attach(units)
DECKS={2:deck_u2.LESSONS,3:deck_u3.LESSONS,4:deck_u4.LESSONS}
# (#132) render_results.py가 만든 실행 결과 매니페스트. 없으면 빈 dict — 섹션을
# 조용히 생략한다(재실행 없이도 build.py는 항상 성공해야 한다).
_results_path=Path(__file__).parent/'results.json'
RESULTS=json.loads(_results_path.read_text()) if _results_path.is_file() else {}

def run_result_html(eid):
 r=RESULTS.get(eid)
 if not r: return ''
 text_html=f'<pre class="run-result-text">{esc(r["text"])}</pre>' if r.get('text') else ''
 imgs=r.get('img') or []
 img_html=''
 if imgs:
  figs=''.join(f'<figure><img src="../../{esc(src)}" loading="lazy" alt="{esc(examples.get(eid,{}).get("title",eid))} 실행 결과"></figure>' for src in imgs)
  img_html=f'<div class="run-result-imgs">{figs}</div>'
 return f'<section class="run-result" id="run-result"><h3>실행 결과</h3><p class="small">교사 PC에서 실제로 실행해 캡처한 화면입니다. 입력값·환경에 따라 달라질 수 있습니다.</p>{text_html}{img_html}</section>'
teacher_notes=design.prepare(units)
for u in units:
 (Path(__file__).resolve().parents[2]/f"web/units/unit0{u}").mkdir(parents=True,exist_ok=True)
ROOT=Path(__file__).resolve().parents[2]
WEB=ROOT/'web'

def dump(path,obj): path.write_text(json.dumps(obj,ensure_ascii=False,indent=2)+'\n')
# (#135) 예측·코드 읽기: 예제에 핵심 줄(key_lines.KEY_LINES) 자료를 붙여 unit{u}.json/catalog.json에 싣는다.
def example_payload(eid):
 ex=dict(examples[eid])
 ex['keyLines']=key_lines.resolve({**ex,'id':eid})
 # (#135-3·4) 변형 미션: check만 학생 브라우저로 보낸다(solution은 verify.py의
 # CPython 검증에만 쓰고 학생 화면에는 실지 않는다).
 ex['missions']=[{'level':m['level'],'text':m['text'],'hint':m['hint'],'check':m['check']} for m in missions.for_example(eid)]
 return ex
def nav(prefix): return f'''<a class="skip" href="#main">본문으로 건너뛰기</a><header class="top"><a class="brand" href="{prefix}index.html">{mascot.image(prefix,"welcome","eager","pai-brand")}인공지능 파이썬 실무</a><nav aria-label="주 메뉴"><a href="{prefix}before-you-start.html">시작하기 전에</a><a href="{prefix}units/unit01/index.html">Ⅰ 모듈</a><a href="{prefix}units/unit02/index.html">Ⅱ GUI</a><a href="{prefix}units/unit03/index.html">Ⅲ ML</a><a href="{prefix}units/unit04/index.html">Ⅳ CV</a><a href="{prefix}review.html">기말 총정리</a><a href="{prefix}my.html">내 학습 기록</a></nav><div class="account" id="account" aria-live="polite"></div></header>'''
# 페이지 공통 스크립트는 layout()에 둡니다(app/auth/follow/sync/understanding/help/assignments).
# 단원 페이지에만 필요한 모듈은 여기. 학습 기록 동기화(sync.js)는 대문·교사 화면도
# 같은 localStorage를 쓰므로 layout()에 한 줄만 넣고, 생성기 훅을 늘리지 않습니다.
# 이해도·도움 요청·과제 제출 UI는 생성 HTML을 고치지 않고 JS가 .completion / #lab / #practice 에 붙입니다.
def unit_scripts(prefix,unit):
 extras=''
 if unit:
  extras+=f'<script type="module" src="{prefix}assets/teacher-focus.js?v=12x"></script>'
 return extras

def layout(title,body,prefix='',unit=0,scripts='',topic='',lessons=(),example=''):
 extra=''
 if topic: extra+=f' data-topic="{esc(topic)}"'
 if lessons: extra+=f' data-lessons="{" ".join(lessons)}"'
 if example: extra+=f' data-example="{esc(example)}"'
 # 상단 진도 막대(#137): 소단원 및 그에 딸린 페이지(ex-/q-/tut- 등, 모두 topic=소단원id로 layout()을
 # 부른다)에서만 정적 컨테이너를 낸다. 내용은 progress-bar.js가 catalog.json의 'progress'를
 # 읽어 채운다 — <main> 밖에 둬서 mark_focus_blocks·교사 초점 동기화 대상에서 빠진다.
 progress_bar='<div id="progress-bar" class="progress-bar" hidden aria-hidden="true"></div>' if topic else ''
 return f'''<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{esc(title)} · AI Python Lab</title><meta name="description" content="교과서와 함께 배우는 인공지능 파이썬 실무. 모듈·GUI·머신러닝·컴퓨터 비전의 시각 자료와 코드 실습."><link rel="stylesheet" href="{prefix}assets/style.css?v=q165"><link rel="stylesheet" href="{prefix}assets/mascot.css"><link rel="stylesheet" href="{prefix}assets/learning-design.css?v=q139"><link rel="stylesheet" href="{prefix}assets/account.css?v=19"></head><body data-unit="{unit}" data-prefix="{prefix}"{extra}>{nav(prefix)}{progress_bar}{body}<footer><p>미림마이스터고등학교 · 2학년 · 함기훈 선생님</p><p>교과서: 멘토르 「인공지능 파이썬 실무」 · 2026학년도 2학기 운영 계획 기반</p><a href="#" id="privacy-link">개인정보 안내</a> · <a href="{prefix}mascot.html">우리 과목 친구 파이</a> · <a href="{prefix}sources.html">출처·교과서 대응표·보완 사항</a> · <a href="https://www.mtrschool.co.kr/post/3095" target="_blank" rel="noopener">멘토르 교과서 안내 ↗</a></footer><div id="toast" role="status" aria-live="polite"></div><script src="{prefix}assets/app.js?v=q165" defer></script><script src="{prefix}assets/learning-design.js?v=1x" defer></script><script type="module" src="{prefix}assets/auth.js?v=a144"></script><script type="module" src="{prefix}assets/follow.js?v=19x"></script><script type="module" src="{prefix}assets/sync.js?v=q165"></script><script type="module" src="{prefix}assets/understanding.js?v=3x"></script><script type="module" src="{prefix}assets/help.js?v=2x"></script><script type="module" src="{prefix}assets/assignments.js?v=1x"></script><script type="module" src="{prefix}assets/notes.js?v=6x"></script><script type="module" src="{prefix}assets/editlock.js?v=2x"></script><script type="module" src="{prefix}assets/progress-bar.js?v=2x"></script>{unit_scripts(prefix,unit)}{scripts}</body></html>'''

def progress_tools(): return '''<div class="record-tools"><button data-export>학습 기록 내보내기</button><label class="file-button">기록 불러오기<input type="file" data-import accept="application/json,.json"></label><button data-clear>이 브라우저의 기록 지우기</button></div><p class="small">코드·풀이·저널은 이 브라우저에 바로 저장됩니다. 학교 계정으로 로그인하면 다른 기기와 이어서 볼 수 있습니다. 공용 PC에서는 로그아웃할 때 이 브라우저 기록을 지울 수 있습니다. 서버로 제출되거나 공식 성적으로 처리되지 않습니다.</p><div id="privacy-notice" class="privacy-notice"></div>'''

home='''<main id="main"><section class="hero home-hero"><div><p class="eyebrow">2026 · SECOND SEMESTER / PYTHON LAB</p><h1>읽고, 바꾸고,<br><em>직접 만들어 보세요.</em></h1><p class="lead">교과서의 한 줄이 나만의 프로그램이 될 때까지.<br>모듈부터 머신러닝·컴퓨터 비전까지, 손으로 익히는 파이썬 실습실.</p><div class="actions"><a class="button primary" href="units/unit01/index.html">1단원 시작하기 <span>↗</span></a><a class="button" id="resume" href="before-you-start.html">이어서 학습하기 →</a></div><div class="hero-stats"><span><b>04</b> 학습 단원</span><span><b>{QUESTION_COUNT}</b> 연습 문제</span><span><b>06</b> GUI 비교 화면</span></div></div><div class="code-art" aria-label="모듈과 GUI를 연결하는 코드 예시"><div class="code-top"><span>● ● ●</span><span>my_first_app.py</span></div><pre><span class="dim"># 배운 기능을 앱으로 연결하기</span>
<span class="gold">from</span> core.logic <span class="gold">import</span> roll

<span class="gold">def</span> on_click():
    result = roll(<span class="mint">6</span>)
    label.setText(str(result))

button.clicked.connect(on_click)</pre><div class="art-output"><span class="status-dot"></span>아이디어 → 코드 → 실행 → 내 것으로</div><div class="art-card"><span>STEP 02</span><b>같은 기능, 두 가지 GUI</b><small>tkinter ↔ PySide6</small></div></div></section><section class="section" aria-labelledby="path-title"><div class="section-head"><div><p class="eyebrow">YOUR LEARNING PATH</p><h2 id="path-title">오늘은 어디부터 시작할까요?</h2></div><span class="pill">개념 → 실습 → 도전</span></div><a class="prep-card" href="before-you-start.html"><span class="number">00</span><div><h3>시작하기 전에</h3><p>Python · VS Code · Git · 디버깅 · AI 도구 설정을 준비하세요.</p></div><span>환경 준비하기 ↗</span></a><a class="prep-card review-entry" href="review.html"><span class="number">기말</span><div><h3>기말고사 총정리</h3><p>소단원 26개의 핵심 개념, 코드, 헷갈리는 점, 점검 질문을 한 곳에서 복습하세요.</p></div><span>총정리 보기 ↗</span></a><div class="course-grid">'''
for u,title,desc,tags in [(1,'모듈과 패키지 활용','코드를 나누고 연결하면서 재사용 가능한 나만의 도구를 만듭니다.',['다중 파일 실행','표준 라이브러리','60문제']),(2,'GUI 프로그래밍','tkinter로 원리를 익히고, 같은 앱을 PySide6로 확장합니다.',['실제 화면 비교','메모장 만들기','70문제']),(3,'파이썬과 머신러닝','데이터를 준비하고 모델을 학습·평가하며 그래프로 비교합니다.',['분할·전처리','모델·평가','시각 실험']),(4,'파이썬과 컴퓨터 비전','픽셀을 조작하고 이미지 처리에서 객체 검출까지 연결합니다.',['픽셀 실험실','필터·변환','Haar·YOLO'])]:
 home+=f'''<a class="course-card" href="units/unit0{u}/index.html"><div class="course-top"><span class="number">{textbook.ROMAN[u]}</span><span class="arrow">↗</span></div><h3>{title}</h3><p>교과서 {textbook.BOOK[u][1]}쪽 · 2개 중단원</p><p>{desc}</p><div class="tags">{''.join(f'<span>{t}</span>' for t in tags)}</div><div class="progress-label"><span>학습 진행</span><span data-unit-progress="{u}" data-total="{len(units[u])}">0%</span></div><progress data-unit-bar="{u}" max="100" value="0" aria-label="{u}단원 진행도"></progress></a>'''
home+='''</div><p style="margin:24px 0"><a href="https://www.mtrschool.co.kr/post/3095" target="_blank" rel="noopener">멘토르 「인공지능 파이썬 실무」 교과서 안내 ↗</a> · <a href="sources.html">교과서와 실습 대응표</a></p></section><section class="section record"><p class="eyebrow">MY WORKSPACE</p><h2>내 학습 기록</h2><p><a class="button primary" href="my.html">내 학습 기록 보기 <span>↗</span></a></p><p class="small">어디까지 했는지, 푼 문제와 저널이 어떤지 한눈에 보고 PDF로 저장할 수 있습니다.</p>'''+progress_tools()+'''</section></main>'''
# Replace the homepage illustration with the course mascot; examples remain in lessons.
start=home.index('<div class="code-art"')
end=home.index('</section><section class="section"',start)
home=home[:start]+mascot.hero()+home[end:]
home=home.replace('{QUESTION_COUNT}',str(len(questions)))
(WEB/'index.html').write_text(mark_focus_blocks(layout('실습실',home)))
(WEB/'mascot.html').write_text(mark_focus_blocks(layout('대표 캐릭터 파이',mascot.intro_page())))
with zipfile.ZipFile(WEB/'downloads/pai-character-pack.zip','w',zipfile.ZIP_DEFLATED) as z:
 for mood in mascot.MOODS:
  name=f'pai-{mood}-v1.png'
  z.write(WEB/'assets/mascot'/name,name)
 z.write(WEB/'assets/mascot/CREATION.md','CREATION.md')
 z.writestr('README.md','# 파이 · 개발자를 꿈꾸는 여학생 / 인공지능 파이썬 실무 대표 캐릭터\n\nwelcome: 시작 / thinking: 결과 예상 / idea: 핵심 개념 / debug: 오류 원인 찾기 / celebrate: 학습 완료\n\n원본은 흰 배경 PNG입니다. 학생이 지금 해야 할 일을 짧은 문장으로 옆에 적어 사용하세요.\n')

pairs=[('hello-tk','hello-pyside','첫 인사 앱'),('widgets-label-entry-tk','widgets-pyside-form','입력 폼'),('widgets-tk','widgets-pyside','위젯 도감'),('layout-pack-tk','layout-pyside','pack / 상자 배치'),('layout-grid-tk','layout-pyside-form','격자 폼'),('layout-tk','layout-pyside','레이아웃 비교'),('events-bind-tk','events-pyside-signal','이벤트 연결'),('memo-tk','memo-pyside','메모장'),('project-button-tk','project-pyside','기능 연결'),('project-tk','project-pyside','생활 도우미'),('memo-plus-tk','memo-plus-pyside','개선 메모장')]

# (#135 항목1) 실행 전 예측 — 편집기 위. 예측을 적어야 [실행]이 켜진다(app.js가 #run을
# disabled로 두고, #predict-input의 input 이벤트로 활성화한다). 라벨 문구는 웹 실행/PC 문법
# 확인에 따라 selectExample()이 바꾼다.
def predict_box_html():
 return ('<div class="predict-box" id="predict-box">'
  '<label for="predict-input" id="predict-label">실행하면 무엇이 나올지(화면이 어떻게 뜰지) 한 줄로 예측해 보세요</label>'
  '<textarea id="predict-input" data-journal="" rows="2" placeholder="예: 화면에 ...가 출력될 것이다"></textarea>'
  '<p class="small predict-hint" id="predict-hint" role="status">예측을 적어야 실행할 수 있어요.</p>'
  '</div>')

# PC 문법 확인 예제는 브라우저에서 실제 실행 결과를 알 수 없으므로, 학생이 PC에서 실행해 본
# 결과를 직접 적는다. 비교 블록(predict-result)과 달리 실행 여부와 무관하게 처음부터 보여야
# 적을 수 있으므로 hidden 박스 밖에 둔다(setupPredict가 웹 예제에서는 이 블록 자체를 숨긴다).
def predict_pc_report_html():
 return ('<div class="predict-pc-report" id="predict-pc-report-wrap" hidden>'
  '<label for="predict-pc-report">PC에서 실행해 본 결과</label>'
  '<textarea id="predict-pc-report" data-journal="" rows="3" placeholder="PC에서 실행하고 눈으로 본 화면·출력을 적으세요"></textarea></div>')

# 실행 후: 예측 대 실제(웹 실행) 또는 예측 대 PC 실행 결과(문법 확인 모드) 비교 + 같았는지·왜 달랐는지.
def predict_result_html():
 return ('<div class="predict-result" id="predict-result" hidden>'
  '<p class="small"><b>내 예측</b> · <span id="predict-shown"></span></p>'
  '<p class="small" id="predict-actual-wrap"><b id="predict-actual-label">실제 출력</b> · <span id="predict-actual"></span></p>'
  '<p class="small">예측과 같았나요?</p>'
  '<div class="predict-match" role="group" aria-label="예측과 실제 비교">'
  '<label><input type="radio" name="predict-match" id="predict-match-same" value="same"> 같았어요</label>'
  '<label><input type="radio" name="predict-match" id="predict-match-diff" value="diff"> 달랐어요</label>'
  '</div>'
  '<div id="predict-why-wrap" hidden><label for="predict-why">왜 달랐나요?</label>'
  '<textarea id="predict-why" data-journal="" rows="2" placeholder="예상과 다르게 나온 이유를 적어 보세요"></textarea></div>'
  '</div>')

# (#135 항목2) 코드 읽기 — 편집기 아래. 핵심 줄은 key_lines.py에서 고르고, build.py가
# data/unit{u}.json의 examples[id].keyLines로 실어 app.js가 렌더링한다(항목 자체는 예제마다
# 달라 정적 HTML로 못 박지 않는다).
def code_read_html():
 return ('<section class="code-read" id="code-read">'
  '<h3>코드 읽기</h3>'
  '<p class="small">핵심 줄이 무엇을 하는지 자기 말로 써 보세요. 예제·슬라이드 설명을 그대로 옮기면 안내가 뜹니다.</p>'
  '<div id="code-read-list"></div>'
  '</section>')

# (#135-3·4) 변형 미션 — 코드 읽기 아래. 내용은 예제마다 다르므로 app.js가
# data.examples[id].missions를 읽어 채운다(정적 HTML로 항목을 못 박지 않는다).
def mission_html():
 return ('<section class="mission" id="mission-section" data-mission hidden>'
  '<h3>변형 미션</h3>'
  '<p class="small">위 코드를 조금씩 바꾸어 미션을 통과해 보세요. [확인]을 누르면 지금 편집기의 코드로 검사합니다.</p>'
  '<div id="mission-list"></div>'
  '</section>')

def editor_markup(u,show_select=False):
 select_markup='<label>예제 선택<select id="example-select" aria-label="예제 선택"></select></label>' if show_select else ''
 return f'''<section class="lab" id="lab"><div class="section-head"><div><p class="eyebrow">CODE WORKSPACE</p><h2>코드를 바꾸는 실습실</h2></div><span class="pill" id="run-mode">실행 환경</span></div>{select_markup}<p class="note run-mode-guide"><b>Python 실행</b>: 브라우저에서 바로 실행합니다. <b>문법 확인</b>: GUI 창·카메라·대용량 패키지를 사용하는 PC 실습 예제입니다. 웹에서는 문법만 검사하고, 실제 동작은 내려받아 PC에서 확인하세요.</p><p id="example-note" class="note"></p>{mascot.runtime_guide(u)}{predict_box_html()}<div class="editor-layout"><aside class="file-panel"><p class="eyebrow">PROJECT FILES</p><div id="file-tree"></div><button id="add-file">+ 파일 추가</button><button id="delete-file">현재 파일 삭제</button></aside><div class="editor-main"><div class="editor-bar"><div class="editor-bar-file"><strong id="file-name">main.py</strong><span id="entry-indicator" class="entry-indicator"></span><button id="use-as-entry" type="button" hidden>이 파일로 실행</button></div><div><button id="copy-code">복사</button><button id="download-file">파일 저장</button></div></div><label class="sr-only" for="code-editor">Python 소스 편집기</label><textarea id="code-editor" spellcheck="false" autocapitalize="off"></textarea></div></div><div class="input-grid"><label>실행 파일<select id="entry-file"></select></label><label>input()에 전달할 값 · 한 줄에 하나<textarea id="stdin" rows="2" placeholder="6"></textarea></label><label>실행 인자 · JSON 문자열 배열<input id="argv" value='[]' placeholder='["param1", "param2"]'></label></div><div class="actions"><button class="primary" id="run" disabled>Python 실행</button><button id="check-example" disabled>검사</button><button id="stop" disabled>중지</button><button id="reset-code">예제 원본 복원</button><button id="download-project">프로젝트 ZIP</button></div><p class="small" id="runtime-info">실행 엔진은 처음 실행할 때 내려받습니다. 패키지 크기에 따라 최초 준비에 최대 3분이 걸릴 수 있으며 네트워크가 필요합니다. 실행은 최대 30초이며 중지 후 다시 실행할 수 있습니다.</p><div id="plot-output" class="plot-output" aria-live="polite"></div><pre id="output" role="status" aria-live="polite">실행할 예제를 선택하세요.</pre>{predict_pc_report_html()}{predict_result_html()}{code_read_html()}{mission_html()}</section>'''

# (#132) 새 창으로 연 연습문제·예제·튜토리얼·보강 자료 탭은 follow.js가 window.opener 없이도
# (rel=noopener를 쓰므로 opener는 항상 비어 있다) 판별할 수 있어야 한다. 그래서 이 탭들로
# 들어가는 링크에는 쿼리 표식 ?w=1을 붙인다(follow-model.js isPoppedTabMarker). 이미 그
# 탭 안에서 하는 이전/다음 이동(같은 창 유지)에는 붙이지 않는다.
def w1(href):
 sep='&' if '?' in href else '?'
 return f'{href}{sep}w=1'

def practice(u,topic=''):
 count=sum(q['unit']==u and (not topic or q['topic']==topic) for q in questions)
 label='이 주제 연습 문제' if topic else '연습 문제'
 note='이 주제와 연결된 문제만 보여 줍니다. 단원 전체 문제는 단원 안내 페이지에서 이어서 풀 수 있습니다.' if topic else '실행 검사는 결과와 입력 조건을 확인합니다. 빈칸은 대표 답안과 비교하며, 다른 표현은 해설을 보고 판단하세요. GUI 코드는 PC 실행 점검까지 마치세요.'
 attr=f' data-topic-filter="{esc(topic)}"' if topic else ''
 extra=f'<p class="small"><a href="practice.html">단원 전체 {sum(q["unit"]==u for q in questions)}문제로 →</a></p>' if topic else ''
 return f'''<section id="practice" class="section exercise-section"{attr}><p class="eyebrow">PRACTICE / RETRY / UNDERSTAND</p><h2>{label} <span class="count">{count}</span></h2><p>{note}</p>{extra}{mascot.card("../../","thinking","먼저 예상하고, 힌트는 한 단계씩 열어 보세요.","답을 확인한 다음에는 조건을 바꾸어 다시 풀어 보세요. 다른 올바른 풀이도 있을 수 있어요.","practice")}<div class="filter-row"><label>유형<select id="question-kind"><option value="">모든 유형</option></select></label><label>상태<select id="question-status"><option value="">전체</option><option value="todo">미완료</option><option value="retry">다시 풀기</option><option value="done">완료</option></select></label><label>검색<input id="question-search" type="search" placeholder="예: 임포트, 메모장"></label></div><div class="question-progress"><p id="question-summary" aria-live="polite"></p><progress id="question-progress" value="0" max="{count or 1}" aria-label="연습 문제 완료 진행률"></progress></div><div id="questions"></div></section>'''

def practice_card(u,topic=''):
 # 문제는 독립 페이지로 분리됐다(#106) — 소단원·단원 index에는 카드 링크만 남긴다.
 # id="practice"는 실제 문제 페이지(q-*.html/practice.html)에만 둔다. 여기 붙이면
 # app.js가 #question-kind 등을 찾다가 오류를 낸다.
 count=sum(q['unit']==u and (not topic or q['topic']==topic) for q in questions)
 unit_count=sum(q['unit']==u for q in questions)
 if topic and count==0:
  # 이 소단원과 정확히 연결된 문제가 없다(#116) — 단원 전체 문제로 안내한다.
  href=w1('practice.html')
  label=f'이 단원 전체 문제 {unit_count}개 풀기 →'
  note='이 소단원과 정확히 연결된 문제는 없습니다. 단원 전체 문제에서 관련 내용을 확인하세요.'
  card=f'<a class="example-card practice-card" href="{href}" target="_blank" rel="noopener"><span class="example-card-badge">PRACTICE</span><h4>{label} ↗</h4><p>{note}</p></a>'
  return f'<section id="practice-link" class="section exercise-section"><p class="eyebrow">PRACTICE / RETRY / UNDERSTAND</p><h2>연습 문제</h2>{card}</section>'
 href=w1(textbook.question_file(topic) if topic else 'practice.html')
 label=f'이 소단원 문제 {count}개 풀기 →' if topic else f'단원 전체 문제 {count}개 풀기 →'
 note='설명·힌트·정답과 함께 스스로 채점합니다.' if topic else '이 단원의 문제를 모아서 한 번에 풀 수 있습니다.'
 # 연습 문제는 새 창에서 연다(#132) — 문제 풀이로 흐름이 넘어가지 않도록 별도 창을 쓴다.
 card=f'<a class="example-card practice-card" href="{href}" target="_blank" rel="noopener"><span class="example-card-badge">PRACTICE</span><h4>{label} ↗</h4><p>{note}</p></a>'
 return f'<section id="practice-link" class="section exercise-section"><p class="eyebrow">PRACTICE / RETRY / UNDERSTAND</p><h2>연습 문제</h2>{card}</section>'

def simulator(): return '''<section id="simulator" class="section"><p class="eyebrow">INTERACTIVE GUI CONCEPTS</p><h2>눈으로 확인하는 이벤트와 배치</h2><p class="note">학습용 웹 시뮬레이션입니다. 아래 조작은 정해진 예제의 동작을 재현하며, 편집한 Python 코드를 실행하지 않습니다. 실제 tkinter·PySide6 창은 프로젝트를 내려받아 PC에서 실행하세요.</p><div class="sim-grid"><div class="demo-window"><div class="code-top">인사 앱 · 동작 체험</div><div class="demo-body"><label>이름<input id="demo-name" placeholder="이름을 입력하세요"></label><div class="actions"><button id="demo-greet" class="primary">인사하기</button><button id="demo-reset">초기화</button></div><p id="demo-result" aria-live="polite">이름을 입력하세요.</p><pre id="event-log">이벤트를 기다립니다.</pre></div></div><div class="demo-window"><div class="code-top">레이아웃 · 동작 체험</div><div class="demo-body"><label>배치 방식<select id="demo-layout"><option value="vertical">수직 · pack / QVBoxLayout</option><option value="horizontal">수평 · pack(side) / QHBoxLayout</option><option value="grid">격자 · grid / QGridLayout</option></select></label><div id="layout-preview" class="vertical"><button>A</button><button>B</button><button>C</button><button>D</button></div><p class="small">창 너비를 바꿔 배치 변화를 확인하세요.</p></div></div></div><div class="demo-window memo-demo"><div class="code-top">메모장 · 웹 동작 체험</div><div class="demo-body"><div class="actions"><label class="file-button">텍스트 열기<input type="file" id="demo-open" accept="text/plain,.txt"></label><button id="demo-save">텍스트 저장</button><button id="demo-new">새 문서</button></div><label for="demo-memo">메모 내용</label><textarea id="demo-memo" rows="6" placeholder="한글을 입력하고 저장한 뒤 다시 열어 보세요."></textarea><p id="demo-stats" aria-live="polite">0자 · 0줄</p></div></div></section>'''

gallery_items=[('tk','tkinter','Tcl/Tk 8.6','기본 위젯 · 간단한 도구','hello-tk'),('ttk','tkinter + ttk','Tcl/Tk 8.6','테마 위젯 · tkinter 확장','hello-ttk'),('pyside','PySide6','6.11.2 / Qt 6.11.2','Qt 공식 바인딩 · Qt Widgets','hello-pyside'),('pyqt','PyQt6','6.11.0 / Qt 6.11.2','Qt 바인딩 · 풍부한 위젯','hello-pyqt'),('wx','wxPython','4.2.3 / wxWidgets 3.2','OS 위젯 · 데스크톱 도구','hello-wx'),('kivy','Kivy','2.3.1','자체 렌더링 · 터치 UI','hello-kivy')]
def gallery(u,open_on_page=True):
 s='<section id="gallery" class="section"><p class="eyebrow">SAME TASK, DIFFERENT TOOLKITS</p><h2>실제 실행 화면으로 비교하세요.</h2><p>모두 이름 입력·인사·초기화 기능을 갖춘 앱입니다. Linux 가상 디스플레이에서 제공 소스를 실행해 캡처했습니다. OS·테마에 따라 외형은 달라집니다. Kivy 예제는 기본 글꼴에서도 보이도록 영어 문구를 사용합니다.</p><div class="gallery-grid">'
 for id,title,version,desc,example in gallery_items:
  # 편집기가 예제 전용 페이지로 옮겨졌으므로(#101) 갤러리도 그 페이지로 바로 연결한다.
  open_btn=f'<a class="button" data-example="{example}" href="{textbook.example_file(example)}">코드 열기 ↗</a>'
  s+=f'<article class="gallery-card"><a href="../../assets/screenshots/{id}.png" target="_blank" rel="noopener"><img src="../../assets/screenshots/{id}.png" loading="lazy" alt="{title} 인사 앱 실제 실행 화면 · 이름 입력창과 인사 및 초기화 버튼"></a><div><h3>{title}</h3><p>교과서 {textbook.BOOK[u][1]}쪽 · 2개 중단원</p><p>{desc}</p><small>{version}</small>{open_btn}</div></article>'
 s+='</div><h3>같은 기능의 코드 나란히 보기</h3><label>비교할 앱<select id="compare-select">'+''.join(f'<option value="{i}">{title}</option>' for i,(_,_,title) in enumerate(pairs))+'</select></label><div class="actions" role="group" aria-label="코드 보기 방식"><button data-view="both" aria-pressed="true">나란히</button><button data-view="tk" aria-pressed="false">tkinter</button><button data-view="qt" aria-pressed="false">PySide6</button></div><div id="compare" class="compare-grid"><div data-side="tk"><h4>tkinter</h4><pre id="compare-tk"></pre></div><div data-side="qt"><h4>PySide6</h4><pre id="compare-qt"></pre></div></div><p>위젯 도감·레이아웃·메모장·생활 도우미까지 같은 개념을 대응하여 볼 수 있습니다. 실제 수정과 파일 다운로드는 실습실에서 진행하세요.</p></section>'
 return s

def example_card(e):
 ex=examples[e]
 badge='▶ 웹 실행' if ex['mode']=='web' else '↗ PC 실습'
 note=(ex.get('note') or '')[:60]
 note_html=f'<p>{esc(note)}</p>' if note else ''
 # 예제는 새 창에서 연다(#132) — 지금 보던 설명·문제 흐름을 유지한 채 실습만 따로 띄운다.
 return f'<a class="example-card" data-example="{e}" href="{w1(textbook.example_file(e))}" target="_blank" rel="noopener"><span class="example-card-badge">{badge}</span><h4>{esc(ex["title"])} ↗</h4>{note_html}</a>'

# --- 2·3단원 전용: PPT 슬라이드 기반 소단원 페이지 (#131) -----------------
# tools/web/deck_u2.py · deck_u3.py의 LESSONS를 그대로 읽어 렌더링한다. 이
# 함수들만 고치면 되고, deck_u2.py/deck_u3.py의 explain·practice를 채우는
# 쪽(B·C)은 build.py를 건드릴 필요가 없다.
def _slide_ver(rel):
 # 그림을 다시 렌더링하면 주소가 바뀌어 학생 브라우저가 새 그림을 받는다(#149).
 f=WEB/rel
 return rel+('?v='+hashlib.md5(f.read_bytes()).hexdigest()[:8] if f.exists() else '')

def deck_slide_path(u,n):
 w=3 if u==3 else 2
 return _slide_ver(f'assets/slides/u{u}/s{n:0{w}d}.webp')

def deck_slide_q_path(u,n):
 w=3 if u==3 else 2
 return _slide_ver(f'assets/slides/u{u}/s{n:0{w}d}q.webp')

# --- 직접 해 보세요: 항목별 입력칸 + 제출(#132) --------------------------
# app.js의 [data-journal] 자동 저장(=저널 버킷, 로그인 시 Firebase 동기화)을 그대로 쓴다.
# 키: d-u{단원}-{소단원id}-{번호(1부터)}. 제출 시각은 같은 버킷의
# d-u{단원}-{소단원id}-submitted 키에 ISO 시각 문자열로 저장한다(app.js 참고).
def task_box(u,l,tasks):
 if not tasks: return ''
 key=f'u{u}-{l["id"]}'
 items=''.join(
  f'<li><p>{esc(t)}</p><label class="sr-only" for="d-{key}-{i}">답 입력</label>'
  f'<textarea id="d-{key}-{i}" data-journal="d-{key}-{i}" rows="3" placeholder="여기에 답을 적으세요"></textarea></li>'
  for i,t in enumerate(tasks,1))
 return (f'<div class="task-box" data-task-key="{esc(key,True)}"><h3>직접 해 보세요</h3><ol>{items}</ol>'
  f'<div class="task-submit-row"><button type="button" class="primary" data-task-submit="{esc(key,True)}">제출하기</button>'
  f'<span class="task-status small" data-task-status="{esc(key,True)}" aria-live="polite"></span></div>'
  '<p class="small">로그인하지 않아도 이 브라우저에 저장됩니다. 로그인하면 다른 기기와 이어집니다.</p></div>')

# 튜토리얼은 예전에는 소단원 페이지 안에 단계별로 통째로 실렸다. 흐름을 막지 않도록
# 독립 페이지(tut-{id}.html)로 옮기고(#132), 소단원에는 예제와 같은 모양의 링크 카드만 둔다.
def tutorial_page_body(item):
 steps_list=item.get('steps',())
 # (#132) 단원II 튜토리얼은 tools/web/render_results.py가 마지막 단계의 완성 코드를
 # 실제로 실행해 캡처한다. 매니페스트는 튜토리얼 id로 키를 두므로, 그 결과를 마지막
 # 단계 카드에 붙인다. steps 항목 자체에 result_img/result_text가 있으면(수동 지정)
 # 그쪽을 우선한다.
 tut_result=RESULTS.get(item.get('id'))
 # (#135-5) 단계적 축소(fading scaffolding): mode='full'(기존과 동일, 완성 코드) →
 # 'blank'(핵심 부분을 ____ 로 비운 코드 + 힌트 목록) → 'describe'(코드 없이 요구사항·
 # 확인할 결과만). mode가 없으면 기존 튜토리얼과 같은 'full'로 취급한다.
 def step_html(s,idx,is_last):
  mode=s.get('mode','full')
  code_html=''
  hints_html=''
  answer_html=''
  journal_html=''
  if mode=='full':
   code_html=f'<pre><code>{esc(s["code"])}</code></pre>' if s.get('code') else ''
  elif mode=='blank':
   code_html=f'<pre><code>{esc(s["code"])}</code></pre>' if s.get('code') else ''
   if s.get('blanks'):
    hints_html='<div class="tut-hints"><p class="small">빈칸 힌트</p><ul>'+''.join(f'<li>{esc(b)}</li>' for b in s['blanks'])+'</ul></div>'
   if s.get('answer_code'):
    answer_html=f'<details class="tut-answer"><summary>정답 코드 보기</summary><pre><code>{esc(s["answer_code"])}</code></pre></details>'
  elif mode=='describe':
   if s.get('answer_code'):
    answer_html=f'<details class="tut-answer"><summary>정답 코드 보기</summary><pre><code>{esc(s["answer_code"])}</code></pre></details>'
  if mode in ('blank','describe'):
   jkey=f't-{item["id"]}-{idx}'
   journal_html=f'<label class="tut-journal-label small">내 코드 붙여 두기<textarea data-journal="{esc(jkey)}" rows="4" placeholder="여기에 직접 작성한 코드를 붙여 두세요"></textarea></label>'
  expect=f'<p class="small">확인: {esc(s["expect"])}</p>' if s.get('expect') else ''
  result_img=s.get('result_img') or (tut_result.get('img',[None])[0] if is_last and tut_result and tut_result.get('img') else None)
  result_text=s.get('result_text') or (tut_result.get('text') if is_last and tut_result else None)
  result_html=''
  if result_img or result_text:
   img_html=f'<img src="../../{esc(result_img)}" loading="lazy" alt="{esc(item.get("title",""))} 실행 화면">' if result_img else ''
   text_html=f'<pre class="run-result-text">{esc(result_text)}</pre>' if result_text else ''
   result_html=f'<div class="step-result">{img_html}{text_html}</div>'
  li_class=f' class="tut-{mode}"' if mode!='full' else ''
  return f'<li{li_class}><p>{esc(s["text"])}</p>{code_html}{hints_html}{expect}{journal_html}{answer_html}{result_html}</li>'
 steps=''.join(step_html(s,i,i==len(steps_list)-1) for i,s in enumerate(steps_list))
 # item에 pc=True가 있으면(예: GUI 창을 여는 튜토리얼) 브라우저에서 실행할 수 없다는
 # 안내를 카드 상단에 붙인다. 기본은 표시하지 않으므로 3단원 등 다른 튜토리얼의
 # 동작은 그대로다.
 pc_note='<p class="note">이 튜토리얼은 GUI 창을 엽니다. 웹 실습실에서는 실행되지 않으니 코드를 복사해 PC의 파이썬(IDLE 등)에서 실행하며 따라 하세요.</p>' if item.get('pc') else ''
 fading_note='<p class="small tut-fading-note">처음엔 코드를 주고, 점점 직접 쓰게 됩니다.</p>' if any(s.get('mode') in ('blank','describe') for s in steps_list) else ''
 return f'<div class="tutorial-card" id="{esc(item["id"])}"><h4>{esc(item["title"])}</h4>{pc_note}{fading_note}<ol class="tutorial-steps">{steps}</ol></div>'

def tutorial_link_card(item):
 n=len(item.get('steps') or ())
 return f'<a class="example-card" href="{w1(textbook.tutorial_file(item["id"]))}" target="_blank" rel="noopener"><span class="example-card-badge">↗ 튜토리얼</span><h4>{esc(item["title"])} ↗</h4><p>{n}단계를 따라 해 보세요.</p></a>'

def practice_items_html(items):
 return ''.join(example_card(it) if isinstance(it,str) else tutorial_link_card(it) for it in items)

def deck_lesson_section(u,l,prefix):
 d=DECKS[u].get(l['id'],{})
 pages=d.get('pages') or l['pages']
 s=f'<section class="lesson" id="{l["id"]}">{textbook.badge(u,l)}<p class="eyebrow">교과서 {esc(textbook.page_label(pages))}</p><h2>{esc(l["title"])}</h2><p class="lesson-lead">{esc(l["lead"])}</p>'
 block_tag=re.compile(r'^\s*<(p|pre|div|ul|ol|table|figure|blockquote)\b',re.I)
 def explain_html(paras):
  # 문단 문자열에 <b>/<code> 같은 인라인 태그만 있어도 이미 블록 태그(<p>/<pre> 등)로
  # 감싼 것으로 오인해 <p> 래핑을 건너뛰면 문단 사이 공백이 사라져 붙어 보인다(#131).
  # 실제로 블록 태그로 시작할 때만 그대로 두고, 그 외에는 <p>로 감싼다.
  return '<div class="slide-explain">'+''.join(p if block_tag.match(p) else f'<p>{p}</p>' for p in paras)+'</div>'
 for sl in d.get('slides',()):
  reveal=sl.get('reveal')
  alt=sl.get('alt','')
  img_path=deck_slide_q_path(u,sl['n']) if reveal else deck_slide_path(u,sl['n'])
  s+=f'<figure class="deck-slide"><img src="{prefix}{img_path}" alt="{esc(alt)}" loading="lazy" width="1280" height="720"></figure>'
  explain=sl.get('explain') or []
  if explain:
   s+=explain_html(explain)
  if reveal:
   # (#136) 질문과 답이 함께 있던 슬라이드는 질문 이미지만 먼저 보이고, 답은
   # <details>로 펼쳐야 나온다(JS 없이 동작·발표 모드에서도 동일).
   answer_explain=sl.get('explain_answer') or []
   s+=('<details class="slide-reveal"><summary>'
       '<span class="when-closed">답 보기</span><span class="when-open">답 숨기기</span></summary>'
       f'<figure class="deck-slide"><img src="{prefix}{deck_slide_path(u,sl["n"])}" alt="{esc(alt)} — 답 포함" loading="lazy" width="1280" height="720"></figure>'
       +(explain_html(answer_explain) if answer_explain else '')
       +'</details>')
 if l['tasks']: s+=task_box(u,l,l['tasks'])
 practice_items=d.get('practice') or []
 if practice_items:
  s+=f'<div class="lesson-workspace" id="{l["id"]}-lab" data-workspace="{l["id"]}"><h3>이 설명으로 해 보는 실습</h3><p class="small">예제마다 페이지가 따로 있습니다. 카드를 누르면 설명과 코드가 함께 열립니다.</p><div class="example-links">{practice_items_html(practice_items)}</div></div>'
 s+=f'<label class="completion"><input type="checkbox" data-complete="u{u}-{l["id"]}"> 이 주제를 실습하고 설명할 수 있습니다.</label></section>'
 return s
# --------------------------------------------------------------------------

def lesson_section(u,l,i,total,prefix,standalone=False):
 prose=''.join(f'<p>{esc(p)}</p>' for p in l['paragraphs'])
 if standalone:
  prose=f'<div class="lesson-prose">{prose}</div>'
 else:
  prose=f'<details class="lesson-details"><summary>개념 더 읽기</summary>{prose}</details>'
 # 보강 섹션(코드 전 설명·역사·영상·실행 화면)은 교과서 본문이 아니라 덧붙인 확장 자료다. 수업
 # 흐름을 막지 않도록 별도 페이지(extra-{소단원id}.html)로 옮기고, 여기서는 카드 링크만 둔다(#132).
 extra_card=''
 if standalone and slots.has_slots(l):
  extra_card=f'<p class="lesson-extra-link"><a class="button" href="{w1(textbook.extra_file(l["id"]))}" target="_blank" rel="noopener">보강 자료 · 코드 전 설명·역사·영상·실행 화면 ↗</a></p>'
 s=f'<section class="lesson" id="{l["id"]}">{textbook.badge(u,l)}<p class="eyebrow">웹 학습 주제 {i+1:02} / {total:02}</p><h2>{esc(l["title"])}</h2><p class="lesson-lead">{esc(l["lead"])}</p>'+design.visual(u,l)+extra_card+prose
 s+=mascot.lesson_tip(u,l['id'],prefix)
 if l['tasks']: s+=task_box(u,l,l['tasks'])
 if l['examples']:
  # 예제마다 독립 페이지(ex-*.html)가 있다. 여기서는 설명 카드만 두고, 편집기는 그 페이지로 옮겼다(#101).
  # 예제 페이지는 새 창으로 연다(#132) — 설명 화면 흐름을 유지한 채 실습을 열어 볼 수 있게.
  def example_card(e):
   ex=examples[e]
   badge='▶ 웹 실행' if ex['mode']=='web' else '↗ PC 실습'
   note=(ex.get('note') or '')[:60]
   note_html=f'<p>{esc(note)}</p>' if note else ''
   return f'<a class="example-card" data-example="{e}" href="{w1(textbook.example_file(e))}" target="_blank" rel="noopener"><span class="example-card-badge">{badge}</span><h4>{esc(ex["title"])} ↗</h4>{note_html}</a>'
  cards=''.join(example_card(e) for e in l['examples'])
  s+=f'<div class="lesson-workspace" id="{l["id"]}-lab" data-workspace="{l["id"]}"><h3>이 설명으로 해 보는 실습</h3><p class="small">예제마다 페이지가 따로 있습니다. 카드를 누르면 설명과 코드가 함께 열립니다.</p><div class="example-links">{cards}</div></div>'
 s+=f'<label class="completion"><input type="checkbox" data-complete="u{u}-{l["id"]}"> 이 주제를 실습하고 설명할 수 있습니다.</label></section>'
 return s

def topic_extras(u,l):
 # (#131) GUI 비교 갤러리·웹 동작 체험은 교과서 밖 PySide/wx/Kivy 비교였으므로
 # 2단원 개편에서 삭제했다. gallery()/simulator()는 더 쓰지 않지만 함수 정의는
 # 남겨 둔다(재도입 시 참고용) — 어디서도 호출하지 않으므로 렌더링에는 없다.
 return ''

def has_practice(u,l):
 if u in DECKS: return bool(DECKS[u].get(l['id'],{}).get('practice'))
 return bool(l['examples'])

def practice_count(u,l):
 if u in DECKS: return len(DECKS[u].get(l['id'],{}).get('practice') or [])
 return len(l['examples'])

def lesson_practice_ids(u,l):
 if u in DECKS: return [it for it in (DECKS[u].get(l['id'],{}).get('practice') or []) if isinstance(it,str)]
 return l['examples']

def lesson_tutorial_items(u,l):
 if u in DECKS: return [it for it in (DECKS[u].get(l['id'],{}).get('practice') or []) if isinstance(it,dict)]
 return []

def unit_example_ids(u,lessons):
 # 2·3단원은 deck_u2/deck_u3의 practice(교과서 예제 id만, 튜토리얼 dict는 제외)로,
 # 1·4단원은 기존 lesson['examples']로 예제 페이지·ZIP·data/unit{u}.json을 만든다.
 if u in DECKS:
  return list(dict.fromkeys(it for l in lessons for it in (DECKS[u].get(l['id'],{}).get('practice') or []) if isinstance(it,str)))
 return list(dict.fromkeys(e for l in lessons for e in l['examples']))

def journal_block(u,prefix):
 return f'''<section id="journal" class="section record"><p class="eyebrow">LEARNING JOURNAL</p><h2>오늘 배운 것을 내 말로</h2>{mascot.card(prefix,"celebrate","배운 이유를 내 말로 남겨 볼까요?","처음 예상과 달랐던 점, 바꾼 코드, 다시 확인한 결과를 적으면 다음 실습의 힌트가 됩니다.","journal")}<label>오늘 이해한 개념<textarea data-journal="u{u}-learn" rows="3"></textarea></label><label>발생한 오류 · 원인 · 해결 근거<textarea data-journal="u{u}-error" rows="3"></textarea></label><label>시험한 입력과 결과 · 다음에 도전할 것<textarea data-journal="u{u}-next" rows="3"></textarea></label><button id="download-journal">저널 Markdown 저장</button>'''+progress_tools()+'</section>'

def lesson_journal_block(u,l,prefix):
 # #130: 소단원 설명·실습(ex-*)·문제(q-*) 페이지가 같은 저널 1개를 공유한다(data-journal="j-u{u}-{소단원id}").
 # 단원 저널(journal_block, u{n}-learn/error/next)과는 별개 키라서 서로 덮어쓰지 않는다.
 key=f'j-u{u}-{l["id"]}'
 return f'''<section id="journal" class="section record"><p class="eyebrow">LEARNING JOURNAL</p><h2>이 소단원 저널</h2>{mascot.card(prefix,"celebrate","오늘 이해한 것을 적어 볼까요?","이 소단원의 설명·실습·문제 페이지는 저널 한 칸을 함께 씁니다. 어디서 적어도 같은 내용이 이어집니다.","journal")}<label>이 소단원 저널<textarea data-journal="{key}" rows="4" placeholder="오늘 이해한 것 · 막힌 오류와 해결 · 더 해 보고 싶은 것"></textarea></label></section>'''

for u,lessons in units.items():
 prefix='../../'
 title=design.META[u][0]
 lesson_ids=[l['id'] for l in lessons]
 ids=unit_example_ids(u,lessons)
 dump(WEB/f'data/unit{u}.json',dict(unit=u,lessons=lessons,examples={k:example_payload(k) for k in ids},questions=[q for q in questions if q['unit']==u],pairs=pairs if u==2 else []))
 first=next((l for l in lessons if has_practice(u,l)),lessons[0])
 rail=textbook.toc(u,lessons)
 cards=''.join(f'<a class="topic-card" href="{textbook.topic_file(l["id"])}"><span class="number">{i+1:02}</span><h3>{esc(l["title"])}</h3><p>{esc(l["lead"])}</p><span>이 주제로 →</span></a>' for i,l in enumerate(lessons))
 body=f'<section class="unit-hero pai-unit-hero">{mascot.image(prefix,"idea" if u==1 else "welcome","eager","pai-unit-image")}<p class="eyebrow">UNIT 0{u} / LEARN BY DOING</p><h1>{textbook.unit_label(u)}</h1><p>{design.META[u][2]}</p><div class="tags"><span>교과서 {design.META[u][1]}쪽</span><span>{len(lessons)}개 학습 주제</span></div><div class="actions"><a class="button primary" href="{textbook.topic_file(first["id"])}">첫 주제 시작하기 <span>↗</span></a><a class="button" href="summary.html">그림으로 정리</a><a class="button" href="{w1('practice.html')}" target="_blank" rel="noopener">문제 풀기 ↗</a><a class="button" href="../../downloads/unit{u}-examples.zip">전체 예제 ZIP ↓</a></div></section><div class="course-layout"><aside class="rail"><p class="eyebrow">교과서 목차</p>{rail}<a href="{w1('practice.html')}" target="_blank" rel="noopener">연습 문제 ↗</a><a href="#journal">학습 저널</a></aside><main id="main">'
 body+=f'<section class="section topic-index" aria-labelledby="topic-index-title"><p class="eyebrow">INDEPENDENT LESSONS</p><h2 id="topic-index-title">학습 주제</h2><p>각 주제는 설명·실습·과제가 있는 독립 페이지입니다. 예전 <code>index.html#주제</code> 주소는 해당 페이지로 이어집니다.</p><div class="topic-grid">{cards}</div></section>'
 body+=design.experiments(u)   # 실험실은 학습 주제 목록 아래(2·3·4단원 순서 통일)
 body+=practice_card(u)+journal_block(u,prefix)+'<div class="actions end-nav">'+(f'<a class="button primary" href="../unit0{u+1}/index.html">다음: {design.META[u+1][0]} →</a>' if u<4 else '<a class="button" href="../../index.html">전체 단원으로 →</a>')+'</div></main></div>'
 (WEB/f'units/unit0{u}/index.html').write_text(mark_focus_blocks(layout(title,body,prefix,u,lessons=lesson_ids)))
 for i,l in enumerate(lessons):
  prev_l=lessons[i-1] if i else None
  next_l=lessons[i+1] if i+1<len(lessons) else None
  extras=topic_extras(u,l)
  if u in DECKS:
   rail_extra=''
  else:
   shown=slots.flags(l,*[examples[e] for e in l['examples'] if e in examples])
   extra_href=textbook.extra_file(l['id'])
   extra_href=w1(extra_href)
   rail_extra=(f'<a href="{extra_href}#pre-api" target="_blank" rel="noopener">코드 전 설명 ↗</a>' if shown['pre'] and slots.has_pre(l) else '')+(f'<a href="{extra_href}#content-tips" target="_blank" rel="noopener">역사·영상 팁 ↗</a>' if shown['tips'] and slots.has_tips(l) else '')+(f'<a href="{extra_href}#screenshots" target="_blank" rel="noopener">실행 화면 ↗</a>' if shown['shots'] and slots.has_shots(l) else '')
  topic_rail=textbook.toc(u,lessons)+ (f'<a href="#{l["id"]}-lab">실습 카드</a>' if has_practice(u,l) else '')+rail_extra+f'<a href="{w1(textbook.question_file(l["id"]))}" target="_blank" rel="noopener">연습 문제 ↗</a><a href="#journal">이 소단원 저널</a><a href="index.html">단원 안내</a>'
  nav_links='<div class="actions topic-nav">'
  nav_links+=f'<a class="button" href="{textbook.topic_file(prev_l["id"])}">← {esc(prev_l["title"])}</a>' if prev_l else '<a class="button" href="index.html">← 단원 안내</a>'
  nav_links+=f'<a class="button primary" href="{textbook.topic_file(next_l["id"])}">다음: {esc(next_l["title"])} →</a>' if next_l else (f'<a class="button primary" href="../unit0{u+1}/index.html">다음 단원: {design.META[u+1][0]} →</a>' if u<4 else '<a class="button" href="../../index.html">전체 단원으로 →</a>')
  nav_links+='</div>'
  practice_tag=(f'실습 {practice_count(u,l)}개' if u in DECKS else f'예제 {practice_count(u,l)}개') if has_practice(u,l) else '개념 학습'
  topic_body=f'<section class="unit-hero pai-unit-hero topic-hero">{mascot.image(prefix,"idea" if u==1 else "welcome","eager","pai-unit-image")}<p class="eyebrow"><a href="index.html">{textbook.unit_label(u)}</a> · 주제 {i+1:02} / {len(lessons):02}</p><h1>{esc(l["title"])}</h1><p>{esc(l["lead"])}</p><div class="tags"><span>교과서 {esc(textbook.page_label(l["pages"]))}</span><span>{practice_tag}</span></div></section><div class="course-layout"><aside class="rail"><p class="eyebrow">교과서 목차</p>{topic_rail}</aside><main id="main">'
  qcount=sum(q['unit']==u and q['topic']==l['id'] for q in questions)
  # 이 소단원 문제가 0개면(#116, 예: review) 단원 전체 문제 페이지를 바로 안내한다.
  jump_q_href=w1(textbook.question_file(l['id']) if qcount else 'practice.html')
  jump_q_label=f'문제 {qcount}개' if qcount else '단원 전체 문제'
  jump='<nav class="lesson-jump" aria-label="이 주제 바로가기"><a href="#'+l['id']+'"><b>1</b> 설명</a>'+(f'<a href="#{l["id"]}-lab"><b>2</b> 실습</a>' if has_practice(u,l) else '')+f'<a href="{jump_q_href}" target="_blank" rel="noopener"><b>{3 if has_practice(u,l) else 2}</b> {jump_q_label} ↗</a></nav>'
  # 설명 → 실습 → 그 주제 문제 순으로 붙이고, 보조 자료는 뒤로 보낸다(#91).
  # 2·3단원은 PPT 슬라이드 기반 deck_lesson_section을 쓴다(#131) — pre-api/tips/
  # screenshots/density 문단은 쓰지 않는다. 1·4단원은 기존 lesson_section 그대로.
  # 문제 자체는 독립 페이지(q-*.html)로 분리됐다(#106) — 여기서는 카드 링크만 붙인다.
  section_html=deck_lesson_section(u,l,prefix) if u in DECKS else lesson_section(u,l,i,len(lessons),prefix,True)
  topic_body+=jump+section_html+practice_card(u,l['id'])+extras+lesson_journal_block(u,l,prefix)+nav_links+'</main></div>'
  (WEB/f'units/unit0{u}/{textbook.topic_file(l["id"])}').write_text(mark_focus_blocks(layout(f'{l["title"]} · {title}',topic_body,prefix,u,topic=l['id'],lessons=lesson_ids)))
  # 보강 자료 전용 페이지(#132): 1·4단원에서 pre-api·역사영상 팁·실행 화면이 있을 때만 만든다.
  if u not in DECKS and slots.has_slots(l):
   extra_rail=textbook.toc(u,lessons)+f'<a href="{textbook.topic_file(l["id"])}">소단원 설명으로</a><a href="{w1(textbook.question_file(l["id"]))}" target="_blank" rel="noopener">연습 문제 ↗</a><a href="index.html">단원 안내</a>'
   extra_hero=f'<section class="unit-hero pai-unit-hero topic-hero"><p class="eyebrow"><a href="{textbook.topic_file(l["id"])}">{esc(l["title"])}</a> · 보강 자료</p><h1>{esc(l["title"])} 보강 자료</h1><p>코드 전에 알아 두면 좋은 것, 역사·관련 영상, 실행 화면을 모았습니다. 교과서 밖 보충 자료입니다.</p></section>'
   extra_content=slots.render(l,prefix,ids={'pre':'pre-api','tips':'content-tips','shots':'screenshots'})
   extra_nav='<div class="actions topic-nav"><a class="button primary" href="'+textbook.topic_file(l['id'])+'">← 소단원 설명으로</a></div>'
   extra_body=extra_hero+f'<div class="course-layout"><aside class="rail"><p class="eyebrow">교과서 목차</p>{extra_rail}</aside><main id="main">'+extra_content+extra_nav+'</main></div>'
   (WEB/f'units/unit0{u}/{textbook.extra_file(l["id"])}').write_text(mark_focus_blocks(layout(f'{l["title"]} 보강 자료 · {title}',extra_body,prefix,u,topic=l['id'],lessons=lesson_ids)))
  # 소단원 문제 전용 페이지(#106): 설명 페이지와 같은 목차 레일을 쓰고, 문제 섹션만 담는다.
  q_rail=textbook.toc(u,lessons)+f'<a href="{textbook.topic_file(l["id"])}">소단원 설명으로</a><a href="#journal">이 소단원 저널</a><a href="index.html">단원 안내</a>'
  q_hero=f'<section class="unit-hero pai-unit-hero topic-hero"><p class="eyebrow"><a href="{textbook.topic_file(l["id"])}">{esc(l["title"])}</a> · 연습 문제</p><h1>{esc(l["title"])} 연습 문제</h1><div class="tags"><span>문항 {qcount}개</span></div></section>'
  q_nav='<div class="actions topic-nav">'
  q_nav+=f'<a class="button" href="{textbook.topic_file(l["id"])}">← 소단원 설명으로</a>'
  q_nav+=f'<a class="button primary" href="{textbook.question_file(next_l["id"])}">다음 소단원 문제: {esc(next_l["title"])} →</a>' if next_l else '<a class="button primary" href="index.html">다음 소단원으로 →</a>'
  q_nav+='</div>'
  if qcount:
   q_section=practice(u,l['id'])
  else:
   # 이 소단원과 연결된 문제가 없다(#116) — 단원 전체 문제 페이지로 안내한다.
   unit_qcount=sum(q['unit']==u for q in questions)
   q_section=f'<section id="practice" class="section exercise-section"><p class="eyebrow">PRACTICE / RETRY / UNDERSTAND</p><h2>연습 문제 <span class="count">0</span></h2><p>이 소단원 전용 문제는 없습니다. 단원 전체 문제로 가세요.</p><p class="small"><a href="practice.html">단원 전체 {unit_qcount}문제로 →</a></p></section>'
  q_body=q_hero+f'<div class="course-layout"><aside class="rail"><p class="eyebrow">교과서 목차</p>{q_rail}</aside><main id="main">'+q_section+lesson_journal_block(u,l,prefix)+q_nav+'</main></div>'
  (WEB/f'units/unit0{u}/{textbook.question_file(l["id"])}').write_text(mark_focus_blocks(layout(f'{l["title"]} 연습 문제 · {title}',q_body,prefix,u,topic=l['id'],lessons=lesson_ids)))
  # 예제마다 독립 실습 페이지: 설명 바로 아래에 그 예제의 코드가 이미 채워진 편집기가 온다(#101).
  # 2·3단원은 deck의 practice 중 예제 id(문자열)만 페이지를 만든다. 튜토리얼(dict)은
  # 별도 페이지 없이 소단원 페이지 안에 단계별 카드로 바로 표시된다(deck_lesson_section).
  lesson_example_ids=lesson_practice_ids(u,l)
  n_examples=len(lesson_example_ids)
  for ei,eid in enumerate(lesson_example_ids):
   ex=examples[eid]
   ex_rail_items=''.join(
    f'<li><a href="{textbook.example_file(e2)}"{" aria-current=\"page\"" if e2==eid else ""}>{esc(examples[e2]["title"])}</a></li>'
    for e2 in lesson_example_ids)
   ex_rail=textbook.toc(u,lessons)+f'<div class="rail-examples"><p class="eyebrow">이 소단원 실습</p><ul>{ex_rail_items}</ul></div>'+f'<a href="{textbook.topic_file(l["id"])}">소단원 설명으로</a><a href="{textbook.question_file(l["id"])}">연습 문제</a><a href="#journal">이 소단원 저널</a><a href="index.html">단원 안내</a>'
   ex_tags=f'<span>{"웹에서 실행" if ex["mode"]=="web" else "PC에서 실행"}</span><span>교과서 {esc(textbook.page_label(l["pages"]))}</span>'
   ex_hero=f'<section class="unit-hero pai-unit-hero topic-hero"><p class="eyebrow"><a href="{textbook.topic_file(l["id"])}">{esc(l["title"])}</a> · 실습 {ei+1} / {n_examples}</p><h1>{esc(ex["title"])}</h1><div class="tags">{ex_tags}</div></section>'
   ex_desc=f'<p class="lesson-lead">{esc(l["lead"])}</p>'+slots.render(ex,prefix,ids={'pre':'pre-api','tips':'content-tips','shots':'screenshots'})
   prev_e=lesson_example_ids[ei-1] if ei else None
   next_e=lesson_example_ids[ei+1] if ei+1<n_examples else None
   ex_nav='<div class="actions topic-nav">'
   ex_nav+=f'<a class="button" href="{textbook.example_file(prev_e)}">← 이전 실습: {esc(examples[prev_e]["title"])}</a>' if prev_e else f'<a class="button" href="{textbook.topic_file(l["id"])}">← 소단원으로</a>'
   ex_nav+=f'<a class="button" href="{textbook.topic_file(l["id"])}">소단원 설명으로</a>'
   ex_nav+=f'<a class="button primary" href="{textbook.example_file(next_e)}">다음 실습: {esc(examples[next_e]["title"])} →</a>' if next_e else f'<a class="button primary" href="{textbook.question_file(l["id"])}">이 소단원 문제 풀기 →</a>'
   ex_nav+='</div>'
   ex_body=ex_hero+f'<div class="course-layout"><aside class="rail"><p class="eyebrow">교과서 목차</p>{ex_rail}</aside><main id="main">'+ex_desc+editor_markup(u)+run_result_html(eid)+lesson_journal_block(u,l,prefix)+ex_nav+'</main></div>'
   (WEB/f'units/unit0{u}/{textbook.example_file(eid)}').write_text(mark_focus_blocks(layout(f'{ex["title"]} · {l["title"]} · {title}',ex_body,prefix,u,topic=l['id'],lessons=lesson_ids,example=eid)))
  # 튜토리얼 전용 페이지(#132, 2·3단원): 소단원 카드에서 새 창으로 연다.
  for ti,titem in enumerate(lesson_tutorial_items(u,l)):
   tut_rail=textbook.toc(u,lessons)+f'<a href="{textbook.topic_file(l["id"])}">소단원 설명으로</a><a href="{w1(textbook.question_file(l["id"]))}" target="_blank" rel="noopener">연습 문제 ↗</a><a href="index.html">단원 안내</a>'
   tut_hero=f'<section class="unit-hero pai-unit-hero topic-hero"><p class="eyebrow"><a href="{textbook.topic_file(l["id"])}">{esc(l["title"])}</a> · 튜토리얼</p><h1>{esc(titem["title"])}</h1></section>'
   tut_nav='<div class="actions topic-nav"><a class="button primary" href="'+textbook.topic_file(l['id'])+'">← 소단원으로</a></div>'
   tut_body=tut_hero+f'<div class="course-layout"><aside class="rail"><p class="eyebrow">교과서 목차</p>{tut_rail}</aside><main id="main">'+tutorial_page_body(titem)+lesson_journal_block(u,l,prefix)+tut_nav+'</main></div>'
   (WEB/f'units/unit0{u}/{textbook.tutorial_file(titem["id"])}').write_text(mark_focus_blocks(layout(f'{titem["title"]} · {l["title"]} · {title}',tut_body,prefix,u,topic=l['id'],lessons=lesson_ids)))
 # 단원 전체 문제 전용 페이지(#106).
 unit_qcount=sum(q['unit']==u for q in questions)
 practice_rail=rail+'<a href="index.html#journal">학습 저널</a><a href="index.html">단원 안내</a>'
 practice_hero=f'<section class="unit-hero pai-unit-hero topic-hero"><p class="eyebrow"><a href="index.html">{textbook.unit_label(u)}</a> · 단원 전체 연습 문제</p><h1>단원 전체 연습 문제</h1><div class="tags"><span>문항 {unit_qcount}개</span></div></section>'
 practice_nav=f'<div class="actions topic-nav"><a class="button" href="index.html">← 단원 안내</a></div>'
 practice_body=practice_hero+f'<div class="course-layout"><aside class="rail"><p class="eyebrow">교과서 목차</p>{practice_rail}</aside><main id="main">'+practice(u)+practice_nav+'</main></div>'
 (WEB/f'units/unit0{u}/practice.html').write_text(mark_focus_blocks(layout(f'단원 전체 연습 문제 · {title}',practice_body,prefix,u,lessons=lesson_ids)))
 with zipfile.ZipFile(WEB/f'downloads/unit{u}-examples.zip','w',zipfile.ZIP_DEFLATED) as z:
  for id in ids:
   e=examples[id]
   for name,source in e['files'].items(): z.writestr(f'{id}/{name}',source)
   packages='PySide6' if 'pyside' in id else 'PyQt6' if 'pyqt' in id else 'wxPython' if '-wx' in id else 'Kivy' if 'kivy' in id else 'numpy' if id=='thirdparty' else ''
   packages=e['files'].get('requirements.txt',packages).strip().replace('\n',' ')
   if packages and 'requirements.txt' not in e['files']: z.writestr(f'{id}/requirements.txt',packages+'\n')
   z.writestr(f'{id}/README.md',f'# {e["title"]}\n\n이 폴더를 VS Code로 열고 `python {e["entry"]}`로 실행하세요.\n'+(f'먼저 가상환경에서 `python -m pip install -r requirements.txt`로 {packages}를 설치하세요.\n' if packages else '')+f'\n{e["note"]}\n')
  z.writestr('README.md','각 예제의 폴더를 따로 열어 실행하세요. tkinter는 일부 Linux에서 python3-tk 설치가 필요합니다.\n웹 예제의 input 값은 사이트에 안내되어 있습니다. 실행 인자 sys 예제: python main.py param1 param2\n')

sourcebody='<main id="main" class="source-page"><p class="eyebrow">SOURCES & COVERAGE</p><h1>출처와 학습 범위</h1><p>멘토르 「인공지능 파이썬 실무」 PDF와 2026학년도 2학기 교수·학습 및 평가 운영 계획 _g를 바탕으로 작성했습니다. 교과서 개념·예제·문항의 학습 목표를 웹 실습으로 재구성하고, 확장 내용은 표시했습니다. 원본 교과서 PDF는 사이트에 배포하지 않습니다.</p><h2>교과서 목차와 웹 실습 대응표</h2><p>교과서 4–5쪽 목차의 명칭과 번호를 따릅니다. 쪽수는 책에 인쇄된 페이지 기준이며, 범위는 다음 절 시작 전까지입니다. 대단원 범위에는 도입을 포함합니다. 한 웹 주제가 여러 소단원을 함께 다루면 각 소단원에 같은 실습 링크가 표시됩니다.</p>'
for u,ls in units.items(): sourcebody+=textbook.toc(u,ls,f'units/unit0{u}/')
sourcebody+='<h2>공식 참고 자료</h2><ul>'
for title,url in [('멘토르 인공지능 파이썬 실무 교과서','https://www.mtrschool.co.kr/post/3095'),('Python 모듈과 패키지','https://docs.python.org/ko/3/tutorial/modules.html'),('Python 표준 라이브러리','https://docs.python.org/ko/3/library/'),('random의 정확한 동작','https://docs.python.org/3/library/random.html'),('tkinter와 ttk','https://docs.python.org/3/library/tkinter.html'),('PySide6 시작하기','https://doc.qt.io/qtforpython-6/gettingstarted.html'),('Qt 시그널과 슬롯','https://doc.qt.io/qtforpython-6/tutorials/basictutorial/signals_and_slots.html'),('PyQt','https://www.riverbankcomputing.com/software/pyqt/'),('wxPython','https://wxpython.org/'),('Kivy','https://kivy.org/doc/stable/'),('scikit-learn 데이터 누수와 전처리','https://scikit-learn.org/stable/common_pitfalls.html'),('OpenCV 공식 튜토리얼','https://docs.opencv.org/4.x/d6/d00/tutorial_py_root.html'),('Ultralytics 예측 결과','https://docs.ultralytics.com/modes/predict/'),('PyPI','https://pypi.org/'),('Pyodide 브라우저 제약','https://pyodide.org/en/stable/usage/wasm-constraints.html')]: sourcebody+=f'<li><a href="{url}" target="_blank" rel="noopener">{title} ↗</a></li>'
sourcebody+='</ul><h2>실행 환경</h2><p>브라우저 Python은 Pyodide 0.27.7을 고정하여 사용합니다. 최초 실행에는 CDN 접속이 필요합니다. 다중 파일 실행은 가상 폴더에서 진행합니다. GUI는 코드 문법 확인과 웹 시뮬레이션을 제공하며 실제 동작은 PC에서 확인합니다.</p></main>'
(WEB/'sources.html').write_text(mark_focus_blocks(layout('출처와 대응표',sourcebody)))
import review
(WEB/'review.html').write_text(mark_focus_blocks(layout('기말고사 총정리',review.body(WEB),'',0,scripts='<script src="assets/review.js?v=q147" defer></script>')))
design.teacher_pages(WEB,layout,units,teacher_notes)
# 교사 관리 화면. 반 선택 뼈대는 assets/teacher-shell.js가 공통으로 붙입니다.
def teacher_manage(page, title, inner, extra_scripts=''):
 body = f'<div id="teacher-shell" data-teacher-page="{page}"></div>{inner}'
 scripts = '<script type="module" src="../assets/teacher-shell.js?v=q162"></script>' + extra_scripts
 return layout(title, body, '../', 0, scripts)

admin_body = '''<main id="main" class="admin-page teacher-manage"><p class="eyebrow">TEACHER / ROSTER</p><h1>학생 명단 관리</h1><p class="lead">학생의 학번·입학년도를 미리 등록합니다. 학년·반·번호는 학번(학년1·반1~2·번호2자리)에서 자동 계산됩니다. 학생은 이 명단의 값만 받아 가며 스스로 바꿀 수 없습니다. 진급·졸업 정리는 <a href="ops.html">운영</a>에서 합니다.</p><p class="teacher-context">지금 보는 반: <strong data-class-label>반을 선택하세요</strong></p><section class="admin-card" id="admin-gate">권한을 확인합니다…</section><div id="admin-tools" hidden><section class="admin-card"><h2>명단 일괄 등록</h2><p class="small">CSV 열: <code>email,studentId,admissionYear,name,grade,classroom,number</code> · 학년·반·번호는 비우면 학번에서 자동 계산됩니다(예: 2314 → 2학년 3반 14번). 머리글은 한글(<code>이메일,학번,입학년도,이름,학년,반,번호</code>)도 인식합니다. 일괄 등록은 모든 반을 대상으로 하며, 아래 목록만 선택한 반으로 걸러집니다.</p><label class="file-button">CSV 파일 선택<input type="file" id="roster-file" accept=".csv,text/csv,text/plain"></label><label>또는 직접 붙여넣기<textarea id="roster-text" rows="8" spellcheck="false" placeholder="s2314@e-mirim.hs.kr,2314,2025,홍길동,,,"></textarea></label><div class="actions"><button id="roster-check">검사하기</button><button class="primary" id="roster-apply" disabled>명단에 반영</button><button id="roster-sample">예시 채우기</button></div><p id="roster-summary" aria-live="polite"></p><div id="roster-preview" class="admin-table"></div></section><section class="admin-card"><h2>현재 명단 <span id="roster-count" class="pill"></span></h2><p class="small" id="roster-scope">수업할 반을 위에서 선택하면 그 반 명단만 보입니다.</p><div class="actions"><button id="roster-load">불러오기</button><button id="roster-export">CSV 내보내기</button><button id="roster-clean-legacy" title="학번이 4자리가 아닌 학생을 명단에서 지웁니다">5자리 학번 정리</button></div><div id="roster-list" class="admin-table"></div></section><section class="admin-card"><h2>미배정 학생</h2><p class="small">로그인했지만 명단에 없는 학교 계정입니다. 학기 중 전학·누락을 여기서 확인해 추가하세요. 이 목록은 반이 없으므로 반 선택과 관계없이 보여 줍니다.</p><div class="actions"><button id="unassigned-load">확인하기</button></div><div id="unassigned-list" class="admin-table"></div></section></div><p><a href="index.html">교사용 수업 요약으로 →</a></p></main>'''
board_body = '''<main id="main" class="admin-page teacher-manage"><p class="eyebrow">TEACHER / BOARD</p><h1>반 현황 보드</h1><p class="lead">이 반 학생의 접속·완료·막힌 곳·도움 요청을 한눈에 봐요.</p><section class="admin-card"><h2>지금 수업하는 반</h2><p class="teacher-class-banner"><strong data-class-label>반을 선택하세요</strong> <span class="small" data-class-id></span></p><p class="small">여러 반이 동시에 수업해도 이 반만 보여요.</p></section><section class="admin-card" id="roster-board"><h2>학생 카드</h2><p class="small" id="roster-note">학번순입니다. 카드를 누르면 상세를 봅니다.</p><p id="roster-counts" class="teacher-class-banner">학생 0 · 접속 0 · 도움 0</p><div class="actions"><button type="button" id="board-export">CSV 내보내기</button><p class="small">학번·완료·정답·도움만 내려받아요. 성적용은 아니에요.</p><button type="button" id="heatmap-clear" hidden>주제 필터 해제</button></div><div id="roster-list"></div></section><section class="admin-card" id="heatmap-board"><h2>히트맵</h2><p class="small" id="heatmap-note">주제별로 완료·이해도 색을 봐요.</p><div id="heatmap-legend" class="heatmap-legend"><span data-tone="done">완료</span><span data-tone="understood">이해했어요</span><span data-tone="somewhat">조금 어려워요</span><span data-tone="hard">어려워요</span><span data-tone="empty">미완료</span></div><div id="heatmap-wrap" class="heatmap-wrap"></div></section><section class="admin-card" id="question-board"><h2>문항 분석</h2><p class="small" id="question-note">시도·정답률·평균 시도입니다. 정답률이 낮은 문항이 위로 옵니다.</p><p id="question-totals" class="teacher-class-banner">시도 0 · 정답 0</p><div id="question-list" class="admin-table"></div></section><section class="admin-card" id="understanding-board"><h2>이해도 신호</h2><p class="small" id="understanding-note">이해도 신호와 소단원별 학생 의견을 봐요.</p><p id="understanding-counts" class="teacher-class-banner">어려워요 0 · 조금 어려워요 0 · 이해했어요 0</p><div id="understanding-list" class="admin-rows"></div></section><section class="admin-card" id="help-board"><h2>도움 요청</h2><p class="small" id="help-note">요청 시각순입니다. 처리하면 해결로 표시됩니다. 학생이 보내는 신호예요. 점수·출결에는 안 반영돼요.</p><p id="help-counts" class="teacher-class-banner">대기 0</p><div id="help-list" class="admin-rows"></div></section><aside id="student-detail" class="student-detail" hidden aria-hidden="true" role="dialog" aria-modal="true" aria-labelledby="student-detail-title"><div class="student-detail-panel"><button type="button" id="student-detail-close">닫기</button><div id="student-detail-body"></div></div></aside><p><a href="admin.html">명단 관리로 →</a></p></main>'''
session_body = '''<main id="main" class="admin-page teacher-manage"><p class="eyebrow">TEACHER / SESSION</p><h1>수업 세션</h1><p class="lead">이 반 학생 화면을 같이 따라가게 할 수 있어요. 위에서 고른 반으로만 세션이 열려요.</p><section class="admin-card"><h2>지금 수업하는 반</h2><p class="teacher-class-banner"><strong data-class-label>반을 선택하세요</strong></p></section><section class="admin-card" id="session-panel"><h2>세션</h2><p id="session-status" class="small">반을 선택하면 세션 상태가 표시됩니다.</p><div class="actions"><button class="primary" id="session-start" type="button" disabled>세션 시작</button><button id="session-end" type="button" disabled>세션 종료</button></div></section><section class="admin-card" id="focus-panel"><h2>초점</h2><p class="small">같은 페이지는 스크롤로, 다른 단원은 로컬 저장 후 이동합니다. 시선 모으기는 배너만 보여 주고 화면을 옮기지 않습니다.</p><label>페이지<select id="focus-page"></select></label><label>주제<select id="focus-topic"></select></label><label>예제<select id="focus-example"></select></label><div class="actions"><button class="primary" id="focus-send" type="button" disabled>초점 보내기</button><button id="attention-send" type="button" disabled>시선 모으기</button></div><p id="focus-note" class="small"></p></section><section class="admin-card" id="together-panel"><h2>함께 풀기</h2><p class="small">선택형 문제 하나를 초점으로 보내면, 반 응답 분포를 이름 없이 막대로 봅니다.</p><label>단원<select id="together-unit"><option value="">모든 단원</option><option value="1">1단원</option><option value="2">2단원</option><option value="3">3단원</option><option value="4">4단원</option></select></label><label>문제<select id="together-question"></select></label><div class="actions"><button class="primary" id="together-send" type="button" disabled>이 문제로 함께 풀기</button><button id="together-refresh" type="button" disabled>응답 새로고침</button></div><p id="together-note" class="small"></p><div id="together-bars"></div></section><section class="admin-card" id="lesson-report"><h2>수업 리포트</h2><p class="small">선택한 반과 최근 세션을 기준으로 다음 차시 도입에 쓸 요약을 만듭니다.</p><div class="actions"><button id="report-refresh" type="button">요약 만들기</button></div><div id="report-summary"><p class="small">반을 고른 뒤 요약을 만들면 다음 차시 도입에 쓸 수 있어요.</p></div></section><section class="admin-card"><h2>따라가기</h2><p id="presence-counts" class="teacher-class-banner">따라오는 중 0 / 따로 보는 중 0</p><p class="small">최근 3분 안에 신호를 보낸 학생만 셉니다. 인원수만 표시합니다.</p></section><p><a href="board.html">현황 보드로 →</a></p></main>'''
# 학생용 내 학습 기록(my-record.js). 기록은 이 브라우저(로그인 시 본인 계정)의 상태만 읽는다.
my_body='''<main id="main" class="myrec-page"><p class="eyebrow">MY RECORD</p><h1>내 학습 기록</h1><p class="lead">선생님이 반영하는 저널을 얼마나 썼는지 확인하고, 소단원별 저널과 문제 답안을 다시 볼 수 있습니다.</p><p class="myrec-notice" id="myrec-notice" role="status"></p><div class="myrec-toolbar"><button type="button" id="myrec-print" class="primary">인쇄 · PDF로 저장</button></div><p class="myrec-first" id="myrec-empty-all" hidden>아직 남은 기록이 없습니다. 소단원 페이지에서 문제를 풀거나 저널을 쓰면 여기에 쌓입니다.</p><section class="myj" id="myj" aria-label="선생님이 점수에 반영하는 저널" hidden></section><section class="myrec-summary" id="myrec-summary" aria-label="진행 요약"></section><section class="myrec-todo" id="myrec-todo" aria-label="다음에 할 것"></section><section aria-label="소단원별 기록"><h2>소단원별 기록</h2><div class="myrec-filters" id="myrec-filters" role="group" aria-label="보기 조건"></div><div id="myrec-list"></div></section></main>'''
(WEB/'my.html').write_text(layout('내 학습 기록',my_body,'','0','<script type="module" src="assets/my-record.js?v=q165"></script>'))
(WEB/'teacher').mkdir(exist_ok=True)
ops_body = '''<main id="main" class="admin-page teacher-manage"><p class="eyebrow">TEACHER / OPS</p><h1>입학년도 운영</h1><p class="lead">입학년도로 학생을 모아 졸업·보관을 정리해요. 학년·반은 명단의 학번으로 관리하고, 학습 기록은 입학년도로 이어져요.</p><p class="teacher-context">지금 고른 반: <strong data-class-label>반을 선택하세요</strong> · 코호트 조회는 반과 관계없이 할 수 있습니다.</p><section class="admin-card" id="ops-gate">권한을 확인합니다…</section><div id="ops-tools" hidden><section class="admin-card"><h2>코호트 조회 <span id="ops-count" class="pill"></span></h2><p class="small" id="ops-scope">입학년도를 고르면 그 코호트만 보여 줍니다. 반 선택과 관계없이 모을 수 있습니다.</p><div class="ops-filters"><label>입학년도<select id="ops-year"><option value="">입학년도 선택</option></select></label><label class="assign-check"><input id="ops-include-archived" type="checkbox"> 보관한 학생도 보기</label><label class="assign-check"><input id="ops-class-only" type="checkbox"> 위에서 고른 반만</label></div><div class="actions"><button id="ops-load" type="button">불러오기</button></div><div id="ops-list" class="admin-table"></div></section><section class="admin-card"><h2>졸업·정리</h2><p class="small">먼저 요약 CSV를 내려받으세요. 보관하면 수업 반 목록에서만 빠져요. 학습 기록·제출물은 지우지 않아요. 명단 한 줄만 지워요. 학습 기록은 남아요. 학습 기록·제출물·이해도 신호는 한꺼번에 지우지 않아요.</p><div class="actions"><button id="ops-export" type="button">요약 CSV 내보내기</button><button id="ops-archive" type="button">코호트 보관</button><button id="ops-remove" type="button">명단에서만 제거</button></div><p id="ops-archive-note" class="small" aria-live="polite"></p><details class="ops-smoke"><summary>나래 스모크 (1회)</summary><ol><li>교사 로그인 후 운영 화면에서 입학년도를 고르고 목록이 맞는지 확인합니다.</li><li>명단: 학생의 학년·반이 바뀌면 명단 관리에서 학번을 고칩니다. 입학년도는 그대로 둡니다.</li><li>졸업 정리: CSV를 받은 다음, 확인 문구를 입력해 보관합니다. 학습 기록은 지워지지 않아야 합니다.</li><li>학생 화면: 헤더 개인정보 또는 대문 학습 기록에서 안내를 확인하고, JSON 내보내기가 그대로인지 봅니다.</li></ol></details></section></div><p><a href="admin.html">명단 관리로 →</a></p></main>'''
(WEB/'teacher/admin.html').write_text(teacher_manage('roster','학생 명단 관리',admin_body,'<script type="module" src="../assets/admin.js?v=6x"></script>'))
(WEB/'teacher/ops.html').write_text(teacher_manage('ops','입학년도 운영',ops_body,'<script type="module" src="../assets/ops.js?v=3x"></script>'))
(WEB/'teacher/board.html').write_text(teacher_manage('board','반 현황 보드',board_body,'<script type="module" src="../assets/teacher-board.js?v=q145a"></script>'))
(WEB/'teacher/session.html').write_text(teacher_manage('session','수업 세션',session_body,'<script type="module" src="../assets/teacher-session.js?v=5x"></script>'))
assign_body = '''<main id="main" class="admin-page teacher-manage"><p class="eyebrow">TEACHER / ASSIGNMENTS</p><h1>과제와 제출</h1><p class="lead">기존 문제·예제로 과제를 만들고, 반별 제출 소스·출력을 확인해요.</p><p class="teacher-context">지금 보는 반: <strong data-class-label>반을 선택하세요</strong></p><section class="admin-card" id="assign-gate">권한을 확인합니다…</section><div id="assign-tools" hidden><section class="admin-card" id="assign-form"><h2>과제 만들기</h2><p class="small" id="assign-form-note">새 과제를 만듭니다.</p><label>제목<input id="assign-title" maxlength="80" placeholder="예: 9월 12일 모듈 과제"></label><label>설명<textarea id="assign-desc" rows="3" maxlength="500" placeholder="오늘 수업에서 검사한 뒤 제출하세요."></textarea></label><p class="small">공개할 반</p><div id="assign-classes" class="assign-checks"></div><div class="assign-dates"><label>공개 시각<input id="assign-open-at" type="datetime-local"></label><label>마감 시각<input id="assign-due-at" type="datetime-local"></label></div><label class="assign-check"><input id="assign-open" type="checkbox" checked> 학생에게 공개</label><h3>문제·예제 고르기</h3><p class="small">목록은 사이트가 이미 가진 문제·예제입니다. 콘텐츠가 늘어나면 여기도 같이 늘어납니다.</p><div class="filter-row assign-filters"><label>단원<select id="target-unit"><option value="">모든 단원</option><option value="1">1단원</option><option value="2">2단원</option><option value="3">3단원</option><option value="4">4단원</option></select></label><label>종류<select id="target-type"><option value="">문제·예제</option><option value="question">문제</option><option value="example">예제</option></select></label><label>검색<input id="target-search" type="search" placeholder="번호, 제목, 주제"></label></div><p id="target-count" class="small">고른 항목 0개</p><div id="target-picker" class="target-picker"></div><div class="actions"><button class="primary" id="assign-save" type="button">과제 저장</button><button id="assign-new" type="button">새로 만들기</button><button id="assign-delete" type="button">과제 삭제</button></div></section><section class="admin-card"><h2>이 반 과제</h2><div id="assign-list" class="admin-rows"></div></section><section class="admin-card" id="review-panel"><h2>제출 확인</h2><p class="small" id="review-note">과제를 고르면 이 반 제출물이 나타납니다.</p><label>과제<select id="review-assignment"></select></label><div class="actions"><button type="button" id="reverify-class">이 반 다시 채점</button></div><p class="small" id="reverify-note">이 브라우저에서 다시 실행해 저장된 채점과 비교해요. 제출 기록은 바꾸지 않아요.</p><div id="submission-list" class="admin-rows"></div><div id="submission-detail" class="assign-detail"><p class="small">목록에서 제출물을 고르면 소스와 출력을 봅니다.</p></div></section></div><p><a href="board.html">현황 보드로 →</a></p></main>'''
(WEB/'teacher/assignments.html').write_text(teacher_manage('assignments','과제와 제출',assign_body,'<script type="module" src="../assets/teacher-assignments.js?v=2x"></script>'))
answers_body = '''<main id="main" class="admin-page teacher-manage"><p class="eyebrow">TEACHER / ANSWERS</p><h1>답변 내역</h1><p class="lead">학생이 실습하며 제출한 문항 답과 학습 저널을 반별로, 학생별로 확인합니다.</p><section class="admin-card"><h2>지금 수업하는 반</h2><p class="teacher-class-banner"><strong data-class-label>반을 선택하세요</strong></p></section><div class="answers-tabs" role="tablist"><button type="button" class="answers-tab is-active" id="answers-tab-student" data-tab="student" role="tab" aria-selected="true">학생별 보기</button><button type="button" class="answers-tab" id="answers-tab-class" data-tab="class" role="tab" aria-selected="false">반 전체 보기</button></div><div class="answers-layout" id="answers-panel-student" role="tabpanel"><section class="admin-card answers-roster-col" id="answers-roster"><h2>학생 목록</h2><p class="small" id="answers-roster-note">학번순입니다. 학생을 누르면 답변을 봅니다.</p><div id="answers-roster-list"></div></section><section class="admin-card answers-detail-col" id="answers-detail"><h2>답변 보기</h2><div id="answers-detail-body"><p class="small">학생을 선택하면 답변과 저널을 봅니다.</p></div></section></div><div class="answers-class-panel" id="answers-panel-class" role="tabpanel" hidden><section class="admin-card"><h2>반 전체 입력 현황</h2><p class="small">이 반 학생 전원의 입력 현황을 한눈에 봅니다. 아래 버튼을 눌러야 조회합니다(개인정보 포함).</p><div class="answer-filter-bar"><button type="button" class="answer-filter-btn" id="answers-class-load">반 전체 불러오기</button><button type="button" class="answer-filter-btn" id="answers-class-csv-summary">요약 CSV 내보내기</button><button type="button" class="answer-filter-btn" id="answers-class-csv-long">상세 CSV 내보내기</button><span class="answers-class-progress" id="answers-class-progress"></span></div><div class="class-overview-table-wrap" id="answers-class-table-host"><p class="small">아직 불러오지 않았습니다.</p></div></section></div><p><a href="board.html">현황 보드로 →</a></p></main>'''
(WEB/'teacher/answers.html').write_text(teacher_manage('answers','답변 내역',answers_body,'<script type="module" src="../assets/teacher-answers.js?v=q145a"></script>'))
progress_body = '''<main id="main" class="admin-page teacher-manage tprog-page"><p class="eyebrow">TEACHER / PROGRESS</p><h1>반별 입력 현황</h1><p class="lead">반 학생의 소단원별 완료 체크·푼 문제·저널·직접 해 보세요 입력을 한 표로 확인합니다.</p><p class="tprog-demo" id="tprog-demo" hidden>데모 데이터입니다. 실제 학생 기록이 아닙니다.</p><section class="admin-card tprog-noprint"><h2>지금 수업하는 반</h2><p class="teacher-class-banner"><strong data-class-label>반을 선택하세요</strong></p><div class="tprog-actions"><button type="button" class="tprog-btn" id="tprog-reload" disabled>불러오기 / 새로 읽기</button><button type="button" class="tprog-btn" id="tprog-csv" disabled>표 CSV</button><button type="button" class="tprog-btn" id="tprog-print" disabled>인쇄(A4 가로)</button></div><p class="small" id="tprog-note" aria-live="polite">반을 고르고 [불러오기]를 누르면 한 번만 읽습니다(실시간 갱신 아님).</p><div class="tprog-modes" id="tprog-modes" role="group" aria-label="표시 방식"></div></section><h2 class="tprog-print-title" id="tprog-print-title"></h2><div class="tprog-tabs" id="tprog-tabs" role="group" aria-label="단원"></div><section class="admin-card tprog-noprint" id="tprog-summary-card"><h2>소단원별 작성률</h2><p class="small">소단원을 누르면 미작성 학생 명단이 나옵니다. 칸의 색은 짙은 초록=다 함, 노랑=일부, 회색=안 함이며 글자로도 표시합니다.</p><div id="tprog-summary"></div></section><div class="tprog-layout"><section class="admin-card tprog-grid-card"><div class="tprog-grid" id="tprog-grid"><p class="small">반을 선택하세요.</p></div></section><section class="admin-card tprog-detail tprog-noprint" id="tprog-detail"><h2>자세히 보기</h2><div id="tprog-detail-body"></div></section></div><p class="tprog-noprint"><a href="answers.html">답변 내역으로 →</a></p></main>'''
(WEB/'teacher/progress.html').write_text(teacher_manage('progress','반별 입력 현황',progress_body,'<script type="module" src="../assets/teacher-progress.js?v=q149"></script>'))
journals_body = '''<main id="main" class="admin-page teacher-manage tjr-page"><p class="eyebrow">TEACHER / JOURNALS</p><h1>저널 점검</h1><p class="lead">수행평가별 저널 점수(2~5점: 수행① Ⅰ·Ⅱ단원, 수행② Ⅲ단원, 수행③ Ⅳ단원) 채점을 돕습니다. 학생이 저널을 썼는지 확인하고 반영할 소단원을 고릅니다.</p><p class="tprog-demo" id="tjr-demo" hidden>데모 데이터입니다. 실제 학생 기록이 아닙니다.</p><section class="admin-card tjr-noprint"><h2>지금 수업하는 반</h2><p class="teacher-class-banner"><strong data-class-label>반을 선택하세요</strong></p><div class="tprog-actions"><button type="button" class="tprog-btn" id="tjr-reload" disabled>불러오기 / 새로 읽기</button><button type="button" class="tprog-btn" id="tjr-csv" disabled>CSV</button><button type="button" class="tprog-btn" id="tjr-print" disabled>인쇄(A4 세로)</button></div><p class="small" id="tjr-note" aria-live="polite">반을 고르고 [불러오기]를 누르면 한 번만 읽습니다(실시간 갱신 아님).</p><div class="tprog-modes" id="tjr-scopes" role="group" aria-label="범위"></div><p class="small" id="tjr-rule"></p><p class="small">교사 확인·교사 점수는 이 브라우저에만 저장됩니다(서버에 올라가지 않습니다).</p></section><h2 class="tjr-print-title" id="tjr-print-title"></h2><p class="tjr-summary" id="tjr-summary" aria-live="polite"></p><section class="admin-card tjr-matrix-card"><h2>저널 작성 현황표</h2><p class="small">초록 ○ = 씀, 빨강 ✕ = 안 씀, 회색 ? = 조회 오류. 칸에 마우스를 올리면 소단원 제목이, 이름을 누르면 아래에 저널 내용이 나옵니다.</p><div class="tjr-include-box"><h3>점수에 반영할 저널</h3><p class="small">체크한 소단원만 작성 수·작성률·참고 점수에 넣습니다. 체크를 뺀 소단원은 학생이 썼더라도 무시합니다. 처음에는 반에서 한 명이라도 쓴 소단원만 체크되어 있습니다(아무도 안 쓴 것 = 수업에서 안 한 것). 숫자는 반 작성 인원이며, 선택은 반마다 이 브라우저에 저장됩니다.</p><div class="tprog-actions"><button type="button" class="tprog-btn" id="tjr-inc-auto">처음 상태로(쓴 것만)</button><button type="button" class="tprog-btn" id="tjr-inc-all">모두 반영</button><button type="button" class="tprog-btn" id="tjr-inc-none">모두 빼기</button></div><p class="small tjr-include-info" id="tjr-include-info" aria-live="polite"></p><div class="tprog-actions tjr-noprint"><button type="button" class="tprog-btn" id="tjr-publish" disabled>학생 화면에 반영</button></div><p class="small" id="tjr-publish-status" aria-live="polite">반을 고르면 학생에게 보이는 상태를 확인합니다.</p><div class="tjr-chips" id="tjr-include" role="group" aria-label="반영할 저널 소단원"></div></div><div class="tjr-matrix-wrap" id="tjr-matrix"></div></section><div class="tjr-layout"><section class="admin-card tjr-table-card"><div class="tjr-table-wrap" id="tjr-table"><p class="small">반을 선택하세요.</p></div></section><section class="admin-card tjr-detail tjr-noprint" id="tjr-detail"><h2>저널 보기</h2><div id="tjr-detail-body"></div></section></div><p class="tjr-noprint"><a href="progress.html">반별 입력 현황으로 →</a></p></main>'''
(WEB/'teacher/journals.html').write_text(teacher_manage('journals','저널 점검',journals_body,'<script type="module" src="../assets/teacher-journals.js?v=q165"></script>'))
achievement_body = '''<main id="main" class="admin-page teacher-manage achievement-page"><p class="eyebrow">TEACHER / ACHIEVEMENT</p><h1>성취수준 참고 지표</h1><p class="lead">학생이 웹 실습에서 남긴 기록(문항 답·예제 코드·저널·완료 체크)을 바탕으로 성취기준별 참고 지표를 계산합니다.</p><p class="ach-disclaimer">웹 실습 기록 기반 참고 지표입니다. 수행평가·지필평가 성적과 다르며, 최종 성취수준은 교사가 판단합니다.</p><p class="small" id="standards-note"></p><section class="admin-card"><h2>지금 수업하는 반</h2><p class="teacher-class-banner"><strong data-class-label>반을 선택하세요</strong></p><div class="actions"><button class="primary" id="load-class" type="button" disabled>반 전체 불러오기</button><button id="csv-export" type="button" disabled>CSV 내보내기</button><button id="print-report" type="button" disabled>인쇄</button></div><p id="load-progress" class="small" aria-live="polite"></p></section><details class="admin-card" id="settings-card"><summary><strong>계산 설정</strong></summary><p class="small">가중치·분할점수·글자 수 하한을 바꿔 다시 계산할 수 있습니다. 이 브라우저에만 저장됩니다.</p><div class="ach-settings-grid"><label>이해 가중치<input type="number" id="w-understand" min="0" max="100"></label><label>적용 가중치<input type="number" id="w-apply" min="0" max="100"></label><label>성찰 가중치<input type="number" id="w-reflect" min="0" max="100"></label><label>참여 가중치<input type="number" id="w-participate" min="0" max="100"></label><label>A 분할점수<input type="number" id="cutoff-a" min="0" max="100"></label><label>B 분할점수<input type="number" id="cutoff-b" min="0" max="100"></label><label>C 분할점수<input type="number" id="cutoff-c" min="0" max="100"></label><label>D 분할점수<input type="number" id="cutoff-d" min="0" max="100"></label><label>심화 문항 가중치<input type="number" id="advanced-weight" min="1" max="5" step="0.1"></label><label>성찰 글자 수 하한<input type="number" id="min-reflect-len" min="0" max="200"></label></div><div class="actions"><button id="settings-reset" type="button">기본값 복원</button></div></details><section class="admin-card" id="distribution-card"><h2>반 성취수준 분포</h2><p class="small" id="distribution-note">반 전체를 불러오면 성취기준별 A~E 인원과 평균 점수를 봅니다.</p><div id="distribution-table" class="admin-table"></div></section><section class="admin-card" id="matrix-card"><h2>학생 × 성취기준</h2><p class="small">셀을 누르면 그 학생의 개인 리포트를 아래에서 봅니다. 셀에 마우스를 올리면 이해·적용·성찰·참여 수치를 봅니다.</p><div id="student-matrix" class="admin-table"></div></section><section class="admin-card" id="report-card"><h2>개인 리포트</h2><div id="student-report"><p class="small">위 표에서 학생을 선택하면 리포트를 봅니다.</p></div></section><p><a href="answers.html">답변 내역으로 →</a></p></main>'''
(WEB/'teacher/achievement.html').write_text(teacher_manage('achievement','성취수준 참고 지표',achievement_body,'<script type="module" src="../assets/teacher-achievement.js?v=2"></script>'))
example_unit = {}
for u, lessons in units.items():
 for lesson in lessons:
  for eid in lesson_practice_ids(u,lesson):
   example_unit[eid] = u
dump(WEB/'data/catalog.json',{
 'pages':[{'id':f'units/unit0{u}/index.html','label':f'{textbook.ROMAN[u]} {design.META[u][0]}','unit':u,'practiceHref':f'units/unit0{u}/practice.html'} for u in units],
 # 문제 전용 페이지(#106)의 경로도 함께 실어, 과제·초점 이동이 최신 링크를 쓰게 한다.
 # 2·3단원은 deck practice(실제로 페이지가 생기는 예제)만 싣는다(#131).
 # tasks: '직접 해 보세요' 과제 문장. 교사 화면(board-model journalRows)이 d-u{n}-{topic}-{i} 답변에
 # 과제 문장을 붙여 보여 줄 때 쓴다(#132).
 'topics':{f'units/unit0{u}/index.html':[{'id':l['id'],'title':l['title'],'examples':list(lesson_practice_ids(u,l)),'href':f'units/unit0{u}/{l["id"]}.html','practiceHref':f'units/unit0{u}/{textbook.question_file(l["id"])}','tasks':list(l['tasks'] or [])} for l in lessons] for u,lessons in units.items()},
 # keyLines: 예측·코드 읽기(#135)에서 교사 화면(journalRows)이 "예제 ○○ · 줄 N `code`"를
 # 보여줄 때 쓴다. catalog는 topics[...][].examples로 예제→소단원을 이미 대응해 두므로
 # 여기서는 topic id를 따로 싣지 않는다(board-model.js exampleIndexFromCatalog가 topics에서 구성).
 'examples':{k:{'id':k,'title':v['title'],'unit':example_unit.get(k),'mode':v.get('mode',''),'href':(f'units/unit0{example_unit[k]}/{textbook.example_file(k)}' if k in example_unit else ''),'keyLines':key_lines.resolve({**v,'id':k}),'missions':[{'level':m['level'],'text':m['text']} for m in missions.for_example(k)]} for k,v in examples.items()},
 'questions':[{
  'id':q['id'],'unit':q['unit'],'topic':q['topic'],'kind':q['kind'],'prompt':q['prompt'],
  # level(기본/심화): 성취수준 참고 지표(#145-B)가 심화 문항에 가중치를 둘 때 쓴다.
  'level':q.get('level') or '기본',
  **({'options':q['options']} if q.get('options') else {}),
  **({'answer':q['answer']} if q['kind'] in ('선택','빈칸','예측') and q.get('answer') not in (None,'') else {})
 } for q in questions],
 # 상단 진도 막대(#137): 대단원별 로마자·제목·중단원 그룹·소단원 순서(units[u] 그대로 —
 # 레일 목차와 동일 순서). progress-bar.js가 fetch해서 쓴다.
 'progress':textbook.progress_data(units)
})

# 성취수준 참고 지표(#145-B): 성취기준 13개 ↔ 소단원 매핑 + 5단계(A~E) 교사 검토용 초안.
import standards as standards_module
dump(WEB/'data/standards.json', standards_module.to_json())

# 404: 옛 링크·캐시된 옛 스크립트가 만든 주소를 현재 구조로 되돌린다(수업 중 404 대응).
if not (WEB/'404.html').exists():
 raise SystemExit('web/404.html 이 필요합니다')
(WEB/'.nojekyll').touch()
print(f'Built {len(examples)} examples / {len(questions)} questions / {sum(map(len,units.values()))} lessons')
