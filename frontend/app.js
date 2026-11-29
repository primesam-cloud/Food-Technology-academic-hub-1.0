/* Food Technology Academic Hub — frontend/app.js
   Compatible with the existing FastAPI backend (v1.0.2).
   Replace the complete contents of frontend/app.js with this file.
*/
'use strict';

const API = 'https://food-technology-academic-hub-1-0-2.onrender.com';

const state = {
  user: null,
  courses: [],
  announcements: [],
  resources: [],
  page: 'home',
  practice: [],
  mock: null,
  adminQuestions: [],
  allStudents: [],
  mockStartedAt: null,
  mockTimer: null
};

const $ = id => document.getElementById(id);
const token = () => localStorage.getItem('FTH_TOKEN');

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[ch]));
}

function messageFrom(data, fallback = 'Request failed') {
  let detail = data?.detail ?? data?.message ?? data?.error;

  if (Array.isArray(detail)) {
    detail = detail.map(x => x?.msg || JSON.stringify(x)).join('; ');
  } else if (detail && typeof detail === 'object') {
    detail = detail.msg || detail.message || JSON.stringify(detail);
  }

  return String(detail || fallback);
}

async function api(path, options = {}) {
  const headers = { ...(options.headers || {}) };

  if (token()) {
    headers.Authorization = `Bearer ${token()}`;
  }

  const config = { ...options, headers };

  if (
    config.body &&
    !(config.body instanceof FormData) &&
    typeof config.body !== 'string'
  ) {
    headers['Content-Type'] = 'application/json';
    config.body = JSON.stringify(config.body);
  }

  let response;

  try {
    response = await fetch(API + path, config);
  } catch (error) {
    throw new Error(
      'Cannot connect to the server. Check your internet connection and try again.'
    );
  }

  const raw = await response.text();

  let data = null;

  if (raw) {
    try {
      data = JSON.parse(raw);
    } catch {
      data = { detail: raw };
    }
  }

  if (!response.ok) {
    if (response.status === 401 && token()) {
      localStorage.removeItem('FTH_TOKEN');
      state.user = null;
    }

    throw new Error(
      messageFrom(data, `Server error (${response.status})`)
    );
  }

  return data;
}

function setBusy(button, busy, label = 'Please wait…') {
  if (!button) return;

  if (busy) {
    button.dataset.oldText = button.textContent;
    button.disabled = true;
    button.textContent = label;
  } else {
    button.disabled = false;

    if (button.dataset.oldText) {
      button.textContent = button.dataset.oldText;
    }
  }
}

function showNotice(target, text, type = 'error') {
  const el = typeof target === 'string' ? $(target) : target;

  if (!el) {
    alert(text);
    return;
  }

  el.className = `notice ${type}`;
  el.textContent = text;
}

async function boot() {
  try {
    const data = await api('/api/bootstrap');

    state.courses = Array.isArray(data?.courses)
      ? data.courses
      : [];

    state.announcements = Array.isArray(data?.announcements)
      ? data.announcements
      : [];

    state.resources = Array.isArray(data?.resources)
      ? data.resources
      : [];

  } catch (error) {
    console.error('Bootstrap error:', error);

    state.courses = [];
    state.announcements = [];
    state.resources = [];
  }

  render();
}

function render() {
  const app = $('app');

  if (!app) return;

  if (!state.user) {
    return renderAuth();
  }

  const tabs = [
    'home',
    'courses',
    'practice',
    'mock',
    'tutor',
    'progress',
    'leaderboard',
    'resources'
  ];

  app.innerHTML = `
    <div class="shell">

      <header class="top">
        <div class="brand">🥗 FoodTech Academic Hub</div>

        <div class="row">
          <span class="pill">${esc(state.user.role)}</span>
          <button class="btn" onclick="logout()">Logout</button>
        </div>
      </header>

      <nav class="nav">
        ${tabs.map(p => `
          <button
            class="${state.page === p ? 'active' : ''}"
            onclick="go('${p}')"
          >
            ${p[0].toUpperCase() + p.slice(1)}
          </button>
        `).join('')}

        ${
          state.user.role === 'admin'
            ? `
              <button
                class="${state.page === 'admin' ? 'active' : ''}"
                onclick="go('admin')"
              >
                Admin
              </button>
            `
            : ''
        }
      </nav>

      <main id="main">
        <div class="card">Loading…</div>
      </main>

    </div>
  `;

  loadPage();
}

