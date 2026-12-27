// 沒有編輯器時，uuid 由路徑算出來：同一個檔案永遠是同一個 uuid，重新產生也不會變。
import { createHash } from 'node:crypto';

export function uuidOf(path) {
  const h = createHash('sha1').update(`recoil-cocos:${path}`).digest('hex').slice(0, 32).split('');
  h[12] = '5';
  h[16] = ((parseInt(h[16], 16) & 3) | 8).toString(16);
  const s = h.join('');
  return [s.slice(0, 8), s.slice(8, 12), s.slice(12, 16), s.slice(16, 20), s.slice(20)].join('-');
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
/** 場景檔裡指到腳本元件的寫法：前 5 個十六進位字元不動，後面每 3 個壓成 2 個字 */
export function compress(uuid) {
  const s = uuid.replaceAll('-', '');
  let out = s.slice(0, 5);
  for (let i = 5; i < 32; i += 3) {
    const v = parseInt(s.slice(i, i + 3), 16);
    out += B64[v >> 6] + B64[v & 63];
  }
  return out;
}
