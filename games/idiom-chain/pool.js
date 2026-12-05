// RS138 R2:執行時讀文言文 comics.js(動態 import,5 秒逾時);讀不到 ⇒ { ok: false },⛔ 退回舊玩法或無圖題。
import { COMICS_URL, COMICS_TIMEOUT_MS, buildPool } from './logic.js?v=5d83eeed';

// r1 L4:重試時網址加 ?r=次數,避免瀏覽器沿用前一次失敗的結果。
export const comicsUrlFor = (attempt = 0) => (attempt > 0 ? `${COMICS_URL}?r=${attempt}` : COMICS_URL);

export async function loadPool({ attempt = 0, importer = () => import(comicsUrlFor(attempt)), timeoutMs = COMICS_TIMEOUT_MS, setTimer = setTimeout, clearTimer = clearTimeout } = {}) {
  let timer;
  try {
    const module = await Promise.race([
      Promise.resolve().then(importer),
      new Promise((resolve) => { timer = setTimer(() => resolve(null), timeoutMs); }),
    ]);
    const pool = buildPool(module?.COMICS);
    return pool.length ? { ok: true, pool } : { ok: false, pool: [] };
  } catch {
    return { ok: false, pool: [] };
  } finally {
    clearTimer(timer);
  }
}
