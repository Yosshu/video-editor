import { useUi } from '../../state/ui';
import { t } from '../../i18n';

/** 解像度を変えるとき、中身も一緒に拡大・縮小するかの選択（設定パネルとプロジェクトの設定で共通） */
export function ScaleContentsCheck() {
  const checked = useUi((s) => s.scaleContents);
  return (
    <div className="scale-contents">
      <label>
        <input
          type="checkbox"
          checked={checked}
          onChange={(e) => useUi.setState({ scaleContents: e.target.checked })}
        />
        {t('中身も一緒に拡大・縮小する')}
      </label>
      <p className="hint">
        {checked
          ? t('解像度を変えると、中身もはみ出さないように拡大・縮小します。')
          : t(
              '解像度を変えても、中身の大きさは変わりません。中心を固定して、映る範囲だけが変わります。',
            )}
      </p>
    </div>
  );
}
