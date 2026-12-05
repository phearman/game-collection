import { initState, fillState, cellsOf, seededRng } from './logic.js?v=5d83eeed';

const esc = (value) => String(value).replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);

export const HELP_RULES = [
  '看上方四格漫畫,猜出它說的成語;點任一格可以放大。',
  '入門挖 1 字、4 個候選;一般挖 2 字、6 個候選,先填左邊的空格,點已填的字可退回。',
  '空格填滿才判分:全對 1 分亮綠;有錯標紅並顯示正確成語,不能重答。',
  '每題答完顯示成語意思與「📖 看漫畫」;一局 10 題,答對幾題就幾分。',
  '最佳分依入門、一般分開記。',
];

// R10:示範用固定資料(⛔ 連網),盤面以 logic.js 實算。
export const DEMO_POOL = Object.freeze([
  { word: '守株待兔', slug: 'shouzhu-daitu', meaning: '' }, { word: '亡羊補牢', slug: 'wangyang-bulao', meaning: '' },
  { word: '自相矛盾', slug: 'zixiang-maodun', meaning: '' }, { word: '畫蛇添足', slug: 'huashe-tianzu', meaning: '' },
  { word: '狐假虎威', slug: 'hujia-huwei', meaning: '' }, { word: '畫龍點睛', slug: 'hualong-dianjing', meaning: '' },
]);

export function demoSteps() {
  const before = initState('normal', DEMO_POOL, seededRng('idiom-picture-help'));
  const q = before.questions[0];
  const answers = q.blanks.map((pos) => [...q.word][pos]);
  const wrong = q.choices.find((ch) => !answers.includes(ch));
  const first = fillState(before, answers[0]);
  const missed = fillState(first, wrong);
  const right = fillState(first, answers[1]);
  return [
    { before, after: first, kind: 'ok', caption: `先填左邊的空格「${answers[0]}」`, result: '左邊填好了,接著填右邊。' },
    { before: first, after: missed, kind: 'fail', caption: `右邊填「${wrong}」`, result: `填滿才判分:錯了標紅,正確是「${q.word}」,不能重答。` },
    { before: first, after: right, kind: 'ok', caption: `右邊改填「${answers[1]}」`, result: '全對,這題得 1 分。' },
  ];
}

export const renderDemo = (s) => `<div class="pic-cells demo">${cellsOf(s).map((cell) =>
  `<span class="pic-cell${cell.blank ? ' blank' : ''}${cell.wrong ? ' wrong' : ''}${cell.right ? ' right' : ''}">${esc(cell.text)}</span>`).join('')}</div>`;
