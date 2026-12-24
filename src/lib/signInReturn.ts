// Sign-in can only return to a read/review page. Never replay an outgoing request.
export function signInReturn(search: string) {
  const input = new URLSearchParams(search).get("returnTo") ?? "";
  if (!/^\/(create|lab|checkout|orders|pay|wallet|admin|studio)\/(?:\?[^#]*)?(?:#[a-z-]+)?$/.test(input)
    || /[\\\u0000-\u001f]/.test(input) || input.length > 1800) return "";
  const url = new URL(input, "https://pixelpup.invalid");
  if (url.pathname === "/admin/") return "/admin/";
  for (const key of Array.from(url.searchParams.keys())) {
    if (!["id","project","kind","style","look","tier","color","asset","pet","job","draft","order","skill","ref","item","target","role","returnTo"].includes(key)
        || url.searchParams.getAll(key).length > 1) url.searchParams.delete(key);
  }
  if (url.searchParams.has("returnTo")) {
    const v = url.searchParams.get("returnTo")!;
    if (!/^\/(create|lab|checkout|orders|studio)\/(?:\?.*)?$/.test(v) || /[\\\u0000-\u001f]/.test(v))
      url.searchParams.delete("returnTo");
  }
  return url.pathname + url.search + url.hash;
}
