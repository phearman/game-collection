// G17 看圖猜成語畫面(RS138)。規則在 logic.js,讀漫畫清單在 pool.js;本檔只接 DOM。
import {
  DIFFICULTIES, DEFAULT_DIFFICULTY, COMICS_UNAVAILABLE, initState, currentQuestion, roundSize, answered, scoreFor, hasActed,
  resultOf, fillState, unfillState, nextState, tickState, cellsOf, guessOf, settlementOf, toSave, isValidState, imagesFor, comicPageUrl,
} from './logic.js?v=70e1c30f';
import { loadPool } from './pool.js?v=70e1c30f';
import { HELP_RULES, demoSteps, renderDemo } from './help.js?v=70e1c30f';
import { createProfile } from '../../shared/profile.js?v=70e1c30f';
import { LocalStore } from '../../shared/stores/local.js?v=70e1c30f';
import { ACHIEVEMENTS } from '../../shared/progress.js?v=70e1c30f';
import { bindThemeToggle } from '../../shared/theme.js?v=70e1c30f';
import { play, music } from '../../shared/sound.js?v=70e1c30f';
import { setupHelp } from '../../shared/help.js?v=70e1c30f';
import { formatDuration } from '../../shared/duration.js?v=70e1c30f';
import { xpBreakdownHtml, bestLineHtml } from '../../shared/xp-explain.js?v=70e1c30f';
import { settlePlay, DUPLICATE_FINISH_TEXT } from '../../shared/settle.js?v=70e1c30f';
import { confirmQuitBest } from '../../shared/quit.js?v=70e1c30f';

const GAME_ID = 'idiom-chain';
const $ = (id) => document.getElementById(id);
const esc = (value) => String(value).replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
const profile = await createProfile({ store: new LocalStore() });
let state;
let pool = null;
let attempts = 0; // r1 L4:第幾次讀清單(重試加網址參數)
let best = 0;
let ended = null;
let busy = true;
let queue = Promise.resolve();
const run = (fn) => { queue = queue.then(fn).catch((error) => console.error(error)); return queue; };

// R7:最佳分依難度分開記在 stats.detail.picture_best(舊玩法的 best_score 不沿用、不顯示)。
async function pictureBest(difficulty) {
  const summary = await profile.summary();
  const value = summary.games.find((g) => g.id === GAME_ID)?.stats?.detail?.picture_best?.[difficulty];
  return Number.isSafeInteger(value) && value > 0 ? value : 0;
}

function showNotice(text, retry = false) {
  $('loading').hidden = true; // r1 N1:有提示或題目就收起「載入漫畫中…」
  $('notice').hidden = !text;
  $('notice-text').textContent = text;
  $('retry').hidden = !retry;
}

async function ensurePool() {
  if (pool) return true;
  $('loading').hidden = false; $('notice').hidden = true;
  const out = await loadPool({ attempt: attempts++ });
  if (!out.ok) { unavailable(); return false; }
  pool = out.pool; showNotice('');
  return true;
}
function unavailable() {
  showNotice(COMICS_UNAVAILABLE, true);
  $('question').hidden = true; $('progress').hidden = true; $('progress-label').textContent = '';
}

async function startNew(difficulty = state?.difficulty ?? DEFAULT_DIFFICULTY) {
  if (!(await ensurePool())) { state = undefined; render(); return; }
  const next = initState(difficulty, pool);
  // r1 L3:題庫有資料卻出不了題 ⇒ 與清單讀不到同樣的提示與重試,⛔ 當掉。
  if (next.status === 'empty') { pool = null; state = undefined; unavailable(); render(); return; }
  await profile.discardSave(GAME_ID);
  state = next;
  ended = null;
  best = await pictureBest(difficulty);
  profile.startTimer(GAME_ID);
  await profile.saveState(GAME_ID, toSave(state)); // 開局就存,重整不會換題
  render();
}

async function finish(result) {
  const args = settlementOf(state, result);
  ended = { pending: true };
  render();
  const bestBefore = best;
  const out = await settlePlay(profile, GAME_ID, args);
  if (!out) { await startNew(); return; }
  const isBest = result === 'win' && args.score > bestBefore;
  if (isBest) best = args.score;
  ended = { ...out, ...args, xp: out.xpGained, isBest, bestBefore };
  render();
}

