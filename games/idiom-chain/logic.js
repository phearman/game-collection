// G17 看圖猜成語(RS138 第一期):純規則,不碰 DOM、儲存、網路或時鐘;隨機數可注入。
// 驗收依據 workbook/plans/rs138-idiom-picture.md R1~R11。題圖=文言文網站「成語集」整組四格漫畫(R2、R4)。
import { WORDS, AMBIGUITY_LEXICON } from '../idiom/words.js?v=5d83eeed';

export const ROUND_SIZE = 10;            // R3
export const DIFFICULTIES = Object.freeze({ // R5
  easy: Object.freeze({ label: '入門', blanks: 1, choices: 4 }),
  normal: Object.freeze({ label: '一般', blanks: 2, choices: 6 }),
});
export const DEFAULT_DIFFICULTY = 'normal';
// 雲端 plays.difficulty 只收 normal/hard/expert(0001):結算一律記 normal,實際難度寫在 detail.level(R7)。
export const SETTLE_DIFFICULTY = 'normal';
export const MODE = 'picture';
export const MAX_SECONDS = 604800;
export const MAX_MEANING = 200;
// R9:文言文網站「成語集」位址(漫畫清單、圖片、單則漫畫頁都由這裡組成)。
export const COMIC_SITE = 'https://phearman.github.io/classical-chinese-kids-site/idioms/';
export const COMICS_URL = `${COMIC_SITE}comics.js`;
export const COMICS_TIMEOUT_MS = 5000;
export const COMICS_UNAVAILABLE = '漫畫清單暫時讀不到,請稍後再試';
export const BLANK = '〇';

const WORD_SET = new Set(WORDS);
const chars = (word) => [...word];
const FOUR_HAN = /^\p{Script=Han}{4}$/u;
export const validSlug = (slug) => typeof slug === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) && slug.length <= 80;
/** 四格圖的絕對網址;只由 slug 組成,⛔ 直接信任清單裡的路徑字串。 */
export const imagesFor = (slug) => validSlug(slug) ? [1, 2, 3, 4].map((n) => `${COMIC_SITE}img/${slug}-${n}.webp`) : [];
export const comicPageUrl = (slug) => validSlug(slug) ? `${COMIC_SITE}comic.html?id=${encodeURIComponent(slug)}` : null;
const cleanMeaning = (text) => typeof text === 'string' && text.trim() && !/[<>]/.test(text) ? Array.from(text.trim()).slice(0, MAX_MEANING).join('') : '';

/**
 * R2 題庫:ready === true、word 為四個漢字、在 G16 詞表內、slug 合法、images 恰為 img/{slug}-1..4.webp。
 * 依清單順序、同一成語只取第一則。回傳 { word, slug, meaning }。
 */
export function buildPool(comics, words = WORD_SET) {
  if (!Array.isArray(comics)) return [];
  const seen = new Set();
  const out = [];
  for (const c of comics) {
    if (!c || typeof c !== 'object' || c.ready !== true || typeof c.word !== 'string' || !FOUR_HAN.test(c.word)) continue;
    if (!words.has(c.word) || seen.has(c.word) || !validSlug(c.slug)) continue;
    if (!Array.isArray(c.images) || c.images.length !== 4 || c.images.some((path, i) => path !== `img/${c.slug}-${i + 1}.webp`)) continue;
    seen.add(c.word);
    out.push({ word: c.word, slug: c.slug, meaning: cleanMeaning(c.meaning) });
  }
  return out;
}

