/* FoodTech Academic Hub — frontend/app.js
   Complete replacement frontend — V1.3 AI tutor and course-material learning system.
   Backend: Render V1.1 API
*/
// Set window.FTH_API_URL before loading this file when deploying to another backend.
const API = String(window.FTH_API_URL || 'https://food-technology-academic-hub-1-0-2.onrender.com').replace(/\/+$/, '');

const $ = id => document.getElementById(id);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({
  '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
}[c]));

// Supports both the legacy option_a/option_b/... format and API v3's options array.
function getQuestionOptions(q) {
  const source = Array.isArray(q?.options)
    ? q.options
    : [q?.option_a, q?.option_b, q?.option_c, q?.option_d];

  return source.map(option => {
    if (option && typeof option === 'object') {
      return option.text ?? option.label ?? option.value ?? '';
    }
    return option ?? '';
  });
}

const state = {
  user: null,
  courses: [],
  announcements: [],
  resources: [],
  page: 'home',
  practice: [],
  practiceIndex: 0,
  practiceScore: 0,
  mock: null,
  mockQuestions: [],
  mockIndex: 0,
  mockAnswers: {},
  mockTimer: null,
  mockSeconds: 0,
  mockStartedAt: null,
  resourceQuery: '',
  courseMaterialCache: {}
};

function token() {
  return localStorage.getItem('FTH_TOKEN') || '';
}

async function api(path, options = {}) {
  const method = String(options.method || 'GET').toUpperCase();
  const maxAttempts = method === 'GET' ? 3 : 1; // Never repeat writes automatically.
  let lastError;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), Number(options.timeoutMs) || 30000);
    const headers = { ...(options.headers || {}), Accept: 'application/json' };
    const request = { ...options, method, headers, signal: controller.signal };

    if (request.body !== undefined && !(request.body instanceof FormData)) {
      headers['Content-Type'] = 'application/json';
      request.body = JSON.stringify(request.body);
    }
    if (token()) headers.Authorization = `Bearer ${token()}`;

    try {
      const response = await fetch(API + path, request);
      clearTimeout(timeout);
      const raw = await response.text();
      let data = null;
      try { data = raw ? JSON.parse(raw) : null; } catch { data = raw; }

      if (!response.ok) {
        if ([502, 503, 504].includes(response.status) && attempt < maxAttempts && method === 'GET') {
          await new Promise(resolve => setTimeout(resolve, 900 * attempt));
          continue;
        }
        let message = 'Request failed.';
        if (data && typeof data === 'object') {
          message = data.detail ?? data.message ?? data.error ?? data.msg ?? message;
          if (Array.isArray(message)) {
            message = message.map(x => typeof x === 'object' ? (x.msg || x.message || JSON.stringify(x)) : x).join('; ');
          } else if (typeof message === 'object') {
            message = message.message || message.msg || JSON.stringify(message);
          }
        } else if (typeof data === 'string' && data.trim()) message = data.slice(0, 300);

        // Authentication errors should not be retried.
        if (response.status === 401 && token()) {
          localStorage.removeItem('FTH_TOKEN');
          state.user = null;
        }
        throw new Error(String(message));
      }
      return data;
    } catch (err) {
      clearTimeout(timeout);
      lastError = err.name === 'AbortError'
        ? new Error('The server took too long to respond. Please try again.')
        : err;
      if (attempt === maxAttempts || (err instanceof Error && !/fetch|network|Load failed|timed out|too long/i.test(err.message))) {
        throw lastError;
      }
      await new Promise(resolve => setTimeout(resolve, 700 * attempt));
    }
  }
  throw lastError || new Error('Unable to complete the request.');
}

function notify(message, good = false) {
  const old = $('toast');
  if (old) old.remove();
  const el = document.createElement('div');
  el.id = 'toast';
  el.className = `card ${good ? 'good' : ''}`;
  el.style.cssText =
    'position:fixed;right:16px;bottom:16px;z-index:9999;max-width:360px;box-shadow:0 8px 30px #0005';
  el.textContent = message;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 3500);
}

function stopMockTimer() {
  if (state.mockTimer) clearInterval(state.mockTimer);
  state.mockTimer = null;
}

function shell() {
  const user = state.user;
  const nav = (name, label) => `<button class="btn ${state.page === name ? 'primary' : ''}" onclick="go('${name}')">${label}</button>`;
  $('app').innerHTML = `
    <header class="topbar">
      <div class="row" style="justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
        <button class="btn" onclick="go('home')">🍎 FoodTech Academic Hub</button>
        <nav class="row" aria-label="Main navigation" style="gap:6px;flex-wrap:wrap">
          ${nav('home','Home')}
          ${nav('courses','Courses')}
          ${user ? `
            ${nav('practice','Practice')}
            ${nav('mock','Mock')}
            ${nav('progress','Progress')}
            ${nav('leaderboard','Leaderboard')}
            ${nav('resources','Resources')}
            ${nav('bookmarks','Saved')}
            ${nav('tutor','Tutor')}
            ${user.is_admin || user.role === 'admin' ? nav('admin','Admin') : ''}
            <button class="btn" onclick="logout()">Logout</button>
          ` : `<button class="btn primary" onclick="go('auth')">Login / Register</button>`}
        </nav>
      </div>
    </header>
    <main id="main" class="container"></main>
  `;
}

function pageTitle(title, sub = '') {
  return `<div class="card"><h2>${esc(title)}</h2>${sub ? `<p class="muted">${esc(sub)}</p>` : ''}</div>`;
}

function homePage(main) {
  const firstName = state.user?.name ? String(state.user.name).trim().split(/\s+/)[0] : '';
  const cards = [
    ['courses','📚','Courses','Browse courses and available topics.'],
    ['practice','🧠','Practice','Test your understanding with question-bank questions.'],
    ['mock','⏱️','Mock examination','Generate a timed assessment.'],
    ['progress','📈','Progress','Review recorded academic performance.'],
    ['resources','📖','Study resources','Find learning resources shared by the department.'],
    ['tutor','💬','AI tutor','Ask questions and work through difficult concepts.']
  ];
  main.innerHTML = `
    <section class="hero card">
      <h1>${state.user ? `Welcome${firstName ? ', ' + esc(firstName) : ' back'}!` : 'FoodTech Academic Hub 🎓'}</h1>
      <p>Study smarter. Practise consistently. Build a stronger Food Technology learning community.</p>
      <div class="row" style="gap:8px;flex-wrap:wrap">
        <button class="btn primary" onclick="go('${state.user ? 'practice' : 'auth'}')">${state.user ? 'Start Practice' : 'Get Started'}</button>
        <button class="btn" onclick="go('courses')">Explore Courses</button>
      </div>
    </section>
    ${state.user ? `
      <section class="grid" aria-label="Your hub overview">
        <article class="card"><h3>Courses</h3><p><b>${state.courses.length}</b> available in the hub</p></article>
        <article class="card"><h3>Announcements</h3><p><b>${state.announcements.length}</b> published</p></article>
        <article class="card"><h3>Resources</h3><p><b>${state.resources.length}</b> learning links</p></article>
        <article class="card"><h3>Saved items</h3><p><b>${getBookmarks().length}</b> bookmarked resources</p></article>
      </section>` : ''}
    ${state.announcements.length ? `
      <section>
        <h2>Latest Announcements</h2>
        <div class="grid">${state.announcements.slice(0,6).map(a => `
          <article class="card"><h3>${esc(a.title || 'Announcement')}</h3><p>${esc(a.body || a.message || '')}</p>
          ${a.created_at ? `<small class="muted">${esc(a.created_at)}</small>` : ''}</article>
        `).join('')}</div>
      </section>` : ''}
    <section>
      <h2>Explore the Hub</h2>
      <div class="grid">${cards.map(([page,icon,title,desc]) => `
        <article class="card" role="button" tabindex="0" onclick="go('${page}')" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();go('${page}')}" style="cursor:pointer">
          <h3>${icon} ${title}</h3><p>${desc}</p><span class="btn">Open ${title} →</span>
        </article>`).join('')}</div>
    </section>
  `;
}

function coursesPage(main) {
  main.innerHTML = pageTitle('Courses', 'Available Food Technology courses and topics.') + `
    <div class="grid">
      ${state.courses.length ? state.courses.map(c => `
        <article class="card">
          <h3>${esc(c.code || '')} — ${esc(c.title || '')}</h3>
          ${c.level ? `<p class="muted">${esc(c.level)}</p>` : ''}
          ${c.description ? `<p>${esc(c.description)}</p>` : ''}
          ${Array.isArray(c.topics) && c.topics.length ? `
            <details>
              <summary>${c.topics.length} topic(s)</summary>
              <ul>${c.topics.map(t => `<li>${esc(t.title || t.name || t)}</li>`).join('')}</ul>
            </details>
          ` : '<p class="muted">No topics listed.</p>'}
        </article>
      `).join('') : '<div class="card">No courses available.</div>'}
    </div>
  `;
}

function authPage(main, mode = 'login') {
  main.innerHTML = `
    <div class="card" style="max-width:520px;margin:auto">
      <div class="row" style="justify-content:space-between;align-items:center">
        <h2 id="authTitle">${mode === 'login' ? 'Login' : 'Create Student Account'}</h2>
        <button class="btn" onclick="authMode('${mode === 'login' ? 'register' : 'login'}')">
          ${mode === 'login' ? 'Register' : 'Login'}
        </button>
      </div>

      <form class="form" onsubmit="${mode === 'login' ? 'login(event)' : 'register(event)'}">
        ${mode === 'register' ? `
          <input id="regName" placeholder="Full name" required>
          <input id="regEmail" type="email" placeholder="Gmail / Email" required>
          <input id="regPassword" type="password" placeholder="Password" minlength="6" required>
          <input id="regLevel" placeholder="Level e.g. 200" value="200" required>
          <input id="regMatric" placeholder="Matric number (optional)">
        ` : `
          <input id="loginEmail" type="email" placeholder="Email" required>
          <input id="loginPassword" type="password" placeholder="Password" required>
        `}
        <button class="btn primary" type="submit">${mode === 'login' ? 'Login' : 'Create Account'}</button>
      </form>
      <p id="authMsg" class="muted"></p>
    </div>
  `;
}

function authMode(mode) {
  authPage($('main'), mode);
}

async function login(e) {
  e.preventDefault();
  const msg = $('authMsg');
  msg.textContent = 'Logging in…';
  try {
    const data = await api('/api/auth/login', {
      method:'POST',
      body:{email:$('loginEmail').value.trim(), password:$('loginPassword').value}
    });
    if (!data?.token) throw new Error('Login succeeded but no session token was returned.');
    localStorage.setItem('FTH_TOKEN', data.token);
    state.user = data.user || null;
    await boot();
    go('home');
    notify('Login successful.', true);
  } catch (err) {
    msg.textContent = err.message;
  }
}

async function register(e) {
  e.preventDefault();
  const msg = $('authMsg');
  msg.textContent = 'Creating account…';
  try {
    const data = await api('/api/auth/register', {
      method:'POST',
      body:{
        name:$('regName').value.trim(),
        email:$('regEmail').value.trim(),
        password:$('regPassword').value,
        level:$('regLevel').value.trim(),
        matric_no:$('regMatric').value.trim() || null
      }
    });
    if (!data?.token) throw new Error('Registration succeeded but no session token was returned.');
    localStorage.setItem('FTH_TOKEN', data.token);
    state.user = data.user || null;
    await boot();
    go('home');
    notify('Account created successfully.', true);
  } catch (err) {
    msg.textContent = err.message;
  }
}

function logout() {
  stopMockTimer();
  localStorage.removeItem('FTH_TOKEN');
  state.user = null;
  go('home');
  notify('Logged out.');
}

function renderPracticeSetup() {
  return `
    <div class="card">
      <h2>Practice</h2>
      <form class="form" onsubmit="startPractice(event)">
        <select id="practiceCourse">
          <option value="">All courses</option>
          ${state.courses.map(c => `<option value="${c.id}">${esc(c.code)} — ${esc(c.title)}</option>`).join('')}
        </select>
        <input id="practiceLimit" type="number" min="1" max="50" value="10" placeholder="Number of questions">
        <select id="practiceDifficulty">
          <option value="">Any difficulty</option>
          <option value="easy">Easy</option>
          <option value="medium">Medium</option>
          <option value="hard">Hard</option>
        </select>
        <button class="btn primary">Start Practice</button>
      </form>
      <div id="practiceArea"></div>
    </div>
  `;
}

function practicePage(main) {
  if (!state.user) return authPage(main, 'login');
  main.innerHTML = renderPracticeSetup();
}

async function startPractice(e) {
  e.preventDefault();
  const area = $('practiceArea');
  area.innerHTML = '<div class="card">Loading questions…</div>';
  try {
    const params = new URLSearchParams();
    const course = $('practiceCourse').value;
    const limit = $('practiceLimit').value || 10;
    const difficulty = $('practiceDifficulty').value;
    params.set('limit', limit);
    if (course) params.set('course_id', course);
    if (difficulty) params.set('difficulty', difficulty);

    const data = await api('/api/practice?' + params.toString());
    state.practice = Array.isArray(data?.questions) ? data.questions : [];
    state.practiceIndex = 0;
    state.practiceScore = 0;
    HUB_UI.practiceSaved = false;
    renderPracticeQuestion();
  } catch (err) {
    area.innerHTML = `<div class="card bad">${esc(err.message)}</div>`;
  }
}

function renderPracticeQuestion() {
  const area = $('practiceArea');
  if (!area) return;

  if (!state.practice.length) {
    area.innerHTML = '<div class="card">No practice questions are available for this selection.</div>';
    return;
  }

  const i = state.practiceIndex;
  if (i >= state.practice.length) {
    area.innerHTML = `
      <div class="card">
        <h2>Practice Complete 🎉</h2>
        <p>Score: <b>${state.practiceScore}/${state.practice.length}</b></p>
        <button class="btn primary" onclick="practicePage($('main'))">Practise Again</button>
      </div>`;
    return;
  }

  const q = state.practice[i];
  const options = getQuestionOptions(q);
  area.innerHTML = `
    <div class="card">
      <div class="row" style="justify-content:space-between">
        <b>Question ${i+1} of ${state.practice.length}</b>
        <span class="pill">${esc(q.difficulty || 'medium')}</span>
      </div>
      <h3>${esc(q.question)}</h3>
      <div class="form">
        ${options.map((o,n)=>`
          <button class="btn" onclick="checkPracticeAnswer(${n})">
            ${String.fromCharCode(65+n)}. ${esc(o)}
          </button>`).join('')}
      </div>
      <div id="practiceFeedback"></div>
    </div>`;
}

function checkPracticeAnswer(selected) {
  const q = state.practice[state.practiceIndex];
  if (!q) return;

  const feedback = $('practiceFeedback');
  if (feedback?.dataset.done === '1') return;

  const hasAnswer = q.correct_answer !== undefined && q.correct_answer !== null;
  if (!hasAnswer) {
    if (feedback) feedback.innerHTML = `
      <div class="card">
        <p>Answer submitted.</p>
        <button class="btn primary" onclick="nextPracticeQuestion()">Next Question</button>
      </div>`;
    return;
  }

  const correct = Number(q.correct_answer) === Number(selected);
  if (correct) state.practiceScore++;

  if (feedback) {
    feedback.dataset.done = '1';
    feedback.innerHTML = `
      <div class="card">
        <h3 class="${correct ? 'good' : 'bad'}">${correct ? 'Correct! ✅' : 'Incorrect ❌'}</h3>
        ${!correct ? `<p>Correct answer: <b>${String.fromCharCode(65 + Number(q.correct_answer))}</b></p>` : ''}
        ${q.explanation ? `<p>${esc(q.explanation)}</p>` : ''}
        <button class="btn primary" onclick="nextPracticeQuestion()">
          ${state.practiceIndex + 1 >= state.practice.length ? 'Finish' : 'Next Question'}
        </button>
      </div>`;
  }
}

function nextPracticeQuestion() {
  state.practiceIndex++;
  renderPracticeQuestion();
}

function mockPage(main) {
  stopMockTimer();
  if (!state.user) return authPage(main, 'login');

  main.innerHTML = `
    <div class="card">
      <h2>Mock Examination</h2>
      <p class="muted">Generate a timed mock examination from the question bank.</p>
      <form class="form" onsubmit="generateMock(event)">
        <select id="mockCourse">
          <option value="">All courses</option>
          ${state.courses.map(c=>`<option value="${c.id}">${esc(c.code)} — ${esc(c.title)}</option>`).join('')}
        </select>
        <label>Number of Questions<input id="mockCount" type="number" min="1" max="100" value="20" required><span class="hint">Choose how many questions you want.</span></label>
        <label>Time Limit (minutes)<input id="mockMinutes" type="number" min="1" max="180" value="60" required><span class="hint">Maximum time allowed for the mock.</span></label>
        <div id="mockSummary" class="muted">20 Questions • 60 Minutes</div>
        <button class="btn primary">Generate Mock</button>
      </form>
      <div id="mockArea"></div>
    </div>`;
  ['mockCount','mockMinutes'].forEach(id => $(id)?.addEventListener('input', updateMockSummary));
}

function updateMockSummary(){
  const c=Number($('mockCount')?.value)||0, m=Number($('mockMinutes')?.value)||0;
  if($('mockSummary')) $('mockSummary').textContent=`${c} Question${c===1?'':'s'} • ${m} Minute${m===1?'':'s'}`;
}

