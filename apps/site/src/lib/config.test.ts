import { describe, expect, it } from "vitest";
import { readConfig } from "./config";

describe("site configuration", () => {
  it("is unreleased and hidden from search by default", () => {
    expect(readConfig({})).toEqual({ siteUrl: null, webAppUrl: null, indexable: false });
    expect(readConfig({ SITE_URL: " ", LINGOS_WEB_APP_URL: "" }).indexable).toBe(false);
  });

  it("needs both a domain and a contact address before search engines may list it", () => {
    expect(readConfig({ SITE_URL: "https://example.com" }).indexable).toBe(false);
    expect(readConfig({ LINGOS_CONTACT_EMAIL: "a@example.com" }).indexable).toBe(false);
    expect(readConfig({ SITE_URL: "https://example.com/", LINGOS_CONTACT_EMAIL: "a@example.com" }))
      .toEqual({ siteUrl: "https://example.com", webAppUrl: null, indexable: true });
  });

  it("stops the build on a wrong address", () => {
    expect(() => readConfig({ SITE_URL: "example.com" })).toThrow("SITE_URL");
    expect(() => readConfig({ SITE_URL: "http://example.com" })).toThrow("SITE_URL");
    expect(() => readConfig({ SITE_URL: "https://example.com/lingos" })).toThrow("no path");
    expect(() => readConfig({ LINGOS_WEB_APP_URL: "javascript:alert(1)" })).toThrow("LINGOS_WEB_APP_URL");
  });

  it("takes the web app from its own address, separate from the site", () => {
    expect(readConfig({ SITE_URL: "https://example.com", LINGOS_WEB_APP_URL: "https://app.example.com" }).webAppUrl).toBe("https://app.example.com/");
  });
});