export function seededRng(seed) {
  let x = 2166136261;
  for (const ch of String(seed)) x = Math.imul(x ^ ch.codePointAt(0), 16777619) >>> 0;
  return () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 4294967296; };
}
export function shuffle(values, rng = Math.random) {
  const out = values.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * R5:候選字若能把空格換成「另一條成語」就不能出現。
 * 另一條成語 alt:非空格位置與正解相同,且 alt 在空格位置的字都能從候選中拿到(不同空格要不同按鈕)。
 */
export function formsOtherWord(word, blanks, choices, lexicon = AMBIGUITY_LEXICON) {
  const answer = chars(word);
  const pick = new Set(choices);
  return lexicon.some((alt) => {
    if (alt === word || typeof alt !== 'string') return false;
    const a = chars(alt);
    if (a.length !== answer.length || a.some((ch, i) => !blanks.includes(i) && ch !== answer[i])) return false;
    const need = blanks.map((i) => a[i]);
    return need.every((ch) => pick.has(ch)) && new Set(need).size === need.length;
  });
}

/** 出一題:挖 blanks 個位置(隨機)、候選字=正解字+干擾字(取自題庫其他成語,⛔ 同正解、⛔ 重複、⛔ 拼出另一條成語)。 */
export function makeQuestion(entry, difficulty, pool, rng = Math.random, lexicon = AMBIGUITY_LEXICON) {
  const { blanks: count, choices: size } = DIFFICULTIES[difficulty];
  const word = chars(entry.word);
  const blanks = shuffle([0, 1, 2, 3], rng).slice(0, count).sort((a, b) => a - b);
  const answers = blanks.map((i) => word[i]);
  if (new Set(answers).size !== answers.length) return null; // 兩個空格同一個字:換一組位置再試
  const picked = [...answers];
  const others = shuffle([...new Set(pool.filter((p) => p.word !== entry.word).flatMap((p) => chars(p.word)))], rng);
  for (const ch of others) {
    if (picked.length >= size) break;
    if (picked.includes(ch)) continue;
    if (formsOtherWord(entry.word, blanks, [...picked, ch], lexicon)) continue;
    picked.push(ch);
  }
  if (picked.length < size) return null;
  return { word: entry.word, slug: entry.slug, meaning: entry.meaning, blanks, choices: shuffle(picked, rng) };
}

/** R3:10 題(題庫不足就有幾題出幾題,⛔ 重複)。 */
export function initState(difficulty = DEFAULT_DIFFICULTY, pool = [], rng = Math.random) {
  if (!Object.hasOwn(DIFFICULTIES, difficulty)) throw new Error('未知難度');
  const questions = [];
  for (const entry of shuffle(pool, rng)) {
    if (questions.length >= ROUND_SIZE) break;
    let q = null;
    for (let tries = 0; tries < 6 && !q; tries++) q = makeQuestion(entry, difficulty, pool, rng);
    if (q) questions.push(q);
  }
  return { mode: MODE, difficulty, questions, index: 0, filled: questions.length ? questions[0].blanks.map(() => null) : [],
    results: questions.map(() => null), seconds: 0, status: questions.length ? 'playing' : 'empty', acted: false };
}

export const currentQuestion = (s) => s.questions[s.index];
export const roundSize = (s) => s.questions.length;
export const answered = (s) => s.results[s.index] !== null;
export const scoreFor = (s) => s.results.filter((r) => r === true).length;
export const hasActed = (s) => s.acted;
export const resultOf = (s) => s.status === 'win' ? 'win' : null;
const judge = (q, filled) => q.blanks.every((pos, i) => filled[i] === chars(q.word)[pos]);

/** R5:依序填入最左邊的空格;R6:全填完才判,判完 ⛔ 重答。 */
export function fillState(s, ch) {
  if (s.status !== 'playing' || answered(s)) return s;
  const q = currentQuestion(s);
  if (!q.choices.includes(ch) || s.filled.includes(ch)) return s;
  const slot = s.filled.indexOf(null);
  if (slot < 0) return s;
  const filled = s.filled.map((v, i) => i === slot ? ch : v);
  if (filled.includes(null)) return { ...s, filled, acted: true };
  const right = judge(q, filled);
  const results = s.results.map((r, i) => i === s.index ? right : r);
  const last = s.index === s.questions.length - 1;
  return { ...s, filled, results, acted: true, status: last ? 'win' : 'playing' };
}
/** R5:點已填的字退回(只在判分前)。 */
export function unfillState(s, slot) {
  if (s.status !== 'playing' || answered(s) || !Number.isInteger(slot) || s.filled[slot] == null) return s;
  return { ...s, filled: s.filled.map((v, i) => i === slot ? null : v) };
}
export function nextState(s) {
  if (s.status !== 'playing' || !answered(s) || s.index >= s.questions.length - 1) return s;
  const index = s.index + 1;
  return { ...s, index, filled: s.questions[index].blanks.map(() => null) };
}
export const tickState = (s) => s.status === 'playing' ? { ...s, seconds: Math.min(MAX_SECONDS, s.seconds + 1) } : s;

/** 題目字格:答完顯示正解;未答顯示已填或〇。 */
export function cellsOf(s, i = s.index) {
  const q = s.questions[i];
  const done = s.results[i] !== null;
  const filled = i === s.index ? s.filled : q.blanks.map(() => null);
  return chars(q.word).map((ch, pos) => {
    const slot = q.blanks.indexOf(pos);
    if (slot < 0) return { text: ch, blank: false };
    const wrong = done && i === s.index && filled[slot] !== ch;
    const value = done && !wrong ? ch : filled[slot]; // 錯的格保留你填的字(標紅),正確成語另外顯示
    return { text: value ?? BLANK, blank: true, slot, filled: value != null, wrong, right: done && !wrong };
  });
}
/** 錯題顯示的「你填的」(判完才有)。 */
export const guessOf = (s) => {
  const q = currentQuestion(s);
  return chars(q.word).map((ch, pos) => { const slot = q.blanks.indexOf(pos); return slot < 0 ? ch : s.filled[slot] ?? BLANK; }).join('');
};

export const detailOf = (s) => ({ mode: MODE, level: s.difficulty, correct: scoreFor(s), questions: s.results.filter((r) => r !== null).length, seconds: s.seconds });
export const settlementOf = (s, result = resultOf(s)) => ({ result, score: result === 'win' ? scoreFor(s) : 0, difficulty: SETTLE_DIFFICULTY, detail: detailOf(s) });
export const toSave = (s) => structuredClone(s);

/** 存檔檢查:只認新玩法;舊玩法存檔一律不合格(R7 換新、舊紀錄不顯示)。 */
export function isValidState(s) {
  if (!s || typeof s !== 'object' || s.mode !== MODE || !Object.hasOwn(DIFFICULTIES, s.difficulty)) return false;
  const { blanks: count, choices: size } = DIFFICULTIES[s.difficulty];
  if (!Array.isArray(s.questions) || s.questions.length < 1 || s.questions.length > ROUND_SIZE) return false;
  if (!Array.isArray(s.results) || s.results.length !== s.questions.length) return false;
  if (!Number.isSafeInteger(s.index) || s.index < 0 || s.index >= s.questions.length) return false;
  if (!Number.isSafeInteger(s.seconds) || s.seconds < 0 || s.seconds > MAX_SECONDS || typeof s.acted !== 'boolean') return false;
  if (!['playing', 'win'].includes(s.status)) return false;
  const words = new Set();
  for (const [i, q] of s.questions.entries()) {
    if (!q || !WORD_SET.has(q.word) || words.has(q.word) || !validSlug(q.slug) || typeof q.meaning !== 'string' || q.meaning !== cleanMeaning(q.meaning) && q.meaning !== '') return false;
    words.add(q.word);
    if (!Array.isArray(q.blanks) || q.blanks.length !== count || q.blanks.some((b, j) => !Number.isInteger(b) || b < 0 || b > 3 || (j && b <= q.blanks[j - 1]))) return false;
    const answers = q.blanks.map((b) => chars(q.word)[b]);
    if (!Array.isArray(q.choices) || q.choices.length !== size || new Set(q.choices).size !== size
      || q.choices.some((c) => typeof c !== 'string' || Array.from(c).length !== 1) || answers.some((a) => !q.choices.includes(a))) return false;
    const r = s.results[i];
    if (!(r === null || typeof r === 'boolean')) return false;
    if (i < s.index && r === null) return false;
    if (i > s.index && r !== null) return false;
  }
  const q = s.questions[s.index];
  if (!Array.isArray(s.filled) || s.filled.length !== q.blanks.length) return false;
  if (s.filled.some((v) => v !== null && !q.choices.includes(v))) return false;
  const used = s.filled.filter((v) => v !== null);
  if (new Set(used).size !== used.length) return false;
  if (s.results[s.index] !== null) {
    if (used.length !== q.blanks.length || s.results[s.index] !== judge(q, s.filled)) return false;
  } else if (used.length === q.blanks.length) return false; // 填滿就會判分,不會停在「滿了未判」
  const last = s.index === s.questions.length - 1 && s.results[s.index] !== null;
  return (s.status === 'win') === last;
}