async function generateMock(e) {
  e.preventDefault();
  const area = $('mockArea');
  area.innerHTML = '<div class="card">Generating mock…</div>';
  try {
    const body = {
      course_id: $('mockCourse').value ? Number($('mockCourse').value) : null,
      count: Number($('mockCount').value),
      duration_minutes: Number($('mockMinutes').value)
    };
    if (!Number.isInteger(body.count) || body.count < 1 || body.count > 100) throw new Error('Number of questions must be between 1 and 100.');
    if (!Number.isInteger(body.duration_minutes) || body.duration_minutes < 1 || body.duration_minutes > 180) throw new Error('Time limit must be between 1 and 180 minutes.');
    const data = await api('/api/mock/generate', {method:'POST', body});
    state.mock = data;
    state.mockQuestions = Array.isArray(data?.questions) ? data.questions : [];
    state.mockIndex = 0;
    state.mockAnswers = {};
    HUB_UI.mockSaved = false;
    state.mockSeconds = Number(data?.duration_minutes ?? data?.minutes ?? body.duration_minutes) * 60;
    state.mockStartedAt = Date.now();
    if (!state.mockQuestions.length) throw new Error('The server returned no questions for this mock.');
    renderMock();
    startMockTimer();
  } catch (err) {
    area.innerHTML = `<div class="card bad">${esc(err.message)}</div>`;
  }
}

function startMockTimer() {
  stopMockTimer();
  state.mockTimer = setInterval(() => {
    state.mockSeconds--;
    const timer = $('mockTimer');
    if (timer) timer.textContent = formatTime(state.mockSeconds);
    if (state.mockSeconds <= 0) {
      stopMockTimer();
      submitMock(true);
    }
  }, 1000);
}

function formatTime(seconds) {
  seconds = Math.max(0, Number(seconds)||0);
  return `${String(Math.floor(seconds/60)).padStart(2,'0')}:${String(seconds%60).padStart(2,'0')}`;
}

function renderMock() {
  const area = $('mockArea');
  const qs = state.mockQuestions || [];
  if (!area) return;

  if (!qs.length) {
    area.innerHTML = '<div class="card">No questions were returned for this mock.</div>';
    return;
  }

  const i = state.mockIndex;
  const q = qs[i];
  const opts = getQuestionOptions(q);
  const selected = state.mockAnswers[String(q.id)];

  area.innerHTML = `
    <div class="card">
      <div class="row" style="justify-content:space-between">
        <b>Question ${i+1} of ${qs.length}</b>
        <b id="mockTimer">${formatTime(state.mockSeconds)}</b>
      </div>
      <h3>${esc(q.question)}</h3>
      <div class="form">
        ${opts.map((o,n)=>`
          <button class="btn ${selected === n ? 'primary' : ''}" onclick="selectMockAnswer(${n})">
            ${String.fromCharCode(65+n)}. ${esc(o)}
          </button>`).join('')}
      </div>
      <div class="row" style="justify-content:space-between;margin-top:12px">
        <button class="btn" onclick="moveMock(-1)" ${i===0?'disabled':''}>Previous</button>
        ${i === qs.length-1
          ? `<button class="btn primary" onclick="submitMock(false)">Submit Mock</button>`
          : `<button class="btn primary" onclick="moveMock(1)">Next</button>`}
      </div>
    </div>`;
}

function selectMockAnswer(n) {
  const q = state.mockQuestions[state.mockIndex];
  if (!q?.id) return notify('This question has no valid ID.');
  state.mockAnswers[String(q.id)] = n;
  renderMock();
}

function moveMock(delta) {
  const next = state.mockIndex + delta;
  if (next < 0 || next >= state.mockQuestions.length) return;
  state.mockIndex = next;
  renderMock();
}

async function submitMockBase(auto = false) {
  if (!state.mockQuestions.length) return;
  if (!auto && !confirm('Submit your mock now?')) return;
  stopMockTimer();
  try {
    const duration = state.mockStartedAt ? Math.max(0, Math.round((Date.now() - state.mockStartedAt) / 1000)) : 0;
    const courseId = $('mockCourse')?.value ? Number($('mockCourse').value) : (state.mock?.course_id ?? null);
    const d = await api('/api/mock/submit', {
      method:'POST',
      body:{answers: Object.fromEntries(state.mockQuestions.filter(q=>q?.id).map(q=>[String(q.id), state.mockAnswers[String(q.id)] ?? -1])), duration_seconds: duration, course_id: courseId}
    });
    const result = d?.result || d || {};
    const score = result.score ?? d?.score ?? 0;
    const pct = result.percentage ?? d?.percentage;
    const area = $('mockArea');
    if (area) area.innerHTML = `
      <div class="card result">
        <h2>Mock Completed ${auto ? '⏰' : '✅'}</h2>
        <h3>Score: ${esc(score)}</h3>
        ${pct !== undefined ? `<p>Percentage: ${esc(pct)}%</p>` : ''}
        <p>${auto ? 'The time limit was reached.' : 'Your answers have been submitted successfully.'}</p>
        <button class="btn primary" onclick="go('mock')">Take Another Mock</button>
      </div>`;
    notify('Mock submitted successfully.', true);
  } catch (err) {
    notify('Mock submission failed: ' + err.message);
  }
}

async function progressPage(main) {
  if (!state.user) return authPage(main, 'login');
  main.innerHTML = pageTitle('My Progress','Loading your academic progress…');
  try {
    const data = await api('/api/progress');
    const rows = Array.isArray(data) ? data : (data?.progress || data?.results || []);
    main.innerHTML = pageTitle('My Progress','Your practice and mock performance.') + `
      <div class="card">
        ${rows.length ? `<div style="overflow:auto"><table><thead><tr><th>Course</th><th>Score</th><th>Attempts</th></tr></thead><tbody>
          ${rows.map(r=>`<tr><td>${esc(r.course_code || r.code || r.course || '')}</td><td>${esc(r.score ?? r.percentage ?? '')}</td><td>${esc(r.attempts ?? r.count ?? '')}</td></tr>`).join('')}
        </tbody></table></div>` : '<p>No progress records yet.</p>'}
      </div>`;
  } catch (err) {
    main.innerHTML = pageTitle('My Progress') + `<div class="card bad">${esc(err.message)}</div>`;
  }
}

async function leaderboardPage(main) {
  main.innerHTML = pageTitle('Leaderboard','Loading leaderboard…');
  try {
    const data = await api('/api/leaderboard');
    const rows = Array.isArray(data) ? data : (data?.leaderboard || data?.results || []);
    main.innerHTML = pageTitle('Leaderboard','Top performers.') + `
      <div class="card">
        ${rows.length ? `<div style="overflow:auto"><table><thead><tr><th>#</th><th>Name</th><th>Score</th></tr></thead><tbody>
        ${rows.map((r,i)=>`<tr><td>${i+1}</td><td>${esc(r.name || r.full_name || '')}</td><td>${esc(r.score ?? r.points ?? r.percentage ?? '')}</td></tr>`).join('')}
        </tbody></table></div>` : '<p>No leaderboard records yet.</p>'}
      </div>`;
  } catch (err) {
    main.innerHTML = pageTitle('Leaderboard') + `<div class="card bad">${esc(err.message)}</div>`;
  }
}

function bookmarkKey() {
  const identity = state.user?.id ?? state.user?.email ?? 'guest';
  return `FTH_BOOKMARKS_${String(identity).toLowerCase()}`;
}

function getBookmarks() {
  try {
    const value = JSON.parse(localStorage.getItem(bookmarkKey()) || '[]');
    return Array.isArray(value) ? value : [];
  } catch { return []; }
}

function isBookmarked(resource) {
  const key = String(resource.id ?? resource.url ?? resource.link ?? resource.title ?? '');
  return getBookmarks().some(item => String(item.key) === key);
}

function toggleBookmark(index) {
  const resource = state.resources[index];
  if (!resource) return;
  const key = String(resource.id ?? resource.url ?? resource.link ?? resource.title ?? '');
  let saved = getBookmarks();
  if (saved.some(item => String(item.key) === key)) {
    saved = saved.filter(item => String(item.key) !== key);
    notify('Bookmark removed.');
  } else {
    saved.push({ key, title: resource.title || resource.name || 'Resource', url: resource.url || resource.link || '', description: resource.description || '' });
    notify('Resource bookmarked.', true);
  }
  localStorage.setItem(bookmarkKey(), JSON.stringify(saved));
  if (state.page === 'resources') resourcesPage($('main'));
  if (state.page === 'bookmarks') bookmarksPage($('main'));
}

function resourcesPage(main) {
  const q = state.resourceQuery.toLowerCase().trim();
  const filtered = state.resources.map((r,index)=>({r,index})).filter(({r}) =>
    `${r.title || r.name || ''} ${r.description || ''}`.toLowerCase().includes(q));
  main.innerHTML = pageTitle('Study Resources','Search and save useful learning materials.') + `
    <div class="card">
      <input id="resourceSearch" type="search" value="${esc(state.resourceQuery)}" placeholder="Search by title or description" oninput="searchResources(this.value)">
      <p class="muted">${filtered.length} of ${state.resources.length} resource(s)</p>
    </div>
    <div class="grid">
      ${filtered.length ? filtered.map(({r,index})=>`
        <article class="card">
          <h3>${esc(r.title || r.name || 'Resource')}</h3><p>${esc(r.description || '')}</p>
          <div class="row" style="gap:8px;flex-wrap:wrap">
            ${r.url || r.link ? `<a class="btn primary" href="${esc(r.url || r.link)}" target="_blank" rel="noopener noreferrer">Open Resource</a>` : '<span class="muted">No link provided</span>'}
            <button class="btn" onclick="toggleBookmark(${index})">${isBookmarked(r) ? '★ Saved' : '☆ Save'}</button>
          </div>
        </article>`).join('') : '<div class="card">No matching resources found.</div>'}
    </div>`;
}

function searchResources(value) {
  state.resourceQuery = String(value || '');
  const cursor = $('resourceSearch')?.selectionStart ?? state.resourceQuery.length;
  resourcesPage($('main'));
  const input = $('resourceSearch');
  if (input) { input.focus(); input.setSelectionRange(cursor,cursor); }
}

function bookmarksPage(main) {
  const saved = getBookmarks();
  main.innerHTML = pageTitle('Saved Resources','Your bookmarks are stored on this device and browser.') + `
    <div class="grid">${saved.length ? saved.map((r,i)=>`
      <article class="card"><h3>${esc(r.title)}</h3><p>${esc(r.description)}</p>
      <div class="row" style="gap:8px;flex-wrap:wrap">${r.url ? `<a class="btn primary" href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">Open Resource</a>` : ''}
      <button class="btn" onclick="removeBookmark(${i})">Remove</button></div></article>
    `).join('') : '<div class="card">You have not saved any resources yet. Open Resources and select ☆ Save.</div>'}</div>`;
}

function removeBookmark(index) {
  const saved = getBookmarks();
  saved.splice(index,1);
  localStorage.setItem(bookmarkKey(),JSON.stringify(saved));
  bookmarksPage($('main'));
  notify('Bookmark removed.');
}

async function tutorPage(main) {
  if (!state.user) return authPage(main,'login');
  main.innerHTML = `
    <div class="card">
      <h2>AI Tutor</h2>
      <p class="muted">Ask a Food Technology academic question.</p>
      <form class="form" onsubmit="askTutor(event)">
        <textarea id="tutorQuestion" rows="5" placeholder="Ask your question…" required></textarea>
        <button class="btn primary">Ask Tutor</button>
      </form>
      <div id="tutorAnswer"></div>
    </div>`;
}

async function askTutor(e) {
  e.preventDefault();
  const box = $('tutorAnswer');
  box.innerHTML = '<div class="card">Thinking…</div>';
  try {
    const data = await api('/api/tutor', {method:'POST',body:{message:$('tutorQuestion').value.trim()}});
    box.innerHTML = `<div class="card"><h3>Answer</h3><p>${esc(data?.answer || data?.response || data?.message || JSON.stringify(data))}</p></div>`;
  } catch (err) {
    box.innerHTML = `<div class="card bad">${esc(err.message)}</div>`;
  }
}

/* ---------- ADMIN ---------- */

function isAdmin() {
  return !!state.user && (state.user.is_admin || state.user.role === 'admin');
}

async function adminPage(main) {
  if (!isAdmin()) {
    main.innerHTML = pageTitle('Admin') + '<div class="card bad">Admin access required.</div>';
    return;
  }
  main.innerHTML = pageTitle('Admin Dashboard','Loading dashboard…');
  try {
    const data = await api('/api/admin/stats');
    main.innerHTML = `
      <div class="grid">
        ${Object.entries(data || {}).map(([k,v])=>`
          <div class="card"><h3>${esc(k.replaceAll('_',' '))}</h3><div style="font-size:2rem"><b>${esc(v)}</b></div></div>
        `).join('')}
      </div>
      <div class="card">
        <h3>Administration</h3>
        <div class="row" style="gap:8px;flex-wrap:wrap">
          <button class="btn" onclick="studentsPanel()">Students</button>
          <button class="btn" onclick="questionPanel()">Manage Questions</button>
          <button class="btn" onclick="coursePanel()">Manage Content</button>
          <button class="btn" onclick="announcementPanel()">Post Announcement</button>
          <button class="btn" onclick="resourcePanel()">Resources</button>
        </div>
      </div>
      <div id="adminPanel"></div>`;
  } catch (err) {
    main.innerHTML = pageTitle('Admin Dashboard') + `<div class="card bad">${esc(err.message)}</div>`;
  }
}

async function studentsPanel() {
  const panel = $('adminPanel');
  if (!panel) return;
  panel.innerHTML = '<div class="card">Loading students…</div>';
  try {
    const data = await api('/api/admin/students');
    const rows = Array.isArray(data) ? data : (data?.students || data?.results || []);
    panel.innerHTML = `
      <div class="card">
        <h3>Students</h3>
        <input id="studentSearch" placeholder="Search name, email or matric" oninput="searchStudents()">
        <div id="studentTable" style="overflow:auto;margin-top:10px"></div>
      </div>`;
    renderStudents(rows);
  } catch (err) {
    panel.innerHTML = `<div class="card bad">${esc(err.message)}</div>`;
  }
}

let adminStudents = [];

function renderStudents(rows) {
  adminStudents = rows || [];
  const box = $('studentTable');
  if (!box) return;
  box.innerHTML = `<table><thead><tr><th>Name</th><th>Email</th><th>Level</th><th>Matric</th><th></th></tr></thead><tbody>
    ${adminStudents.map(s=>`<tr>
      <td>${esc(s.name || s.full_name || '')}</td>
      <td>${esc(s.email || '')}</td>
      <td>${esc(s.level || '')}</td>
      <td>${esc(s.matric_no || '')}</td>
      <td><button class="btn" onclick="studentDetail(${Number(s.id)})">View</button></td>
    </tr>`).join('')}
  </tbody></table>`;
}

function searchStudents() {
  const q = ($('studentSearch')?.value || '').toLowerCase();
  renderStudents(adminStudents.filter(s => JSON.stringify(s).toLowerCase().includes(q)));
}

async function studentDetail(id) {
  const panel = $('adminPanel');
  try {
    const s = await api('/api/admin/students/' + id);
    panel.innerHTML = `<div class="card">
      <button class="btn" onclick="studentsPanel()">← Back</button>
      <h3>${esc(s.name || s.full_name || 'Student')}</h3>
      <p>Email: ${esc(s.email || '')}</p>
      <p>Level: ${esc(s.level || '')}</p>
      <p>Matric: ${esc(s.matric_no || '')}</p>
      <pre style="white-space:pre-wrap">${esc(JSON.stringify(s,null,2))}</pre>
    </div>`;
  } catch (err) {
    notify(err.message);
  }
}

function questionPanel() {
  const panel = $('adminPanel');
  if (!panel) return;
  panel.innerHTML = `
    <div class="card">
      <h3>Add Question</h3>
      <form class="form" onsubmit="addQuestion(event)">
        <select id="qc" onchange="updateQuestionTopics()">
          ${state.courses.map(c=>`<option value="${c.id}">${esc(c.code)} — ${esc(c.title)}</option>`).join('')}
        </select>
        <select id="qt" required></select>
        <textarea id="qq" placeholder="Question" required></textarea>
        <input id="qa" placeholder="Option A" required>
        <input id="qb" placeholder="Option B" required>
        <input id="qcc" placeholder="Option C" required>
        <input id="qd" placeholder="Option D" required>
        <select id="qans">
          <option value="0">Correct: A</option><option value="1">Correct: B</option>
          <option value="2">Correct: C</option><option value="3">Correct: D</option>
        </select>
        <textarea id="qe" placeholder="Explanation"></textarea>
        <select id="qdiff"><option>easy</option><option selected>medium</option><option>hard</option></select>
        <button class="btn primary">Add Question</button>
      </form>
    </div>

    <div class="card">
      <h3>Bulk CSV Upload</h3>
      <input id="csv" type="file" accept=".csv,text/csv">
      <button class="btn" onclick="uploadCSV()">Upload CSV</button>
      <p class="muted small">Use the project's questions CSV template. The import report shows how many rows were added and any row-level errors.</p>
      <div id="csvImportReport" aria-live="polite"></div>
    </div>

    <div class="card">
      <h3>Generate Questions from PDF or Word Document</h3>
      <p class="muted small">Upload a PDF or DOCX containing question stems, an answer key, or course content. The Hub extracts the text, asks the AI tutor to create four-option MCQs, and saves valid questions to the selected course topic.</p>
      <form class="form" onsubmit="uploadQuestionDocument(event)">
        <label for="docQuestionCourse">Course</label>
        <select id="docQuestionCourse" onchange="updateDocumentQuestionTopics()" required>
          ${state.courses.map(c=>`<option value="${Number(c.id)}">${esc(c.code)} — ${esc(c.title)}</option>`).join('')}
        </select>
        <label for="docQuestionTopic">Topic</label>
        <select id="docQuestionTopic" required></select>
        <label for="questionDocument">Question document (PDF or DOCX)</label>
        <input id="questionDocument" type="file" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" required>
        <label for="docQuestionCount">Number of questions to generate</label>
        <select id="docQuestionCount">
          <option value="5">5 questions</option>
          <option value="10" selected>10 questions</option>
          <option value="15">15 questions</option>
          <option value="20">20 questions</option>
          <option value="30">30 questions</option>
        </select>
        <label for="docQuestionDifficulty">Difficulty</label>
        <select id="docQuestionDifficulty">
          <option value="easy">Easy</option>
          <option value="medium" selected>Medium</option>
          <option value="hard">Hard</option>
          <option value="mixed">Mixed difficulty</option>
        </select>
        <button class="btn primary" id="generateDocumentQuestionsButton" ${state.courses.length?'':'disabled'}>Generate and Add Questions</button>
      </form>
      <div id="documentQuestionReport" aria-live="polite"></div>
    </div>

    <div class="card">
      <h3>Question Bank</h3>
      <input id="adminQuestionSearch" placeholder="Search questions" oninput="filterAdminQuestions()">
      <div id="adminQuestionList"></div>
    </div>`;
  updateQuestionTopics();
  updateDocumentQuestionTopics();
  loadAdminQuestions();
}

