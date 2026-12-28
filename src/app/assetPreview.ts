import type { Asset } from '../core/model/types';
import { assetRegistry } from '../engine/media/registry';
import { playback } from '../engine/playback/Playback';
import { getState, notify } from '../state/store';
import { openDialog } from '../state/ui';
import { t } from '../i18n';

/**
 * 素材の中身を確認する画面を開く（タイムラインには置かない）。
 * 編集中の再生は止めるが、再生位置・選択・履歴は変えない
 */
export function openAssetPreview(asset: Asset): void {
  if (asset.kind === 'lut') {
    notify(t('LUT はタイムラインには置かず、エフェクト「LUT（色の変換表）」で選んで使います。'));
    return;
  }
  const status = getState().assetStatus[asset.id];
  if (status === 'missing' || status === 'error') {
    openDialog({ type: 'missingAssets' });
    return;
  }
  if (!assetRegistry.has(asset.id)) {
    notify(t('素材を読み込んでいます。少し待ってから、もう一度開いてください。'));
    return;
  }
  playback.pause();
  openDialog({ type: 'assetPreview', assetId: asset.id });
}
