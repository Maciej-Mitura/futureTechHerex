/**
 * Converts a URL hostname into a safe directory name.
 * e.g. "www.example.com" → "www-example-com"
 */
export function sanitizeHostname(hostname: string): string {
  return hostname
    .toLowerCase()
    .replace(/\./g, "-")
    .replace(/[^a-z0-9-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}
