# Load test: 300 students in one exam

Target (SPEC section 8): **300 simultaneous exam takers, autosave p95 < 300 ms.**

## Status

**Not run yet.** k6 is not installed on the development machine, and a meaningful result needs the production
stack (nginx, php-fpm, MySQL 8, Redis queue and cache) on hardware like the real server; `php artisan serve`
handles one request at a time and would only measure itself. Run it on staging before the first real exam and
fill in the results table below. Until then, no performance claim is made.

## What the script does

`loadtest/exam.js` (k6). Each virtual user is one student:

1. Arrives within the first minute (staggered), gets the CSRF cookie and signs in.
2. Reads the quiz, accepts the disclosure and starts an attempt (30 questions, 60-minute limit).
3. Answers every question after a random pause (mean 6 s, `THINK`), changes about 15% of answers,
   sends an integrity event batch every 5 answers (about 10% of questions include a blur/focus pair).
4. Submits with the honesty statement and checks that the attempt is graded.

With 300 VUs and the defaults this is roughly 50 autosaves per second at the peak, which is heavier than a real
class (students think longer than 6 s on average). Raise `THINK` to model a calmer exam.

Thresholds (the run fails if any is missed): autosave p95 < 300 ms, events p95 < 500 ms, start and submit
p95 < 1.5 s, under 1% failed requests, over 99% checks passed.

## How to run (staging only)

```sh
# On the server
php artisan lms:loadtest-seed --students=300 --password='<choose one>'   # prints the quiz id; refuses in production
# All VUs come from one IP: raise the per-IP sign-in limit for the test, then restore it.
#   LMS_LOGIN_IP_PER_MINUTE=1000 in .env, then php artisan config:cache (or restart php-fpm)

# On the load generator (a separate machine on the campus network)
k6 run -e BASE_URL=https://lms-staging.example -e QUIZ_ID=<id> -e LT_PASSWORD='<same>' loadtest/exam.js

# Afterwards
php artisan lms:loadtest-seed --cleanup      # removes LOADTEST 101 and all LT-* accounts
```

Watch during the run: `docker stats`, MySQL `SHOW PROCESSLIST`, the queue length
(`redis-cli llen queues:default`), php-fpm `pm.status` (active vs max children), and `storage/logs/laravel.log`.

## Expected bottlenecks and settings to check first

- **php-fpm workers.** Each autosave holds a worker for its whole request. `pm.max_children` must cover the peak
  (start with 40–60 for 4 GB RAM). Too few shows as p95 rising while CPU is idle.
- **Sessions in Redis**, not the database (`SESSION_DRIVER=redis`, already set in Docker Compose); the
  database driver writes a row on every request.
- **Config, route and event caches:** `php artisan optimize` in the image.
- **OPcache** on with `validate_timestamps=0` in production.
- **MySQL:** autosave is one row update by primary key plus a small insert (`attempt_answer_changes`);
  `innodb_buffer_pool_size` should hold the working set. Check for lock waits on `attempt_answers`.
- **Rate limits:** `exam` is 600 per minute per user, far above one student's rate; the login per-IP limit is
  the one a single load generator hits.

## Results

| Date | Stack / hardware | VUs | THINK | autosave p95 | events p95 | start p95 | submit p95 | failed | Notes |
|---|---|---|---|---|---|---|---|---|---|
| _not run yet_ | | | | | | | | | |

Record any change made because of a run (worker count, indexes, caching) in DECISIONS.md.
