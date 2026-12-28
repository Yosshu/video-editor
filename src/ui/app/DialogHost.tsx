import { useUi } from '../../state/ui';
import { AboutDialog } from './dialogs/AboutDialog';
import { AssetPreviewDialog } from './dialogs/AssetPreviewDialog';
import { BeatGridDialog } from './dialogs/BeatGridDialog';
import { ExportDialog } from './dialogs/ExportDialog';
import { ImageSequenceDialog } from './dialogs/ImageSequenceDialog';
import { MissingAssetsDialog } from './dialogs/MissingAssetsDialog';
import { NewProjectDialog } from './dialogs/NewProjectDialog';
import { PresetsDialog } from './dialogs/PresetsDialog';
import { ProjectSettingsDialog } from './dialogs/ProjectSettingsDialog';
import { RestoreDialog } from './dialogs/RestoreDialog';
import { ShortcutsDialog } from './dialogs/ShortcutsDialog';

export function DialogHost() {
  const dialog = useUi((s) => s.dialog);
  if (!dialog) return null;
  switch (dialog.type) {
    case 'newProject':
      return <NewProjectDialog />;
    case 'projectSettings':
      return <ProjectSettingsDialog />;
    case 'missingAssets':
      return <MissingAssetsDialog />;
    case 'restore':
      return <RestoreDialog savedAt={dialog.savedAt} fileName={dialog.fileName} />;
    case 'export':
      return <ExportDialog />;
    case 'about':
      return <AboutDialog />;
    case 'beatGrid':
      return <BeatGridDialog />;
    case 'shortcuts':
      return <ShortcutsDialog />;
    case 'presets':
      return <PresetsDialog />;
    case 'assetPreview':
      return <AssetPreviewDialog key={dialog.assetId} assetId={dialog.assetId} />;
    case 'imageSequence':
      return <ImageSequenceDialog files={dialog.files} />;
  }
}
