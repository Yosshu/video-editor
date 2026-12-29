/**
 * 点滅：オブジェクトの先頭からの時刻（秒）での濃さ（0〜1）。
 * 見えている状態から始まり、period 秒で「消えて、また現れる」を 1 回行う。min は一番薄いときの濃さ
 */
export function blinkLevel(time: number, period: number, smooth: boolean, min: number): number {
  // フレームの時刻の誤差で、切り替わりが 1 フレームずれないようにする
  const phase = (time / Math.max(0.001, period) + 1e-6) % 1;
  const shown = smooth ? (1 + Math.cos(phase * 2 * Math.PI)) / 2 : phase < 0.5 ? 1 : 0;
  return min + (1 - min) * shown;
}
