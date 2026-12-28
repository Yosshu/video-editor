import type { Asset } from '../../core/model/types';
import { t } from '../../i18n';
import { formatBytes, formatDuration } from './format';

export const KIND_LABEL: Record<Asset['kind'], string> = {
  video: '動画',
  image: '画像',
  audio: '音声',
  font: 'フォント',
  lut: 'LUT',
};

/** 素材の種類・大きさ・長さなどを 1 行にまとめる。detail ならフレームレートも入れる */
export function describeAsset(asset: Asset, detail = false): string {
  const parts: string[] = [t(KIND_LABEL[asset.kind])];
  if (asset.width && asset.height) parts.push(`${asset.width}×${asset.height}`);
  const frameRate = asset.video?.frameRate;
  if (detail && frameRate) parts.push(`${Math.round(frameRate * 100) / 100} fps`);
  if (asset.durationSec) parts.push(formatDuration(asset.durationSec));
  parts.push(formatBytes(asset.size));
  return parts.join(t(' ・ '));
}