function renderAuth() {
  const app = $('app');

  if (!app) return;

  app.innerHTML = `
    <div class="shell">

      <div class="auth card">

        <h1>🥗 FoodTech Academic Hub</h1>

        <p class="muted">
          Learn • Practice • Test • Improve
        </p>

        <div class="row">

          <button
            id="loginTab"
            class="btn primary"
            onclick="authMode('login')"
          >
            Login
          </button>

          <button
            id="regTab"
            class="btn"
            onclick="authMode('register')"
          >
            Student Registration
          </button>

        </div>

        <div id="authForm"></div>

      </div>

    </div>
  `;

  authMode('login');
}

function authMode(mode) {
  const form = $('authForm');

  if (!form) return;

  const login = mode === 'login';

  $('loginTab')?.classList.toggle('primary', login);
  $('regTab')?.classList.toggle('primary', !login);

  form.innerHTML = login
    ? `
      <form class="form" onsubmit="login(event)">

        <input
          id="authEmail"
          type="email"
          placeholder="Email address"
          autocomplete="email"
          required
        >

        <input
          id="authPassword"
          type="password"
          placeholder="Password"
          autocomplete="current-password"
          required
        >

        <button
          class="btn primary"
          type="submit"
        >
          Login
        </button>

        <p id="authMsg" class="muted"></p>

      </form>
    `
    : `
      <form class="form" onsubmit="register(event)">

        <input
          id="regName"
          placeholder="Full name"
          autocomplete="name"
          required
        >

        <input
          id="regEmail"
          type="email"
          placeholder="Email address"
          autocomplete="email"
          required
        >

        <input
          id="regMatric"
          placeholder="Matric number (optional)"
        >

        <input
          id="regPassword"
          type="password"
          placeholder="Password (at least 6 characters)"
          minlength="6"
          autocomplete="new-password"
          required
        >

        <select id="regLevel">
          <option>100 Level</option>
          <option>200 Level</option>
          <option>300 Level</option>
          <option>400 Level</option>
          <option>500 Level</option>
        </select>

        <button
          class="btn primary"
          type="submit"
        >
          Create Student Account
        </button>

        <p id="authMsg" class="muted"></p>

      </form>
    `;
}

async function login(event) {
  event.preventDefault();

  const button = event.submitter;

  setBusy(button, true, 'Logging in…');

  try {
    const result = await api('/api/auth/login', {
      method: 'POST',

      body: {
        email: $('authEmail').value.trim(),
        password: $('authPassword').value
      }
    });

    localStorage.setItem('FTH_TOKEN', result.token);

    state.user = result.user;
    state.page = 'home';

    await boot();

  } catch (error) {
    showNotice('authMsg', error.message);

  } finally {
    setBusy(button, false);
  }
}

async function register(event) {
  event.preventDefault();

  const button = event.submitter;

  setBusy(button, true, 'Creating account…');

  try {
    const result = await api('/api/auth/register', {
      method: 'POST',

      body: {
        name: $('regName').value.trim(),
        email: $('regEmail').value.trim(),
        password: $('regPassword').value,
        level: $('regLevel').value,
        department: 'Food Technology',
        matric_no: $('regMatric').value.trim() || null
      }
    });

    localStorage.setItem('FTH_TOKEN', result.token);

    state.user = result.user;
    state.page = 'home';

    await boot();

  } catch (error) {
    showNotice('authMsg', error.message);

  } finally {
    setBusy(button, false);
  }
}

function logout() {
  localStorage.removeItem('FTH_TOKEN');

  state.user = null;
  state.practice = [];
  state.mock = null;

  stopMockTimer();

  state.page = 'home';

  render();
}

function go(page) {
  if (page === 'admin' && state.user?.role !== 'admin') {
    alert('Admin access required.');
    return;
  }

  state.page = page;

  render();
}

async function loadPage() {
  const main = $('main');

  if (!main) return;

  const pages = {
    home,
    courses,
    practice: practicePage,
    mock: mockPage,
    tutor,
    progress,
    leaderboard,
    resources,
    admin
  };

  const handler = pages[state.page] || home;

  try {
    await handler(main);

  } catch (error) {
    console.error(`${state.page} page error:`, error);

    main.innerHTML = `
      <div class="card">

        <h3>Unable to load this page</h3>

        <p class="bad">
          ${esc(error.message)}
        </p>

        <button
          class="btn"
          onclick="loadPage()"
        >
          Try again
        </button>

      </div>
    `;
  }
}

