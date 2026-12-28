import { createHash } from "node:crypto";
import { afterEach, expect, it, vi } from "vitest";

const revision = "a".repeat(40);
const catalogs = [
  { vendor: "openai", repo: "openai/plugins", path: ".agents/plugins/marketplace.json" },
  { vendor: "claude", repo: "anthropics/claude-plugins-official", path: ".claude-plugin/marketplace.json" },
] as const;
const marketplace = { plugins: [{ name: "review", source: "./plugins/review" }] };

async function fixture() {
  vi.resetModules(); // Isolate the tree, catalog and rate-limit caches.
  const fetch = vi.fn<typeof globalThis.fetch>();
  vi.stubGlobal("fetch", fetch);
  const { listPlugins, readPlugin } = await import("../electron/pluginSources");
  return { fetch, listPlugins, readPlugin };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

it.each(catalogs)("loads the pinned $vendor marketplace when the raw host is unreachable", async ({ vendor, repo, path }) => {
  const { fetch, listPlugins } = await fixture();
  const api = `https://api.github.com/repos/${repo}`;
  fetch.mockResolvedValueOnce(Response.json({ sha: revision }))
    .mockRejectedValueOnce(new TypeError("fetch failed"))
    .mockResolvedValueOnce(Response.json(marketplace));

  const listings = await listPlugins(vendor, "", { refresh: true });
  expect(listings).toMatchObject([{ id: `${vendor}-review`, revision, source: `https://github.com/${repo}/tree/${revision}/plugins/review` }]);
  expect(listings[0].unavailable).toBeUndefined();
  expect(fetch.mock.calls.map(([url]) => url)).toEqual([
    `${api}/commits/main`,
    `https://raw.githubusercontent.com/${repo}/${revision}/${path}`,
    `${api}/contents/${path}?ref=${revision}`,
  ]);
  expect(fetch.mock.calls[2][1]).toMatchObject({
    credentials: "omit", redirect: "error", headers: { Accept: "application/vnd.github.raw+json" },
  });
});

it("reads plugin files at the pinned third-party commit and rejects changed bytes from the Contents API", async () => {
  const { fetch, readPlugin } = await fixture();
  const target = { source: "github", repo: "owner/review", sha: "b".repeat(40) };
  const source = { vendor: "openai", name: "review", revision } as const;
  const manifest = JSON.stringify({ name: "review", version: "1.0" });
  const sha = createHash("sha1").update(`blob ${manifest.length}\0${manifest}`).digest("hex");
  const tree = [{ path: "plugin.json", mode: "100644", type: "blob", size: manifest.length, sha }];
  fetch.mockResolvedValueOnce(new Response(revision))
    .mockResolvedValueOnce(Response.json({ plugins: [{ name: "review", source: target }] }))
    .mockResolvedValueOnce(Response.json({ truncated: false, tree }))
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(new Response(manifest));

  await expect(readPlugin(source)).resolves.toMatchObject({ version: "1.0", revision });
  expect(fetch.mock.calls[4][0]).toBe(`https://api.github.com/repos/owner/review/contents/plugin.json?ref=${target.sha}`);

  fetch.mockRejectedValueOnce(new TypeError("fetch failed"))
    .mockResolvedValueOnce(new Response(manifest.replace("1.0", "2.0")));
  await expect(readPlugin(source)).rejects.toThrow("does not match its pinned GitHub revision");
});

it("observes cancellation before falling back", async () => {
  const { fetch, listPlugins } = await fixture();
  const controller = new AbortController();
  fetch.mockResolvedValueOnce(new Response(revision)).mockImplementationOnce(async () => {
    controller.abort();
    throw new TypeError("fetch failed");
  });
  await expect(listPlugins("openai", "", { signal: controller.signal })).rejects.toMatchObject({ name: "AbortError" });
  expect(fetch).toHaveBeenCalledTimes(2);
});

it.each(["raw", "api"])("enforces the marketplace size limit on the %s host without retrying", async host => {
  const { fetch, listPlugins } = await fixture();
  fetch.mockResolvedValueOnce(new Response(revision));
  if (host === "api") fetch.mockRejectedValueOnce(new TypeError("fetch failed"));
  fetch.mockResolvedValueOnce(new Response(new Uint8Array(2 * 1024 * 1024 + 1)));
  await expect(listPlugins("claude")).rejects.toThrow("response is too large");
  expect(fetch).toHaveBeenCalledTimes(host === "api" ? 3 : 2);
});

it("respects API quota errors from Contents and keeps the unpinned public list read-only", async () => {
  const { fetch, listPlugins, readPlugin } = await fixture();
  fetch.mockResolvedValueOnce(new Response(revision))
    .mockRejectedValueOnce(new TypeError("fetch failed"))
    .mockResolvedValueOnce(new Response(null, { status: 429, headers: { "Retry-After": "60" } }))
    .mockResolvedValueOnce(Response.json(marketplace));
  await expect(listPlugins("openai")).rejects.toThrow("GitHub request limit reached");
  const listings = await listPlugins("openai", "", { refresh: true });
  expect(listings).toMatchObject([{ revision: "", unavailable: expect.stringContaining("GitHub request limit reached") }]);
  await expect(readPlugin({ vendor: "openai", name: "review", revision })).rejects.toThrow("GitHub request limit reached");
  expect(fetch).toHaveBeenCalledTimes(4);
  expect(fetch.mock.calls[3][0]).toBe("https://raw.githubusercontent.com/openai/plugins/main/.agents/plugins/marketplace.json");
});
