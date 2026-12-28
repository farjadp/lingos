import { describe, expect, it } from "vitest";
import { readConfig } from "./config";

const all = { SITE_URL: "https://example.com", LINGOS_CONTACT_EMAIL: "a@example.com", SITE_LISTED: "true" };

describe("site configuration", () => {
  it("is unreleased and hidden from search by default", () => {
    expect(readConfig({})).toEqual({ siteUrl: null, basePath: "", webAppUrl: null, ashavidUrl: null, indexable: false });
    expect(readConfig({ SITE_URL: " ", LINGOS_WEB_APP_URL: "" }).siteUrl).toBeNull();
  });

  it("is listed only when asked, with an address and a contact", () => {
    expect(readConfig(all).indexable).toBe(true);
    for (const name of Object.keys(all)) expect(readConfig({ ...all, [name]: "" }).indexable).toBe(false);
    expect(readConfig({ ...all, SITE_LISTED: "false" }).indexable).toBe(false);
  });

  it("works at a domain and under a path", () => {
    expect(readConfig({ SITE_URL: "https://example.com/" })).toMatchObject({ siteUrl: "https://example.com", basePath: "" });
    for (const url of ["https://example.github.io/lingos", "https://example.github.io/lingos/"])
      expect(readConfig({ SITE_URL: url })).toMatchObject({ siteUrl: "https://example.github.io/lingos", basePath: "/lingos" });
  });

  it("stops the build on a wrong value", () => {
    expect(() => readConfig({ SITE_URL: "example.com" })).toThrow("SITE_URL");
    expect(() => readConfig({ SITE_URL: "http://example.com" })).toThrow("SITE_URL");
    expect(() => readConfig({ SITE_URL: "https://example.com/?a=1" })).toThrow("SITE_URL");
    expect(() => readConfig({ LINGOS_WEB_APP_URL: "javascript:alert(1)" })).toThrow("LINGOS_WEB_APP_URL");
    expect(() => readConfig({ ...all, SITE_LISTED: "yes" })).toThrow("SITE_LISTED");
  });

  it("takes the web app from its own address, separate from the site", () => {
    expect(readConfig({ ...all, LINGOS_WEB_APP_URL: "https://app.example.com" }).webAppUrl).toBe("https://app.example.com/");
  });
});
