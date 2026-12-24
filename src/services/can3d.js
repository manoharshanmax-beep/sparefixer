// Show live 3D here? Not with data saver on, and not when the processor would have to draw it, because it would stutter. Then the pictures stay.
let yes = null;
export function can3d() {
  if (navigator.connection?.saveData) return false;
  if (yes !== null) return yes;
  const gl = document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: true }), info = gl?.getExtension('WEBGL_debug_renderer_info');
  yes = !!gl && !/llvmpipe|swiftshader|software|basic render/i.test(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  return yes;
}
