// Feature tests for Today, goals, progress, search, theme, library views and video paths.
// Run: node tests/features.test.js
const { JSDOM } = require('jsdom');
const fs = require('fs');
const assert = require('assert');
const html = fs.readFileSync(__dirname + '/../index.html', 'utf8');
const errs = [];
const dom = new JSDOM(html, {
  runScripts: 'dangerously', url: 'https://x.test/', pretendToBeVisual: true,
  beforeParse(w) {
    w.addEventListener('error', e => errs.push(e.message));
    w.matchMedia = () => ({ matches: false, addListener() {}, addEventListener() {} });
    w.confirm = () => true;
    w.scrollTo = () => {};
    w.HTMLElement.prototype.scrollIntoView = function () {};
    w.fetch = async () => ({ ok: true, status: 200, headers: { get: () => 'application/json' }, text: async () => '[]', json: async () => [] });
  }
});
const w = dom.window, d = w.document;
const ev = c => w.eval(c);
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  await sleep(600);
  w.localStorage.setItem('sn_users', JSON.stringify({ u1: { name: 'Asha Student', username: 'u1', age: 16, role: 'student', joinedAt: Date.now() } }));
  ev("currentUser = storeGet('users').u1");

  // shell + new pages
  assert.ok(d.getElementById('pageToday') && d.getElementById('pageToday').classList.contains('active'), 'today page is the default home');
  assert.ok(d.getElementById('pageProgress') && d.getElementById('todayRoot') && d.getElementById('progressRoot'), 'new pages exist');
  assert.ok(d.querySelector('.nav-item[onclick*="pageToday"]') && d.querySelector('.nav-item[onclick*="pageProgress"]'), 'new nav items');
  assert.ok(d.querySelector('link[rel="icon"][href="/favicon.svg"]'), 'svg favicon linked');
  console.log('shell + new pages ok');

  // per-account theme
  ev('themeApply()');
  assert.strictEqual(d.body.dataset.theme, 'dark');
  ev("storeSet('theme_u1','light'); themeApply()");
  assert.strictEqual(d.body.dataset.theme, 'light');
  assert.strictEqual(d.getElementById('themeBtn').textContent, '☀️');
  assert.ok(w.localStorage.getItem('sn_theme_u1'), 'theme is stored on the account');
  ev("storeSet('theme_u1','dark'); themeApply()");
  console.log('theme ok');

  // goals + daily activity
  ev("goalSet('focus',45)");
  assert.strictEqual(JSON.parse(w.localStorage.getItem('sn_goals_u1')).focus, 45);
  ev("dailyBump('cards',3)");
  assert.strictEqual(ev("goalValue('cards')"), 3);
  ev("goalSet('cards',5)");
  assert.strictEqual(ev("goalTarget('cards')"), 5);
  ev("dailyBump('cards',-1)");
  assert.strictEqual(ev("goalValue('cards')"), 2);
  console.log('goals + daily counters ok');

  // today dashboard
  ev("sSet('plan',{examDate:'2027-01-01',done:{}})");
  ev("storeSet('hw_u1',[{id:1,text:'Revise organic chemistry',subj:'chemistry',done:false}])");
  ev('renderToday()');
  const today = d.getElementById('todayRoot').textContent;
  assert.ok(/Good (morning|afternoon|evening), Asha/.test(today), 'greeting');
  assert.ok(/day streak/.test(today) && /Level/.test(today), 'streak + level');
  assert.ok(/days remaining/.test(today), 'exam countdown');
  assert.ok(/Revise organic chemistry/.test(today), 'homework on the dashboard');
  assert.strictEqual(d.querySelectorAll('#todayRoot .quick-btn').length, 4, 'quick actions');
  console.log('today dashboard ok');

  // progress insights
  ev('renderProgress()');
  const prog = d.getElementById('progressRoot');
  assert.ok(prog.textContent.includes('Daily goals') && prog.textContent.includes('Focus this week'), 'insight sections');
  assert.strictEqual(prog.querySelectorAll('.heat-grid .heat').length, 28, '28-day heatmap');
  assert.strictEqual(prog.querySelectorAll('.goal-line input').length, 5, 'five editable goals');
  assert.ok(prog.querySelectorAll('.bar-col').length === 7, 'seven-day chart');
  console.log('progress insights ok');

  // global search
  ev("storeSet('hw_u1',[{id:1,text:'Finish electrostatics sheet',subj:'physics',done:false}])");
  const catalog = ev('searchCatalog()');
  assert.ok(catalog.some(x => x.kind === 'Page' && x.title === 'Progress'), 'pages indexed');
  assert.ok(catalog.some(x => x.kind === 'Book' && /Pride and Prejudice/.test(x.title)), 'books indexed');
  assert.ok(catalog.some(x => x.kind === 'Video' && /Khan Academy/.test(x.title)), 'videos indexed');
  assert.ok(catalog.some(x => x.kind === 'Homework' && /electrostatics/.test(x.title)), 'homework indexed');
  ev('searchOpen()');
  d.getElementById('globalSearchInput').value = 'Pride';
  ev('searchRender()');
  assert.ok(/Pride and Prejudice/.test(d.getElementById('searchResults').textContent), 'search filters');
  d.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }));
  assert.ok(d.getElementById('modalOverlay').classList.contains('open'), 'Ctrl+K opens search');
  ev('closeModalDirect()');
  console.log('global search ok');

  // library views, sort, finish
  ev('renderLibrary()');
  await sleep(250);
  assert.ok(d.querySelectorAll('#libGrid .lib-book').length >= 100, 'full catalog rendered');
  ev("libSetView('saved')");
  assert.ok(/No books here yet/.test(d.getElementById('libGrid').textContent), 'empty saved shelf');
  ev("libToggleSave('pride-prejudice'); libSetView('saved')");
  assert.strictEqual(d.querySelectorAll('#libGrid .lib-book').length, 1, 'saved shelf filters');
  ev("libSetView('all'); libToggleSort()");
  assert.strictEqual(ev('libSort'), 'title');
  ev("libFinish('pride-prejudice')");
  assert.ok(JSON.parse(w.localStorage.getItem('sn_lib_u1')).finished['pride-prejudice'], 'finished state saved');
  console.log('library views ok');

  // video paths, watch later and search
  ev('renderVideos()');
  await sleep(250);
  const videos = d.getElementById('videoRoot');
  assert.ok(videos.textContent.includes('Learning paths') && videos.querySelectorAll('.vid-path').length >= 3, 'curated learning paths');
  ev("vidToggleSave('pick-khan')");
  assert.ok(JSON.parse(w.localStorage.getItem('sn_vidsave_u1'))['pick-khan'], 'watch later saved');
  ev('vidLaterSet(true)');
  await sleep(200);
  assert.ok(/Watch later/.test(d.getElementById('videoRoot').textContent), 'watch later view');
  ev("vidLaterSet(false); vidQueryChanged('khan')");
  await sleep(200);
  assert.ok(/Khan Academy/.test(d.getElementById('videoRoot').textContent), 'video search');
  ev("vidPathOpen('maths')");
  assert.ok(/Build the basics/.test(d.getElementById('modalBody').textContent), 'path steps open');
  ev('closeModalDirect()');
  console.log('video paths + watch later ok');

  console.log('page errors:', errs);
  assert.strictEqual(errs.length, 0, 'no page errors');
  console.log('FEATURES ALL PASSED');
  process.exit(0);
})().catch(e => { console.error('FAIL', e.stack || e); console.error(errs); process.exit(1); });
