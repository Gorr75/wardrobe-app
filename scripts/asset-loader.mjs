export async function load(url, context, nextLoad) {
  if (/\.(jpg|jpeg|png|gif|webp|svg|css|woff2?)$/i.test(url)) {
    return {
      format: 'module',
      shortCircuit: true,
      source: 'export default "";',
    };
  }
  return nextLoad(url, context);
}
