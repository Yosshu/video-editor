import { Fragment, useEffect, useState } from 'react';
import { collectDroppedFiles, importDroppedFiles } from '../../app/assets';
import { checkAutosave, openProjectFile, startAutosave } from '../../app/projectFile';
import { isProjectFileName } from '../../engine/media/detect';
import { setupPreviewAudio } from '../../engine/preview/previewMediaInstance';
import { getState } from '../../state/store';
import { useUi } from '../../state/ui';
import { Inspector } from '../inspector/Inspector';
import { MediaBin } from '../media-bin/MediaBin';
import { PreviewPanel } from '../preview/PreviewPanel';
import { Timeline } from '../timeline/Timeline';
import { ContextMenu } from './ContextMenu';
import { DialogHost } from './DialogHost';
import { MenuBar } from './MenuBar';
import { BusyOverlay } from './BusyOverlay';
import { UpdateBanner } from './UpdateBanner';
import { Notices } from './Notices';
import { handleShortcut } from './shortcuts';
import { Splitter } from './Splitter';
import { t, useLocale } from '../../i18n';

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

export function Editor() {
  const [leftW, setLeftW] = useState(240);
  const [rightW, setRightW] = useState(300);
  const [timelineH, setTimelineH] = useState(() => Math.round(window.innerHeight * 0.38));
  const [dragOver, setDragOver] = useState(false);
  // 言語を切り替えたら、画面の部品を作り直して文言を入れ替える（起動時の処理はやり直さない）
  const locale = useLocale((s) => s.locale);

  useEffect(() => {
    setupPreviewAudio();
    window.addEventListener('keydown', handleShortcut);
    const trackTouched = (e: PointerEvent) =>
      useUi.setState({
        inspectorTouched: e.target instanceof Element && e.target.closest('.inspector') !== null,
      });
    window.addEventListener('pointerdown', trackTouched, true);
    const stopAutosave = startAutosave();
    // インストールしたアプリで編集ファイルを開いたとき（ダブルクリックなど）
    let launched = false;
    window.launchQueue?.setConsumer(async ({ files }) => {
      for (const handle of files) {
        const file = await handle.getFile();
        if (!isProjectFileName(file.name)) continue;
        launched = true;
        await openProjectFile(file, handle);
        return;
      }
    });
    // ファイルを開いて起動したときは、自動保存からの復元を尋ねない
    setTimeout(() => {
      if (!launched) void checkAutosave();
    }, 0);
    const beforeUnload = (e: BeforeUnloadEvent) => {
      if (getState().dirty) e.preventDefault();
    };
    window.addEventListener('beforeunload', beforeUnload);
    return () => {
      window.removeEventListener('keydown', handleShortcut);
      window.removeEventListener('pointerdown', trackTouched, true);
      window.removeEventListener('beforeunload', beforeUnload);
      stopAutosave();
    };
  }, []);

  return (
    <div
      className={`editor ${dragOver ? 'window-drag-over' : ''}`}
      data-drop-label={t('ドロップして読み込む')}
      style={{
        gridTemplateColumns: `${leftW}px 5px minmax(200px, 1fr) 5px ${rightW}px`,
        gridTemplateRows: `auto minmax(120px, 1fr) 5px ${timelineH}px`,
      }}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={(e) => {
        // 行き先がエディタの外（ウィンドウの外など）のときだけ消す
        const next = e.relatedTarget;
        if (!(next instanceof Node) || !e.currentTarget.contains(next)) setDragOver(false);
      }}
      // 素材一覧やタイムラインが受け取ったときも消えるよう、先に（キャプチャで）処理する
      onDropCapture={() => setDragOver(false)}
      onDrop={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        // どこにも受け取られなかったファイル：編集ファイルなら開き、素材なら素材一覧に追加（字幕はタイムラインへ）
        void collectDroppedFiles(e.dataTransfer).then(async (files) => {
          const project = files.find((f) => isProjectFileName(f.file.name));
          if (project) await openProjectFile(project.file, project.handle);
          else await importDroppedFiles(files);
        });
      }}
    >
      <Fragment key={locale}>
        <MenuBar />
        <MediaBin />
        <Splitter
          direction="vertical"
          area="s1"
          label={t('素材一覧の幅')}
          onDrag={(d) => setLeftW((w) => clamp(w + d, 140, 600))}
        />
        <PreviewPanel />
        <Splitter
          direction="vertical"
          area="s2"
          label={t('設定パネルの幅')}
          onDrag={(d) => setRightW((w) => clamp(w - d, 200, 700))}
        />
        <Inspector />
        <Splitter
          direction="horizontal"
          area="s3"
          label={t('タイムラインの高さ')}
          onDrag={(d) => setTimelineH((h) => clamp(h - d, 120, window.innerHeight - 200))}
        />
        <Timeline />
        <ContextMenu />
        <DialogHost />
        <Notices />
        <BusyOverlay />
        <UpdateBanner />
      </Fragment>
    </div>
  );
}
