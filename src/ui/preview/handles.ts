import type { HandleDir } from '../../core/objects/geometry';

/** 8 方向のつまみ（左上から時計回り） */
export const HANDLE_DIRS: HandleDir[] = [
  { hx: -1, hy: -1 },
  { hx: 0, hy: -1 },
  { hx: 1, hy: -1 },
  { hx: 1, hy: 0 },
  { hx: 1, hy: 1 },
  { hx: 0, hy: 1 },
  { hx: -1, hy: 1 },
  { hx: -1, hy: 0 },
];

/** つまみの名前（n = 上、e = 右、se = 右下…） */
export const handleName = ({ hx, hy }: HandleDir): string =>
  `${hy < 0 ? 'n' : hy > 0 ? 's' : ''}${hx < 0 ? 'w' : hx > 0 ? 'e' : ''}`;