async function newGame(difficulty = state?.difficulty ?? $('difficulty').value) {
  if (ended?.pending || busy) return;
  busy = true;
  try {
    if (state && !ended && hasActed(state)) {
      const quit = await confirmQuitBest({ score: scoreFor(state), best, assist: false });
      if (!quit) { $('difficulty').value = state.difficulty; return; }
      await run(() => finish('quit'));
    }
    await run(() => startNew(difficulty));
  } finally {
    busy = false;
  }
}

function persist() {
  if (!state || ended) return;
  const saved = toSave(state);
  run(() => profile.saveState(GAME_ID, saved));
}

function fill(ch) {
  if (!state || ended || busy) return;
  profile.input();
  const previous = state;
  state = fillState(state, ch);
  if (state === previous) return;
  const done = answered(state);
  play(!done ? 'tap' : state.results[state.index] ? (resultOf(state) ? 'win' : 'move') : 'tap');
  render();
  if (resultOf(state)) {
    const saved = toSave(state);
    ended = { pending: true }; render();
    run(async () => { await profile.saveState(GAME_ID, saved); await finish('win'); });
  } else persist();
  if (done && !resultOf(state)) $('next').focus();
}

function unfill(slot) {
  if (!state || ended || busy) return;
  const previous = state;
  state = unfillState(state, slot);
  if (state === previous) return;
  profile.input(); render(); persist();
}

// R4:四格 2×2,點一格放大;R9:讀不到的格顯示灰框「圖片讀不到」,題目照常可答;⛔ 顯示漫畫的分格說明文字。
let comicSlug = null;
function renderComic(q) {
  if (comicSlug === q.slug) return;
  comicSlug = q.slug;
  $('comic').replaceChildren(...imagesFor(q.slug).map((src, i) => {
    const cell = document.createElement('button');
    cell.type = 'button'; cell.className = 'comic-cell'; cell.dataset.src = src;
    cell.setAttribute('aria-label', `第 ${i + 1} 格,點一下放大`);
    const img = document.createElement('img');
    img.loading = 'lazy'; img.decoding = 'async'; img.alt = `四格漫畫第 ${i + 1} 格`; img.src = src;
    img.addEventListener('error', () => {
      cell.classList.add('broken'); cell.disabled = true; img.hidden = true;
      const miss = document.createElement('span'); miss.className = 'missing'; miss.textContent = '圖片讀不到'; cell.append(miss);
    });
    cell.append(img);
    return cell;
  }));
}

function render() {
  $('best').textContent = best.toLocaleString();
  $('new').disabled = !!ended?.pending;
  $('difficulty').disabled = !!ended?.pending;
  if (!state) { music(false); return; }
  $('loading').hidden = true;
  const q = currentQuestion(state), done = answered(state), size = roundSize(state);
  $('question').hidden = false;
  $('progress').hidden = false;
  $('difficulty').value = state.difficulty;
  $('seconds').textContent = formatDuration(state.seconds);
  $('progress-label').textContent = `第 ${state.index + 1} / ${size} 題 · ${DIFFICULTIES[state.difficulty].label} · 答對 ${scoreFor(state)} 題`;
  $('progress').max = size;
  $('progress').value = state.index + (done ? 1 : 0);
  renderComic(q);
  $('cells').innerHTML = cellsOf(state).map((cell, i) => {
    const cls = `pic-cell${cell.blank ? ' blank' : ''}${cell.filled ? ' filled' : ''}${cell.right ? ' right' : ''}${cell.wrong ? ' wrong' : ''}`;
    const label = `第 ${i + 1} 字${cell.blank ? (cell.filled ? `,已填 ${cell.text}${done ? '' : ',點一下退回'}` : ',待填') : ''}${cell.wrong ? ',答錯' : ''}`;
    return cell.blank && cell.filled && !done
      ? `<button class="${cls}" type="button" data-slot="${cell.slot}" aria-label="${esc(label)}">${esc(cell.text)}</button>`
      : `<span class="${cls}" aria-label="${esc(label)}">${esc(cell.text)}</span>`;
  }).join('');
  const right = state.results[state.index];
  $('status').textContent = !done ? (state.filled.includes(null) ? '看漫畫,選字填入虛線框(先填左邊)' : '')
    : right ? '✅ 答對了!' : `❌ 你填的是「${guessOf(state)}」,正確是「${q.word}」`;
  const box = $('choices');
  box.className = `choices${q.choices.length === 4 ? ' four' : ''}`;
  if (box.children.length !== q.choices.length) {
    box.replaceChildren(...q.choices.map((_, i) => {
      const b = document.createElement('button'); b.className = 'btn'; b.type = 'button'; b.dataset.choice = String(i); return b;
    }));
  }
  q.choices.forEach((ch, i) => {
    const b = box.children[i];
    b.textContent = ch;
    b.disabled = done || !!ended || state.filled.includes(ch);
  });
  $('meaning').hidden = !done || !q.meaning;
  $('meaning').textContent = done && q.meaning ? `意思:${q.meaning}` : '';
  const link = comicPageUrl(q.slug);
  $('comic-link').hidden = !done || !link;
  if (done && link) $('comic-link').href = link; else $('comic-link').removeAttribute('href');
  $('next').hidden = !done || !!resultOf(state);
  $('next').disabled = !!ended;
  $('result').hidden = !ended || ended.result === 'quit';
  $('again').disabled = !!ended?.pending;
  if (ended) {
    $('result-title').textContent = `🖼️ 答對 ${scoreFor(state)} / ${size} 題`;
    let duplicateNote = '';
    if (ended.duplicate) duplicateNote = `<p>${DUPLICATE_FINISH_TEXT}</p>`;
    $('result-info').innerHTML = ended.pending ? '<p>結算中…</p>'
      : `<p>${DIFFICULTIES[state.difficulty].label} · ${formatDuration(state.seconds)}</p>` + duplicateNote
      + `<p>本局 +${ended.xp} XP</p>${xpBreakdownHtml(ended.xpBreakdown)}`
      + (ended.newAchievements.length ? `<p>新成就:${ended.newAchievements.map((id) => {
        const a = ACHIEVEMENTS.find((item) => item.id === id);
        return esc(a ? `${a.icon} ${a.name}` : id);
      }).join('、')}</p>` : '') + bestLineHtml({ ...ended, unit: ' 題' });
  }
  music(!ended && !resultOf(state));
}

