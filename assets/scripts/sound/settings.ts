/** 玩家的設定。和遊戲進度分開存，備份碼不包含它。 */
export interface Settings {
  version: 1;
  music: boolean;
  musicVolume: number;
  sfx: boolean;
  sfxVolume: number;
  haptics: boolean;
  shake: boolean;
}
export const newSettings = (): Settings => ({ version: 1, music: true, musicVolume: 0.7, sfx: true, sfxVolume: 0.8, haptics: true, shake: true });

export const isMuted = (s: Settings): boolean => !s.music && !s.sfx;
/** 右上角的靜音鈕：全部關掉；再按一次回到關掉之前的樣子 */
export function toggleMute(s: Settings, before: { music: boolean; sfx: boolean } | null): { music: boolean; sfx: boolean } {
  const { music, sfx } = s;
  const back = before && (before.music || before.sfx) ? before : { music: true, sfx: true };
  Object.assign(s, isMuted(s) ? back : { music: false, sfx: false });
  return { music, sfx };
}
