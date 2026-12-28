import { describe, expect, it } from 'vitest';
import type { TimelineObject } from '../model/types';
import { createObject, createProject } from './factory';
import { scaleProjectContents } from './scaleContents';

const HD = { width: 1920, height: 1080 };

function run(objects: TimelineObject[], to: { width: number; height: number }) {
  const project = createProject();
  project.scenes[0].objects = objects;
  return scaleProjectContents(project, HD, to);
}

describe('解像度と一緒に中身を拡大・縮小する', () => {
  it('位置と拡大率を同じ割合で変える。キーフレームと揺れの幅も変える', () => {
    const o = createObject('shape', 1, 0, 30, {
      params: {
        x: 300,
        y: {
          keys: [
            { t: 0, v: 0, ease: { special: 'shake', period: 4, amount: 10 } },
            { t: 10, v: 90 },
          ],
        },
      },
    });
    expect(run([o], { width: 960, height: 540 })).toBe(0);
    expect(o.params).toMatchObject({
      x: 150,
      scale: 50,
      y: {
        keys: [
          { t: 0, v: 0, ease: { amount: 5 } },
          { t: 10, v: 45 },
        ],
      },
    });
  });

  it('比率が変わるときは、はみ出さない方に合わせる', () => {
    const o = createObject('shape', 1, 0, 30, { params: { x: 960 } });
    run([o], { width: 1080, height: 1920 });
    expect(o.params.x).toBe(540);
    expect(o.params.scale).toBe(56.25);
  });

  it('グループは位置だけ、画面と同じ大きさの単色は拡大率を変えない', () => {
    const group = createObject('group', 1, 0, 30, { params: { x: 100, scale: 200 } });
    const solid = createObject('solid', 2, 0, 30, { params: { y: 40 } });
    run([group, solid], { width: 960, height: 540 });
    expect(group.params).toMatchObject({ x: 50, scale: 200 });
    expect(solid.params).toMatchObject({ y: 20 });
    expect(solid.params.scale).toBeUndefined();
  });

  it('カメラは視点とズームを、カメラで撮るものは奥行きも変える', () => {
    const camera = createObject('camera', 1, 0, 30);
    const inside = createObject('shape', 2, 0, 30, { params: { z: 200 } });
    run([camera, inside], { width: 960, height: 540 });
    expect(camera.params).toMatchObject({ eyeZ: -512, zoom: 50 });
    expect(inside.params).toMatchObject({ z: 100, scale: 50 });
    // カメラがなければ、奥行きはそのまま
    const alone = createObject('shape', 1, 0, 30, { params: { z: 200 } });
    run([alone], { width: 960, height: 540 });
    expect(alone.params.z).toBe(200);
  });

  it('画面全体にかけるエフェクトは、長さの値も変える', () => {
    const filter = createObject('filter', 1, 0, 30);
    filter.effects = [{ id: 'e', type: 'crop', enabled: true, params: { top: 100 } }];
    const shape = createObject('shape', 2, 0, 30);
    shape.effects = [{ id: 'f', type: 'crop', enabled: true, params: { top: 100 } }];
    run([filter, shape], { width: 960, height: 540 });
    expect(filter.effects[0].params.top).toBe(50);
    // オブジェクトのエフェクトは、拡大率と一緒に変わる
    expect(shape.effects[0].params.top).toBe(100);
  });

  it('式で決めている値は変えず、その数を返す', () => {
    const o = createObject('shape', 1, 0, 30, { params: { x: { expr: 'time * 100' } } });
    expect(run([o], { width: 960, height: 540 })).toBe(1);
    expect(o.params.x).toEqual({ expr: 'time * 100' });
  });
});
