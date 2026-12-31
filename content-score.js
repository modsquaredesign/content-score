/**
 * Content Score: the scoring and the sidebar for every Google Doc that uses it.
 *
 * Each Doc holds only the short script in doc-script.txt. That script sends the
 * text of the Doc's tabs here, so a change to this file reaches every Doc the
 * next time someone opens the score. Try changes in test/content-score.js first.
 *
 * The Doc needs a tab named "Audit":
 *
 *   TERMS
 *   income plan | income planning [weight: 3]        ("|" means either wording counts)
 *
 *   FACTS
 *   The statement. [check: ipers; rule of 88 | 62] [source: https://...] [weight: 2]
 *
 * Score = weight found / total weight, out of 100. A line without a weight counts 1.
 * A term counts once. A fact counts when every check group is in one paragraph,
 * which shows the subject is covered, not that the statement is correct.
 */
var TAGS = /\[(check|source|weight):[^\]]*\]/gi;

/** doc = { tabs: [{ title, text, active }] }, as sent by the script in the Doc. */
function scoreDoc(doc) {
  var isAudit = function (t) { return t.title.trim().toLowerCase() === 'audit'; };
  var audit = doc.tabs.filter(isAudit)[0];
  if (!audit) return { error: 'Add a tab named "Audit" with the TERMS and FACTS lists.' };
  var drafts = doc.tabs.filter(function (t) { return !isAudit(t); });
  var draft = drafts.filter(function (t) { return t.active; })[0] || drafts[0];
  if (!draft) return { error: 'Add a tab with the page draft.' };
  var result = scoreText(draft.text, parseAudit(audit.text));
  result.tab = draft.title;
  return result;
}

function parseAudit(text) {
  var audit = { terms: [], facts: [] };
  var section = '';
  text.split(/[\r\n\v]+/).forEach(function (raw) {
    var line = raw.trim();
    if (!line) return;
    if (/^terms$/i.test(line)) { section = 'terms'; return; }
    if (/^facts$/i.test(line)) { section = 'facts'; return; }
    if (section === 'terms') {
      var words = splitOn_(line.replace(TAGS, ''), '|');
      if (words.length) audit.terms.push({ label: words[0], any: words, weight: weight_(line) });
    } else if (section === 'facts') {
      var check = /\[check:([^\]]*)\]/i.exec(line);
      if (!check) return; // notes without a check are not scored
      var groups = splitOn_(check[1], ';').map(function (g) { return splitOn_(g, '|'); });
      if (!groups.length) return;
      var source = /\[source:\s*(https?:\/\/[^\]\s]+)\s*\]/i.exec(line);
      audit.facts.push({
        label: line.replace(TAGS, '').trim(),
        weight: weight_(line),
        all: groups,
        source: source ? source[1] : ''
      });
    }
  });
  return audit;
}

/** The number in [weight: n], or 1 when there is none. */
function weight_(line) {
  var m = /\[weight:\s*(\d+(?:\.\d+)?)\s*\]/i.exec(line);
  return m && Number(m[1]) > 0 ? Number(m[1]) : 1;
}

function splitOn_(text, mark) {
  return text.split(mark).map(function (s) { return s.trim(); }).filter(Boolean);
}

function scoreText(text, audit) {
  var page = normalize_(text);
  var paragraphs = text.split(/[\r\n]+/).map(normalize_).filter(Boolean);
  var hasAny = function (where, words) {
    return words.some(function (w) { return matcher_(w).test(where); });
  };

  var terms = audit.terms.map(function (t) {
    return { label: t.label, weight: t.weight, found: hasAny(page, t.any) };
  });
  var facts = audit.facts.map(function (f) {
    var found = paragraphs.some(function (p) {
      return f.all.every(function (group) { return hasAny(p, group); });
    });
    return { label: f.label, source: f.source, weight: f.weight, found: found };
  });

  var found = function (list) { return list.filter(function (x) { return x.found; }).length; };
  var weigh = function (list) { return list.reduce(function (sum, x) { return sum + x.weight; }, 0); };
  var all = terms.concat(facts);
  var total = weigh(all);
  all.forEach(function (x) { x.points = 100 * x.weight / total; });
  return {
    score: total ? Math.round(100 * weigh(all.filter(function (x) { return x.found; })) / total) : 0,
    termsFound: found(terms), termsTotal: terms.length,
    factsFound: found(facts), factsTotal: facts.length,
    words: page ? page.split(' ').length : 0,
    terms: terms, facts: facts
  };
}

