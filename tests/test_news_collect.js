#!/usr/bin/env node
/**
 * Executable acceptance for code-nodes/news-collect.js: the hourly collection of channel B
 * (docs/pilota/CONTRATTI.md, section 7, «B · Notizie»: «Fonti», «Raccolta», «Originali»):
 * robots.txt once a day per host and its matching, the answers that stop a host, the daily
 * retry of a host stopped by server errors (T-B-RC), the files and register of a run, Rome
 * days (Spec v2.5 T17), and the n8n adapter evaluated
 * from the exact committed file with stubbed $input/$json/$getWorkflowStaticData. Every
 * robots file and page is invented (DEC-109, DEC-031 point 4).
 *
 * Run:  node tests/test_news_collect.js   (exit 0 and "ALL PASS" required)
 */

'use strict';

const path = require('path');
const fs = require('fs');
const FILE = path.join(__dirname, '..', 'code-nodes', 'news-collect.js');
const m = require(FILE);

let failures = 0;
let checks = 0;

function check(label, actual, expected) {
  checks += 1;
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a === e) {
    console.log(`  ok   ${label}`);
  } else {
    failures += 1;
    console.log(`  FAIL ${label}\n       expected ${e}\n       got      ${a}`);
  }
}

function thrown(fn) {
  try { fn(); return null; } catch (e) { return e.message; }
}

console.log('robots.txt: groups and matching (RFC 9309)');
const ROBOTS_FEEDS = 'User-agent: *\nDisallow: /Feeds/\n';
const ROBOTS_CDN = 'User-agent: *\nDisallow: /\nAllow: */feed\nAllow: /*?feed=\n';
const ROBOTS_DELAY = 'User-agent: *\nDisallow: /feed/\nCrawl-delay: 10\n';
const ROBOTS_AI = 'User-agent: *\nAllow: /\n\nUser-agent: GPTBot\nUser-agent: ClaudeBot\nDisallow: /\n';
check('a listing outside /Feeds/ is allowed', m.robotsVerdict(ROBOTS_FEEDS, '/in-vostro-aiuto/informazioni/comunicati-stampa').allowed, true);
check('the feed under /Feeds/ is not', m.robotsVerdict(ROBOTS_FEEDS, '/Feeds/comunicati').allowed, false);
check('"Disallow: /" with "Allow: */feed" allows the feed', m.robotsVerdict(ROBOTS_CDN, '/feed/').allowed, true);
check('and nothing else', m.robotsVerdict(ROBOTS_CDN, '/articolo-inventato/').allowed, false);
check('a Disallowed feed path is refused, with its crawl delay', m.robotsVerdict(ROBOTS_DELAY, '/feed/'), { allowed: false, crawl_delay: 10 });
check('a group of AI agents that disallows everything applies to us too', m.robotsVerdict(ROBOTS_AI, '/feed/').allowed, false);
check('a group named for us wins over "*"',
  m.robotsVerdict('User-agent: *\nDisallow: /\n\nUser-agent: QuartieriNews\nAllow: /feed/\n', '/feed/').allowed, true);
check('the longest rule wins', m.robotsVerdict('User-agent: *\nDisallow: /a\nAllow: /a/b\n', '/a/b/c').allowed, true);
check('on a tie Allow wins', m.robotsVerdict('User-agent: *\nDisallow: /a\nAllow: /a\n', '/a').allowed, true);
check('$ anchors the end', [m.ruleMatches('/x$', '/x'), m.ruleMatches('/x$', '/xy')], [true, false]);
check('an empty Disallow allows everything', m.robotsVerdict('User-agent: *\nDisallow:\n', '/qualsiasi').allowed, true);
check('no group at all allows the path', m.robotsVerdict('# nulla\n', '/feed/').allowed, true);
check('comments are ignored', m.robotsVerdict('User-agent: * # tutti\nDisallow: /feed/ # no\n', '/feed/').allowed, false);

console.log('answers that stop a host (CONTRATTI section 7, B, «Raccolta»)');
const ok = (body, type) => ({ statusCode: 200, headers: { 'content-type': type || 'application/rss+xml' }, body });
check('403', m.blockSignal({ statusCode: 403, body: '' }), 'HTTP 403');
check('429', m.blockSignal({ statusCode: 429, body: '' }), 'HTTP 429');
check('401', m.blockSignal({ statusCode: 401, body: '' }), 'HTTP 401');
check('a redirect to another host', m.blockSignal({ statusCode: 302, headers: { location: 'https://sso.esempio-inventato.it/x' }, body: '' }, 'https://esempio-inventato.it/feed/'),
  'redirect to https://sso.esempio-inventato.it/x');
check('a redirect within the host is not a block', m.blockSignal({ statusCode: 301, headers: { location: '/feed/' }, body: '' }, 'https://esempio-inventato.it/feed'), null);
check('a redirect within the host to a sign-in page is', m.blockSignal({ statusCode: 302, headers: { location: '/accedi?next=/feed' }, body: '' }, 'https://esempio-inventato.it/feed'),
  'redirect to /accedi?next=/feed');
