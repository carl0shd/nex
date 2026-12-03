import { describe, expect, it } from "vite-plus/test";
import { proxyPageHtml, wantsHtml, type ProxyPage } from "./proxy-page";

const page: ProxyPage = {
  tone: "waiting",
  status: "Paused",
  title: "<b>task</b> is paused",
  detail: "Open the task in Nex.",
  text: "paused",
};

describe("proxyPageHtml", () => {
  it("escapes what comes from the task and the address", () => {
    const html = proxyPageHtml({ ...page, address: 'a"b.localhost:1375' });
    expect(html).toContain("&lt;b&gt;task&lt;/b&gt; is paused");
    expect(html).toContain("a&quot;b.localhost:1375");
    expect(html).not.toContain("<b>task");
  });

  it("reloads only when the page asks to retry", () => {
    expect(proxyPageHtml(page)).not.toContain("http-equiv");
    expect(proxyPageHtml({ ...page, retrySeconds: 3 })).toContain('content="3"');
  });
});

describe("wantsHtml", () => {
  it("serves the page to browsers and text to API calls", () => {
    expect(wantsHtml("text/html,application/xhtml+xml,*/*;q=0.8")).toBe(true);
    expect(wantsHtml("application/json")).toBe(false);
    expect(wantsHtml(undefined)).toBe(false);
  });
});