function updateDocumentQuestionTopics() {
  const courseId = $('docQuestionCourse')?.value;
  const course = state.courses.find(c => String(c.id) === String(courseId));
  const select = $('docQuestionTopic');
  if (!select) return;
  const topics = Array.isArray(course?.topics) ? course.topics : [];
  select.innerHTML = topics.map(t =>
    `<option value="${Number(t.id)}">${esc(t.title || t.name || 'Topic')}</option>`
  ).join('');
  if (!topics.length) {
    select.innerHTML = '<option value="">Add a topic to this course first</option>';
  }
  select.disabled = !topics.length;
  const button = $('generateDocumentQuestionsButton');
  if (button) button.disabled = !topics.length;
}
function updateQuestionTopics() {
  const c = state.courses.find(x => String(x.id) === String($('qc')?.value));
  const select = $('qt');
  if (!select) return;
  const topics = Array.isArray(c?.topics) ? c.topics : [];
  select.innerHTML = topics.map(t=>`<option value="${esc(t.id ?? t.title ?? t.name)}">${esc(t.title || t.name || t)}</option>`).join('');
}

let adminQuestions = [];

async function loadAdminQuestions() {
  try {
    const data = await api('/api/admin/questions');
    adminQuestions = Array.isArray(data) ? data : (data?.questions || data?.results || []);
    filterAdminQuestions();
  } catch (err) {
    const box = $('adminQuestionList');
    if (box) box.innerHTML = `<p class="bad">${esc(err.message)}</p>`;
  }
}

function filterAdminQuestions() {
  const q = ($('adminQuestionSearch')?.value || '').toLowerCase();
  const rows = adminQuestions.filter(x => JSON.stringify(x).toLowerCase().includes(q));
  const box = $('adminQuestionList');
  if (!box) return;
  box.innerHTML = rows.length ? rows.map(x=>`
    <div class="card">
      <b>${esc(x.question)}</b>
      <p class="muted">${esc(x.course_code || x.course || '')} ${esc(x.topic_title || x.topic || '')}</p>
      <button class="btn" onclick="deleteQuestion(${Number(x.id)})">Delete</button>
    </div>`).join('') : '<p>No questions found.</p>';
}

async function addQuestion(e) {
  e.preventDefault();
  try {
    const c = state.courses.find(x => String(x.id) === String($('qc').value));
    const selectedTopic = $('qt').value;
    const topic = (c?.topics || []).find(t => String(t.id ?? t.title ?? t.name) === String(selectedTopic));
    if (!topic) throw new Error('Topic not found under selected course.');

    await api('/api/admin/questions', {
      method:'POST',
      body:{
        course_id:Number(c.id),
        topic_id:Number(topic.id),
        question:$('qq').value.trim(),
        option_a:$('qa').value.trim(),
        option_b:$('qb').value.trim(),
        option_c:$('qcc').value.trim(),
        option_d:$('qd').value.trim(),
        correct_answer:Number($('qans').value),
        explanation:$('qe').value.trim(),
        difficulty:$('qdiff').value
      }
    });
    notify('Question added successfully.', true);
    $('qq').value = $('qa').value = $('qb').value = $('qcc').value = $('qd').value = $('qe').value = '';
    loadAdminQuestions();
  } catch (err) {
    notify(err.message);
  }
}

async function deleteQuestion(id) {
  if (!confirm('Delete this question?')) return;
  try {
    await api('/api/admin/questions/' + id, {method:'DELETE'});
    notify('Question deleted.', true);
    loadAdminQuestions();
  } catch (err) {
    notify(err.message);
  }
}

async function uploadCSV() {
  const file = $('csv')?.files?.[0];
  if (!file) return notify('Choose a CSV file first.');
  if (!file.name.toLowerCase().endsWith('.csv')) return notify('Please choose a .csv file.');

  const button = document.querySelector('[onclick="uploadCSV()"]');
  const originalLabel = button?.textContent;
  if (button) { button.disabled = true; button.textContent = 'Importing questions…'; }

  try {
    const form = new FormData();
    form.append('file', file);
    const data = await api('/api/admin/questions/import', {
      method:'POST', body:form, timeoutMs:120000
    });

    const added = Number(data?.added ?? data?.imported ?? data?.success_count ?? 0);
    const errors = Array.isArray(data?.errors) ? data.errors : [];
    const rejected = Number(data?.rejected ?? data?.error_count ?? errors.length);
    const summary = `CSV import finished: ${added} question(s) added; ${rejected} row(s) rejected.`;
    const report = $('csvImportReport');
    if (report) {
      report.className = 'card ' + (rejected ? 'bad' : 'good');
      report.innerHTML = `<b>${esc(summary)}</b>` +
        (errors.length ? `<details open><summary>View ${errors.length} import error(s)</summary><ol>${errors.map(item => `<li>Row ${esc(item.row ?? '?')}: ${esc(item.error ?? item.message ?? 'Invalid row')}</li>`).join('')}</ol></details>` : '') +
        (!errors.length && rejected ? '<p>The server reported rejected rows but did not provide row-level details.</p>' : '');
    }
    notify(summary, added > 0 && rejected === 0);
    if (added > 0) await loadAdminQuestions();
  } catch (err) {
    const report = $('csvImportReport');
    if (report) { report.className = 'card bad'; report.textContent = err.message; }
    notify(err.message);
  } finally {
    if (button) { button.disabled = false; button.textContent = originalLabel || 'Upload CSV'; }
  }
}
function splitDocumentForQuestionGeneration(sourceText, maxChunks = 4, chunkSize = 6500) {
  const text = String(sourceText || '').replace(/\r/g, '').trim();
  if (!text) return [];
  if (text.length <= chunkSize) return [text];

  const chunks = [];
  const count = Math.min(maxChunks, Math.ceil(text.length / chunkSize));
  for (let i = 0; i < count; i++) {
    const centre = count === 1 ? 0 : i / (count - 1);
    let start = Math.max(0, Math.min(text.length - chunkSize, Math.round(centre * (text.length - chunkSize))));
    let end = Math.min(text.length, start + chunkSize);
    if (start > 0) {
      const boundary = text.indexOf('\n', start + chunkSize - 350);
      if (boundary > start + chunkSize - 350 && boundary < start + chunkSize + 350) {
        end = Math.min(text.length, boundary + 1);
      }
    }
    chunks.push(text.slice(start, end));
  }
  return chunks;
}

function parseGeneratedQuestionPayload(answer) {
  let raw = String(answer || '').trim();
  raw = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    const firstArray = raw.indexOf('[');
    const lastArray = raw.lastIndexOf(']');
    const firstObject = raw.indexOf('{');
    const lastObject = raw.lastIndexOf('}');
    if (firstArray >= 0 && lastArray > firstArray) {
      parsed = JSON.parse(raw.slice(firstArray, lastArray + 1));
    } else if (firstObject >= 0 && lastObject > firstObject) {
      parsed = JSON.parse(raw.slice(firstObject, lastObject + 1));
    } else {
      throw new Error('The AI response was not valid JSON. No questions were added; please try again.');
    }
  }

  const rows = Array.isArray(parsed) ? parsed : parsed?.questions;
  if (!Array.isArray(rows)) {
    throw new Error('The AI response did not contain a questions array. No questions were added.');
  }
  return rows;
}

function normaliseGeneratedQuestion(item, courseId, topicId, difficulty) {
  const sourceOptions = Array.isArray(item?.options) ? item.options : null;
  const options = sourceOptions
    ? sourceOptions.map(x => typeof x === 'object' ? (x.text ?? x.label ?? x.value ?? '') : x)
    : [item?.option_a, item?.option_b, item?.option_c, item?.option_d];

  if (options.length < 4) return null;
  const cleanOptions = options.slice(0, 4).map(x => String(x ?? '').trim());
  if (cleanOptions.some(x => !x)) return null;
  if (new Set(cleanOptions.map(x => x.toLowerCase())).size !== 4) return null;

  let correct = item?.correct_answer ?? item?.answer_index ?? item?.correct_option;
  if (typeof correct === 'string') {
    const value = correct.trim().toUpperCase();
    if (/^[A-D]$/.test(value)) correct = value.charCodeAt(0) - 65;
    else {
      const match = cleanOptions.findIndex(x => x.toLowerCase() === value.toLowerCase());
      if (match >= 0) correct = match;
    }
  }
  correct = Number(correct);
  const question = String(item?.question ?? item?.stem ?? item?.text ?? '').trim();
  if (!question || !Number.isInteger(correct) || correct < 0 || correct > 3) return null;

  return {
    course_id:Number(courseId),
    topic_id:Number(topicId),
    question,
    option_a:cleanOptions[0],
    option_b:cleanOptions[1],
    option_c:cleanOptions[2],
    option_d:cleanOptions[3],
    correct_answer:correct,
    explanation:String(item?.explanation ?? item?.rationale ?? '').trim(),
    difficulty:difficulty === 'mixed'
      ? String(item?.difficulty || 'medium').toLowerCase()
      : difficulty
  };
}

function renderDocumentQuestionReport(report, savedQuestions, failedQuestions, extractedCharacters) {
  if (!report) return;
  const count = savedQuestions.length;
  report.className = 'card ' + (count ? 'good' : 'bad');
  report.innerHTML = `
    <h4>${count} question(s) added to the question bank</h4>
    <p>${Number(extractedCharacters).toLocaleString()} characters extracted from the document.</p>
    ${failedQuestions ? `<p>${failedQuestions} question(s) could not be saved because the AI output was incomplete or the server rejected them.</p>` : ''}
    ${count ? `<details><summary>Review generated questions</summary>
      <ol>${savedQuestions.map(q => `<li><b>${esc(q.question)}</b>
        <ul>${[q.option_a,q.option_b,q.option_c,q.option_d].map((o,i)=>`<li>${String.fromCharCode(65+i)}. ${esc(o)}${q.correct_answer===i?' ✓':''}</li>`).join('')}</ul>
        ${q.explanation?`<p class="muted">${esc(q.explanation)}</p>`:''}
      </li>`).join('')}</ol></details>` : '<p>No valid questions were saved. Check the document and try again.</p>'}`;
}

async function uploadQuestionDocument(e) {
  e.preventDefault();
  if (!isAdmin()) return notify('Admin access is required to upload question documents.');

  const file = $('questionDocument')?.files?.[0];
  const courseId = Number($('docQuestionCourse')?.value);
  const topicId = Number($('docQuestionTopic')?.value);
  const count = Number($('docQuestionCount')?.value || 10);
  const difficulty = $('docQuestionDifficulty')?.value || 'medium';
  const button = $('generateDocumentQuestionsButton');
  const report = $('documentQuestionReport');

  if (!file) return notify('Choose a PDF or DOCX file first.');
  if (!/\.(pdf|docx)$/i.test(file.name)) return notify('Only PDF and DOCX files are supported. Save older .doc files as .docx first.');
  if (file.size > 20 * 1024 * 1024) return notify('Maximum document size is 20 MB.');
  if (!courseId || !topicId) return notify('Select both a course and a topic.');
  if (!Number.isInteger(count) || count < 1 || count > 30) return notify('Choose between 1 and 30 questions.');

  const originalLabel = button?.textContent || 'Generate and Add Questions';
  if (button) { button.disabled = true; button.textContent = 'Uploading document…'; }
  if (report) {
    report.className = 'card';
    report.textContent = 'Uploading and extracting the document…';
  }

  try {
    const form = new FormData();
    form.append('file', file);
    const uploadPath = `/api/admin/course-materials/upload?course_id=${encodeURIComponent(courseId)}&topic_id=${encodeURIComponent(topicId)}`;
    const uploaded = await api(uploadPath, {method:'POST', body:form, timeoutMs:120000});
    if (!uploaded?.id) throw new Error('The document was uploaded, but the server did not return a material ID.');

    if (report) report.textContent = 'Document extracted. Retrieving its text and generating multiple-choice questions with the AI tutor…';
    const material = await api(`/api/course-materials/${Number(uploaded.id)}`, {timeoutMs:60000});
    const sourceText = String(material?.text || '');
    if (!sourceText.trim()) throw new Error('No readable text was extracted. Scanned PDFs may require OCR before they can be used.');

    const chunks = splitDocumentForQuestionGeneration(sourceText);
    if (!chunks.length) throw new Error('The uploaded document contains no extractable text.');

    const baseCount = Math.floor(count / chunks.length);
    const remainder = count % chunks.length;
    const generated = [];

    for (let i = 0; i < chunks.length; i++) {
      const requested = baseCount + (i < remainder ? 1 : 0);
      if (!requested) continue;
      if (button) button.textContent = `Generating questions ${i + 1}/${chunks.length}…`;
      const prompt = `You are preparing a high-quality university question bank for ${state.courses.find(c=>Number(c.id)===courseId)?.code || 'the selected course'}.
Course topic: ${state.courses.find(c=>Number(c.id)===courseId)?.topics?.find(t=>Number(t.id)===topicId)?.title || 'Selected topic'}.
Source document: ${file.name}.
Batch ${i + 1} of ${chunks.length}. Generate exactly ${requested} multiple-choice questions from this document excerpt.

RULES:
1. If the excerpt contains existing questions, preserve their meaning and wording as closely as possible. If it contains questions without options, create three plausible distractors.
2. If it contains notes or explanatory material rather than question stems, create questions strictly from facts stated in the excerpt.
3. Use an answer key in the source if one is present. Otherwise select a correct answer only when it is clearly supported by the source. Do not invent facts.
4. Every question must have exactly four distinct options (A–D) and exactly one correct answer.
5. Make distractors plausible, technically sound and similar in style. Avoid "all of the above" and "none of the above".
6. Include a concise explanation showing why the correct answer is correct.
7. Difficulty requested: ${difficulty}. If "mixed", vary easy, medium and hard.
8. Do not repeat questions from other batches. Return JSON only: no Markdown fences, preamble or commentary.

Required JSON schema:
{"questions":[{"question":"...","option_a":"...","option_b":"...","option_c":"...","option_d":"...","correct_answer":0,"explanation":"...","difficulty":"medium"}]}
The correct_answer must be a zero-based integer: 0 for A, 1 for B, 2 for C, 3 for D.

DOCUMENT EXCERPT:
${chunks[i]}`;

      const tutorResult = await api('/api/tutor', {
        method:'POST',
        timeoutMs:120000,
        body:{message:prompt, history:[], course_id:courseId, topic_id:topicId}
      });
      const answer = tutorResult?.answer ?? tutorResult?.response ?? '';
      if (!String(answer).trim()) throw new Error(`The AI tutor returned an empty response for batch ${i + 1}.`);
      generated.push(...parseGeneratedQuestionPayload(answer));
    }

    const normalised = generated
      .map(item => normaliseGeneratedQuestion(item, courseId, topicId, difficulty))
      .filter(Boolean);
    const valid = [];
    const seenStems = new Set();
    for (const question of normalised) {
      const key = question.question.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
      if (!key || seenStems.has(key)) continue;
      seenStems.add(key);
      valid.push(question);
    }
    if (!valid.length) throw new Error('The AI did not return any complete four-option questions. No questions were added.');

    const savedQuestions = [];
    let failedQuestions = generated.length - valid.length;
    for (let i = 0; i < valid.length; i += 3) {
      const batch = valid.slice(i, i + 3);
      const results = await Promise.allSettled(batch.map(question =>
        api('/api/admin/questions', {method:'POST', body:question, timeoutMs:45000})
      ));
      results.forEach((result, index) => {
        if (result.status === 'fulfilled') savedQuestions.push(batch[index]);
        else {
          failedQuestions++;
          console.warn('Question import failed:', result.reason);
        }
      });
      if (button) button.textContent = `Saving questions ${Math.min(i + 3, valid.length)}/${valid.length}…`;
    }

    renderDocumentQuestionReport(report, savedQuestions, failedQuestions, sourceText.length);
    if (savedQuestions.length) {
      await loadAdminQuestions();
      notify(`${savedQuestions.length} AI-generated question(s) added successfully.`, failedQuestions === 0);
    } else {
      notify('No generated questions could be saved. Check the report for details.');
    }
  } catch (err) {
    if (report) {
      report.className = 'card bad';
      report.textContent = `${err.message} The uploaded document may still be available under the course materials.`;
    }
    notify(`Document question generation failed: ${err.message}`);
  } finally {
    if (button) { button.disabled = false; button.textContent = originalLabel; }
  }
}