check('a relative redirect is resolved against the page asked for', m.resolveLocation('altro', 'https://esempio-inventato.it/a/b'), 'https://esempio-inventato.it/a/altro');
check('a challenge page', m.blockSignal(ok('<html><div class="g-recaptcha" data-sitekey="x"></div></html>', 'text/html')), 'captcha');
check('a feed whose news mentions a captcha is not a block', m.blockSignal(ok('<rss><item><title>Il captcha inventato</title></item></rss>')), null);
check('nor is a long listing that mentions «accesso negato» in a title',
  m.blockSignal(ok('<html><title>Notizie</title><h3>Accesso negato inventato</h3>' + '<p>riga inventata</p>'.repeat(200) + '</html>', 'text/html')), null);
check('a login form', m.blockSignal(ok('<html><form><input type="password"></form></html>', 'text/html')), 'login page');
check('a block page served with 200', m.blockSignal(ok('<html><h1>Accesso negato</h1></html>', 'text/html')), 'block page');
check('a short page that says so is one too', m.blockSignal(ok('<html><p>Accesso negato</p></html>', 'text/html')), 'block page');
check('a feed is not a block', m.blockSignal(ok('<rss><channel><item><title>Inventato</title></item></channel></rss>')), null);

check('groups naming the same agent are merged before the longest rule (RFC 9309)',
  m.robotsVerdict('User-agent: *\nDisallow: /private\n\nUser-agent: *\nAllow: /private/public\n', '/private/public').allowed, true);

console.log('a run: plan, robots, pages');
const NOW = '2026-11-10T22:07:00Z';
const LATER = '2026-11-10T22:08:30Z';
const plan = m.planRun({ state: undefined, now: NOW });
check('the first run reads robots.txt of every source', plan.robots.map((r) => r.source_id), m.SOURCES.map((s) => s.source_id));
check('robots.txt is at the origin of the page', plan.robots[1].url, 'https://www.carabinieri.it/robots.txt');
{
  // RFC 9309, 2.2.4: a Sitemap record between the user-agent lines of a group does not end it.
  const g = m.parseRobots('User-agent: altro\nSitemap: https://x.invalid/sitemap.xml\nUser-agent: QuartieriNews\nDisallow: /privato\n');
  check('a Sitemap record between user-agent lines leaves them one group (RFC 9309, 2.2.4)',
    [g.length, g[0].agents, g[0].rules], [1, ['altro', 'quartierinews'], [{ allow: false, path: '/privato' }]]);
  const h = m.parseRobots('User-agent: *\nDisallow: /a\nSitemap: https://x.invalid/s.xml\nDisallow: /b\n');
  check('a Sitemap record between rules leaves them in their group', [h.length, h[0].rules.map((r) => r.path)], [1, ['/a', '/b']]);
}
const answers = [
  { source_id: 'questure.poliziadistato.it', statusCode: 200, body: 'User-agent: *\nDisallow: /sendemail/\n' },
  { source_id: 'carabinieri.it', statusCode: 200, body: ROBOTS_FEEDS },
  { source_id: 'abitarearoma.it', statusCode: 200, body: 'User-agent: *\nDisallow: /wp/wp-admin/\n' },
  { source_id: 'cdn.ilfaroonline.it', statusCode: 200, body: ROBOTS_CDN },
];
const r1 = m.afterRobots({ state: plan.state, now: NOW, answers });
check('every source allowed: a page each, at least 5 s apart', r1.pages.map((p) => [p.source_id, p.wait_ms]),
  m.SOURCES.map((s) => [s.source_id, 5000]));
check('the same day robots.txt is not read again', m.planRun({ state: r1.state, now: LATER }).robots, []);
check('the next Rome day it is (23:30 UTC on 10 Nov is 11 Nov in Rome)',
  m.planRun({ state: r1.state, now: '2026-11-10T23:30:00Z' }).robots.length, 4);
const disallow = m.afterRobots({ state: plan.state, now: NOW, answers: [Object.assign({}, answers[2], { body: 'User-agent: *\nDisallow: /feed/\n' })] });
check('a robots.txt that disallows the page stops the host', [disallow.state.hosts['abitarearoma.it'].stopped.reason, disallow.pages.map((p) => p.source_id)],
  ['robots.txt disallows the page', []]);
const redirect = m.afterRobots({ state: plan.state, now: NOW, answers: [{ source_id: 'carabinieri.it', statusCode: 302, headers: { location: 'https://x.invalid/login' }, body: '' }] });
check('a robots.txt that redirects stops the host', /robots.txt: redirect/.test(redirect.state.hosts['carabinieri.it'].stopped.reason), true);
const missing = m.afterRobots({ state: plan.state, now: NOW, answers: [{ source_id: 'carabinieri.it', statusCode: 404, body: '' }] });
check('a robots.txt that does not read stops the host too', missing.state.hosts['carabinieri.it'].stopped.reason, 'robots.txt: HTTP 404');
check('every robots answer is in the register, the allowed ones too', r1.events.map((e) => [e.source_id, e.outcome]),
  m.SOURCES.map((x) => [x.source_id, 'allowed']));
