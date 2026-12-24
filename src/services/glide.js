// Pages flow into each other: the picture you press grows into the picture on the next page.
// Browsers without view transitions simply open the page as before.
const PICTURE_LINKS = ':is(.tile, .card, .guide, .brands, .models, .drive, .nav) a[href], a:is(.tile, .guide)[href]', NAME = 'shot';
let arrived = null;
export const pageArrived = () => arrived?.();

export function startGlide(navigate) {
  if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) return () => {};
  const click = (e) => {
    const a = e.target.closest?.(PICTURE_LINKS);
    if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.target || a.origin !== location.origin || a.href === location.href) return;
    e.preventDefault(); e.stopPropagation();
    const from = a.closest('.tile, .card, .models > *, .guide')?.querySelector('.tile-pic, .pic');
    if (from) from.style.viewTransitionName = NAME;
    const base = import.meta.env.BASE_URL.replace(/\/$/, ''), to = a.pathname.slice(base.length) + a.search + a.hash;
    const t = document.startViewTransition(async () => {
      await new Promise((done) => { arrived = done; navigate(to); setTimeout(done, 700); });
      arrived = null; if (from) from.style.viewTransitionName = '';
      const target = from && document.querySelector('main :is(.stage, .gallery .main, .mine .pic)');
      if (target) target.style.viewTransitionName = NAME;
      t.finished.finally(() => { if (target) target.style.viewTransitionName = ''; });
    });
  };
  document.addEventListener('click', click, true);
  return () => document.removeEventListener('click', click, true);
}