/** Lower case, straight quotes, and hyphens and dashes treated as spaces. */
function normalize_(s) {
  return s.toLowerCase()
    .replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"')
    .replace(/[-\u2010-\u2015\u00a0\s]+/g, ' ').trim();
}

/** Whole words only, with simple plurals: "pension" also finds "pensions". */
function matcher_(word) {
  var w = normalize_(word).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp('(^|[^a-z0-9])' + w + "(?:'s|s|es)?(?![a-z0-9])");
}

var STYLE = `
  * { box-sizing: border-box; }
  body { font: 14px/1.4 Outfit, Arial, sans-serif; color: #333; background: #F3F7F9; margin: 0; padding: 12px; }
  .card { background: #fff; border-radius: 12px; padding: 14px; margin-bottom: 10px; box-shadow: 0 1px 3px rgba(24,95,130,.16); }
  .hero { text-align: center; }
  svg { display: block; width: 100%; max-width: 230px; margin: 0 auto; }
  #value { transition: stroke-dasharray .8s ease, stroke .8s; }
  #score { font-size: 46px; font-weight: 700; fill: #333; }
  #band { font-size: 17px; font-weight: 700; margin-top: 4px; }
  #next { color: #5A6670; margin-top: 2px; }
  #change { display: inline-block; margin-top: 8px; padding: 3px 10px; border-radius: 99px; background: #E3F3E9; color: #1E6B41; font-weight: 600; font-size: 13px; }
  .stats { display: flex; gap: 8px; margin-top: 12px; }
  .stats div { flex: 1; background: #F3F7F9; border-radius: 8px; padding: 7px 2px; font-size: 12px; color: #5A6670; }
  .stats b { display: block; font-size: 16px; color: #185F82; }
  button { font: inherit; cursor: pointer; border: 0; }
  button:focus-visible, a:focus-visible { outline: 3px solid #94B9CD; outline-offset: 1px; }
  #again { width: 100%; margin-top: 12px; padding: 9px; border-radius: 8px; background: #185F82; color: #fff; font-weight: 600; }
  #again:disabled { background: #5F8CA3; cursor: default; }
  #status { font-size: 12px; color: #5A6670; margin-top: 7px; }
  #blocked { background: #FFF6DC; border-left: 4px solid #E3A008; text-align: left; border-radius: 6px; padding: 9px 11px; margin-top: 12px; font-size: 13px; }
  .tabs { display: flex; gap: 4px; background: #E3EBF0; border-radius: 9px; padding: 3px; margin-bottom: 8px; }
  .tabs button { flex: 1; padding: 6px 2px; border-radius: 7px; background: none; color: #46545E; font-size: 13px; }
  .tabs [aria-pressed=true] { background: #fff; color: #185F82; font-weight: 600; }
  ul { list-style: none; margin: 0; padding: 0; }
  li { display: flex; gap: 9px; align-items: flex-start; padding: 8px 0; border-bottom: 1px solid #EDF1F4; }
  li:last-child { border: 0; }
  li span:last-child { overflow-wrap: anywhere; padding-top: 1px; }
  .pts { flex: none; min-width: 44px; text-align: center; border-radius: 99px; padding: 1px 6px; font-weight: 600; font-size: 13px; background: #EDF1F4; color: #46545E; }
  .pts.w3 { background: #185F82; color: #fff; }
  .pts.w2 { background: #CFE1EA; color: #124A66; }
  .pts.done { background: #E3F3E9; color: #1E6B41; min-width: 28px; }
  #hint { font-size: 12px; color: #5A6670; margin: 0 0 4px; }
  a { color: #1155CC; }
  .foot { display: flex; align-items: center; justify-content: center; gap: 7px; font-size: 12px; color: #5A6670; padding: 4px; }
  .foot img { width: 18px; height: 18px; border-radius: 4px; }
  [hidden] { display: none !important; }
  @media (prefers-reduced-motion: reduce) { #value { transition: none; } }
`;