check('a robots.txt moved within its host leaves the host unread this run, not stopped',
  (() => { const r = m.afterRobots({ state: plan.state, now: NOW, answers: [{ source_id: 'abitarearoma.it', statusCode: 301, headers: { location: 'https://abitarearoma.it/robots.txt/' }, body: '' }] });
    return [r.state.hosts['abitarearoma.it'].stopped, r.pages.length, r.events[0].outcome]; })(), [null, 0, 'moved']);
check('a stop in robots is reported for the coordinator', disallow.stopped_now, [{ source_id: 'abitarearoma.it', reason: 'robots.txt disallows the page' }]);
check('a host stopped once is not asked again', m.planRun({ state: disallow.state, now: '2026-11-12T08:00:00Z' }).robots.some((r) => r.source_id === 'abitarearoma.it'), false);
check('a crawl delay longer than 5 s is kept',
  m.afterRobots({ state: plan.state, now: NOW, answers: [Object.assign({}, answers[2], { body: 'User-agent: *\nCrawl-delay: 10\n' })] }).pages[0].wait_ms, 10000);
const htmlRobots = (body, type) => m.afterRobots({ state: plan.state, now: NOW, answers: [{ source_id: 'carabinieri.it', statusCode: 200, headers: { 'content-type': type }, body }] });
check('a login page served as robots.txt stops the host as a login page',
  htmlRobots('<!DOCTYPE html><html><body><form><input type="password"></form></body></html>', 'text/html').state.hosts['carabinieri.it'].stopped.reason,
  'robots.txt: login page');
check('any other HTML page where the rules should be is never read as rules',
  (() => { const r = htmlRobots('<html><head><title>Benvenuti</title></head><body>Pagina inventata</body></html>', 'text/plain');
    return [r.state.hosts['carabinieri.it'].stopped.reason, r.pages.length]; })(),
  ['robots.txt unreadable: an HTML page instead of the rules', 0]);
check('rules served with an HTML type are still rules, and their comments never stop a host',
  (() => { const r = htmlRobots('# niente captcha qui: id="captcha"\nUser-agent: *\nDisallow: /privato/\n', 'text/html');
    return [r.state.hosts['carabinieri.it'].stopped, r.pages.map((p) => p.source_id)]; })(), [null, ['carabinieri.it']]);
const noAnswer = m.afterRobots({ state: plan.state, now: NOW, answers: [{ source_id: 'carabinieri.it', statusCode: null, headers: {}, body: '', error: 'timeout of 60000ms exceeded' }] });
check('a robots.txt that does not answer (timeout) leaves the host unread this run, counted, not stopped',
  [noAnswer.state.hosts['carabinieri.it'].stopped, noAnswer.state.hosts['carabinieri.it'].errors_in_row, noAnswer.pages.length, noAnswer.events[0]],
  [null, 1, 0, { source_id: 'carabinieri.it', url: 'https://www.carabinieri.it/robots.txt', status: null, outcome: 'error', reason: 'robots.txt: timeout of 60000ms exceeded' }]);
check('the next run asks robots.txt again', m.planRun({ state: noAnswer.state, now: LATER }).robots.some((r) => r.source_id === 'carabinieri.it'), true);
check('a server error on robots.txt is the same',
  m.afterRobots({ state: plan.state, now: NOW, answers: [{ source_id: 'carabinieri.it', statusCode: 503, headers: {}, body: '' }] }).events[0].outcome, 'error');
check('an answer for an unknown source is a workflow error', /unknown source/.test(thrown(() => m.afterRobots({ state: plan.state, now: NOW, answers: [{ source_id: 'x', statusCode: 200, body: '' }] })) || ''), true);

const pages = m.afterPages({ state: r1.state, now: LATER, started_at: NOW, answers: [
  Object.assign({ source_id: 'abitarearoma.it' }, ok('<rss></rss>')),
  { source_id: 'questure.poliziadistato.it', statusCode: 200, headers: { 'content-type': 'text/html' }, body: '<html><title>Accesso negato</title></html>' },
  { source_id: 'carabinieri.it', statusCode: 503, headers: {}, body: '' },
] });
check('a page read is saved under its host, the start of the run and its number', pages.files.map((f) => f.name), ['notizie_abitarearoma.it_20261110T220700Z_1.xml']);
const two = m.afterPages({ state: r1.state, now: LATER, started_at: NOW, answers: [
  Object.assign({ source_id: 'abitarearoma.it' }, ok('<rss>1</rss>')), Object.assign({ source_id: 'abitarearoma.it' }, ok('<rss>2</rss>')),
  Object.assign({ source_id: 'cdn.ilfaroonline.it' }, ok('<rss>3</rss>'))] });
check('two answers of one host in a run never share a file', two.files.map((f) => f.name),
  ['notizie_abitarearoma.it_20261110T220700Z_1.xml', 'notizie_abitarearoma.it_20261110T220700Z_2.xml', 'notizie_cdn.ilfaroonline.it_20261110T220700Z_1.xml']);
check('a block page stops its host', pages.state.hosts['questure.poliziadistato.it'].stopped.reason, 'block page');
check('a server error is counted, not a stop', [pages.state.hosts['carabinieri.it'].stopped, pages.state.hosts['carabinieri.it'].errors_in_row], [null, 1]);
check('the register names the run and every outcome', [pages.log_file_name, pages.log.hosts.map((h) => h.outcome)],
  ['notizie_20261110T220700Z.json', ['saved', 'stopped', 'error']]);
