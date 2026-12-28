import { useEffect, useRef, useState, type RefObject } from 'react';
import { addAssetAtPlayhead } from '../../../app/actions';
import type { Asset } from '../../../core/model/types';
import { assetRegistry } from '../../../engine/media/registry';
import { drawFirstFrame } from '../../../engine/media/thumbnails';
import { useEditor } from '../../../state/store';
import { closeDialog } from '../../../state/ui';
import { describeAsset } from '../../common/assetInfo';
import { Dialog } from '../../common/Dialog';
import { formatDuration } from '../../common/format';
import { usePeaks } from '../../common/mediaHooks';
import { Waveform } from '../../timeline/Waveform';
import { t } from '../../../i18n';

/** ← → で動かす時間（秒） */
const STEP_SEC = 5;
/** 音量は、ページを開いている間は次の素材にも引き継ぐ */
let lastVolume = 0.8;

/** 素材の中身を確認する画面。編集中のプレビューとは別に、素材だけを表示・再生する */
export function AssetPreviewDialog({ assetId }: { assetId: string }) {
  const asset = useEditor((s) => s.project.assets.find((a) => a.id === assetId));
  const file = assetRegistry.getFile(assetId);
  const playRef = useRef<HTMLButtonElement>(null);

  // 最初に選ばれているボタンを「閉じる」ではなく「再生・停止」にする
  useEffect(() => playRef.current?.focus(), []);

  if (!asset || !file) return null;
  return (
    <Dialog
      title={t('素材の確認：{0}', asset.name)}
      heading={
        <div className="asset-preview-heading">
          <h2>{t('素材の確認')}</h2>
          <span className="asset-preview-name" title={asset.name}>
            {asset.name}
          </span>
          <span className="dim">{describeAsset(asset, true)}</span>
        </div>
      }
      onClose={closeDialog}
      width={980}
      footer={
        <>
          <button type="button" onClick={closeDialog}>
            {t('閉じる')}
          </button>
          <button
            type="button"
            className="primary"
            onClick={() => {
              closeDialog();
              addAssetAtPlayhead(asset);
            }}
          >
            {t('タイムラインに追加')}
          </button>
        </>
      }
    >
      <div className="asset-preview">
        {asset.kind === 'image' ? (
          <ImageView asset={asset} file={file} />
        ) : (
          <MediaView asset={asset} file={file} playRef={playRef} />
        )}
      </div>
    </Dialog>
  );
}

function ImageView({ asset, file }: { asset: Asset; file: File }) {
  const ref = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const url = URL.createObjectURL(file);
    if (ref.current) ref.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return (
    <div className="asset-preview-stage">
      <img ref={ref} alt={asset.name} data-testid="asset-preview-image" />
    </div>
  );
}

