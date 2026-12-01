/**
 * Loads `path` as a full page, bypassing the client router. Its cache can hold
 * a redirect issued while signed in (e.g. "/" -> "/dashboard"), which a soft
 * navigation would replay after sign-out.
 */
export function hardNavigate(path: string): void {
  window.location.replace(`${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}${path}`);
}
