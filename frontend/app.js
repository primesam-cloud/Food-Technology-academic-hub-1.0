/* FoodTech Academic Hub — frontend/app.js
   Complete replacement frontend.
   Backend: Render v1.0.2
*/
const API = 'https://food-technology-academic-hub-1-0-2.onrender.com';

const $ = id => document.getElementById(id);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({
  '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
}[c]));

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
  mockStartedAt: null
};

function token() {
  return localStorage.getItem('FTH_TOKEN') || '';
}

async function api(path, options = {}) {
  const opts = { method: 'GET', ...options };
  const headers = { ...(opts.headers || {}) };
  headers.Accept = 'application/json';

  if (opts.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(opts.body);
  }
  if (token()) headers.Authorization = `Bearer ${token()}`;

  let response;
  try {
    response = await fetch(API + path, { ...opts, headers });
  } catch (e) {
    throw new Error('Unable to reach the server. Check your internet connection and try again.');
  }

  const text = await response.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }

  if (!response.ok) {
    let message = 'Request failed.';
    if (data && typeof data === 'object') {
      message = data.detail ?? data.message ?? data.error ?? data.msg ?? message;
      if (Array.isArray(message)) {
        message = message.map(x => typeof x === 'object' ? (x.msg || x.message || JSON.stringify(x)) : x).join('; ');
      } else if (typeof message === 'object') {
        message = message.message || message.msg || JSON.stringify(message);
      }
    } else if (typeof data === 'string' && data.trim()) {
      message = data.slice(0, 300);
    }
    throw new Error(String(message));
  }
  return data;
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
  $('app').innerHTML = `
    <header class="topbar">
      <div class="row" style="justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
        <button class="btn" onclick="go('home')">🍎 FoodTech Academic Hub</button>
        <nav class="row" style="gap:6px;flex-wrap:wrap">
          <button class="btn" onclick="go('home')">Home</button>
          <button class="btn" onclick="go('courses')">Courses</button>
          ${user ? `
            <button class="btn" onclick="go('practice')">Practice</button>
            <button class="btn" onclick="go('mock')">Mock</button>
            <button class="btn" onclick="go('progress')">Progress</button>
            <button class="btn" onclick="go('leaderboard')">Leaderboard</button>
            <button class="btn" onclick="go('resources')">Resources</button>
            <button class="btn" onclick="go('tutor')">Tutor</button>
            ${user.is_admin || user.role === 'admin' ? `<button class="btn" onclick="go('admin')">Admin</button>` : ''}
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
  main.innerHTML = `
    <section class="hero card">
      <h1>FoodTech Academic Hub 🎓</h1>
      <p>Study smarter. Practise consistently. Track your academic progress.</p>
      <div class="row" style="gap:8px;flex-wrap:wrap">
        <button class="btn primary" onclick="go('${state.user ? 'practice' : 'auth'}')">
          ${state.user ? 'Start Practice' : 'Get Started'}
        </button>
        <button class="btn" onclick="go('courses')">Explore Courses</button>
      </div>
    </section>

    ${state.announcements.length ? `
      <section>
        <h2>Announcements</h2>
        <div class="grid">
          ${state.announcements.slice(0,6).map(a => `
            <article class="card">
              <h3>${esc(a.title || 'Announcement')}</h3>
              <p>${esc(a.body || a.message || '')}</p>
              ${a.created_at ? `<small class="muted">${esc(a.created_at)}</small>` : ''}
            </article>
          `).join('')}
        </div>
      </section>
    ` : ''}

    <section class="grid">
      <div class="card"><h3>📚 Course Materials</h3><p>Access your registered courses and topics.</p></div>
      <div class="card"><h3>🧠 Practice</h3><p>Test yourself with questions from the question bank.</p></div>
      <div class="card"><h3>⏱️ Mock Examination</h3><p>Generate timed examinations for serious preparation.</p></div>
      <div class="card"><h3>📈 Progress</h3><p>Monitor your academic performance.</p></div>
    </section>
  `;
}