$('choices').addEventListener('click', (event) => {
  const b = event.target.closest?.('[data-choice]');
  if (b && !b.disabled) fill(b.textContent);
});
$('cells').addEventListener('click', (event) => {
  const b = event.target.closest?.('[data-slot]');
  if (b) unfill(Number(b.dataset.slot));
});
$('comic').addEventListener('click', (event) => {
  const cell = event.target.closest?.('.comic-cell');
  if (!cell || cell.disabled) return;
  $('zoom-img').src = cell.dataset.src;
  $('zoom-img').alt = cell.getAttribute('aria-label').replace(',點一下放大', '');
  $('zoom').showModal();
});
$('zoom-close').addEventListener('click', () => $('zoom').close());
$('next').addEventListener('click', () => {
  if (!state || ended || busy) return;
  const previous = state;
  state = nextState(state);
  if (state === previous) return;
  profile.input(); persist(); render();
  $('choices').children[0]?.focus();
});
$('new').addEventListener('click', () => newGame());
$('again').addEventListener('click', () => newGame());
$('difficulty').addEventListener('change', (event) => newGame(event.target.value));
$('retry').addEventListener('click', async () => {
  if (busy) return;
  busy = true;
  try { await run(() => startNew($('difficulty').value)); } finally { busy = false; }
});

setInterval(() => {
  if (!state || ended || busy || document.visibilityState === 'hidden' || document.querySelector('dialog[open]')) return;
  state = tickState(state);
  $('seconds').textContent = formatDuration(state.seconds);
}, 1000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') persist(); });
window.addEventListener('pagehide', persist);
bindThemeToggle($('theme'));

const saved = await profile.loadSave(GAME_ID);
if (saved && isValidState(saved)) {
  state = toSave(saved);
  best = await pictureBest(state.difficulty);
  profile.startTimer(GAME_ID);
  render();
  if (resultOf(state)) await run(() => finish('win'));
} else {
  $('difficulty').value = DEFAULT_DIFFICULTY;
  await run(() => startNew(DEFAULT_DIFFICULTY));
}

setupHelp({
  gameId: GAME_ID, title: '看圖猜成語玩法', mountAfter: document.querySelector('.topbar .btn'),
  rules: `<ol>${HELP_RULES.map((rule) => `<li>${rule}</li>`).join('')}</ol>`,
  demo: { steps: demoSteps(), render: renderDemo },
});
busy = false;
