import { describe, expect, it } from "vitest";
import { getContact } from "./contact";

describe("contact details of the public pages", () => {
  it("come from the environment", () => {
    expect(getContact({ LINGOS_CONTACT_EMAIL: " help@example.com ", LINGOS_OPERATOR_NAME: " Example Inc. " }))
      .toEqual({ email: "help@example.com", operator: "Example Inc." });
  });
  it("are null when they are missing, empty or not an address", () => {
    expect(getContact({})).toEqual({ email: null, operator: null });
    for (const LINGOS_CONTACT_EMAIL of ["", " ", "help", "help@example", "a@b.com?cc=c@d.com", "a@b.com, c@d.com"])
      expect(getContact({ LINGOS_CONTACT_EMAIL }).email).toBeNull();
  });
});
