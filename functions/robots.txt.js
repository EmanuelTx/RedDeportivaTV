/* /robots.txt — en la web oficial se entrega el archivo robots.txt de siempre.
   En las versiones de prueba (*.pages.dev) se pide a los buscadores que no
   entren a ninguna página. */
export async function onRequestGet(ctx) {
  const host = new URL(ctx.request.url).hostname;
  if (!host.endsWith(".pages.dev")) return ctx.next();
  return new Response("User-agent: *\nDisallow: /\n", {
    headers: { "Content-Type": "text/plain; charset=utf-8", "X-Robots-Tag": "noindex, nofollow", "Cache-Control": "no-cache" }
  });
}
