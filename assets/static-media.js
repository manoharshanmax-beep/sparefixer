// Hosts that publish the source tree directly do not run npm's media step.
// Recover an image from its archive only if its normal URL is unavailable.
(() => {
  if (window.SF_PATH_MODE || location.protocol === 'file:') return;
  const root = new URL('../', document.currentScript.src);
  const images = new URL('assets/images/', root).href;
  let manifest;
  const cache = new Map();
  async function loadImage(path) {
    const index = await (manifest ||= fetch(new URL('media/index.json', root)).then(r => r.json()));
    const [file, start, size] = index[path];
    if (!/^[a-z]+(?:-\d+)?\.tar$/.test(file)) throw Error('Unknown archive');
    if (!cache.has(file)) {
      const request = fetch(new URL('media/' + file, root)).then(response => {
        if (!response.ok) throw Error('Media unavailable');
        return response.blob();
      }).catch(error => { cache.delete(file); throw error; });
      cache.set(file, request);
      if (cache.size > 10) cache.delete(cache.keys().next().value);
    }
    const archive = await cache.get(file);
    const type = {png:'image/png', webp:'image/webp', jpg:'image/jpeg', svg:'image/svg+xml'}[path.split('.').pop()];
    if (!type || start + size > archive.size) throw Error('Invalid image');
    return URL.createObjectURL(archive.slice(start, start + size, type));
  }
  document.addEventListener('error', async event => {
    const img = event.target;
    if (img.tagName !== 'IMG' || !img.src.startsWith(images)) return;
    const original = img.src;
    const path = decodeURIComponent(original.slice(images.length));
    if (!/^(models|parts|brands)\//.test(path)) return;
    event.stopImmediatePropagation();
    try {
      const url = await loadImage(path);
      if (img.src !== original || !img.isConnected) return URL.revokeObjectURL(url);
      img.addEventListener('load', () => URL.revokeObjectURL(url), {once:true});
      img.src = url;
    } catch {
      if (img.src === original) img.src = images + 'ui/placeholder-product.svg';
    }
  }, true);
})();
