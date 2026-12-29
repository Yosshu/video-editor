/**
 * 点滅：オブジェクトの先頭からの時刻（秒）での濃さ（0〜1）。
 * period 秒で 1 回点滅する。min は一番薄いときの濃さ。
 * なめらかなら、急に現れないよう一番薄い状態から始める。切り替えなら、見えている状態から始める
 */
export function blinkLevel(time: number, period: number, smooth: boolean, min: number): number {
  // フレームの時刻の誤差で、切り替わりが 1 フレームずれないようにする
  const phase = (time / Math.max(0.001, period) + 1e-6) % 1;
  const shown = smooth ? (1 - Math.cos(phase * 2 * Math.PI)) / 2 : phase < 0.5 ? 1 : 0;
  return min + (1 - min) * shown;
}