function coursesPage(main) {
  main.innerHTML = pageTitle('Courses', 'Available Food Technology courses and topics.') + `
    <div class="grid">
      ${state.courses.length ? state.courses.map(c => `
        <article class="card">
          <h3>${esc(c.code || '')} — ${esc(c.title || '')}</h3>
          ${c.unit || c.credit_unit ? `<p class="muted">Credit Unit: ${esc(c.unit ?? c.credit_unit)}</p>` : ''}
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
  const options = [q.option_a,q.option_b,q.option_c,q.option_d];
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
  const opts = [q.option_a,q.option_b,q.option_c,q.option_d];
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

async function submitMock(auto = false) {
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

function resourcesPage(main) {
  main.innerHTML = pageTitle('Resources','Study materials available in the hub.') + `
    <div class="grid">
      ${state.resources.length ? state.resources.map(r=>`
        <article class="card">
          <h3>${esc(r.title || r.name || 'Resource')}</h3>
          <p>${esc(r.description || '')}</p>
          ${r.url || r.link ? `<a class="btn" href="${esc(r.url || r.link)}" target="_blank" rel="noopener">Open Resource</a>` : ''}
        </article>`).join('') : '<div class="card">No resources available.</div>'}
    </div>`;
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
      <input id="csv" type="file" accept=".csv">
      <button class="btn" onclick="uploadCSV()">Upload CSV</button>
      <p class="muted small">Use the project's questions CSV template.</p>
    </div>

    <div class="card">
      <h3>Question Bank</h3>
      <input id="adminQuestionSearch" placeholder="Search questions" oninput="filterAdminQuestions()">
      <div id="adminQuestionList"></div>
    </div>`;
  updateQuestionTopics();
  loadAdminQuestions();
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
  try {
    const form = new FormData();
    form.append('file', file);
    const headers = token() ? {Authorization:`Bearer ${token()}`} : {};
    const res = await fetch(API + '/api/admin/questions/import', {method:'POST',headers,body:form});
    const data = await res.json().catch(()=>({}));
    if (!res.ok) throw new Error(data.detail || data.message || 'CSV upload failed.');
    notify('CSV uploaded successfully.', true);
    loadAdminQuestions();
  } catch (err) {
    notify(err.message);
  }
}

function coursePanel() {
  const panel = $('adminPanel');
  if (!panel) return;
  panel.innerHTML = `
    <div class="card">
      <h3>Add Course</h3>
      <form class="form" onsubmit="addCourse(event)">
        <input id="courseCode" placeholder="Course code" required>
        <input id="courseTitle" placeholder="Course title" required>
        <input id="courseUnit" type="number" min="0" step="1" placeholder="Credit unit">
        <button class="btn primary">Add Course</button>
      </form>
    </div>
    <div class="card">
      <h3>Add Topic</h3>
      <form class="form" onsubmit="addTopic(event)">
        <select id="topicCourse">${state.courses.map(c=>`<option value="${c.id}">${esc(c.code)} — ${esc(c.title)}</option>`).join('')}</select>
        <input id="topicTitle" placeholder="Topic title" required>
        <button class="btn primary">Add Topic</button>
      </form>
    </div>`;
}

async function addCourse(e) {
  e.preventDefault();
  try {
    await api('/api/admin/courses',{method:'POST',body:{
      code:$('courseCode').value.trim(), title:$('courseTitle').value.trim(),
      credit_unit:Number($('courseUnit').value || 0)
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
  if (name === 'tutor') return tutorPage(main);
  if (name === 'admin') return adminPage(main);
  homePage(main);
}

async function boot() {
  // Load public data first so the site can still render if the optional
  // session check fails.
  try {
    const b = await api('/api/bootstrap');
    state.courses = Array.isArray(b?.courses) ? b.courses : [];
    state.announcements = Array.isArray(b?.announcements) ? b.announcements : [];
    state.resources = Array.isArray(b?.resources) ? b.resources : [];
  } catch (err) {
    console.warn('Bootstrap failed:', err);
  }

  if (token()) {
    try {
      const me = await api('/api/me');
      state.user = me?.user || me || null;
    } catch (err) {
      console.warn('Session check failed:', err);
      localStorage.removeItem('FTH_TOKEN');
      state.user = null;
    }
  }
}

async function startApp() {
  $('app').innerHTML = '<div class="loading">Loading FoodTech Academic Hub…</div>';

  const timeout = new Promise((_, reject) =>
    setTimeout(() => reject(new Error('Startup timed out.')), 12000)
  );

  try {
    await Promise.race([boot(), timeout]);
  } catch (err) {
    $('app').innerHTML = `
      <div class="card" style="margin:20px">
        <h2>FoodTech Academic Hub</h2>
        <p class="bad">The app could not finish loading.</p>
        <p>${esc(err.message)}</p>
        <button class="btn primary" onclick="startApp()">Retry</button>
        <button class="btn" onclick="go('home')">Open Offline Shell</button>
      </div>`;
    return;
  }

  go('home');
}

Object.assign(window, {
  logout, go, authMode, login, register,
  startPractice, checkPracticeAnswer,
  nextPracticeQuestion, generateMock, selectMockAnswer, moveMock,
  submitMock, askTutor,
  studentsPanel, searchStudents, studentDetail,
  questionPanel, updateQuestionTopics, addQuestion, filterAdminQuestions,
  deleteQuestion, uploadCSV,
  coursePanel, addCourse, addTopic,
  announcementPanel, postAnnouncement, deleteAnnouncement,
  resourcePanel, addResource, deleteResource, loadPage,
  startApp
});

window.addEventListener('error', e => {
  console.error('FoodTech Hub error:', e.error || e.message);
});

window.addEventListener('unhandledrejection', e => {
  console.error('FoodTech Hub promise error:', e.reason);
});

startApp();