function coursePanel() {
  const panel=$('adminPanel');if(!panel)return;
  panel.innerHTML=`
    <div class="card"><h3>Course catalogue</h3><p class="fth-muted">The catalogue starts empty. Add only the courses and topics approved by the department.</p>
      <form class="form" onsubmit="addCourse(event)"><input id="courseCode" placeholder="Course code" required><input id="courseTitle" placeholder="Course title" required><input id="courseLevel" placeholder="Level e.g. 200 Level" value="200 Level"><textarea id="courseDescription" placeholder="Course description (optional)"></textarea><button class="btn primary">Add Course</button></form>
      <button class="btn danger" style="margin-top:12px" onclick="clearCourseCatalogue()">Remove all courses, topics, questions and shared course materials</button></div>
    <div class="card"><h3>Add topic</h3><form class="form" onsubmit="addTopic(event)"><select id="topicCourse" required>${state.courses.map(c=>`<option value="${c.id}">${esc(c.code)} — ${esc(c.title)}</option>`).join('')}</select><input id="topicTitle" placeholder="Topic title" required><button class="btn primary" ${state.courses.length?'':'disabled'}>Add Topic</button></form></div>
    <div class="card"><h3>Upload course materials for all students</h3><p class="fth-muted">Upload PDF, DOCX or PPTX notes. The server extracts the text and, when the AI service is configured, immediately creates key points, explanations, important terms and review questions organised topic by topic.</p>
      <form class="form" onsubmit="uploadSharedCourseMaterial(event)"><label>Course</label><select id="sharedMaterialCourse" required onchange="updateSharedMaterialTopics()">${state.courses.map(c=>`<option value="${Number(c.id)}">${esc(c.code)} — ${esc(c.title)}</option>`).join('')}</select><label>Specific topic (optional)</label><select id="sharedMaterialTopic"><option value="">Let AI organise the material into topics</option></select><label>Material file</label><input id="sharedMaterialFile" type="file" accept=".pdf,.docx,.pptx" required><button class="btn primary" ${state.courses.length?'':'disabled'}>Upload and extract key points</button></form><div id="sharedMaterialStatus"></div></div>`;
  updateSharedMaterialTopics();
}
function updateSharedMaterialTopics(){const cid=Number($('sharedMaterialCourse')?.value||0);const c=state.courses.find(x=>Number(x.id)===cid);const sel=$('sharedMaterialTopic');if(!sel)return;sel.innerHTML='<option value="">Let AI organise the material into topics</option>'+(c?.topics||[]).map(t=>`<option value="${Number(t.id)}">${esc(t.title)}</option>`).join('');}
async function clearCourseCatalogue(){if(!confirm('This permanently removes ALL courses, topics, question-bank questions and shared course materials. Historical student attempts remain but will no longer be linked to courses. Continue?'))return;try{await api('/api/admin/catalogue',{method:'DELETE'});await boot();coursePanel();notify('The course catalogue is now empty.',true);}catch(err){notify('Could not clear catalogue: '+err.message);}}
async function uploadSharedCourseMaterial(e){e.preventDefault();const file=$('sharedMaterialFile')?.files?.[0];if(!file)return notify('Choose a document first.');if(file.size>20*1024*1024)return notify('Maximum file size is 20 MB.');const status=$('sharedMaterialStatus');if(status)status.innerHTML='<p>Uploading and extracting document…</p>';const form=new FormData();form.append('file',file);const cid=$('sharedMaterialCourse').value;const tid=$('sharedMaterialTopic').value;let path='/api/admin/course-materials/upload?course_id='+encodeURIComponent(cid);if(tid)path+='&topic_id='+encodeURIComponent(tid);try{const result=await api(path,{method:'POST',body:form,timeoutMs:120000});try{const refreshed=await api('/api/bootstrap');state.courses=Array.isArray(refreshed?.courses)?refreshed.courses:state.courses;}catch{}if(status)status.innerHTML=`<div class="card"><b>${esc(result.filename)}</b><p>${Number(result.characters_extracted)||0} characters extracted.</p><p>${esc(result.message||'Processing complete.')}</p>${result.key_points?.length?`<h4>Key points generated</h4><ul>${result.key_points.map(x=>`<li>${esc(x)}</li>`).join('')}</ul>`:''}</div>`;notify('Course material uploaded.',true);}catch(err){if(status)status.innerHTML=`<div class="card bad">${esc(err.message)}</div>`;notify('Upload failed: '+err.message);}}

async function addCourse(e) {
  e.preventDefault();
  try {
    await api('/api/admin/courses',{method:'POST',body:{
      code:$('courseCode').value.trim(), title:$('courseTitle').value.trim(),
      level:$('courseLevel').value.trim(), description:$('courseDescription').value.trim()
    }});
    notify('Course added.',true);
    await boot();
    coursePanel();
  } catch(err) { notify(err.message); }
}

async function addTopic(e) {
  e.preventDefault();
  try {
    await api('/api/admin/topics',{method:'POST',body:{
      course_id:Number($('topicCourse').value), title:$('topicTitle').value.trim()
    }});
    notify('Topic added.',true);
    await boot();
    coursePanel();
  } catch(err) { notify(err.message); }
}

function announcementPanel() {
  const panel = $('adminPanel');
  if (!panel) return;
  panel.innerHTML = `
    <div class="card">
      <h3>Post Announcement</h3>
      <form class="form" onsubmit="postAnnouncement(event)">
        <input id="annTitle" placeholder="Title" required>
        <textarea id="annBody" placeholder="Announcement" required></textarea>
        <button class="btn primary">Post Announcement</button>
      </form>
    </div>
    <div class="card">
      <h3>Existing Announcements</h3>
      <div id="announcementList"></div>
    </div>`;
  renderAdminAnnouncements();
}

function renderAdminAnnouncements() {
  const box = $('announcementList');
  if (!box) return;
  box.innerHTML = state.announcements.map(a=>`
    <div class="card">
      <b>${esc(a.title || '')}</b>
      <p>${esc(a.body || a.message || '')}</p>
      ${a.id ? `<button class="btn" onclick="deleteAnnouncement(${Number(a.id)})">Delete</button>` : ''}
    </div>`).join('') || '<p>No announcements.</p>';
}

async function postAnnouncement(e) {
  e.preventDefault();
  try {
    await api('/api/admin/announcements',{method:'POST',body:{
      title:$('annTitle').value.trim(), body:$('annBody').value.trim()
    }});
    notify('Announcement posted.',true);
    await boot();
    announcementPanel();
  } catch(err) { notify(err.message); }
}

async function deleteAnnouncement(id) {
  if (!confirm('Delete this announcement?')) return;
  try {
    await api('/api/admin/announcements/' + id,{method:'DELETE'});
    await boot();
    announcementPanel();
    notify('Announcement deleted.',true);
  } catch(err) { notify(err.message); }
}

function resourcePanel() {
  const panel = $('adminPanel');
  if (!panel) return;
  panel.innerHTML = `
    <div class="card">
      <h3>Add Resource</h3>
      <form class="form" onsubmit="addResource(event)">
        <input id="resTitle" placeholder="Title" required>
        <input id="resUrl" type="url" placeholder="https://..." required>
        <textarea id="resDesc" placeholder="Description"></textarea>
        <button class="btn primary">Add Resource</button>
      </form>
    </div>`;
}

async function addResource(e) {
  e.preventDefault();
  try {
    await api('/api/admin/resources',{method:'POST',body:{
      title:$('resTitle').value.trim(),
      url:$('resUrl').value.trim(),
      description:$('resDesc').value.trim()
    }});
    notify('Resource added.',true);
    await boot();
    resourcePanel();
  } catch(err) { notify(err.message); }
}

async function deleteResource(id) {
  if (!confirm('Delete this resource?')) return;
  try {
    await api('/api/admin/resources/' + id,{method:'DELETE'});
    await boot();
    resourcePanel();
  } catch(err) { notify(err.message); }
}

function loadPage(name) {
  go(name);
}

async function go(name) {
  stopMockTimer();
  state.page = name;
  shell();
  const main = $('main');
  if (!main) return;

  if (name === 'home') return homePage(main);
  if (name === 'auth') return authPage(main,'login');
  if (name === 'courses') return coursesPage(main);
  if (name === 'practice') return practicePage(main);
  if (name === 'mock') return mockPage(main);
  if (name === 'progress') return progressPage(main);
  if (name === 'leaderboard') return leaderboardPage(main);
  if (name === 'resources') return resourcesPage(main);
  if (name === 'bookmarks') return bookmarksPage(main);
  if (name === 'tutor') return tutorPage(main);
  if (name === 'admin') return adminPage(main);
  homePage(main);
}

async function boot() {
  // Public content is independent of authentication. A cold Render service may
  // need a moment to wake, so failures must not prevent the app shell rendering.
  try {
    const b = await api('/api/bootstrap');
    state.courses = Array.isArray(b?.courses) ? b.courses : [];
    state.announcements = Array.isArray(b?.announcements) ? b.announcements : [];
    state.resources = Array.isArray(b?.resources) ? b.resources : [];
    state.lastBootstrapError = null;
  } catch (err) {
    state.lastBootstrapError = err.message;
    console.warn('Bootstrap unavailable:', err);
  }

  if (token()) {
    try {
      const me = await api('/api/me');
      state.user = me?.user || me || null;
    } catch (err) {
      console.warn('Session check failed:', err);
      if (/401|unauthori[sz]ed|invalid token/i.test(err.message)) {
        localStorage.removeItem('FTH_TOKEN');
        state.user = null;
      }
    }
  }
}

async function startApp() {
  const app = $('app');
  if (!app) return;
  app.innerHTML = '<div class="loading">Connecting to FoodTech Academic Hub…</div>';
  await boot();
  go('home');
  if (state.lastBootstrapError) {
    notify('The hub opened, but course data could not load. Use Refresh or try again shortly.');
  }
}


/* ================================================================
   FOODTECH ACADEMIC HUB — FRONTEND ADVANCEMENT PACK
   Additive UI improvements; existing v1.0.2 API routes are retained.
   ================================================================ */

const HUB_UI = {
  courseQuery: '',
  attemptKey: () => 'FTH_ATTEMPTS_' + String(state.user?.id ?? state.user?.email ?? 'guest').toLowerCase(),
  practiceSaved: false,
  mockSaved: false,
  tutorHistoryKey: () => 'FTH_TUTOR_HISTORY_' + String(state.user?.id ?? state.user?.email ?? 'guest').toLowerCase()
};

function injectHubStyles() {
  if ($('fthAdvancedStyles')) return;
  const style = document.createElement('style');
  style.id = 'fthAdvancedStyles';
  style.textContent = `
    :root{--fth-accent:#7657d5;--fth-accent-2:#9b83ef;--fth-surface:rgba(127,127,127,.07);--fth-border:rgba(127,127,127,.22)}
    *{box-sizing:border-box}
    .container{width:min(1180px,calc(100% - 28px));margin:22px auto 90px}
    .topbar{position:sticky;top:0;z-index:50;backdrop-filter:blur(14px);overflow:visible}
    .topbar nav{max-width:100%;overflow-x:auto;flex-wrap:nowrap!important;padding:4px 0;scrollbar-width:thin}
    .topbar nav .btn{white-space:nowrap}
    .fth-hero{position:relative;overflow:hidden;padding:clamp(22px,4vw,42px);border:1px solid var(--fth-border);background:linear-gradient(125deg,rgba(118,87,213,.19),rgba(127,127,127,.06));}
    .fth-hero:after{content:'🎓';position:absolute;right:clamp(12px,4vw,48px);bottom:-25px;font-size:clamp(70px,12vw,145px);opacity:.10;pointer-events:none}
    .fth-eyebrow{font-size:.78rem;letter-spacing:.13em;text-transform:uppercase;font-weight:800;opacity:.72}
    .fth-stat-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin:16px 0}
    .fth-stat{padding:17px;border:1px solid var(--fth-border);border-radius:16px;background:var(--fth-surface);min-width:0}
    .fth-stat-click{display:block;width:100%;text-align:left;color:inherit;font:inherit;cursor:pointer;transition:transform .18s,border-color .18s,background .18s}
    .fth-stat-click:hover,.fth-stat-click:focus-visible{transform:translateY(-2px);border-color:var(--fth-accent-2);outline:2px solid transparent;background:rgba(118,87,213,.12)}
    .fth-stat-click:focus-visible,.fth-feature:focus-visible{outline:3px solid var(--fth-accent-2);outline-offset:3px}
    .fth-stat strong{display:block;font-size:clamp(1.45rem,3vw,2rem);margin:5px 0;overflow-wrap:anywhere}
    .fth-stat span{font-size:.88rem;opacity:.75}
    .fth-feature-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:13px}
    .fth-feature{border:1px solid var(--fth-border);border-radius:16px;padding:18px;background:var(--fth-surface);cursor:pointer;transition:transform .18s,border-color .18s}
    .fth-feature:hover{transform:translateY(-3px);border-color:var(--fth-accent-2)}
    .fth-feature .fth-icon{font-size:1.65rem}
    .fth-progress{height:9px;border-radius:99px;background:rgba(127,127,127,.18);overflow:hidden;margin:10px 0}
    .fth-progress>i{display:block;height:100%;border-radius:99px;background:linear-gradient(90deg,var(--fth-accent),var(--fth-accent-2));width:0;transition:width .25s}
    .fth-muted{opacity:.7;font-size:.9rem}
    .fth-course-search{display:grid;grid-template-columns:1fr auto;gap:10px;align-items:center}
    .fth-topic-list{display:flex;flex-wrap:wrap;gap:7px;margin-top:12px}
    .fth-topic{padding:7px 10px;border:1px solid var(--fth-border);border-radius:999px;font-size:.85rem}
    .fth-question-nav{display:flex;flex-wrap:wrap;gap:7px;margin:14px 0}
    .fth-question-nav button{width:38px;height:38px;border-radius:10px;border:1px solid var(--fth-border);background:var(--fth-surface);cursor:pointer}
    .fth-question-nav button.current{outline:2px solid var(--fth-accent)}
    .fth-question-nav button.answered{background:rgba(54,160,105,.17);border-color:rgba(54,160,105,.5)}
    .fth-option{width:100%;text-align:left;white-space:normal;line-height:1.45;padding:12px 14px}
    .fth-chart{display:flex;align-items:end;gap:10px;min-height:170px;padding:16px 8px 4px;border-bottom:1px solid var(--fth-border)}
    .fth-chart-col{flex:1;min-width:0;text-align:center;display:flex;flex-direction:column;justify-content:end;align-items:center;height:150px;gap:6px}
    .fth-chart-bar{width:min(42px,75%);min-height:3px;border-radius:8px 8px 2px 2px;background:linear-gradient(180deg,var(--fth-accent-2),var(--fth-accent));}
    .fth-chart-label{font-size:.72rem;opacity:.72;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:100%}
    .fth-tutor-thread{display:grid;gap:12px;margin:14px 0}
    .fth-chat{padding:13px 15px;border:1px solid var(--fth-border);border-radius:14px;max-width:92%;white-space:pre-wrap;overflow-wrap:anywhere}
    .fth-chat.user{margin-left:auto;background:rgba(118,87,213,.15)}
    .fth-chat.assistant{margin-right:auto;background:var(--fth-surface)}
    .fth-bottom-nav{display:none}
    .fth-empty{text-align:center;padding:28px 16px;border:1px dashed var(--fth-border);border-radius:15px;opacity:.8}
    .fth-section-head{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin:22px 0 10px}
    .fth-pill{display:inline-flex;padding:5px 9px;border-radius:99px;background:rgba(118,87,213,.14);font-size:.78rem}
    @media(max-width:760px){
      .fth-stat-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
      .fth-feature-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
      .topbar{position:relative}
      .topbar>div{align-items:flex-start!important}
      .topbar nav{padding-bottom:8px}
      .container{width:min(100% - 20px,680px);margin-top:14px}
    }
    @media(max-width:440px){
      .fth-feature-grid{grid-template-columns:1fr}
      .fth-course-search{grid-template-columns:1fr}
      .fth-stat{padding:13px}
      .fth-chat{max-width:100%}
    }
  `;
  document.head.appendChild(style);
}

function getLocalAttempts() {
  try {
    const data = JSON.parse(localStorage.getItem(HUB_UI.attemptKey()) || '[]');
    return Array.isArray(data) ? data : [];
  } catch { return []; }
}

function saveLocalAttempt(type, score, total, label = '') {
  const attempts = getLocalAttempts();
  attempts.push({type, score:Number(score)||0, total:Number(total)||0,
    percentage: total ? Math.round((Number(score)||0) / Number(total) * 100) : 0,
    label:String(label || ''), date:new Date().toISOString()});
  localStorage.setItem(HUB_UI.attemptKey(), JSON.stringify(attempts.slice(-100)));
}

function getAverageAttemptScore() {
  const rows = getLocalAttempts();
  if (!rows.length) return 0;
  return Math.round(rows.reduce((sum,x)=>sum+(Number(x.percentage)||0),0)/rows.length);
}