function home(main) {
  const firstName =
    String(state.user?.name || 'Student').split(' ')[0];

  main.innerHTML = `
    <section class="hero">

      <h1>
        Welcome, ${esc(firstName)} 👋
      </h1>

      <p>
        Study smarter. Perform better. Build mastery one question at a time.
      </p>

      <p class="muted">
        ${esc(state.user.level || '')}
        •
        ${esc(state.user.department || 'Food Technology')}
      </p>

    </section>

    <div class="stats">

      <div class="card stat">
        <span class="muted">Courses</span>
        <b>${state.courses.length}</b>
      </div>

      <div class="card stat">
        <span class="muted">Topics</span>
        <b>
          ${state.courses.reduce(
            (n, c) => n + (c.topics || []).length,
            0
          )}
        </b>
      </div>

      <div class="card stat">
        <span class="muted">Announcements</span>
        <b>${state.announcements.length}</b>
      </div>

      <div class="card stat">
        <span class="muted">Account</span>
        <b>
          ${state.user.role === 'admin' ? 'Admin' : 'Student'}
        </b>
      </div>

    </div>

    <div class="grid" style="margin-top:14px">

      <div class="card">
        <h3>Quick Practice</h3>
        <p class="muted">
          Practise questions from the database.
        </p>

        <button
          class="btn primary"
          onclick="go('practice')"
        >
          Start Practice
        </button>
      </div>

      <div class="card">
        <h3>Mock Exam</h3>

        <p class="muted">
          Generate a timed examination.
        </p>

        <button
          class="btn primary"
          onclick="go('mock')"
        >
          Generate Mock
        </button>
      </div>

      <div class="card">
        <h3>AI Tutor</h3>

        <p class="muted">
          Ask questions about your studies.
        </p>

        <button
          class="btn primary"
          onclick="go('tutor')"
        >
          Ask Tutor
        </button>
      </div>

    </div>

    <div
      class="card"
      style="margin-top:14px"
    >

      <h3>Latest Announcements</h3>

      ${
        state.announcements.length
          ? state.announcements
              .slice(0, 5)
              .map(a => `
                <p>
                  <b>${esc(a.title)}</b>
                  <br>
                  ${esc(a.body)}
                </p>
              `)
              .join('')
          : '<p class="muted">No announcements yet.</p>'
      }

    </div>
  `;
}

async function courses(main) {
  main.innerHTML = `
    <div class="card">

      <h2>Courses</h2>

      <p class="muted">
        Select a course to view its topics.
      </p>

      <div id="courseList"></div>

    </div>
  `;

  const list = $('courseList');

  if (!state.courses.length) {
    list.innerHTML = `
      <p class="muted">
        No courses available.
      </p>
    `;

    return;
  }

  list.innerHTML = state.courses
    .map(c => `
      <details class="card">

        <summary>
          <b>${esc(c.code)}</b>
          —
          ${esc(c.title)}
        </summary>

        <p>
          ${esc(c.description || '')}
        </p>

        ${
          (c.topics || []).length
            ? `
              <ul>
                ${c.topics.map(t => `
                  <li>
                    ${esc(t.title)}
                    ${
                      t.description
                        ? ` — ${esc(t.description)}`
                        : ''
                    }
                  </li>
                `).join('')}
              </ul>
            `
            : '<p class="muted">No topics added yet.</p>'
        }

      </details>
    `)
    .join('');
}

async function practicePage(main) {
  main.innerHTML = `
    <div class="card">

      <h2>Practice</h2>

      <p class="muted">
        Choose a course and number of questions.
      </p>

      <form
        class="form"
        onsubmit="startPractice(event)"
      >

        <select id="practiceCourse">
          <option value="">
            All courses
          </option>

          ${state.courses.map(c => `
            <option value="${c.id}">
              ${esc(c.code)} — ${esc(c.title)}
            </option>
          `).join('')}

        </select>

        <select id="practiceCount">
          <option value="5">5 questions</option>
          <option value="10" selected>10 questions</option>
          <option value="20">20 questions</option>
          <option value="30">30 questions</option>
          <option value="50">50 questions</option>
        </select>

        <select id="practiceDifficulty">
          <option value="">Any difficulty</option>
          <option value="easy">Easy</option>
          <option value="medium">Medium</option>
          <option value="hard">Hard</option>
        </select>

        <button
          class="btn primary"
          type="submit"
        >
          Start Practice
        </button>

      </form>

      <div id="practiceArea"></div>

    </div>
  `;
}