var PAGE = `
  <div class="card hero">
    <svg viewBox="0 0 200 112" role="img" aria-labelledby="score band">
      <g fill="none">
        <g stroke-width="5" id="zones"></g>
        <path d="M28 104 A72 72 0 0 1 172 104" stroke="#E3EBF0" stroke-width="15"/>
        <path id="value" d="M28 104 A72 72 0 0 1 172 104" pathLength="100" stroke-width="15" stroke="#E3EBF0" stroke-dasharray="0 200"/>
      </g>
      <text id="score" x="100" y="100" text-anchor="middle">...</text>
    </svg>
    <div id="band">Reading the draft</div>
    <div id="next"></div>
    <div id="change" hidden></div>
    <div class="stats" id="stats" hidden>
      <div><b id="nTerms"></b>terms</div><div><b id="nFacts"></b>facts</div><div><b id="nWords"></b>words</div>
    </div>
    <button id="again">Check now</button>
    <div id="blocked" hidden><b>To refresh the score</b>, choose <b>Content Score &gt; Show score</b> in the menu above. Live updates are blocked here, usually because this browser is signed in to more than one Google account.</div>
    <div id="status" role="status"></div>
  </div>
  <div class="card">
    <div class="tabs">
      <button data-tab="terms">Terms</button><button data-tab="facts">Facts</button><button data-tab="done">Done</button>
    </div>
    <p id="hint"></p>
    <ul id="items"></ul>
  </div>
  <div class="foot"><img alt="" src="https://images.squarespace-cdn.com/content/v1/646cf4c7040c6b00c5a4b4d9/e77aef33-7de7-4868-a1b3-f65bbee3afef/modsquare-favicon-square-1000x1000.png">Content Score by ModSquare</div>
`;

