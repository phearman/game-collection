// RS138 r1 H1:遊戲層「最佳」怎麼讀(大廳卡、我的紀錄、各遊戲頂列共用;LINE 端規則見 line-webhook/games-data.js)。
// G17 看圖猜成語:最佳 = detail.picture_best 各難度(入門/一般)的最大值,0~10;舊接龍的 best_score 不刪也不顯示。
export const PICTURE_GAME = 'idiom-chain';
export const PICTURE_LEVELS = Object.freeze(['easy', 'normal']);
export const PICTURE_MAX = 10;

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;
const clamp = (v) => (Number.isSafeInteger(v) && v > 0 ? Math.min(v, PICTURE_MAX) : 0);

/** detail.picture_best 的乾淨版本:只留入門/一般、整數夾在 0~10;不是純物件就當成 {}。 */
export function pictureBestOf(detail) {
  const raw = isPlainObject(detail) && isPlainObject(detail.picture_best) ? detail.picture_best : {};
  return Object.fromEntries(PICTURE_LEVELS.filter((level) => raw[level] !== undefined).map((level) => [level, clamp(raw[level])]));
}

/** 畫面要顯示的遊戲最佳分。 */
export function displayBest(gameId, stats) {
  if (gameId === PICTURE_GAME) return Math.max(0, ...Object.values(pictureBestOf(stats?.detail)));
  return Number.isFinite(stats?.best_score) ? stats.best_score : 0;
}
