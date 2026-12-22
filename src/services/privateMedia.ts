import { supabaseAuthClient } from "./supabaseClient";

export function privateMediaPath(value: string): string | null {
  try {
    const url = new URL(value);
    const marker = "/storage/v1/object/sign/cf-media/";
    if (!url.pathname.startsWith(marker)) return null;
    const path = decodeURIComponent(url.pathname.slice(marker.length));
    if (!path || path.split("/").some((part) => part === ".." || part === "." || !part))
      return null;
    return path;
  } catch {
    return null;
  }
}

// Stored documents remain private; renew expiring links under the caller's RLS permissions.
export async function renewPrivateMedia<T>(value: T): Promise<T> {
  const urls = new Map<string, string>();
  async function visit(item: unknown): Promise<unknown> {
    if (typeof item === "string") {
      const path = privateMediaPath(item);
      if (!path) return item;
      if (urls.has(path)) return urls.get(path);
      const { data, error } = await supabaseAuthClient.storage
        .from("cf-media")
        .createSignedUrl(path, 3600);
      if (error || !data) return "";
      urls.set(path, data.signedUrl);
      return data.signedUrl;
    }
    if (Array.isArray(item)) {
      const result: unknown[] = [];
      for (const entry of item) result.push(await visit(entry));
      return result;
    }
    if (item !== null && typeof item === "object") {
      const result: Record<string, unknown> = {};
      for (const [key, entry] of Object.entries(item)) result[key] = await visit(entry);
      return result;
    }
    return item;
  }
  return (await visit(value)) as T;
}