function startSidebar() {
  var font = document.createElement('link');
  font.rel = 'stylesheet';
  font.href = 'https://fonts.googleapis.com/css2?family=Outfit:wght@400;600;700&display=swap';
  var style = document.createElement('style');
  style.textContent = STYLE;
  document.head.append(font, style);
  document.body.removeAttribute('style'); // the Doc script's loading style
  document.body.innerHTML = PAGE;

  // Where each color starts. Change the numbers here to move the bands.
  var BANDS = [
    { from: 0, name: 'Needs work', color: '#D1433A', text: '#A92B23' },
    { from: 40, name: 'Getting there', color: '#EDB01C', text: '#7D5700' },
    { from: 70, name: 'Strong', color: '#2F9E62', text: '#1E6B41' }
  ];
  var EVERY_MS = 5000, STOP_AFTER_MS = 15 * 60 * 1000, GIVE_UP_MS = 25000;
  var last = null, start = null, lastChange = Date.now(), timer = null, waiting = null, busy = false, asked = false, tab = 'terms';
  var HINTS = {
    terms: 'The most valuable terms come first. Each number is the points it adds.',
    facts: 'Confirm each fact with its source before it goes on the page.',
    done: 'Already covered in this draft.'
  };
  var el = function (id) { return document.getElementById(id); };
  var make = function (tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    return e;
  };

  BANDS.forEach(function (b, i) {
    var end = i + 1 < BANDS.length ? BANDS[i + 1].from - 1 : 100;
    var p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p.setAttribute('d', 'M14 104 A86 86 0 0 1 186 104');
    p.setAttribute('pathLength', 100);
    p.setAttribute('stroke', b.color);
    p.setAttribute('stroke-dasharray', (end - b.from) + ' 200');
    p.setAttribute('stroke-dashoffset', -b.from);
    el('zones').appendChild(p);
  });

  function draw() {
    document.querySelectorAll('.tabs button').forEach(function (b) {
      b.setAttribute('aria-pressed', b.dataset.tab === tab);
    });
    el('hint').textContent = HINTS[tab];
    var ul = el('items');
    ul.textContent = '';
    if (!last) return;
    var rows = tab === 'done' ? last.terms.concat(last.facts) : last[tab];
    rows = rows.filter(function (x) { return x.found === (tab === 'done'); })
      .sort(function (a, b) { return b.weight - a.weight; });
    if (!rows.length) ul.appendChild(make('li', '', tab === 'done' ? 'Nothing yet' : 'All covered'));
    rows.forEach(function (x) {
      var li = make('li');
      li.append(x.found ? make('span', 'pts done', '✓')
        : make('span', 'pts w' + x.weight, '+' + x.points.toFixed(1)));
      var words = make('span', '', x.label);
      if (x.source) {
        var a = make('a', '', 'Source');
        a.href = x.source;
        a.rel = 'noopener';
        words.append(' ', a);
      }
      li.append(words);
      ul.appendChild(li);
    });
  }

  function show(r) {
    if (r.error) { el('band').textContent = r.error; return; }
    var before = last;
    var added = before ? r.terms.concat(r.facts).filter(function (x) {
      return x.found && before.terms.concat(before.facts).some(function (y) { return y.label === x.label && !y.found; });
    }) : [];
    var changed = JSON.stringify(r) !== JSON.stringify(before);
    if (start === null) start = r.score;
    last = r;
    if (changed) {
      lastChange = Date.now();
      var i = BANDS.length - 1;
      while (i > 0 && r.score < BANDS[i].from) i--;
      var band = BANDS[i], up = BANDS[i + 1];
      el('score').textContent = r.score;
      el('value').setAttribute('stroke', band.color);
      el('value').setAttribute('stroke-dasharray', r.score + ' 200');
      el('band').textContent = band.name;
      el('band').style.color = band.text;
      var gap = up ? up.from - r.score : 0;
      el('next').textContent = up ? gap + (gap === 1 ? ' point' : ' points') + ' to "' + up.name + '"' : 'Read it through once more before it goes live';
      var gain = r.score - start;
      el('change').hidden = gain <= 0;
      el('change').textContent = '+' + gain + ' since you opened this';
      el('stats').hidden = false;
      el('nTerms').textContent = r.termsFound + '/' + r.termsTotal;
      el('nFacts').textContent = r.factsFound + '/' + r.factsTotal;
      el('nWords').textContent = r.words.toLocaleString();
      draw();
    }
    var time = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    el('status').textContent = added.length
      ? 'Added at ' + time + ': ' + added.map(function (x) { return x.label.length > 40 ? x.label.slice(0, 40).trim() + '...' : x.label; }).join(', ')
      : 'Checked the "' + r.tab + '" tab at ' + time + (asked && before && !changed ? '. Nothing changed.' : '');
  }

  function finish() {
    busy = false;
    asked = false;
    clearTimeout(waiting);
    el('again').disabled = false;
    el('again').textContent = 'Check now';
  }

  function answered(doc) {
    show(scoreDoc(doc));
    finish();
    el('blocked').hidden = true;
    el('again').hidden = false;
    if (Date.now() - lastChange > STOP_AFTER_MS) {
      el('status').textContent = 'Paused because nothing changed for 15 minutes. Click Check now to resume.';
      return;
    }
    clearTimeout(timer);
    timer = setTimeout(check, EVERY_MS);
  }

  function failed(e) {
    finish();
    if (e.message.indexOf('PERMISSION_DENIED') >= 0) {
      el('blocked').hidden = false;
      el('again').hidden = true;
      el('status').textContent = '';
    } else {
      el('status').textContent = 'Could not check: ' + e.message + ' Click Check now to try again.';
    }
  }

  function check() {
    if (busy) return;
    busy = true;
    if (asked) { el('again').disabled = true; el('again').textContent = 'Checking...'; }
    waiting = setTimeout(function () { failed({ message: 'Google did not answer.' }); }, GIVE_UP_MS);
    google.script.run.withSuccessHandler(answered).withFailureHandler(failed).getDoc();
  }

  el('again').onclick = function () {
    asked = true;
    lastChange = Date.now();
    clearTimeout(timer);
    el('again').disabled = true;
    el('again').textContent = 'Checking...';
    check();
  };
  document.querySelectorAll('.tabs button').forEach(function (b) {
    b.onclick = function () { tab = b.dataset.tab; draw(); };
  });
  draw();
  if (window.CONTENT_SCORE_DOC) show(scoreDoc(window.CONTENT_SCORE_DOC));
  check();
}

if (typeof document !== 'undefined') startSidebar();