function homePage(main) {
  const user = state.user;
  const firstName = user?.name ? String(user.name).trim().split(/\s+/)[0] : '';
  const attempts = getLocalAttempts();
  const average = getAverageAttemptScore();
  const saved = getBookmarks().length;
  const features = [
    ['courses','📚','Course Library','Explore courses, topics and learning areas.'],
    ['practice','🧠','Question Practice','Build mastery with instant feedback and explanations.'],
    ['mock','⏱️','Mock Examination','Sit timed assessments under exam conditions.'],
    ['progress','📊','Performance Centre','Review scores, attempts and learning trends.'],
    ['tutor','✨','AI Study Tutor','Ask questions and get guided academic explanations.'],
    ['resources','📖','Resource Library','Discover and bookmark useful study materials.'],
    ['leaderboard','🏆','Leaderboard','See how students are performing.'],
    ['bookmarks','🔖','Saved Materials','Return to resources you have saved.']
  ];
  main.innerHTML = `
    <section class="card fth-hero">
      <div class="fth-eyebrow">Food Technology • Academic Excellence</div>
      <h1 style="font-size:clamp(1.8rem,5vw,3rem);margin:10px 0">${user ? `Welcome${firstName ? ', '+esc(firstName) : ' back'}!` : 'FoodTech Academic Hub'}</h1>
      <p style="max-width:650px;font-size:1.05rem">Your academic companion for learning, practising, assessing your understanding and tracking progress.</p>
      <div class="row" style="gap:9px;flex-wrap:wrap;margin-top:18px">
        <button class="btn primary" onclick="go('${user?'practice':'auth'}')">${user?'Start Learning':'Create Student Account'}</button>
        <button class="btn" onclick="go('courses')">Explore Courses</button>
      </div>
    </section>
    ${state.lastBootstrapError ? `<section class="card bad"><b>Connection notice</b><p>The learning interface is available, but some live course information could not be loaded. Check your connection and retry.</p><button class="btn primary" onclick="startApp()">Retry connection</button></section>` : ''}
    ${user ? `
      <div class="fth-section-head"><div><h2 style="margin:0">Your Learning Dashboard</h2><div class="fth-muted">A snapshot of your activity on this device.</div></div><span class="fth-pill">${esc(user.level || user.year || 'Student')}</span></div>
      <section class="fth-stat-grid" aria-label="Clickable learning statistics">
        <button type="button" class="fth-stat fth-stat-click" onclick="go('courses')" aria-label="Open course library">
          <span>Available courses</span><strong>${state.courses.length}</strong><span>Open course library →</span>
        </button>
        <button type="button" class="fth-stat fth-stat-click" onclick="go('progress')" aria-label="View practice and mock attempts">
          <span>Practice & mock attempts</span><strong>${attempts.length}</strong><span>View your activity →</span>
        </button>
        <button type="button" class="fth-stat fth-stat-click" onclick="go('progress')" aria-label="View your average score">
          <span>Average local score</span><strong>${average}%</strong><span>View performance →</span>
        </button>
        <button type="button" class="fth-stat fth-stat-click" onclick="go('bookmarks')" aria-label="Open saved resources">
          <span>Saved resources</span><strong>${saved}</strong><span>Open saved materials →</span>
        </button>
      </section>
      <section class="card"><div class="row" style="justify-content:space-between;gap:12px;flex-wrap:wrap"><div><h3 style="margin:0">Learning activity</h3><p class="fth-muted">${attempts.length ? 'Your latest recorded attempts.' : 'Complete a practice session or mock examination to start building your activity history.'}</p></div><button class="btn" onclick="go('progress')">View performance</button></div>
        ${attempts.length ? `<div class="fth-progress"><i style="width:${average}%"></i></div><b>${average}% average across ${attempts.length} local attempt(s)</b>` : ''}
      </section>
    ` : ''}
    <div class="fth-section-head"><div><h2 style="margin:0">Explore the Hub</h2><div class="fth-muted">Everything you need to study more effectively.</div></div></div>
    <section class="fth-feature-grid">${features.map(([page,icon,title,desc])=>`
      <article class="fth-feature" role="button" tabindex="0" onclick="go('${page}')" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();go('${page}')}">
        <div class="fth-icon">${icon}</div><h3 style="margin:9px 0 5px">${title}</h3><p class="fth-muted">${desc}</p><span class="fth-pill">Open section →</span>
      </article>`).join('')}</section>
    ${state.announcements.length ? `<div class="fth-section-head"><h2 style="margin:0">📢 Latest Announcements</h2><span class="fth-muted">${state.announcements.length} available</span></div>
      <section class="grid">${state.announcements.slice(0,4).map(a=>`<article class="card"><h3>${esc(a.title||'Announcement')}</h3><p>${esc(a.body||a.message||'')}</p>${a.created_at?`<small class="fth-muted">${esc(a.created_at)}</small>`:''}</article>`).join('')}</section>`:''}
  `;
}

async function refreshCourseCatalogue(showNotice = true) {
  try {
    const data = await api('/api/bootstrap', { timeoutMs: 45000 });
    if (!Array.isArray(data?.courses)) {
      throw new Error('The server responded, but its bootstrap response did not contain a courses list.');
    }
    state.courses = data.courses;
    if (Array.isArray(data.announcements)) state.announcements = data.announcements;
    if (Array.isArray(data.resources)) state.resources = data.resources;
    state.lastBootstrapError = null;
    if (state.page === 'courses') coursesPage($('main'));
    if (showNotice) notify(`Course catalogue refreshed: ${state.courses.length} course(s).`, true);
    return true;
  } catch (err) {
    state.lastBootstrapError = err.message;
    if (showNotice) notify(`Could not refresh courses: ${err.message}`);
    return false;
  }
}

function courseConnectionMessage(err) {
  const message = String(err?.message || err || 'Unknown connection error');
  if (/failed to fetch|networkerror|load failed|fetch failed/i.test(message)) {
    return 'The browser could not reach the Hub API. This is usually caused by the backend being asleep/unavailable, a CORS configuration issue, or an incorrect API deployment URL. The frontend cannot repair those server-side conditions by itself.';
  }
  return message;
}

function coursesPage(main) {
  const q = HUB_UI.courseQuery.toLowerCase().trim();
  const courses = state.courses.filter(c => `${c.code||''} ${c.title||''} ${c.level||''} ${c.description||''} ${(Array.isArray(c.topics)?c.topics:[]).map(t=>t.title||t.name||t).join(' ')}`.toLowerCase().includes(q));
  main.innerHTML = pageTitle('Course Library','Courses and learning materials are added by the department administrators.') + `
    <div class="card">
      <div class="fth-course-search">
        <input id="courseSearch" type="search" value="${esc(HUB_UI.courseQuery)}" placeholder="Search course code, title or topic" oninput="filterCourses(this.value)">
        <span class="fth-pill">${courses.length} / ${state.courses.length} courses</span>
      </div>
      <div class="row" style="gap:8px;flex-wrap:wrap;margin-top:10px">
        <button class="btn" type="button" onclick="refreshCourseCatalogue(true)">↻ Refresh courses</button>
        ${state.lastBootstrapError ? `<span class="fth-muted">Last connection issue: ${esc(courseConnectionMessage(state.lastBootstrapError))}</span>` : ''}
      </div>
    </div>
    <div class="grid">${courses.length ? courses.map(c=>`
      <article class="card"><div class="row" style="justify-content:space-between;gap:8px;flex-wrap:wrap"><span class="fth-pill">${esc(c.code||'Course')}</span>${c.level?`<span class="fth-muted">${esc(c.level)}</span>`:''}</div>
        <h3>${esc(c.title||'Untitled course')}</h3>${c.description?`<p>${esc(c.description)}</p>`:''}
        <div class="fth-muted">${Array.isArray(c.topics)?c.topics.length:0} topic(s)</div>
        <button class="btn primary" onclick="openCourseMaterials(${Number(c.id)})">Open course and study materials →</button>
      </article>`).join(''):'<div class="card fth-empty">No courses are currently available in the loaded catalogue. Select “Refresh courses”. If the connection still fails, the backend/API needs to be checked.</div>'}</div>`;
}

async function openCourseMaterials(courseId) {
  const course = state.courses.find(c => Number(c.id) === Number(courseId));
  if (!course) {
    notify('This course is no longer in the loaded catalogue. Refresh the courses and try again.');
    return;
  }
  const main = $('main');
  const topics = Array.isArray(course.topics) ? course.topics : [];
  main.innerHTML = pageTitle(`${course.code || ''} — ${course.title || 'Course'}`, 'Choose a topic to study its uploaded materials and AI-generated key points.') +
    '<div class="card">Loading course materials…</div>';

  let materials = [];
  let materialsError = null;
  try {
    const result = await api('/api/course-materials?course_id=' + encodeURIComponent(courseId), { timeoutMs: 45000 });
    materials = Array.isArray(result) ? result : (result?.materials || result?.results || []);
    state.courseMaterialCache[courseId] = materials;
  } catch (err) {
    materialsError = err;
  }

  // Keep the course and its topics accessible even if the materials-list route
  // is unavailable. The backend can then be aligned without hiding course data.
  main.innerHTML = pageTitle(`${course.code || ''} — ${course.title || 'Course'}`, 'Study topic by topic. Select a topic to open its learning guide.') +
    `<div class="card"><button class="btn" onclick="go('courses')">← Back to courses</button><p>${esc(course.description || '')}</p></div>` +
    `<div class="grid">${topics.map(t => `<article class="card"><h3>${esc(t.title || t.name || 'Topic')}</h3><p class="fth-muted">${esc(t.description || '')}</p><button class="btn primary" onclick="openTopicMaterials(${Number(courseId)},${Number(t.id)})">Study this topic →</button></article>`).join('') || '<div class="card">No topics have been added to this course yet.</div>'}</div>` +
    `<section class="card"><h3>Course materials</h3>${
      materialsError
        ? `<div class="card bad"><p><b>Materials could not be loaded.</b></p><p>${esc(courseConnectionMessage(materialsError))}</p><button class="btn" onclick="openCourseMaterials(${Number(courseId)})">Retry materials</button></div>`
        : materials.length
          ? materials.map(m => `<article class="fth-task"><div style="flex:1"><b>${esc(m.filename || m.title || 'Course material')}</b><div class="fth-mini">${m.ai_status==='ready'?'AI topic guide ready':m.ai_status==='ai_not_configured'?'Text extracted; AI processing needs configuration':'Processing status: '+esc(m.ai_status || 'Uploaded')}</div></div><button class="btn" onclick="openSharedMaterial(${Number(m.id)})">View guide</button></article>`).join('')
          : '<p class="fth-mini">No materials have been uploaded for this course yet.</p>'
    }</section>`;
}

async function openTopicMaterials(courseId, topicId) {
  const course = state.courses.find(c => Number(c.id) === Number(courseId));
  const topic = course?.topics?.find(t => Number(t.id) === Number(topicId));
  if (!course || !topic) {
    notify('The selected topic could not be found. Refresh the course catalogue.');
    return;
  }
  const main = $('main');
  main.innerHTML = pageTitle(topic.title || topic.name || 'Topic', `${course.code || ''} — ${course.title || ''}`) + '<div class="card">Loading topic guide…</div>';
  try {
    const result = await api('/api/course-materials?course_id=' + encodeURIComponent(courseId) + '&topic_id=' + encodeURIComponent(topicId), { timeoutMs: 45000 });
    const materials = Array.isArray(result) ? result : (result?.materials || result?.results || []);
    const sections = [];
    materials.forEach(m => (Array.isArray(m.topic_sections) ? m.topic_sections : []).forEach(section => {
      if (!section.topic_title || String(section.topic_title).toLowerCase() === String(topic.title || topic.name || '').toLowerCase()) {
        sections.push({ material: m, section });
      }
    }));
    main.innerHTML = pageTitle(topic.title || topic.name || 'Topic', 'Topic-by-topic learning materials and extracted key points.') +
      `<div class="card"><button class="btn" onclick="openCourseMaterials(${Number(courseId)})">← Back to ${esc(course.code || 'course')}</button></div>` +
      (sections.length
        ? sections.map(({material,section}) => `<section class="card"><div class="fth-mini">Source: ${esc(material.filename || 'Course material')}</div><h3>${esc(section.topic_title || topic.title || topic.name || 'Topic')}</h3><p>${esc(section.explanation || '')}</p><h4>Key points</h4><ul>${(section.key_points || []).map(x=>`<li>${esc(x)}</li>`).join('')}</ul>${section.important_terms?.length?`<h4>Important terms</h4><ul>${section.important_terms.map(x=>`<li>${esc(x)}</li>`).join('')}</ul>`:''}${section.review_questions?.length?`<h4>Check your understanding</h4><ol>${section.review_questions.map(x=>`<li>${esc(x)}</li>`).join('')}</ol>`:''}</section>`).join('')
        : materials.length
          ? '<div class="card">Materials are available, but no AI topic breakdown has been generated yet. Open the course materials to view the extracted document.</div>'
          : '<div class="card">No study guide has been uploaded for this topic yet.</div>');
  } catch (err) {
    main.innerHTML = pageTitle(topic.title || topic.name || 'Topic', 'Topic materials') +
      `<div class="card bad"><p>${esc(courseConnectionMessage(err))}</p><button class="btn" onclick="openTopicMaterials(${Number(courseId)},${Number(topicId)})">Retry topic materials</button></div>` +
      `<button class="btn" onclick="openCourseMaterials(${Number(courseId)})">← Back to course</button>`;
  }
}

async function openSharedMaterial(id) {
  const main = $('main');
  main.innerHTML = pageTitle('Study material', 'Loading extracted content…');
  try {
    const m = await api('/api/course-materials/' + encodeURIComponent(id), { timeoutMs: 45000 });
    main.innerHTML = pageTitle(m.filename || 'Study material', 'Extracted study material and AI-generated topic guide.') +
      `<div class="card"><button class="btn" onclick="openCourseMaterials(${Number(m.course_id)})">← Back to course</button><p><b>AI status:</b> ${esc(m.ai_status || 'Not available')}</p><h3>Key points</h3><ul>${(m.key_points || []).map(x=>`<li>${esc(x)}</li>`).join('')}</ul>${(m.topic_sections || []).map(t=>`<section><h3>${esc(t.topic_title || 'Topic')}</h3><p>${esc(t.explanation || '')}</p><ul>${(t.key_points || []).map(x=>`<li>${esc(x)}</li>`).join('')}</ul></section>`).join('')}<details><summary>View extracted source text</summary><pre style="white-space:pre-wrap;overflow-wrap:anywhere">${esc(m.text || '')}</pre></details></div>`;
  } catch (err) {
    main.innerHTML = pageTitle('Study material', '') +
      `<div class="card bad"><p>${esc(courseConnectionMessage(err))}</p><button class="btn" onclick="openSharedMaterial(${Number(id)})">Retry opening material</button></div>`;
  }
}

function filterCourses(value) {
  HUB_UI.courseQuery = String(value || '');
  const pos = $('courseSearch')?.selectionStart ?? HUB_UI.courseQuery.length;
  coursesPage($('main'));
  const input = $('courseSearch');
  if (input) { input.focus(); input.setSelectionRange(pos,pos); }
}

function renderPracticeQuestion() {
  const area = $('practiceArea');
  if (!area) return;
  if (!state.practice.length) { area.innerHTML='<div class="card fth-empty">No practice questions are available for this selection.</div>'; return; }
  const i=state.practiceIndex;
  if (i>=state.practice.length) {
    if (!HUB_UI.practiceSaved) {
      saveLocalAttempt('practice',state.practiceScore,state.practice.length,'Question practice');
      HUB_UI.practiceSaved=true;
    }
    const pct=Math.round(state.practiceScore/state.practice.length*100);
    area.innerHTML=`<div class="card result"><h2>Practice Session Completed 🎉</h2><div class="fth-stat-grid"><div class="fth-stat"><span>Correct answers</span><strong>${state.practiceScore}/${state.practice.length}</strong></div><div class="fth-stat"><span>Accuracy</span><strong>${pct}%</strong></div></div><div class="fth-progress"><i style="width:${pct}%"></i></div><p>${pct>=80?'Excellent work. Keep maintaining this standard.':pct>=60?'Good effort. Review the explanations and strengthen weak areas.':'Use the feedback to identify topics that need more attention.'}</p><button class="btn primary" onclick="practicePage($('main'))">Practise Again</button> <button class="btn" onclick="go('progress')">View Progress</button></div>`;
    return;
  }
  const q=state.practice[i], opts=getQuestionOptions(q);
  const pct=Math.round(i/state.practice.length*100);
  area.innerHTML=`<div class="card"><div class="row" style="justify-content:space-between;gap:8px;flex-wrap:wrap"><b>Question ${i+1} of ${state.practice.length}</b><span class="fth-pill">${esc(q.difficulty||'Standard')}</span></div><div class="fth-progress"><i style="width:${pct}%"></i></div><h3>${esc(q.question||'')}</h3><div class="form">${opts.map((o,n)=>`<button class="btn fth-option" onclick="checkPracticeAnswer(${n})">${String.fromCharCode(65+n)}. ${esc(o||'')}</button>`).join('')}</div><div id="practiceFeedback" aria-live="polite"></div></div>`;
}

function checkPracticeAnswer(selected) {
  const q=state.practice[state.practiceIndex];
  if(!q)return;
  const feedback=$('practiceFeedback');
  if(feedback?.dataset.done==='1')return;
  const hasAnswer=q.correct_answer!==undefined&&q.correct_answer!==null;
  const correct=hasAnswer&&Number(q.correct_answer)===Number(selected);
  if(correct)state.practiceScore++;
  if(feedback){
    feedback.dataset.done='1';
    feedback.innerHTML=`<div class="card" style="margin-top:14px"><h3>${!hasAnswer?'Answer recorded':correct?'Correct! ✅':'Not quite — keep learning'}</h3>${hasAnswer&&!correct?`<p>Correct answer: <b>${String.fromCharCode(65+Number(q.correct_answer))}</b></p>`:''}${q.explanation?`<p><b>Explanation:</b> ${esc(q.explanation)}</p>`:'<p class="fth-muted">No explanation has been added for this question yet.</p>'}<button class="btn primary" onclick="nextPracticeQuestion()">${state.practiceIndex+1>=state.practice.length?'Finish session':'Next question →'}</button></div>`;
  }
}

function nextPracticeQuestion() { state.practiceIndex++; renderPracticeQuestion(); }

function renderMock() {
  const area=$('mockArea'), qs=state.mockQuestions||[];
  if(!area)return;
  if(!qs.length){area.innerHTML='<div class="card">No questions were returned for this mock.</div>';return;}
  const i=state.mockIndex,q=qs[i],opts=getQuestionOptions(q);
  const answered=Object.keys(state.mockAnswers).length;
  const nav=qs.map((item,n)=>`<button type="button" class="${n===i?'current':''} ${state.mockAnswers[String(item.id)]!==undefined?'answered':''}" onclick="jumpMock(${n})" aria-label="Go to question ${n+1}">${n+1}</button>`).join('');
  area.innerHTML=`<div class="card"><div class="row" style="justify-content:space-between;gap:8px;flex-wrap:wrap"><b>Question ${i+1} of ${qs.length}</b><b id="mockTimer" class="fth-pill">${formatTime(state.mockSeconds)}</b></div><div class="fth-progress"><i style="width:${Math.round(answered/qs.length*100)}%"></i></div><p class="fth-muted">${answered} answered • ${qs.length-answered} unanswered</p><div class="fth-question-nav">${nav}</div><h3>${esc(q.question||'')}</h3><div class="form">${opts.map((o,n)=>`<button class="btn fth-option ${state.mockAnswers[String(q.id)]===n?'primary':''}" onclick="selectMockAnswer(${n})">${String.fromCharCode(65+n)}. ${esc(o||'')}</button>`).join('')}</div><div class="row" style="justify-content:space-between;gap:8px;flex-wrap:wrap;margin-top:14px"><button class="btn" onclick="moveMock(-1)" ${i===0?'disabled':''}>← Previous</button>${i===qs.length-1?`<button class="btn primary" onclick="submitMock(false)">Submit Mock</button>`:`<button class="btn primary" onclick="moveMock(1)">Next →</button>`}</div></div>`;
}

