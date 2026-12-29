import { create } from 'zustand';

/** 画面に表示中のダイアログ */
export type DialogState =
  | null
  | { type: 'newProject' }
  | { type: 'projectSettings' }
  | { type: 'missingAssets' }
  | { type: 'restore'; savedAt: string; fileName: string | null }
  | { type: 'export' }
  | { type: 'beatGrid' }
  | { type: 'shortcuts' }
  | { type: 'presets' }
  | { type: 'imageSequence'; files: File[] }
  | { type: 'assetPreview'; assetId: string }
  | { type: 'about' };

export interface ContextMenuItem {
  label: string;
  shortcut?: string;
  disabled?: boolean;
  action: () => void;
}

export interface UiState {
  dialog: DialogState;
  /** 時間のかかる処理の表示（素材同梱パッケージの保存など） */
  busy: { label: string; progress?: number } | null;
  contextMenu: { x: number; y: number; items: (ContextMenuItem | 'separator')[] } | null;
  /** タイムラインの吸着 */
  snap: boolean;
  /** プレビューで動かすとき、画面やほかのオブジェクトにそろえるか */
  previewSnap: boolean;
  /**
   * プレビューで最後に触ったときの選択（オブジェクトの ID）。今の選択と同じ間は、矢印キーで位置を調整できる。
   * プレビューの外を触ると null に戻る
   */
  previewPicked: string[] | null;
  /** 最後に触ったのが設定パネルか（その間は、矢印キーで再生位置を動かさない） */
  inspectorTouched: boolean;
  /** プレビューの補助表示 */
  previewGuides: { grid: boolean; safeArea: boolean };
  /** 解像度を変えるとき、中身も一緒に拡大・縮小するか */
  scaleContents: boolean;
  /** プレビュー上で画面の範囲（解像度）を決めているところか */
  crop: boolean;
  /**
   * プレビュー上でトリミングしているオブジェクト。
   * momentary は、Ctrl（⌘）を押しながらつまみをドラッグしている間だけのもの
   */
  trim: { objectId: string; momentary: boolean } | null;
}

export const useUi = create<UiState>(() => ({
  dialog: null,
  busy: null,
  contextMenu: null,
  snap: true,
  previewSnap: true,
  previewPicked: null,
  inspectorTouched: false,
  previewGuides: { grid: false, safeArea: false },
  scaleContents: false,
  crop: false,
  trim: null,
}));

export function openDialog(dialog: DialogState): void {
  useUi.setState({ dialog });
}

export function closeDialog(): void {
  useUi.setState({ dialog: null });
}

export function openContextMenu(
  x: number,
  y: number,
  items: (ContextMenuItem | 'separator')[],
): void {
  useUi.setState({ contextMenu: { x, y, items } });
}

export function closeContextMenu(): void {
  useUi.setState({ contextMenu: null });
}
