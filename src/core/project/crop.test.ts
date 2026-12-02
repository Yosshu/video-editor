import { describe, expect, it } from 'vitest';
import { createObject, createScene } from './factory';
import { cropSize, shiftSceneForCrop } from './crop';

describe('画面の範囲を決めて切り抜く', () => {
  it('範囲の中心が新しい画面の中心になるよう、オブジェクトの位置をずらす', () => {
    const scene = createScene('s', 1920, 1080);
    const shape = createObject('shape', 1, 0, 30, { params: { x: 100 } });
    const text = createObject('text', 2, 0, 30, {
      params: {
        y: {
          keys: [
            { t: 0, v: 0 },
            { t: 10, v: 50 },
          ],
        },
      },
    });
    const audio = createObject('audio', 3, 0, 30);
    scene.objects = [shape, text, audio];
    expect(shiftSceneForCrop(scene, { cx: 300, cy: -200, width: 640, height: 480 })).toBe(0);
    // 中心が (300, -200) へ動くので、中身は (-300, +200) ずれる
    expect(shape.params).toMatchObject({ x: -200, y: 200 });
    expect(text.params.x).toBe(-300);
    expect(text.params.y).toEqual({
      keys: [
        { t: 0, v: 200 },
        { t: 10, v: 250 },
      ],
    });
    // 位置のないもの（音声）はそのまま
    expect(audio.params).toEqual({});
  });

  it('グループ制御の中のオブジェクトはグループだけ、カメラ制御は視点をずらす', () => {
    const scene = createScene('s', 1920, 1080);
    const group = createObject('group', 1, 0, 30, { params: { range: 1 } });
    const inGroup = createObject('shape', 2, 0, 30, { params: { x: 10 } });
    const outside = createObject('shape', 3, 0, 30);
    // 時間が重ならないものはグループがかからない
    const later = createObject('shape', 2, 40, 30);
    const camera = createObject('camera', 4, 0, 30);
    const underCamera = createObject('shape', 5, 0, 30);
    scene.objects = [group, inGroup, outside, later, camera, underCamera];
    shiftSceneForCrop(scene, { cx: 100, cy: 50, width: 800, height: 600 });
    expect(group.params).toMatchObject({ x: -100, y: -50 });
    expect(inGroup.params.x).toBe(10);
    expect(outside.params).toMatchObject({ x: -100, y: -50 });
    expect(later.params).toMatchObject({ x: -100, y: -50 });
    expect(camera.params).toMatchObject({ eyeX: 100, targetX: 100, eyeY: 50, targetY: 50 });
    expect(underCamera.params).toEqual({});
  });

  it('式で決めている位置はずらせないので数を返し、大きさは偶数・範囲内にそろえる', () => {
    const scene = createScene('s', 1920, 1080);
    scene.objects = [createObject('shape', 1, 0, 30, { params: { x: { expr: 'time * 10' } } })];
    expect(shiftSceneForCrop(scene, { cx: 10, cy: 0, width: 100, height: 100 })).toBe(1);
    expect(cropSize(641)).toBe(642);
    expect(cropSize(3)).toBe(16);
    expect(cropSize(99999)).toBe(8192);
  });
});