function jumpMock(index) { if(index<0||index>=state.mockQuestions.length)return; state.mockIndex=index; renderMock(); }

const submitMockOriginal = submitMockBase;
async function submitMock(auto=false) {
  if(!state.mockQuestions.length)return;
  if(!auto&&!confirm(`Submit this mock? You have answered ${Object.keys(state.mockAnswers).length} of ${state.mockQuestions.length} questions.`))return;
  await submitMockOriginal(auto);
  const area=$('mockArea');
  if(area && area.querySelector('.result') && !HUB_UI.mockSaved){
    const scoreText=area.querySelector('h3')?.textContent||'';
    const match=scoreText.match(/([0-9]+)\s*\/\s*([0-9]+)/);
    if(match)saveLocalAttempt('mock',Number(match[1]),Number(match[2]),'Timed mock examination');
    else {
      const pctText=area.textContent.match(/Percentage:\s*([0-9.]+)/i);
      if(pctText)saveLocalAttempt('mock',Number(pctText[1]),100,'Timed mock examination');
    }
    HUB_UI.mockSaved=true;
  }
}

async function progressPage(main) {
  if(!state.user)return authPage(main,'login');
  main.innerHTML=pageTitle('Performance Centre','Loading your academic performance…')+'<div class="card">Please wait…</div>';
  let serverRows=[],serverError='';
  try{const data=await api('/api/progress');serverRows=Array.isArray(data)?data:(data?.progress||data?.results||[]);}catch(err){serverError=err.message;}
  const local=getLocalAttempts(),avg=getAverageAttemptScore();
  const recent=local.slice(-7);
  const bars=recent.map((x,i)=>`<div class="fth-chart-col"><strong>${x.percentage}%</strong><div class="fth-chart-bar" style="height:${Math.max(4,x.percentage)}%"></div><span class="fth-chart-label">${esc(x.type==='mock'?'Mock':'Practice')} ${i+1}</span></div>`).join('');
  main.innerHTML=pageTitle('Performance Centre','Understand your learning activity and results.')+`
    <section class="fth-stat-grid"><div class="fth-stat"><span>Recorded attempts</span><strong>${local.length}</strong></div><div class="fth-stat"><span>Average score</span><strong>${avg}%</strong></div><div class="fth-stat"><span>Practice sessions</span><strong>${local.filter(x=>x.type==='practice').length}</strong></div><div class="fth-stat"><span>Mock examinations</span><strong>${local.filter(x=>x.type==='mock').length}</strong></div></section>
    <div class="card"><h3>Recent performance trend</h3>${recent.length?`<div class="fth-chart">${bars}</div><p class="fth-muted">Scores recorded locally on this device. This history does not replace server-side academic records.</p>`:'<div class="fth-empty">Your chart will appear after your first completed practice or mock.</div>'}</div>
    <div class="card"><h3>Server-recorded course progress</h3>${serverError?`<p class="fth-muted">Server progress could not be loaded: ${esc(serverError)}</p>`:''}${serverRows.length?`<div style="overflow:auto"><table><thead><tr><th>Course</th><th>Score</th><th>Attempts</th></tr></thead><tbody>${serverRows.map(r=>`<tr><td>${esc(r.course_code||r.code||r.course||'')}</td><td>${esc(r.score??r.percentage??'')}</td><td>${esc(r.attempts??r.count??'')}</td></tr>`).join('')}</tbody></table></div>`:'<p class="fth-muted">No server progress records are available yet.</p>'}</div>
    <div class="card"><h3>Recent local attempts</h3>${local.length?`<div style="overflow:auto"><table><thead><tr><th>Activity</th><th>Score</th><th>Date</th></tr></thead><tbody>${local.slice().reverse().slice(0,15).map(x=>`<tr><td>${esc(x.label||x.type)}</td><td>${x.percentage}%</td><td>${esc(new Date(x.date).toLocaleDateString())}</td></tr>`).join('')}</tbody></table></div>`:'<p>No attempts recorded yet.</p>'}</div>`;
}

function tutorPage(main) {
  if(!state.user)return authPage(main,'login');
  let history=[];try{history=JSON.parse(localStorage.getItem(HUB_UI.tutorHistoryKey())||'[]');if(!Array.isArray(history))history=[];}catch{}
  main.innerHTML=pageTitle('AI Study Tutor','An advanced tutor for any academic field, with optional grounding in departmental course materials.')+
    `<div class="card"><div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn" onclick="useTutorPrompt('Teach me this concept from first principles, then give a worked example.')">Teach from first principles</button><button class="btn" onclick="useTutorPrompt('Give me a challenging university-level problem, let me attempt it, and then mark my reasoning.')">Challenge me</button><button class="btn" onclick="useTutorPrompt('Explain the relevant equations, assumptions, derivation and units.')">Equations and derivations</button></div>
    <label for="tutorCourseContext">Ground answer in a course (optional)</label><select id="tutorCourseContext" onchange="updateTutorTopics()"><option value="">General tutor — any subject</option>${state.courses.map(c=>`<option value="${Number(c.id)}">${esc(c.code)} — ${esc(c.title)}</option>`).join('')}</select>
    <label for="tutorTopicContext">Topic (optional)</label><select id="tutorTopicContext"><option value="">All topics / no specific topic</option></select>
    <div id="tutorThread" class="fth-tutor-thread" aria-live="polite">${history.map(m=>`<div class="fth-chat ${m.role==='user'?'user':'assistant'}"><b>${m.role==='user'?'You':'Tutor'}</b><div>${esc(m.text)}</div></div>`).join('')||'<div class="fth-empty">Ask about any subject: science, engineering, mathematics, computing, humanities, business, research or practical skills.</div>'}</div>
    <form class="form" onsubmit="askTutor(event)"><textarea id="tutorQuestion" rows="4" placeholder="Ask your question…" required></textarea><div class="row" style="justify-content:space-between;gap:8px;flex-wrap:wrap"><span class="fth-muted">The tutor uses AI and can refer to uploaded course materials when selected.</span><button id="tutorSubmit" class="btn primary">Send question ↑</button></div></form></div>`;
}
function updateTutorTopics(){const cid=Number($('tutorCourseContext')?.value||0);const course=state.courses.find(c=>Number(c.id)===cid);const sel=$('tutorTopicContext');if(!sel)return;sel.innerHTML='<option value="">All topics / no specific topic</option>'+(course?.topics||[]).map(t=>`<option value="${Number(t.id)}">${esc(t.title)}</option>`).join('');}
function useTutorPrompt(text) { const input=$('tutorQuestion'); if(input){input.value=text;input.focus();} }
async function askTutor(e) {
  e.preventDefault();const input=$('tutorQuestion'),thread=$('tutorThread'),button=$('tutorSubmit');if(!input||!thread)return;
  const message=input.value.trim();if(!message)return;
  let history=[];try{history=JSON.parse(localStorage.getItem(HUB_UI.tutorHistoryKey())||'[]');if(!Array.isArray(history))history=[];}catch{}
  const previous=history.slice(-8);history.push({role:'user',text:message});
  thread.innerHTML=history.map(m=>`<div class="fth-chat ${m.role==='user'?'user':'assistant'}"><b>${m.role==='user'?'You':'Tutor'}</b><div>${esc(m.text)}</div></div>`).join('')+'<div class="fth-chat assistant">Tutor is analysing your question…</div>';
  input.value='';if(button)button.disabled=true;
  try{
    const courseId=Number($('tutorCourseContext')?.value||0)||null,topicId=Number($('tutorTopicContext')?.value||0)||null;
    const data=await api('/api/tutor',{
      method:'POST',
      timeoutMs:90000,
      body:{message,history:previous,course_id:courseId,topic_id:topicId}
    });
    const answer=String(data?.answer ?? data?.response ?? data?.message ?? '').trim();
    if(!answer) throw new Error('The AI tutor returned an empty response. Check the server AI configuration and try again.');
    history.push({role:'assistant',text:answer});
    localStorage.setItem(HUB_UI.tutorHistoryKey(),JSON.stringify(history.slice(-40)));
    thread.innerHTML=history.map(m=>`<div class="fth-chat ${m.role==='user'?'user':'assistant'}"><b>${m.role==='user'?'You':'Tutor'}</b><div>${esc(m.text)}</div></div>`).join('');
  }catch(err){history.pop();thread.innerHTML=history.map(m=>`<div class="fth-chat ${m.role==='user'?'user':'assistant'}"><b>${m.role==='user'?'You':'Tutor'}</b><div>${esc(m.text)}</div></div>`).join('')+`<div class="card bad">${esc(err.message)}</div>`;}
  finally{if(button)button.disabled=false;}
}

/* Initialise the advanced visual layer before the app's normal startup. */
injectHubStyles();
window.filterCourses = filterCourses;
window.jumpMock = jumpMock;
window.useTutorPrompt = useTutorPrompt;
Object.assign(window, {
  logout, go, authMode, login, register, searchResources, toggleBookmark, removeBookmark,
  startPractice, checkPracticeAnswer,
  nextPracticeQuestion, generateMock, selectMockAnswer, moveMock,
  submitMock, askTutor,
  studentsPanel, searchStudents, studentDetail,
  questionPanel, updateQuestionTopics, addQuestion, filterAdminQuestions,
  deleteQuestion, uploadCSV, uploadQuestionDocument, updateDocumentQuestionTopics,
  coursePanel, addCourse, addTopic,
  announcementPanel, postAnnouncement, deleteAnnouncement,
  resourcePanel, addResource, deleteResource, loadPage,
  startApp, filterCourses, jumpMock, useTutorPrompt, openCourseMaterials, openTopicMaterials, openSharedMaterial, updateTutorTopics, updateSharedMaterialTopics, clearCourseCatalogue, uploadSharedCourseMaterial
});

window.addEventListener('error', e => {
  console.error('FoodTech Hub error:', e.error || e.message);
});

window.addEventListener('unhandledrejection', e => {
  console.error('FoodTech Hub promise error:', e.reason);
});

/* Startup is invoked after the V1.2 integration layer below. */


/* ================================================================
   FRONTEND PERSONAL LEARNING FEATURES — v1.1
   Local-first: planner, achievements, announcements inbox, settings,
   and honest performance insights. These records stay on this device
   until a later backend upgrade adds account-level synchronisation.
   ================================================================ */
const FTH_PERSONAL = {
  key: name => 'FTH_' + name + '_' + String(state.user?.id ?? state.user?.email ?? 'guest').toLowerCase(),
  read(name, fallback) {
    try { const value = JSON.parse(localStorage.getItem(this.key(name)) || 'null'); return value ?? fallback; }
    catch { return fallback; }
  },
  write(name, value) { localStorage.setItem(this.key(name), JSON.stringify(value)); },
  date(value) { return new Date(value).toLocaleDateString(undefined,{day:'numeric',month:'short',year:'numeric'}); }
};

function fthPersonalStyles() {
  if ($('fthPersonalStyles')) return;
  const style=document.createElement('style'); style.id='fthPersonalStyles';
  style.textContent=`
    .fth-personal-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px;margin:14px 0}
    .fth-task{display:flex;align-items:flex-start;gap:10px;padding:12px;border:1px solid var(--fth-border);border-radius:12px;margin:8px 0;background:var(--fth-surface)}
    .fth-task.done{opacity:.65}.fth-task.done .fth-task-title{text-decoration:line-through}
    .fth-mini{font-size:.86rem;color:var(--fth-muted,var(--muted,#777))}
    .fth-action-row{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}
    .fth-badge-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(135px,1fr));gap:10px}
    .fth-achievement{border:1px solid var(--fth-border);border-radius:13px;padding:13px;background:var(--fth-surface)}
    .fth-achievement.locked{opacity:.45;filter:grayscale(1)}
    .fth-achievement .emoji{font-size:1.8rem}
    .fth-notice{border-left:4px solid var(--fth-accent);padding:12px;margin:9px 0;background:var(--fth-surface);border-radius:8px}
    .fth-settings-row{display:flex;justify-content:space-between;align-items:center;gap:15px;padding:14px 0;border-bottom:1px solid var(--fth-border)}
    .fth-personal-grid .card{margin:0}.fth-compact .card{padding:12px}.fth-compact .fth-personal-grid{gap:7px}
    @media(max-width:560px){.fth-settings-row{align-items:flex-start;flex-direction:column}}
    body.fth-dark{background:#11131b!important;color:#f1eff8!important}
    body.fth-dark .card,body.fth-dark .fth-stat,body.fth-dark .fth-feature{background:#1c1f2b!important;color:#f1eff8!important;border-color:#35394a!important}
    body.fth-dark input,body.fth-dark textarea,body.fth-dark select{background:#252938!important;color:#fff!important;border-color:#454b60!important}
  `;
  document.head.appendChild(style);
}
fthPersonalStyles();

const fthGoOriginal = go;
go = async function(name) {
  if (name==='planner') return studyPlannerPage($('main') || (shell(),$('main')));
  if (name==='achievements') return achievementsPage($('main') || (shell(),$('main')));
  if (name==='notifications') return notificationsPage($('main') || (shell(),$('main')));
  if (name==='settings') return settingsPage($('main') || (shell(),$('main')));
  return fthGoOriginal(name);
};

const fthHomeOriginal = homePage;
homePage = function(main) {
  fthHomeOriginal(main);
  const tasks=FTH_PERSONAL.read('PLANNER',[]);
  const pending=tasks.filter(t=>!t.done).length;
  const notices=Array.isArray(state.announcements)?state.announcements.length:0;
  const attempts=getLocalAttempts();
  main.insertAdjacentHTML('beforeend',`
    <div class="fth-section-head"><div><h2 style="margin:0">Your Personal Study Tools</h2><div class="fth-mini">Plan your work, monitor consistency and manage your learning space.</div></div></div>
    <section class="fth-personal-grid">
      <button class="card fth-stat-click" onclick="go('planner')"><span>🗓️ Study planner</span><strong>${pending}</strong><span class="fth-mini">Pending study tasks · Open planner →</span></button>
      <button class="card fth-stat-click" onclick="go('achievements')"><span>🏅 Achievements</span><strong>${fthAchievementCount()}</strong><span class="fth-mini">Milestones unlocked · View achievements →</span></button>
      <button class="card fth-stat-click" onclick="go('notifications')"><span>🔔 Announcements</span><strong>${notices}</strong><span class="fth-mini">Department updates · Open inbox →</span></button>
      <button class="card fth-stat-click" onclick="go('settings')"><span>⚙️ Personalisation</span><strong>›</strong><span class="fth-mini">Theme and preferences · Settings →</span></button>
    </section>
    <section class="card"><div class="row" style="justify-content:space-between;gap:10px;flex-wrap:wrap"><div><h3 style="margin:0">Consistency snapshot</h3><p class="fth-mini">Based on completed sessions recorded on this device.</p></div><button class="btn" onclick="go('achievements')">View milestones</button></div>
      <div class="fth-personal-grid"><div><strong>${attempts.length}</strong><div class="fth-mini">Sessions recorded</div></div><div><strong>${fthCurrentStreak()}</strong><div class="fth-mini">Day streak</div></div><div><strong>${fthXP()}</strong><div class="fth-mini">Learning XP</div></div></div>
    </section>`);
};

function fthXP(){return getLocalAttempts().reduce((n,a)=>n+Math.max(5,Math.round(Number(a.percentage)||0)),0);}
function fthCurrentStreak(){
  const dates=[...new Set(getLocalAttempts().map(a=>new Date(a.date).toISOString().slice(0,10)))].sort().reverse();
  if(!dates.length)return 0;
  let streak=0, cursor=new Date(); cursor.setHours(0,0,0,0);
  const today=cursor.toISOString().slice(0,10);
  if(dates[0]!==today){cursor.setDate(cursor.getDate()-1);if(dates[0]!==cursor.toISOString().slice(0,10))return 0;}
  for(const d of dates){if(d===cursor.toISOString().slice(0,10)){streak++;cursor.setDate(cursor.getDate()-1);}else break;}
  return streak;
}
function fthAchievementCount(){return fthAchievements().filter(x=>x.unlocked).length;}
function fthAchievements(){
  const attempts=getLocalAttempts(), xp=fthXP(), streak=fthCurrentStreak();
  const perfect=attempts.some(a=>Number(a.percentage)>=100);
  const milestones=[
    ['first','🌱','First Step','Complete your first practice or mock session.',attempts.length>=1],
    ['five','📚','Getting Consistent','Complete five learning sessions.',attempts.length>=5],
    ['ten','🔥','Committed Learner','Complete ten learning sessions.',attempts.length>=10],
    ['eighty','🎯','Strong Accuracy','Record a score of at least 80%.',attempts.some(a=>Number(a.percentage)>=80)],
    ['perfect','💎','Perfect Attempt','Record a 100% session.',perfect],
    ['streak3','🗓️','Three-Day Streak','Study on three consecutive days.',streak>=3],
    ['xp500','⭐','500 XP','Earn at least 500 learning XP.',xp>=500]
  ];
  return milestones.map(x=>({id:x[0],emoji:x[1],title:x[2],desc:x[3],unlocked:x[4]}));
}

