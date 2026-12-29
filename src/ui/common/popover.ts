/** ボタンと popover の間、画面の端との間（px） */
const GAP = 4;

/**
 * 開いた popover を、ボタンのすぐ下に置く（下に入りきらなければ上）。
 * ボタンと離れてしまうので、スクロールしたら閉じる。戻り値は後始末の関数
 */
export function placePopover(pop: HTMLElement, button: HTMLElement): () => void {
  const b = button.getBoundingClientRect();
  const { width, height } = pop.getBoundingClientRect();
  const below = b.bottom + GAP;
  const top = below + height + GAP <= window.innerHeight ? below : b.top - GAP - height;
  pop.style.left = `${Math.max(GAP, Math.min(b.left, window.innerWidth - width - GAP))}px`;
  pop.style.top = `${Math.max(GAP, top)}px`;
  pop.style.visibility = 'visible';
  const onScroll = (e: Event) => {
    if (!(e.target instanceof Node && pop.contains(e.target))) pop.hidePopover();
  };
  const onResize = () => pop.hidePopover();
  window.addEventListener('scroll', onScroll, true);
  window.addEventListener('resize', onResize);
  return () => {
    window.removeEventListener('scroll', onScroll, true);
    window.removeEventListener('resize', onResize);
  };
}