check('the register lists the hosts stopped', pages.log.stopped.map((s) => s.source_id), ['questure.poliziadistato.it']);
check('a host stopped in this run is reported apart, with an alert file', [pages.log.stopped_now.map((x) => x.source_id), pages.alert_file_name],
  [['questure.poliziadistato.it'], 'AVVISO_notizie_20261110T220700Z.json']);
check('a run without stops writes no alert', m.afterPages({ state: r1.state, now: LATER, started_at: NOW, answers: [] }).alert_file_name, null);
const moved = m.afterPages({ state: r1.state, now: LATER, started_at: NOW, answers: [{ source_id: 'abitarearoma.it', statusCode: 301, headers: { location: '/feed/' }, body: '' }] });
check('a page moved within its host is recorded, not a stop', [moved.log.hosts[0].outcome, moved.state.hosts['abitarearoma.it'].stopped], ['moved', null]);
const timeout = m.afterPages({ state: r1.state, now: LATER, started_at: NOW, answers: [
  { source_id: 'carabinieri.it', statusCode: null, headers: {}, body: '', error: 'timeout of 60000ms exceeded' },
  Object.assign({ source_id: 'abitarearoma.it' }, ok('<rss></rss>'))] });
check('a page that does not answer (timeout) is counted in the streak and the run goes on with the other hosts',
  [timeout.log.hosts, timeout.state.hosts['carabinieri.it'].errors_in_row, timeout.files.map((f) => f.name)],
  [[{ source_id: 'carabinieri.it', url: 'https://www.carabinieri.it/in-vostro-aiuto/informazioni/comunicati-stampa', status: null, outcome: 'error', reason: 'timeout of 60000ms exceeded' },
    { source_id: 'abitarearoma.it', url: 'https://abitarearoma.it/feed/', status: 200, outcome: 'saved', file: 'originali/notizie_abitarearoma.it_20261110T220700Z_1.xml' }],
  1, ['notizie_abitarearoma.it_20261110T220700Z_1.xml']]);
let streak = r1.state;
for (const code of [500, 500, 404, 500, 500]) streak = m.afterPages({ state: streak, now: LATER, started_at: NOW, answers: [{ source_id: 'carabinieri.it', statusCode: code, body: '' }] }).state;
check('an answer that is not a server error breaks the streak', [streak.hosts['carabinieri.it'].stopped, streak.hosts['carabinieri.it'].errors_in_row], [null, 2]);
let st = r1.state;
for (let i = 0; i < m.ERRORS_TO_STOP; i += 1) st = m.afterPages({ state: st, now: LATER, started_at: NOW, answers: [{ source_id: 'carabinieri.it', statusCode: 500, body: '' }] }).state;
check('five server errors in a row stop the host', st.hosts['carabinieri.it'].stopped.reason, '5 server errors in a row');
const reset = m.afterPages({ state: pages.state, now: LATER, started_at: NOW, answers: [Object.assign({ source_id: 'carabinieri.it' }, ok('<html></html>', 'text/html'))] });
check('a good answer resets the count', reset.state.hosts['carabinieri.it'].errors_in_row, 0);
check('an HTML page is saved as html', reset.files[0].name.endsWith('.html'), true);
check('now must be a UTC instant', thrown(() => m.planRun({ state: undefined, now: '2026-11-10 22:07' })), 'now must be a UTC instant');
check('the user agent declares who reads', /QuartieriNews/.test(m.USER_AGENT), true);