function studyPlannerPage(main){
  if(!state.user)return authPage(main,'login');
  const tasks=FTH_PERSONAL.read('PLANNER',[]);
  const today=new Date().toISOString().slice(0,10);
  main.innerHTML=pageTitle('Study Planner','Create a realistic plan and mark each task as you complete it.')+`
    <section class="card"><h3>Add a study task</h3><form class="form" onsubmit="fthAddTask(event)">
      <label for="fthTaskTitle">Task or topic</label><input id="fthTaskTitle" maxlength="120" required placeholder="e.g. Revise heat transfer mechanisms">
      <div class="fth-personal-grid"><div><label for="fthTaskDate">Target date</label><input id="fthTaskDate" type="date" min="${today}" value="${today}" required></div><div><label for="fthTaskDuration">Planned minutes</label><input id="fthTaskDuration" type="number" min="5" max="600" value="60" required></div></div>
      <button class="btn primary">Add to planner</button></form></section>
    <section class="card"><div class="row" style="justify-content:space-between;flex-wrap:wrap"><h3>My study tasks</h3><span class="fth-pill">${tasks.filter(t=>!t.done).length} pending</span></div>
    ${tasks.length?tasks.slice().sort((a,b)=>a.date.localeCompare(b.date)).map(t=>`<div class="fth-task ${t.done?'done':''}"><input type="checkbox" ${t.done?'checked':''} aria-label="Mark ${esc(t.title)} complete" onchange="fthToggleTask('${t.id}',this.checked)"><div style="flex:1"><b class="fth-task-title">${esc(t.title)}</b><div class="fth-mini">${FTH_PERSONAL.date(t.date)} · ${Number(t.minutes)} minutes</div></div><button class="btn" onclick="fthDeleteTask('${t.id}')">Delete</button></div>`).join(''):'<p class="fth-mini">Your planner is empty. Add your first study task above.</p>'}</section>
    <p class="fth-mini">Planner tasks are saved in this browser on this device. They are not yet synchronised across devices.</p>`;
}
function fthAddTask(e){e.preventDefault();const title=$('fthTaskTitle').value.trim(),date=$('fthTaskDate').value,minutes=Number($('fthTaskDuration').value);if(!title||!date||minutes<5)return;const tasks=FTH_PERSONAL.read('PLANNER',[]);tasks.push({id:Date.now().toString(36),title,date,minutes,done:false});FTH_PERSONAL.write('PLANNER',tasks);studyPlannerPage($('main'));}
function fthToggleTask(id,done){const tasks=FTH_PERSONAL.read('PLANNER',[]);const t=tasks.find(x=>x.id===id);if(t)t.done=done;FTH_PERSONAL.write('PLANNER',tasks);studyPlannerPage($('main'));}
function fthDeleteTask(id){FTH_PERSONAL.write('PLANNER',FTH_PERSONAL.read('PLANNER',[]).filter(x=>x.id!==id));studyPlannerPage($('main'));}

function achievementsPage(main){
  if(!state.user)return authPage(main,'login');
  const items=fthAchievements();
  main.innerHTML=pageTitle('Achievements & Streaks','Recognition for consistent learning. XP and badges are calculated from sessions recorded on this device.')+`
    <section class="fth-stat-grid"><div class="fth-stat"><span>Learning XP</span><strong>${fthXP()}</strong></div><div class="fth-stat"><span>Current streak</span><strong>${fthCurrentStreak()} day(s)</strong></div><div class="fth-stat"><span>Unlocked badges</span><strong>${fthAchievementCount()}/${items.length}</strong></div><div class="fth-stat"><span>Completed sessions</span><strong>${getLocalAttempts().length}</strong></div></section>
    <section class="card"><h3>Milestone collection</h3><div class="fth-badge-grid">${items.map(x=>`<article class="fth-achievement ${x.unlocked?'':'locked'}"><div class="emoji">${x.emoji}</div><b>${x.title}</b><p class="fth-mini">${x.desc}</p><span class="fth-pill">${x.unlocked?'Unlocked':'Not yet unlocked'}</span></article>`).join('')}</div></section>
    <p class="fth-mini">XP is a motivational measure, not an official academic score or departmental ranking. A streak counts consecutive calendar days with a recorded session.</p>`;
}

function notificationsPage(main){
  const rows=Array.isArray(state.announcements)?state.announcements:[];
  main.innerHTML=pageTitle('Announcement Centre','Department updates currently available from the hub.')+`
    <section class="card"><div class="row" style="justify-content:space-between;flex-wrap:wrap"><h3>Latest updates</h3><button class="btn" onclick="startApp()">Refresh announcements</button></div>
    ${rows.length?rows.map(a=>`<article class="fth-notice"><b>${esc(a.title||'Department announcement')}</b><p>${esc(a.body||a.message||'')}</p>${a.created_at?`<span class="fth-mini">${esc(a.created_at)}</span>`:''}</article>`).join(''):'<p class="fth-mini">No announcements are available right now.</p>'}</section>
    <p class="fth-mini">This inbox displays announcements published by the hub. Browser push notifications and background reminders are not enabled yet.</p>`;
}

function settingsPage(main){
  if(!state.user)return authPage(main,'login');
  const dark=FTH_PERSONAL.read('DARK_MODE',false);
  const compact=FTH_PERSONAL.read('COMPACT_VIEW',false);
  main.innerHTML=pageTitle('Personalisation Settings','Adjust the appearance of your learning dashboard.')+`
    <section class="card"><h3>Appearance</h3>
      <div class="fth-settings-row"><div><b>Dark theme</b><div class="fth-mini">Use a darker interface for low-light study.</div></div><input type="checkbox" ${dark?'checked':''} onchange="fthSetTheme(this.checked)" aria-label="Enable dark theme"></div>
      <div class="fth-settings-row"><div><b>Compact layout</b><div class="fth-mini">Reduce spacing between dashboard elements.</div></div><input type="checkbox" ${compact?'checked':''} onchange="fthSetCompact(this.checked)" aria-label="Enable compact layout"></div>
    </section>
    <section class="card"><h3>Data and privacy</h3><p class="fth-mini">Planner tasks, achievements, theme preferences, tutor history and local performance summaries are stored in this browser. Clearing browser data may remove them. They are not yet synchronised to your account on the server.</p><button class="btn" onclick="go('home')">Return to dashboard</button></section>`;
}
function fthSetTheme(enabled){FTH_PERSONAL.write('DARK_MODE',!!enabled);document.body.classList.toggle('fth-dark',!!enabled);}
function fthSetCompact(enabled){FTH_PERSONAL.write('COMPACT_VIEW',!!enabled);document.body.classList.toggle('fth-compact',!!enabled);}
(function restorePersonalSettings(){try{document.body.classList.toggle('fth-dark',FTH_PERSONAL.read('DARK_MODE',false));document.body.classList.toggle('fth-compact',FTH_PERSONAL.read('COMPACT_VIEW',false));}catch{}})();

const fthPersonalExports={fthAddTask,fthToggleTask,fthDeleteTask,fthSetTheme,fthSetCompact};
Object.assign(window,fthPersonalExports);


/* Transparent performance insights: analyse only data the current tracker records. */
const fthProgressOriginal=progressPage;
progressPage=async function(main){
  await fthProgressOriginal(main);
  const rows=getLocalAttempts();
  const recent=rows.slice(-3), previous=rows.slice(-6,-3);
  const mean=list=>list.length?Math.round(list.reduce((n,x)=>n+(Number(x.percentage)||0),0)/list.length):null;
  const current=mean(recent), prior=mean(previous);
  const best=rows.length?Math.max(...rows.map(x=>Number(x.percentage)||0)):null;
  const direction=current===null||prior===null?'Not enough sessions to compare':current>prior?'Your recent average is improving.':current<prior?'Your recent average has dipped. Review recent mistakes and revisit difficult material.':'Your recent average is holding steady.';
  const insight=document.createElement('section');
  insight.className='card';
  insight.innerHTML=`<h3>Learning insights</h3>
    <div class="fth-personal-grid">
      <div><b>${current===null?'—':current+'%'}</b><div class="fth-mini">Average of latest ${recent.length} session(s)</div></div>
      <div><b>${prior===null?'—':prior+'%'}</b><div class="fth-mini">Average of previous ${previous.length} session(s)</div></div>
      <div><b>${best===null?'—':best+'%'}</b><div class="fth-mini">Best recorded session</div></div>
    </div>
    <p>${direction}</p>
    <p class="fth-mini">These insights use locally recorded overall practice/mock scores. The current attempt tracker does not retain question-topic tags, so it cannot reliably identify weak topics yet. Topic-level analysis will require a question-bank and backend data upgrade.</p>`;
  main.appendChild(insight);
};


/* ================================================================
   FOODTECH ACADEMIC HUB — V1.2 FRONTEND/BACKEND INTEGRATION
   Account-synchronised planner, bookmarks, preferences, analytics,
   achievements and personal study-material library.
   ================================================================ */

state.plannerTasks = [];
state.serverBookmarks = [];
state.serverPreferences = { theme: 'light', compact: false };
state.serverAnalytics = null;
state.serverAchievements = null;
state.studyMaterials = [];
state.featureLoadErrors = {};

function fthFeatureError(key, error) {
  state.featureLoadErrors[key] = error?.message || String(error || 'Unable to load data.');
  console.warn(`FoodTech ${key}:`, error);
}

async function fthLoadAccountFeatures() {
  if (!state.user || !token()) {
    state.plannerTasks = [];
    state.serverBookmarks = [];
    state.serverAnalytics = null;
    state.serverAchievements = null;
    state.studyMaterials = [];
    return;
  }
  const jobs = [
    ['planner', '/api/planner', v => state.plannerTasks = Array.isArray(v) ? v : []],
    ['bookmarks', '/api/bookmarks', v => state.serverBookmarks = Array.isArray(v) ? v : []],
    ['preferences', '/api/preferences', v => state.serverPreferences = v || {theme:'light',compact:false}],
    ['analytics', '/api/progress', v => {
      const attempts = Array.isArray(v?.attempts) ? v.attempts : [];
      const percentages = attempts.map(a => Number(a.percentage) || 0);
      state.serverAnalytics = {
        total_attempts:Number(v?.total_attempts ?? attempts.length),
        average:Number(v?.average ?? (percentages.length ? percentages.reduce((a,b)=>a+b,0)/percentages.length : 0)),
        best_score:percentages.length ? Math.max(...percentages) : 0,
        topic_performance:[],
        weak_topics:[],
        history:attempts
      };
    }],
    ['achievements', '/api/achievements', v => state.serverAchievements = v || null],
    ['materials', '/api/materials', v => state.studyMaterials = Array.isArray(v) ? v : []]
  ];
  await Promise.all(jobs.map(async ([key, path, assign]) => {
    try { assign(await api(path)); delete state.featureLoadErrors[key]; }
    catch (err) { fthFeatureError(key, err); }
  }));
  await fthMigrateLocalBookmarks();
  await fthMigrateLocalPlanner();
}