async function startPractice(event) {
  event.preventDefault();

  const courseId = $('practiceCourse')?.value || '';
  const limit = Number($('practiceCount')?.value || 10);
  const difficulty = $('practiceDifficulty')?.value || '';

  const area = $('practiceArea');

  if (!area) return;

  area.innerHTML = `
    <div class="card">
      Loading questions…
    </div>
  `;

  try {
    const params = new URLSearchParams();

    params.set('limit', limit);

    if (courseId) {
      params.set('course_id', courseId);
    }

    if (difficulty) {
      params.set('difficulty', difficulty);
    }

    const data = await api(`/api/practice?${params.toString()}`);

    state.practice = Array.isArray(data?.questions)
      ? data.questions
      : [];

    state.practiceIndex = 0;
    state.practiceScore = 0;

    renderPracticeQuestion();

  } catch (error) {
    area.innerHTML = `
      <p class="bad">
        ${esc(error.message)}
      </p>
    `;
  }
}

function beginSelectedPractice() {
  renderPracticeQuestion();
}

function renderPracticeQuestion() {
  const area = $('practiceArea');

  if (!area) return;

  const index = state.practiceIndex || 0;

  if (!state.practice.length) {
    area.innerHTML = `
      <div class="card">
        <p>
          No practice questions are available for this selection.
        </p>
      </div>
    `;

    return;
  }

  if (index >= state.practice.length) {
    area.innerHTML = `
      <div class="card">

        <h2>Practice Complete 🎉</h2>

        <p>
          Score:
          <b>
            ${state.practiceScore}/${state.practice.length}
          </b>
        </p>

        <button
          class="btn primary"
          onclick="practicePage($('main'))"
        >
          Practise Again
        </button>

      </div>
    `;

    return;
  }

  const q = state.practice[index];

  const options = [
    q.option_a,
    q.option_b,
    q.option_c,
    q.option_d
  ];

  area.innerHTML = `
    <div class="card">

      <div class="row" style="justify-content:space-between">
        <b>
          Question ${index + 1}
          of
          ${state.practice.length}
        </b>

        <span class="pill">
          ${esc(q.difficulty || 'medium')}
        </span>
      </div>

      <h3>
        ${esc(q.question)}
      </h3>

      <div class="form">

        ${options.map((option, i) => `
          <button
            class="btn"
            onclick="checkPracticeAnswer(${i})"
          >
            ${String.fromCharCode(65 + i)}.
            ${esc(option)}
          </button>
        `).join('')}

      </div>

      <div id="practiceFeedback"></div>

    </div>
  `;
}

function checkPracticeAnswer(selected) {
  const index = state.practiceIndex || 0;
  const q = state.practice[index];

  if (!q) return;

  const feedback = $('practiceFeedback');

  const correct =
    Number(q.correct_answer) === Number(selected);

  if (correct) {
    state.practiceScore =
      (state.practiceScore || 0) + 1;
  }

  if (feedback) {
    feedback.innerHTML = `
      <div class="card">

        <h3 class="${correct ? 'good' : 'bad'}">
          ${correct ? 'Correct! ✅' : 'Incorrect ❌'}
        </h3>

        ${
          !correct
            ? `
              <p>
                Correct answer:
                <b>
                  ${String.fromCharCode(
                    65 + Number(q.correct_answer)
                  )}
                </b>
              </p>
            `
            : ''
        }

        ${
          q.explanation
            ? `<p>${esc(q.explanation)}</p>`
            : ''
        }

        <button
          class="btn primary"
          onclick="nextPracticeQuestion()"
        >
          ${
            index + 1 >= state.practice.length
              ? 'Finish'
              : 'Next Question'
          }
        </button>

      </div>
    `;
  }
}

function nextPracticeQuestion() {
  state.practiceIndex =
    (state.practiceIndex || 0) + 1;

  renderPracticeQuestion();
}

async function mockPage(main) {
  stopMockTimer();

  main.innerHTML = `
    <div class="card">

      <h2>Mock Examination</h2>

      <p class="muted">
        Generate a full mock examination from the question bank.
      </p>

      <form
        class="form"
        onsubmit="generateMock(event)"
      >

        <select id="mockCourse">
          <option value="">
            All courses
          </option>

          ${state.courses.map(c => `
            <option value="${c.id}">
              ${esc(c.code)} — ${esc(c.title)}
            </option>
          `).join('')}

        </select>

        <input
          id="mockCount"
          type="number"
          min="1"
          max="100"
          value="20"
          placeholder="Number of questions"
          required
        >

        <input
          id="mockMinutes"
          type="number"
          min="1"
          max="180"
          value="60"
          placeholder="Time in minutes"
          required
        >

        <button
          class="btn primary"
          type="submit"
        >
          Generate Mock
        </button>

      </form>

      <div id="mockArea"></div>

    </div>
  `;
}

async function generateMock(event) {
  event.preventDefault();

  const courseId = $('mockCourse')?.value || '';
  const count 