check('origin and path without the URL global', m.urlParts('https://WWW.Esempio-Inventato.it/a/b?c=1'), { origin: 'https://www.esempio-inventato.it', pathname: '/a/b' });
check('an origin without a path has the root path', m.urlParts('https://esempio-inventato.it').pathname, '/');
check('the node does not use the URL global, which n8n does not have', /new URL\(/.test(fs.readFileSync(FILE, 'utf8')), false);

console.log('T-B-RC the daily retry of a host stopped by server errors (CONTRATTI section 7, B, «Raccolta»)');
{
  const CC = 'carabinieri.it';
  const one = (state, now, answer) => m.afterPages({ state, now, started_at: now, answers: [Object.assign({ source_id: CC }, answer)] });
  const robotsOf = (state, now, answer) => m.afterRobots({ state, now, answers: [Object.assign({ source_id: CC }, answer)] });
  const asked = (state, now) => m.planRun({ state, now }).robots.map((r) => r.source_id);
  const rules = { statusCode: 200, headers: { 'content-type': 'text/plain' }, body: ROBOTS_FEEDS };
  const listing = ok('<html><body>elenco inventato</body></html>', 'text/html');
  // 22:08 UTC on 10 November is 23:08 in Rome; 23:07 UTC is already 11 November there (Spec v2.5 T17).
  const STOP_AT = '2026-11-10T22:08:30Z';
  const SAME_DAY = '2026-11-10T22:50:00Z';
  const NEXT_DAY = '2026-11-10T23:07:00Z';
  const NEXT_DAY_LATER = '2026-11-11T08:07:00Z';
  const DAY_AFTER = '2026-11-11T23:07:00Z';
  let down = r1.state;
  for (let i = 0; i < m.ERRORS_TO_STOP; i += 1) down = one(down, STOP_AT, { statusCode: 503, body: '' }).state;
  const stopOf = (state) => state.hosts[CC].stopped;

  check('T-B-RC-01 a streak of server errors stops the host until the daily retry', [stopOf(down).resume, m.resumeOf(down.hosts[CC])], ['daily', 'daily']);
  check('T-B-RC-01 a signal that stops waits for the owner',
    ['HTTP 403', 'HTTP 429', 'HTTP 401'].map((x) => stopOf(one(r1.state, LATER, { statusCode: Number(x.slice(5)), body: '' }).state).resume), ['owner', 'owner', 'owner']);
  check('T-B-RC-01 so does a stop decided on robots.txt', [disallow.state.hosts['abitarearoma.it'].stopped.resume,
    stopOf(missing.state).resume, stopOf(redirect.state).resume], ['owner', 'owner', 'owner']);
  let robotsDown = plan.state;
  for (let i = 0; i < m.ERRORS_TO_STOP; i += 1) robotsDown = robotsOf(robotsDown, STOP_AT, { statusCode: null, headers: {}, body: '', error: 'timeout of 60000ms exceeded' }).state;
  check('T-B-RC-01 a streak on robots.txt is a stop of the same kind', [stopOf(robotsDown).reason, stopOf(robotsDown).resume], ['robots.txt: 5 server errors in a row', 'daily']);
  check('T-B-RC-01 the register says how each stopped host resumes',
    one(one(down, STOP_AT, { statusCode: 503, body: '' }).state, STOP_AT, { statusCode: 503, body: '' }).log.stopped,
    [{ source_id: CC, since: STOP_AT, reason: '5 server errors in a row', resume: 'daily' }]);

  check('T-B-RC-01 and which wait for the owner, on a page and on robots.txt',
    [one(r1.state, LATER, { statusCode: 403, body: '' }).log.stopped,
      m.afterPages({ state: missing.state, now: LATER, started_at: NOW, answers: [] }).log.stopped],
    [[{ source_id: CC, since: LATER, reason: 'HTTP 403', resume: 'owner' }], [{ source_id: CC, since: NOW, reason: 'robots.txt: HTTP 404', resume: 'owner' }]]);
  check('T-B-RC-02 the day of the stop the host is not tried again', [asked(down, SAME_DAY).includes(CC), m.planRun({ state: down, now: SAME_DAY }).state.hosts[CC].retrying], [false, false]);
  const retryPlan = m.planRun({ state: down, now: NEXT_DAY });
  check('T-B-RC-02 the first run of the next Rome day asks its robots.txt (T17)', [retryPlan.robots.map((r) => r.source_id).includes(CC), retryPlan.state.hosts[CC].retrying], [true, true]);
  check('T-B-RC-02 a retry planned is the retry of its day, even when its run goes no further', asked(retryPlan.state, NEXT_DAY_LATER).includes(CC), false);
  // Hourly runs at :07 whose retry always fails on robots.txt: the instants at which the stopped host is asked.
  const retriesOver = (stopAt, first, runs) => {
    let st0 = r1.state;
    for (let i = 0; i < m.ERRORS_TO_STOP; i += 1) st0 = one(st0, stopAt, { statusCode: 503, body: '' }).state;
    const hits = [];
    for (let i = 0; i < runs; i += 1) {
      const now = new Date(Date.parse(first) + i * 3600000).toISOString().replace('.000Z', 'Z');
      const p = m.planRun({ state: st0, now });
      if (p.robots.some((r) => r.source_id === CC)) hits.push(now);
      st0 = m.afterRobots({ state: p.state, now, answers: p.robots.filter((r) => r.source_id === CC).map(() => ({ source_id: CC, statusCode: 503, headers: {}, body: '' })) }).state;
      st0 = m.afterPages({ state: st0, now, started_at: now, answers: [] }).state;
    }
    return hits;
  };
  check('T-B-RC-02 the day of 25 hours has one retry, at its first run, and the next day has its own (T17)',
    retriesOver('2026-10-24T20:00:00Z', '2026-10-24T20:07:00Z', 28), ['2026-10-24T22:07:00Z', '2026-10-25T23:07:00Z']);
  check('T-B-RC-02 so has the day of 23 hours (T17)',
    retriesOver('2026-03-28T20:00:00Z', '2026-03-28T20:07:00Z', 28), ['2026-03-28T23:07:00Z', '2026-03-29T22:07:00Z']);

  const allowed = robotsOf(retryPlan.state, NEXT_DAY, rules);
  check('T-B-RC-03 rules that allow the page let the retry go on to it, the host still stopped',
    [allowed.pages.map((x) => x.source_id), Boolean(stopOf(allowed.state)), allowed.events[0].outcome, allowed.events[0].retry, allowed.stopped_now],
    [[CC], true, 'allowed', true, []]);
  const back = one(allowed.state, NEXT_DAY, listing);
  check('T-B-RC-03 a page that answers lifts the stop and is saved',
    [stopOf(back.state), back.state.hosts[CC].errors_in_row, back.state.hosts[CC].retrying, back.files.length, back.log.hosts[0].retry, back.log.hosts[0].resumed, back.log.stopped, back.alert_file_name],
    [null, 0, false, 1, true, true, [], null]);
  check('T-B-RC-03 from then on the host is read as any other', [asked(back.state, NEXT_DAY_LATER).includes(CC),
    m.afterRobots({ state: back.state, now: NEXT_DAY_LATER, answers: [] }).pages.map((x) => x.source_id).includes(CC)], [false, true]);
  const answered = one(allowed.state, NEXT_DAY, { statusCode: 404, body: '' });
  check('T-B-RC-03 an answer that is not a server error lifts the stop too', [stopOf(answered.state), answered.log.hosts[0].outcome, answered.log.hosts[0].resumed], [null, 'error', true]);

  const robotsFail = robotsOf(retryPlan.state, NEXT_DAY, { statusCode: 503, headers: {}, body: '' });
  check('T-B-RC-04 a retry whose robots.txt fails asks no page and leaves the stop as it was, with no alert',
    [robotsFail.pages, stopOf(robotsFail.state), robotsFail.state.hosts[CC].errors_in_row, robotsFail.stopped_now, robotsFail.events[0].outcome, robotsFail.events[0].reason, robotsFail.events[0].retry],
    [[], { at: STOP_AT, reason: '5 server errors in a row', resume: 'daily' }, 5, [], 'stopped', 'robots.txt: HTTP 503', true]);
  check('T-B-RC-04 it is not tried again that day, and it is the day after',
    [asked(robotsFail.state, NEXT_DAY_LATER).includes(CC), asked(robotsFail.state, DAY_AFTER).includes(CC)], [false, true]);
  const robotsMoved = robotsOf(retryPlan.state, NEXT_DAY, { statusCode: 301, headers: { location: '/robots.txt/' }, body: '' });
  check('T-B-RC-04 a robots.txt moved within its host ends the retry of the day', [robotsMoved.pages, robotsMoved.state.hosts[CC].retrying, stopOf(robotsMoved.state).resume], [[], false, 'daily']);
  check('T-B-RC-04 so does a run that brings no answer for it', m.afterRobots({ state: retryPlan.state, now: NEXT_DAY, answers: [] }).state.hosts[CC].retrying, false);

  const pageFail = one(allowed.state, NEXT_DAY, { statusCode: null, headers: {}, body: '', error: 'timeout of 60000ms exceeded' });
  check('T-B-RC-05 a retry whose page fails leaves the stop as it was, with no alert',
    [stopOf(pageFail.state), pageFail.state.hosts[CC].errors_in_row, pageFail.log.stopped_now, pageFail.alert_file_name, pageFail.log.hosts[0].outcome, pageFail.log.hosts[0].reason, pageFail.log.hosts[0].resumed],
    [{ at: STOP_AT, reason: '5 server errors in a row', resume: 'daily' }, 5, [], null, 'stopped', 'timeout of 60000ms exceeded', false]);
  check('T-B-RC-05 the next runs of that day ask it nothing', [asked(pageFail.state, NEXT_DAY_LATER).includes(CC),
    m.afterRobots({ state: m.planRun({ state: pageFail.state, now: NEXT_DAY_LATER }).state, now: NEXT_DAY_LATER, answers: [] }).pages.map((x) => x.source_id).includes(CC)], [false, false]);
  check('T-B-RC-05 a retry without an answer for its page ends with the run',
    m.afterPages({ state: allowed.state, now: NEXT_DAY, started_at: NEXT_DAY, answers: [] }).state.hosts[CC].retrying, false);

  const refused = robotsOf(retryPlan.state, NEXT_DAY, { statusCode: 403, headers: {}, body: '' });
  check('T-B-RC-06 a signal that stops on the retry hands the host to the owner, with an alert',
    [stopOf(refused.state), refused.stopped_now, refused.pages, asked(refused.state, DAY_AFTER).includes(CC)],
    [{ at: NEXT_DAY, reason: 'robots.txt: HTTP 403', resume: 'owner' }, [{ source_id: CC, reason: 'robots.txt: HTTP 403' }], [], false]);
  const throttled = one(allowed.state, NEXT_DAY, { statusCode: 429, headers: {}, body: '' });
  check('T-B-RC-06 on the page as well', [stopOf(throttled.state).resume, throttled.log.stopped_now.length, throttled.alert_file_name !== null, throttled.log.hosts[0].resumed, asked(throttled.state, DAY_AFTER).includes(CC),
    throttled.log.stopped.map((x) => x.resume)], ['owner', 1, true, false, false, ['owner']]);
  const page = robotsOf(retryPlan.state, NEXT_DAY, { statusCode: 200, headers: { 'content-type': 'text/html' }, body: '<head><title>Pagina inventata</title></head>' });
  check('T-B-RC-06 a page where the rules should be, on the retry, stops it for the owner too',
    [stopOf(page.state).resume, page.pages, page.stopped_now.length, asked(page.state, DAY_AFTER).includes(CC)], ['owner', [], 1, false]);
  const closed = robotsOf(retryPlan.state, NEXT_DAY, { statusCode: 200, headers: { 'content-type': 'text/plain' }, body: 'User-agent: *\nDisallow: /in-vostro-aiuto/\n' });
  check('T-B-RC-06 rules that now disallow the page stop it for the owner', [stopOf(closed.state).reason, stopOf(closed.state).resume, closed.pages], ['robots.txt disallows the page', 'owner', []]);

  const blocked = ['HTTP 403', 'HTTP 429', 'captcha', 'block page', 'login page', 'redirect to https://x.invalid/', 'robots.txt disallows the page',
    'robots.txt unreadable: an HTML page instead of the rules', 'robots.txt: HTTP 404'];
  const stateWith = (stopped, extra) => { const st0 = JSON.parse(JSON.stringify(r1.state)); Object.assign(st0.hosts[CC], { stopped }, extra); return st0; };
  check('T-B-RC-07 a host stopped by anything else is never tried again, whatever the day',
    blocked.map((reason) => asked(stateWith({ at: STOP_AT, reason, resume: 'owner' }), '2026-12-01T08:07:00Z').includes(CC)), blocked.map(() => false));
  check('T-B-RC-08 a stop written before stops said how they resume is read by its reason',
    [['5 server errors in a row', true], ['robots.txt: 5 server errors in a row', true], ['HTTP 403', false], ['block page', false], [undefined, false]]
      .map(([reason]) => asked(stateWith({ at: STOP_AT, reason }), NEXT_DAY).includes(CC)), [true, true, false, false, false]);
  check('T-B-RC-08 and is not tried on its own day', asked(stateWith({ at: STOP_AT, reason: '5 server errors in a row' }), SAME_DAY).includes(CC), false);
  check('T-B-RC-08 a state edited by hand never makes another stop a daily one, and a streak marked for the owner stays his',
    [{ at: STOP_AT, reason: 'HTTP 403', resume: 'daily' }, { at: STOP_AT, reason: '5 server errors in a row', resume: 'owner' }]
      .map((stopped) => [m.resumeOf({ stopped }), asked(stateWith(stopped), NEXT_DAY).includes(CC)]), [['owner', false], ['owner', false]]);
  check('T-B-RC-08 a streak whose time does not read waits for the owner, and the run goes on',
    [undefined, 'ieri', 5, '2026-11-10T10:07:00+01:00'].map((at) => { const st0 = stateWith({ at, reason: '5 server errors in a row', resume: 'daily' });
      const a = asked(st0, NEXT_DAY); return [a.includes(CC), a.length, m.afterPages({ state: st0, now: NEXT_DAY, started_at: NEXT_DAY, answers: [] }).log.stopped[0].resume]; }),
    [1, 2, 3, 4].map(() => [false, 3, 'owner']));
  check('T-B-RC-08 a stop after an older one that was cleared by hand waits for its own next day',
    (() => { let st0 = stateWith(null, { retry_day: '2026-11-01' });
      for (let i = 0; i < m.ERRORS_TO_STOP; i += 1) st0 = one(st0, STOP_AT, { statusCode: 500, body: '' }).state;
      return [asked(st0, SAME_DAY).includes(CC), asked(st0, NEXT_DAY).includes(CC)]; })(), [false, true]);

  const fragment = htmlRobots('<head><title>Pagina inventata</title></head>', 'text/html; charset=utf-8');
  check('T-B-RC-09 a page served as HTML without a document tag is not an empty set of rules',
    [fragment.state.hosts[CC].stopped.reason, fragment.state.hosts[CC].stopped.resume, fragment.pages.length],
    ['robots.txt unreadable: an HTML page instead of the rules', 'owner', 0]);
  check('T-B-RC-09 nor is an empty answer served as HTML', htmlRobots('', 'text/html').pages.length, 0);
  check('T-B-RC-09 an empty robots.txt served as text is still no rule at all', htmlRobots('', 'text/plain').pages.map((x) => x.source_id), [CC]);
  check('T-B-RC-09 an answer that opens with a tag and holds no rule is a page, whatever type it is served with',
    ['text/plain', 'application/octet-stream', undefined].map((type) => htmlRobots('  <head><title>Pagina inventata</title></head>', type).pages.length), [0, 0, 0]);
  check('T-B-RC-09 comments alone, served as text, are still no rule at all', htmlRobots('# <nessuna regola>\n', 'text/plain').pages.map((x) => x.source_id), [CC]);

  const LATE = '2026-11-10T22:40:00Z';
  const again = one(down, LATE, { statusCode: 503, body: '' });
  check('T-B-RC-11 an answer for a stopped host outside its retry changes nothing: no count, no new stop, no alert',
    [stopOf(again.state), again.state.hosts[CC].errors_in_row, again.log.stopped_now, again.alert_file_name, again.log.hosts[0].outcome],
    [{ at: STOP_AT, reason: '5 server errors in a row', resume: 'daily' }, 5, [], null, 'stopped']);
  check('T-B-RC-11 and a page of a stopped host is not saved', [one(down, LATE, listing).files, Boolean(stopOf(one(down, LATE, listing).state))], [[], true]);
  const twice = m.afterPages({ state: allowed.state, now: NEXT_DAY, started_at: NEXT_DAY, answers: [
    { source_id: CC, statusCode: 503, body: '' }, Object.assign({ source_id: CC }, listing)] });
  check('T-B-RC-11 the retry is one answer: a second one in the run neither resumes the host nor alerts',
    [stopOf(twice.state), twice.files, twice.log.stopped_now, twice.log.hosts.map((h) => [h.outcome, h.retry || false])],
    [{ at: STOP_AT, reason: '5 server errors in a row', resume: 'daily' }, [], [], [['stopped', true], ['stopped', false]]]);
  const robotsTwice = m.afterRobots({ state: retryPlan.state, now: NEXT_DAY, answers: [
    { source_id: CC, statusCode: 503, headers: {}, body: '' }, { source_id: CC, statusCode: 503, headers: {}, body: '' }] });
  check('T-B-RC-11 on robots.txt as well', [stopOf(robotsTwice.state).at, robotsTwice.state.hosts[CC].errors_in_row, robotsTwice.stopped_now, robotsTwice.events.map((e) => e.outcome)],
    [STOP_AT, 5, [], ['stopped', 'stopped']]);
  const blockedTwice = m.afterPages({ state: r1.state, now: LATER, started_at: NOW, answers: [
    { source_id: CC, statusCode: 403, body: '' }, Object.assign({ source_id: CC }, listing)] });
  check('T-B-RC-11 after a signal that stops, a later answer of the same host in the run is not read',
    [blockedTwice.files, blockedTwice.log.stopped_now.length, blockedTwice.log.hosts.map((h) => h.outcome)], [[], 1, ['stopped', 'stopped']]);
}

console.log('n8n adapter — exact committed file, stubbed $input/$json/$getWorkflowStaticData');
const src = fs.readFileSync(FILE, 'utf8');
const store = {};
function runNode(json) {
  const item = { json };
  // n8n's Code node has neither URL nor URLSearchParams: the adapter runs without them.
  return new Function('$input', '$json', 'require', '$getWorkflowStaticData', 'URL', 'URLSearchParams', src)(
    { item }, json, require, () => store, undefined, undefined);
}
{
  const p = runNode({ stage: 'plan', now: NOW });
  check('plan: the robots requests, the state saved', [p.json.robots.length, Object.keys(store.news_collect.hosts).length], [4, 4]);
  const r = runNode({ stage: 'robots', now: NOW, answers });
  check('robots: the pages, the answers dropped', [r.json.pages.length, r.json.answers], [4, undefined]);
  const g = runNode({ stage: 'pages', now: LATER, started_at: NOW, answers: [Object.assign({ source_id: 'abitarearoma.it' }, ok('<rss></rss>'))], robots_events: [] });
  check('pages: the files and the register', [g.json.files.length, g.json.log_file_name], [1, 'notizie_20261110T220700Z.json']);
  check('the state persists between nodes', store.news_collect.hosts['abitarearoma.it'].robots_day, '2026-11-10');
  check('an unknown stage is a workflow error', /unknown stage/.test(thrown(() => runNode({ stage: 'altro' })) || ''), true);
  // T-B-RC-10: the retry through the three nodes, on the state they share.
  const CC = 'carabinieri.it';
  for (let i = 0; i < m.ERRORS_TO_STOP; i += 1) runNode({ stage: 'pages', now: LATER, started_at: NOW, answers: [{ source_id: CC, statusCode: 503, body: '' }], robots_events: [] });
  check('T-B-RC-10 the stop is in the state the nodes share', store.news_collect.hosts[CC].stopped.resume, 'daily');
  const NEXT = '2026-11-10T23:07:00Z';
  const p2 = runNode({ stage: 'plan', now: NEXT });
  check('T-B-RC-10 plan: the next Rome day asks the robots.txt of the stopped host too', p2.json.robots.map((x) => x.source_id).includes(CC), true);
  const r2 = runNode({ stage: 'robots', now: NEXT, answers: answers.filter((x) => p2.json.robots.some((y) => y.source_id === x.source_id)) });
  check('T-B-RC-10 robots: its page is among the pages of the run', r2.json.pages.map((x) => x.source_id).includes(CC), true);
  const g2 = runNode({ stage: 'pages', now: NEXT, started_at: NEXT, answers: [Object.assign({ source_id: CC }, ok('<html><body>elenco inventato</body></html>', 'text/html'))],
    robots_events: r2.json.robots_events, robots_stopped: r2.json.robots_stopped });
  check('T-B-RC-10 pages: the stop is lifted and the register says so', [store.news_collect.hosts[CC].stopped, g2.json.log.hosts[0].resumed, g2.json.log.stopped, g2.json.alert_file_name], [null, true, [], null]);
}

console.log('');
if (failures === 0) {
  console.log(`ALL PASS (${checks} checks)`);
  process.exit(0);
} else {
  console.log(`${failures} of ${checks} checks FAILED`);
  process.exit(1);
}