async function fthMigrateLocalBookmarks() {
  if (!state.user || !Array.isArray(state.serverBookmarks) || state.serverBookmarks.length) return;
  const marker = `FTH_BOOKMARKS_MIGRATED_${state.user.id}`;
  if (localStorage.getItem(marker)) return;
  let old = [];
  try { old = JSON.parse(localStorage.getItem(bookmarkKey()) || '[]'); } catch {}
  if (!Array.isArray(old) || !old.length) { localStorage.setItem(marker, '1'); return; }
  let complete = true;
  for (const item of old) {
    if (!item?.url || !/^https?:\/\//i.test(item.url)) continue;
    try { await api('/api/bookmarks', {method:'POST', body:{title:item.title || 'Saved resource', url:item.url, description:item.description || ''}}); }
    catch (err) { complete = false; fthFeatureError('bookmark migration', err); }
  }
  if (complete) {
    localStorage.setItem(marker, '1');
    try { state.serverBookmarks = await api('/api/bookmarks'); } catch {}
  }
}

async function fthMigrateLocalPlanner() {
  if (!state.user || !Array.isArray(state.plannerTasks) || state.plannerTasks.length) return;
  const marker = `FTH_PLANNER_MIGRATED_${state.user.id}`;
  if (localStorage.getItem(marker)) return;
  const old = FTH_PERSONAL.read('PLANNER', []);
  if (!Array.isArray(old) || !old.length) { localStorage.setItem(marker, '1'); return; }
  let complete = true;
  for (const item of old) {
    if (!item?.title || !/^\d{4}-\d{2}-\d{2}$/.test(item.date || '')) continue;
    try {
      const created = await api('/api/planner', {method:'POST', body:{title:item.title, date:item.date, minutes:Math.max(5, Number(item.minutes) || 30)}});
      if (item.done && created?.id) await api(`/api/planner/${created.id}?done=true`, {method:'PATCH'});
    } catch (err) { complete = false; fthFeatureError('planner migration', err); }
  }
  if (complete) {
    localStorage.setItem(marker, '1');
    try { state.plannerTasks = await api('/api/planner'); } catch {}
  }
}

function fthApplyPreferences() {
  const p = state.serverPreferences || {};
  const dark = p.theme === 'dark';
  document.body.classList.toggle('fth-dark', dark);
  document.body.classList.toggle('fth-compact', !!p.compact);
}

async function fthSavePreferences(next) {
  if (!state.user) { notify('Sign in to synchronise your preferences.'); return false; }
  const value = {
    theme: next.theme || state.serverPreferences.theme || 'light',
    compact: typeof next.compact === 'boolean' ? next.compact : !!state.serverPreferences.compact
  };
  try {
    const saved = await api('/api/preferences', {method:'PUT', body:value});
    state.serverPreferences = {theme:saved.theme || value.theme, compact:!!saved.compact};
    fthApplyPreferences();
    notify('Preferences synchronised to your account.', true);
    return true;
  } catch (err) { notify(`Could not save preferences: ${err.message}`); return false; }
}

/* Server-backed bookmarks */
getBookmarks = function() { return Array.isArray(state.serverBookmarks) ? state.serverBookmarks : []; };
isBookmarked = function(resource) {
  const url = String(resource?.url || resource?.link || '');
  return getBookmarks().some(item => item.url === url || (resource?.id != null && String(item.resource_id) === String(resource.id)));
};
toggleBookmark = async function(index) {
  if (!state.user) { notify('Sign in to save bookmarks to your account.'); return authPage($('main'), 'login'); }
  const resource = state.resources[index]; if (!resource) return;
  const url = String(resource.url || resource.link || '');
  const existing = getBookmarks().find(item => item.url === url || (resource.id != null && String(item.resource_id) === String(resource.id)));
  try {
    if (existing) {
      await api(`/api/bookmarks/${existing.id}`, {method:'DELETE'});
      notify('Bookmark removed.');
    } else {
      if (!/^https?:\/\//i.test(url)) { notify('This resource does not have a valid web link to save.'); return; }
      await api('/api/bookmarks', {method:'POST', body:{title:resource.title || resource.name || 'Resource', url, description:resource.description || ''}});
      notify('Bookmark saved to your account.', true);
    }
    state.serverBookmarks = await api('/api/bookmarks');
    if (state.page === 'resources') resourcesPage($('main'));
    if (state.page === 'bookmarks') bookmarksPage($('main'));
  } catch (err) { notify(`Bookmark update failed: ${err.message}`); }
};

bookmarksPage = function(main) {
  if (!state.user) return authPage(main, 'login');
  const saved = getBookmarks();
  main.innerHTML = pageTitle('Saved Resources', 'Your bookmarks are linked to your student account and available across devices.') + `
    <section class="card"><div class="row" style="justify-content:space-between;gap:10px;flex-wrap:wrap"><h3>My saved resources</h3><button class="btn" onclick="fthRefreshBookmarks()">Refresh</button></div>
    ${saved.length ? `<div class="grid">${saved.map(r => `<article class="card"><h3>${esc(r.title)}</h3><p>${esc(r.description || '')}</p><div class="row" style="gap:8px;flex-wrap:wrap"><a class="btn primary" href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">Open resource</a><button class="btn" onclick="fthRemoveServerBookmark(${Number(r.id)})">Remove</button></div></article>`).join('')}</div>` : '<p>You have not saved any resources yet. Open the Resources page and select ☆ Save.</p>'}</section>`;
};
async function fthRefreshBookmarks() { try { state.serverBookmarks = await api('/api/bookmarks'); bookmarksPage($('main')); } catch(e) { notify(e.message); } }
async function fthRemoveServerBookmark(id) {
  try { await api(`/api/bookmarks/${id}`, {method:'DELETE'}); state.serverBookmarks = await api('/api/bookmarks'); bookmarksPage($('main')); notify('Bookmark removed.'); }
  catch(e) { notify(`Could not remove bookmark: ${e.message}`); }
}

/* Server-backed study planner */
studyPlannerPage = function(main) {
  if (!state.user) return authPage(main, 'login');
  const tasks = Array.isArray(state.plannerTasks) ? state.plannerTasks : [];
  const today = new Date().toISOString().slice(0,10);
  const sorted = tasks.slice().sort((a,b) => String(a.date).localeCompare(String(b.date)));
  main.innerHTML = pageTitle('Study Planner', 'Plan your study sessions and keep them synchronised with your account.') + `
    <section class="card"><h3>Add a study task</h3><form class="form" onsubmit="fthAddTask(event)">
      <label for="fthTaskTitle">Task or topic</label><input id="fthTaskTitle" maxlength="180" required placeholder="e.g. Revise heat transfer mechanisms">
      <div class="fth-personal-grid"><div><label for="fthTaskDate">Target date</label><input id="fthTaskDate" type="date" min="${today}" value="${today}" required></div><div><label for="fthTaskDuration">Planned minutes</label><input id="fthTaskDuration" type="number" min="5" max="1440" value="60" required></div></div>
      <button class="btn primary" id="fthAddTaskButton">Add to planner</button></form></section>
    <section class="card"><div class="row" style="justify-content:space-between;flex-wrap:wrap"><h3>My study tasks</h3><span class="fth-pill">${tasks.filter(t=>!t.done).length} pending · ${tasks.filter(t=>t.done).length} completed</span></div>
    ${sorted.length ? sorted.map(t => `<div class="fth-task ${t.done?'done':''}"><input type="checkbox" ${t.done?'checked':''} aria-label="Mark ${esc(t.title)} complete" onchange="fthToggleTask(${Number(t.id)},this.checked)"><div style="flex:1;min-width:0"><b class="fth-task-title">${esc(t.title)}</b><div class="fth-mini">${esc(FTH_PERSONAL.date(t.date))} · ${Number(t.minutes)} minutes</div></div><button class="btn" onclick="fthDeleteTask(${Number(t.id)})">Delete</button></div>`).join('') : '<p class="fth-mini">Your planner is empty. Add your first study task above.</p>'}</section>
    <p class="fth-mini">Tasks are stored on the Hub server and synchronised to your signed-in account.</p>`;
};
fthAddTask = async function(e) {
  e.preventDefault(); if (!state.user) return notify('Please sign in first.');
  const title=$('fthTaskTitle')?.value.trim(), date=$('fthTaskDate')?.value, minutes=Number($('fthTaskDuration')?.value);
  if (!title || !date || !Number.isFinite(minutes) || minutes<5) return notify('Enter a task, a valid date and at least five minutes.');
  const button=$('fthAddTaskButton'); if(button)button.disabled=true;
  try { await api('/api/planner',{method:'POST',body:{title,date,minutes}}); state.plannerTasks=await api('/api/planner'); studyPlannerPage($('main')); notify('Study task saved to your account.',true); }
  catch(err){notify(`Could not add task: ${err.message}`);if(button)button.disabled=false;}
};
fthToggleTask = async function(id,done) {
  try { await api(`/api/planner/${id}?done=${done?'true':'false'}`,{method:'PATCH'}); state.plannerTasks=await api('/api/planner'); studyPlannerPage($('main')); }
  catch(err){notify(`Could not update task: ${err.message}`);studyPlannerPage($('main'));}
};
fthDeleteTask = async function(id) {
  if (!confirm('Delete this study task?')) return;
  try { await api(`/api/planner/${id}`,{method:'DELETE'}); state.plannerTasks=await api('/api/planner'); studyPlannerPage($('main')); notify('Study task deleted.'); }
  catch(err){notify(`Could not delete task: ${err.message}`);}
};

/* Server-backed achievements */
achievementsPage = function(main) {
  if (!state.user) return authPage(main, 'login');
  const data=state.serverAchievements || {xp:0,streak:0,badges:[],unlocked:0};
  const icons={first_session:'🌱',five_sessions:'📚',high_score:'🎯',streak3:'🗓️',xp500:'⭐'};
  const descriptions={first_session:'Complete your first recorded mock examination.',five_sessions:'Complete five recorded learning sessions.',high_score:'Record a score of at least 80%.',streak3:'Study on three consecutive days.',xp500:'Earn at least 500 learning XP.'};
  const badges=Array.isArray(data.badges)?data.badges:[];
  main.innerHTML=pageTitle('Achievements & Streaks','Milestones calculated from learning activity recorded on the Hub server.')+`
    <section class="fth-stat-grid"><div class="fth-stat"><span>Learning XP</span><strong>${Number(data.xp)||0}</strong></div><div class="fth-stat"><span>Current streak</span><strong>${Number(data.streak)||0} day(s)</strong></div><div class="fth-stat"><span>Unlocked badges</span><strong>${Number(data.unlocked)||0}/${badges.length}</strong></div><div class="fth-stat"><span>Recorded sessions</span><strong>${Number(state.serverAnalytics?.total_attempts)||0}</strong></div></section>
    <section class="card"><h3>Milestone collection</h3><div class="fth-badge-grid">${badges.map(b=>`<article class="fth-achievement ${b.unlocked?'':'locked'}"><div class="emoji">${icons[b.id]||'🏅'}</div><b>${esc(b.title||'Achievement')}</b><p class="fth-mini">${esc(descriptions[b.id]||'Keep learning to unlock this milestone.')}</p><span class="fth-pill">${b.unlocked?'Unlocked':'Not yet unlocked'}</span></article>`).join('')}</div></section>
    <p class="fth-mini">XP and badges are motivational measures, not official academic scores or departmental rankings.</p>`;
};

/* Server-backed analytics and topic-level performance */
progressPage = async function(main) {
  if (!state.user) return authPage(main,'login');
  main.innerHTML = pageTitle('Performance Centre','Loading your recorded learning activity…') + '<div class="card">Please wait…</div>';

  let progress = null, error = '';
  try {
    progress = await api('/api/progress');
    const attempts = Array.isArray(progress?.attempts) ? progress.attempts : [];
    const percentages = attempts.map(a => Number(a.percentage) || 0);
    state.serverAnalytics = {
      total_attempts:Number(progress?.total_attempts ?? attempts.length),
      average:Number(progress?.average ?? (percentages.length ? percentages.reduce((a,b)=>a+b,0)/percentages.length : 0)),
      best_score:percentages.length ? Math.max(...percentages) : 0,
      topic_performance:[],
      weak_topics:[],
      history:attempts
    };
  } catch (err) {
    error = err.message;
  }

  const attempts = Array.isArray(progress?.attempts) ? progress.attempts : [];
  const local = getLocalAttempts();
  const percentages = attempts.map(a => Number(a.percentage) || 0);
  const average = progress ? Number(progress.average ?? (percentages.length ? percentages.reduce((a,b)=>a+b,0)/percentages.length : 0)) : 0;
  const best = percentages.length ? Math.max(...percentages) : 0;
  const recent = attempts.slice(0,15);
  const localAverage = getAverageAttemptScore();

  main.innerHTML = pageTitle('Performance Centre','Review your server-recorded mock results and locally recorded practice activity.') + `
    ${error ? `<div class="card bad">Server progress could not be refreshed: ${esc(error)}. Your locally recorded activity is still shown below.</div>` : ''}
    <section class="fth-stat-grid">
      <div class="fth-stat"><span>Server-recorded attempts</span><strong>${Number(progress?.total_attempts ?? attempts.length)}</strong></div>
      <div class="fth-stat"><span>Server average</span><strong>${progress ? `${average.toFixed(1)}%` : '—'}</strong></div>
      <div class="fth-stat"><span>Best server score</span><strong>${progress ? `${best.toFixed(1)}%` : '—'}</strong></div>
      <div class="fth-stat"><span>Local practice/mock sessions</span><strong>${local.length}</strong></div>
    </section>
    <section class="card">
      <h3>Recent server-recorded attempts</h3>
      ${recent.length ? `<div style="overflow:auto"><table><thead><tr><th>Date</th><th>Activity</th><th>Score</th><th>Percentage</th></tr></thead><tbody>
        ${recent.map(a=>`<tr><td>${esc(a.created_at ? new Date(a.created_at).toLocaleDateString() : '—')}</td><td>${esc(a.kind || 'Assessment')}</td><td>${esc(a.score ?? '—')} / ${esc(a.total ?? '—')}</td><td>${Number(a.percentage)||0}%</td></tr>`).join('')}
      </tbody></table></div>` : '<p>No server-recorded attempts yet. Complete and submit a mock examination to build this history.</p>'}
    </section>
    <section class="card">
      <h3>Local learning activity</h3>
      ${local.length ? `<p><b>${localAverage}%</b> average across ${local.length} practice/mock session(s) recorded on this browser.</p>
        <div class="fth-progress"><i style="width:${localAverage}%"></i></div>
        <div style="overflow:auto"><table><thead><tr><th>Activity</th><th>Score</th><th>Date</th></tr></thead><tbody>
          ${local.slice().reverse().slice(0,15).map(a=>`<tr><td>${esc(a.label || a.type)}</td><td>${Number(a.percentage)||0}%</td><td>${esc(a.date ? new Date(a.date).toLocaleDateString() : '—')}</td></tr>`).join('')}
        </tbody></table></div>` : '<p>No local practice or mock sessions have been recorded on this device yet.</p>'}
    </section>
    <p class="fth-mini">This backend version provides overall progress records, not topic-level analytics. Topic accuracy will appear when the server records question-level topic data.</p>`;
};

/* Study materials: upload and manage personal PDF/DOCX/PPTX files */
async function fthLoadMaterials() { state.studyMaterials=await api('/api/materials'); return state.studyMaterials; }
function materialsPanelHtml() {
  const courses=Array.isArray(state.courses)?state.courses:[];
  const rows=Array.isArray(state.studyMaterials)?state.studyMaterials:[];
  return `<section class="card"><h3>My uploaded study materials</h3><p class="fth-mini">Upload PDF, DOCX or PPTX notes (maximum 12 MB each). The Hub extracts text so you can retrieve and work with your materials later.</p>
    <form class="form" onsubmit="fthUploadMaterial(event)"><label for="fthMaterialFile">Choose a document</label><input id="fthMaterialFile" type="file" accept=".pdf,.docx,.pptx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.presentationml.presentation" required>
    <label for="fthMaterialCourse">Related course (optional)</label><select id="fthMaterialCourse"><option value="">No course selected</option>${courses.map(c=>`<option value="${Number(c.id)}">${esc(c.code)} — ${esc(c.title)}</option>`).join('')}</select><button class="btn primary" id="fthMaterialUploadButton">Upload material</button></form>
    <div id="fthMaterialList">${rows.length?rows.map(m=>`<article class="fth-task"><div style="flex:1;min-width:0"><b>${esc(m.filename)}</b><div class="fth-mini">${Number(m.characters_extracted)||0} extracted characters · ${esc(m.created_at||'')}</div></div><button class="btn" onclick="fthReadMaterial(${Number(m.id)})">Read</button><button class="btn" onclick="fthDeleteMaterial(${Number(m.id)})">Delete</button></article>`).join(''):'<p class="fth-mini">No study materials uploaded yet.</p>'}</div><div id="fthMaterialPreview"></div></section>`;
}
async function resourcesPageV12(main) {
  const q=state.resourceQuery.toLowerCase().trim();
  const filtered=state.resources.map((r,index)=>({r,index})).filter(({r})=>`${r.title||r.name||''} ${r.description||''}`.toLowerCase().includes(q));
  main.innerHTML=pageTitle('Study Resources','Explore departmental resources and manage your personal study library.')+`
    <section class="card"><input id="resourceSearch" type="search" value="${esc(state.resourceQuery)}" placeholder="Search by title or description" oninput="searchResources(this.value)"><p class="muted">${filtered.length} of ${state.resources.length} departmental resource(s)</p></section>
    <div class="grid">${filtered.length?filtered.map(({r,index})=>`<article class="card"><h3>${esc(r.title||r.name||'Resource')}</h3><p>${esc(r.description||'')}</p><div class="row" style="gap:8px;flex-wrap:wrap">${r.url||r.link?`<a class="btn primary" href="${esc(r.url||r.link)}" target="_blank" rel="noopener noreferrer">Open Resource</a>`:'<span class="muted">No link provided</span>'}<button class="btn" onclick="toggleBookmark(${index})">${isBookmarked(r)?'★ Saved':'☆ Save'}</button></div></article>`).join(''):'<div class="card">No matching resources found.</div>'}</div>
    ${state.user?materialsPanelHtml():`<section class="card"><p>Sign in to upload and manage your personal study materials.</p></section>`}`;
}
resourcesPage = function(main) { return resourcesPageV12(main); };
async function fthUploadMaterial(e) {
  e.preventDefault(); if(!state.user)return notify('Please sign in first.');
  const input=$('fthMaterialFile'), file=input?.files?.[0]; if(!file)return notify('Choose a document first.');
  if(file.size>12*1024*1024)return notify('The selected file exceeds the 12 MB limit.');
  const button=$('fthMaterialUploadButton'); if(button){button.disabled=true;button.textContent='Uploading…';}
  const form=new FormData();form.append('file',file);
  const course=$('fthMaterialCourse')?.value;if(course)form.append('course_id',course);
  try {
    const result=await api('/api/materials/upload',{method:'POST',body:form});
    state.studyMaterials=await fthLoadMaterials();
    resourcesPage($('main'));
    notify(`Uploaded ${result.filename||file.name}. ${Number(result.characters_extracted)||0} characters extracted.`,true);
  } catch(err) { notify(`Upload failed: ${err.message}`);if(button){button.disabled=false;button.textContent='Upload material';} }
}
async function fthReadMaterial(id) {
  const preview=$('fthMaterialPreview');if(preview)preview.innerHTML='<div class="card">Loading document text…</div>';
  try {
    const data=await api(`/api/materials/${id}`);
    const target=$('fthMaterialPreview');if(target)target.innerHTML=`<section class="card"><div class="row" style="justify-content:space-between;gap:8px"><h3>${esc(data.filename||'Study material')}</h3><button class="btn" onclick="document.getElementById('fthMaterialPreview').innerHTML=''">Close</button></div><pre style="white-space:pre-wrap;overflow-wrap:anywhere;max-height:520px;overflow:auto">${esc(data.text||'No extractable text was found in this document.')}</pre></section>`;
  } catch(err) { if(preview)preview.innerHTML=`<div class="card bad">${esc(err.message)}</div>`; }
}
async function fthDeleteMaterial(id) {
  if(!confirm('Delete this uploaded study material?'))return;
  try { await api(`/api/materials/${id}`,{method:'DELETE'});state.studyMaterials=await fthLoadMaterials();resourcesPage($('main'));notify('Study material deleted.'); }
  catch(err){notify(`Could not delete material: ${err.message}`);}
}

/* Settings page now reads and writes the server preference record. */
settingsPage = function(main) {
  if(!state.user)return authPage(main,'login');
  const p=state.serverPreferences||{theme:'light',compact:false};
  main.innerHTML=pageTitle('Personalisation Settings','Your appearance preferences are saved to your student account.')+`
    <section class="card"><h3>Appearance</h3>
      <div class="fth-settings-row"><div><b>Dark theme</b><div class="fth-mini">Use a darker interface for low-light study.</div></div><input type="checkbox" ${p.theme==='dark'?'checked':''} onchange="fthSetTheme(this.checked)" aria-label="Enable dark theme"></div>
      <div class="fth-settings-row"><div><b>Compact layout</b><div class="fth-mini">Reduce spacing between dashboard elements.</div></div><input type="checkbox" ${p.compact?'checked':''} onchange="fthSetCompact(this.checked)" aria-label="Enable compact layout"></div>
    </section><section class="card"><h3>Data and privacy</h3><p class="fth-mini">Planner tasks, bookmarks and appearance preferences are synchronised to your signed-in account. Study materials are private to your account. Tutor conversation history remains stored locally in this browser.</p><button class="btn" onclick="go('home')">Return to dashboard</button></section>`;
};
fthSetTheme = async function(enabled) { await fthSavePreferences({theme:enabled?'dark':'light'}); if(state.page==='settings')settingsPage($('main')); };
fthSetCompact = async function(enabled) { await fthSavePreferences({compact:!!enabled}); if(state.page==='settings')settingsPage($('main')); };

/* Re-run startup with account features loaded after authentication. */
startApp = async function() {
  const app=$('app');if(!app)return;
  app.innerHTML='<div class="loading">Connecting to FoodTech Academic Hub…</div>';
  await boot();
  if(state.user) {
    await fthLoadAccountFeatures();
    fthApplyPreferences();
  } else {
    document.body.classList.remove('fth-dark','fth-compact');
  }
  await go('home');
  if(state.lastBootstrapError)notify('The hub opened, but course data could not load. Use Refresh or try again shortly.');
};

/* After login/register, refresh account-linked data before showing dashboard. */
const fthLoginOriginal = login;
login = async function(e) {
  await fthLoginOriginal(e);
  if(state.user && token()) { await fthLoadAccountFeatures();fthApplyPreferences();if(state.page==='home')await go('home'); }
};
const fthRegisterOriginal = register;
register = async function(e) {
  await fthRegisterOriginal(e);
  if(state.user && token()) { await fthLoadAccountFeatures();fthApplyPreferences();if(state.page==='home')await go('home'); }
};
const fthLogoutOriginal = logout;
logout = function() {
  fthLogoutOriginal();
  state.plannerTasks=[];state.serverBookmarks=[];state.serverAnalytics=null;state.serverAchievements=null;state.studyMaterials=[];
  state.serverPreferences={theme:'light',compact:false};
  document.body.classList.remove('fth-dark','fth-compact');
};

Object.assign(window, {
  startApp, go, login, register, logout,
  fthAddTask, fthToggleTask, fthDeleteTask, fthSetTheme, fthSetCompact,
  fthRefreshBookmarks, fthRemoveServerBookmark,
  fthUploadMaterial, fthReadMaterial, fthDeleteMaterial,
  uploadQuestionDocument, updateDocumentQuestionTopics
});

/* Short-lived GET cache and in-flight deduplication reduce repeated API traffic.
   Successful writes invalidate cached reads so question lists and progress refresh immediately. */
const fthApiOriginal = api;
const FTH_API_CACHE = new Map();
const FTH_API_INFLIGHT = new Map();
api = async function(path, options = {}) {
  const method = String(options.method || 'GET').toUpperCase();
  if (method !== 'GET') {
    const result = await fthApiOriginal(path, options);
    FTH_API_CACHE.clear();
    return result;
  }

  const key = `${token()}::${String(path)}`;
  const cached = FTH_API_CACHE.get(key);
  if (cached && cached.expires > Date.now()) {
    return cached.value == null ? cached.value : JSON.parse(JSON.stringify(cached.value));
  }
  if (FTH_API_INFLIGHT.has(key)) return FTH_API_INFLIGHT.get(key);

  const request = fthApiOriginal(path, options).then(data => {
    FTH_API_CACHE.set(key, {
      value:data == null ? data : JSON.parse(JSON.stringify(data)),
      expires:Date.now() + 5000
    });
    return data;
  }).finally(() => FTH_API_INFLIGHT.delete(key));

  FTH_API_INFLIGHT.set(key, request);
  return request;
};

/* Rebind the app's primary startup after all V1.2 overrides are installed. */
startApp();
