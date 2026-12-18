// k6 load test: 300 students taking the same timed quiz at once (SPEC section 8: autosave p95 < 300 ms).
//
// Each virtual user (VU) is one student: sign in, read the quiz, accept the disclosure and start,
// answer all questions with realistic pauses (autosave PUTs, some answers changed), send integrity
// event batches every few answers, then submit with the honesty statement.
//
// Prepare (staging only, never production):
//   php artisan lms:loadtest-seed --students=300 --password=<pw>      -> prints QUIZ_ID
//   set LMS_LOGIN_IP_PER_MINUTE=1000 on the server for the test (all VUs share one IP)
// Run:
//   k6 run -e BASE_URL=https://staging.example.edu -e QUIZ_ID=<id> -e LT_PASSWORD=<pw> loadtest/exam.js
// Optional: -e VUS=300 -e THINK=6 (mean seconds between answers) -e ORIGIN=<SPA origin, if different>
// Clean up: php artisan lms:loadtest-seed --cleanup
import http from 'k6/http';
import { check, fail, sleep } from 'k6';
import { Counter, Trend } from 'k6/metrics';

const BASE = __ENV.BASE_URL || 'http://localhost:8000';
const ORIGIN = __ENV.ORIGIN || BASE;
const QUIZ_ID = __ENV.QUIZ_ID || fail('set -e QUIZ_ID=<id> (printed by lms:loadtest-seed)');
const PASSWORD = __ENV.LT_PASSWORD || fail('set -e LT_PASSWORD=<the --password given to lms:loadtest-seed>');
const VUS = Number(__ENV.VUS || 300);
const THINK = Number(__ENV.THINK || 6);

const autosave = new Trend('lms_autosave_ms', true);
const events = new Trend('lms_events_ms', true);
const start = new Trend('lms_start_ms', true);
const submit = new Trend('lms_submit_ms', true);
const rejected = new Counter('lms_rejected');

export const options = {
  scenarios: {
    exam: {
      executor: 'per-vu-iterations',
      vus: VUS,
      iterations: 1,
      maxDuration: '40m',
      // Everyone starts within about a minute, like a class told "you may begin".
      startTime: '0s',
    },
  },
  thresholds: {
    lms_autosave_ms: ['p(95)<300'],
    lms_events_ms: ['p(95)<500'],
    lms_start_ms: ['p(95)<1500'],
    lms_submit_ms: ['p(95)<1500'],
    http_req_failed: ['rate<0.01'],
    checks: ['rate>0.99'],
  },
};

function xsrf(jar) {
  const c = jar.cookiesForURL(BASE)['XSRF-TOKEN'];
  return c && c.length ? decodeURIComponent(c[0]) : '';
}

function headers(jar, extra = {}) {
  return { headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'X-XSRF-TOKEN': xsrf(jar),
    Origin: ORIGIN, Referer: `${ORIGIN}/`, 'X-Device-Fingerprint': `k6-${__VU}`, ...extra.headers }, tags: extra.tags };
}

const pause = (mean) => sleep(Math.max(0.5, mean * (0.5 + Math.random())));

export default function () {
  const jar = http.cookieJar();
  const id = `LT-${String(__VU).padStart(4, '0')}`;
  sleep(Math.random() * 60); // staggered arrival over the first minute

  http.get(`${BASE}/sanctum/csrf-cookie`, { headers: { Origin: ORIGIN, Referer: `${ORIGIN}/` }, tags: { name: 'csrf' } });
  const login = http.post(`${BASE}/api/v1/auth/login`, JSON.stringify({ id_number: id, password: PASSWORD }), headers(jar, { tags: { name: 'login' } }));
  if (!check(login, { 'login 200': (r) => r.status === 200 })) { rejected.add(1); return; }

  const quiz = http.get(`${BASE}/api/v1/quizzes/${QUIZ_ID}`, headers(jar, { tags: { name: 'quiz' } }));
  if (!check(quiz, { 'quiz 200': (r) => r.status === 200 })) { rejected.add(1); return; }
  const version = quiz.json('data.disclosure_version');

  const s = http.post(`${BASE}/api/v1/quizzes/${QUIZ_ID}/attempts`,
    JSON.stringify({ disclosure_accepted: true, disclosure_version: version, fingerprint: `k6-${__VU}` }), headers(jar, { tags: { name: 'start' } }));
  start.add(s.timings.duration);
  if (!check(s, { 'start 2xx': (r) => r.status === 200 || r.status === 201 })) { rejected.add(1); return; }
  const attempt = s.json();
  const questions = attempt.questions || [];

  const seq = {};
  let pending = [];
  const answer = (q) => {
    seq[q.id] = (seq[q.id] || 0) + 1;
    const opt = q.options[Math.floor(Math.random() * q.options.length)].id;
    const r = http.put(`${BASE}/api/v1/attempts/${attempt.id}/answers/${q.id}`, JSON.stringify({ option_id: opt, client_seq: seq[q.id] }),
      headers(jar, { tags: { name: 'autosave' } }));
    autosave.add(r.timings.duration);
    if (!check(r, { 'autosave 200': (x) => x.status === 200 })) rejected.add(1);
  };
  const flush = () => {
    if (!pending.length) return;
    const r = http.post(`${BASE}/api/v1/attempts/${attempt.id}/events`, JSON.stringify({ events: pending }), headers(jar, { tags: { name: 'events' } }));
    events.add(r.timings.duration);
    if (!check(r, { 'events 200': (x) => x.status === 200 })) rejected.add(1);
    pending = [];
  };

  questions.forEach((q, i) => {
    pause(THINK);
    answer(q);
    if (Math.random() < 0.15) answer(q); // changed their mind
    if (Math.random() < 0.1) {
      const now = new Date();
      pending.push({ id: `${__VU}-${i}-b`, type: 'blur', client_at: now.toISOString() });
      pending.push({ id: `${__VU}-${i}-f`, type: 'focus', client_at: new Date(now.getTime() + 2000).toISOString(), duration_ms: 2000 });
    }
    if (i % 5 === 4) flush();
  });
  flush();

  pause(THINK);
  const sub = http.post(`${BASE}/api/v1/attempts/${attempt.id}/submit`, JSON.stringify({ honesty_accepted: true, fingerprint: `k6-${__VU}` }),
    headers(jar, { tags: { name: 'submit' } }));
  submit.add(sub.timings.duration);
  check(sub, { 'submit 200': (r) => r.status === 200, 'graded': (r) => r.json('status') === 'graded' });
}