/** 動画・音声の再生。音声も同じ video 要素で鳴らし、代わりに波形を表示する */
function MediaView({
  asset,
  file,
  playRef,
}: {
  asset: Asset;
  file: File;
  playRef: RefObject<HTMLButtonElement | null>;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const isAudio = asset.kind === 'audio';
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const [time, setTime] = useState(0);
  const [volume, setVolume] = useState(lastVolume);
  const peaks = usePeaks(asset.id, isAudio);
  const duration = asset.durationSec ?? 0;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const url = URL.createObjectURL(file);
    el.src = url;
    el.volume = lastVolume;
    // 自動再生が止められたときは、止まったまま表示する
    el.play().catch(() => undefined);
    return () => {
      el.pause();
      el.removeAttribute('src');
      el.load();
      URL.revokeObjectURL(url);
    };
  }, [file]);

  // 再生中は毎フレーム時刻を読む（timeupdate は間隔が粗く、つまみがかくつくため）
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const tick = () => {
      if (ref.current) setTime(ref.current.currentTime);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  const toggle = () => {
    const el = ref.current;
    if (!el || failed) return;
    if (el.paused) el.play().catch(() => undefined);
    else el.pause();
  };
  const seek = (to: number) => {
    const el = ref.current;
    if (!el || failed) return;
    el.currentTime = Math.min(duration, Math.max(0, to));
    setTime(el.currentTime);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as Element;
      if (e.code === 'Space') {
        // ボタンの上では、そのボタンを押す操作にする
        if (target.closest('button')) return;
        e.preventDefault();
        if (!e.repeat) toggle();
      } else if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') {
        // 音量のつまみの上では、音量を変える操作にする
        if (target.closest('[data-volume]')) return;
        e.preventDefault();
        seek((ref.current?.currentTime ?? 0) + (e.code === 'ArrowLeft' ? -STEP_SEC : STEP_SEC));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const seekByPointer = (e: React.PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    seek(((e.clientX - box.left) / box.width) * duration);
  };

  return (
    <>
      <div className={`asset-preview-stage ${isAudio ? 'audio' : ''}`}>
        <video
          ref={ref}
          hidden={isAudio || failed}
          playsInline
          data-testid="asset-preview-video"
          onClick={toggle}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => setTime(duration)}
          onError={() => setFailed(true)}
          onLoadedMetadata={(e) => {
            // 音だけ再生できて映像を出せない形式
            if (!isAudio && e.currentTarget.videoWidth === 0) {
              e.currentTarget.pause();
              setFailed(true);
            }
          }}
        />
        {failed && !isAudio && <FirstFrame assetId={asset.id} />}
        {failed && (
          <p className="asset-preview-error" role="status">
            {t(
              'この形式は、ここでは再生できません。タイムラインには追加でき、そちらで再生できます。',
            )}
          </p>
        )}
        {isAudio && !failed && (
          <div
            className="asset-preview-wave"
            data-testid="asset-preview-wave"
            onPointerDown={(e) => {
              if (e.button !== 0) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              seekByPointer(e);
            }}
            onPointerMove={(e) => {
              if (e.currentTarget.hasPointerCapture(e.pointerId)) seekByPointer(e);
            }}
          >
            {peaks ? (
              <Waveform
                peaks={peaks}
                offset={0}
                duration={duration}
                speed={1}
                loop={false}
                assetDuration={duration}
                width={920}
                height={180}
              />
            ) : (
              <p>{t('読み込み中…')}</p>
            )}
            <span
              className="asset-preview-playhead"
              style={{ left: `${duration > 0 ? (time / duration) * 100 : 0}%` }}
            />
          </div>
        )}
      </div>
      {!failed && (
        <div className="asset-preview-controls">
          <button
            ref={playRef}
            type="button"
            aria-label={playing ? t('停止') : t('再生')}
            title={t('再生 / 停止（Space）')}
            onClick={toggle}
          >
            {playing ? '⏸' : '▶'}
          </button>
          <span className="asset-preview-time">
            {formatDuration(Math.floor(time))} / {formatDuration(duration)}
          </span>
          <input
            type="range"
            aria-label={t('素材の再生位置')}
            title={t('← → で 5 秒ずつ移動')}
            min={0}
            max={duration}
            step="any"
            value={time}
            onChange={(e) => seek(Number(e.target.value))}
          />
          {(isAudio || asset.audio) && (
            <label>
              {t('音量')}
              <input
                type="range"
                data-volume
                min={0}
                max={1}
                step={0.01}
                value={volume}
                onChange={(e) => {
                  lastVolume = Number(e.target.value);
                  setVolume(lastVolume);
                  if (ref.current) ref.current.volume = lastVolume;
                }}
              />
            </label>
          )}
        </div>
      )}
    </>
  );
}

function FirstFrame({ assetId }: { assetId: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (ref.current) drawFirstFrame(assetId, ref.current).catch(() => undefined);
  }, [assetId]);
  return <canvas ref={ref} data-testid="asset-preview-first-frame" />;
}
