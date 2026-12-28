import { describe, expect, it } from "vitest";
import {
  activeLinkTo,
  buildAccountLinks,
  buildNavSections,
  QUICK_CREATE,
  sectionForPath,
  sectionLinks,
} from "./navConfig";

const allPaths = (formB: boolean) =>
  buildNavSections({ formB }).flatMap(sectionLinks).map((link) => link.to);

describe("buildNavSections", () => {
  it("hides Bank statements, Assets and Statements for non-Form B filers", () => {
    expect(allPaths(false)).not.toContain("/tax/bank");
    expect(allPaths(false)).not.toContain("/tax/assets");
    expect(allPaths(false)).not.toContain("/tax/statements");
    expect(allPaths(true)).toEqual(
      expect.arrayContaining(["/tax/bank", "/tax/assets", "/tax/statements"]),
    );
  });

  it("reaches every main page from the menus", () => {
    expect(allPaths(true)).toEqual(
      expect.arrayContaining([
        "/tax/wizard",
        "/tax/pack",
        "/tax/ledger",
        "/tax/vault",
        "/documents",
        "/documents/import",
        "/self-billed",
      ]),
    );
  });
});

describe("activeLinkTo", () => {
  const sections = buildNavSections({ formB: true });
  const invoicing = sectionLinks(sections[1]);

  it("prefers the longest matching path", () => {
    expect(activeLinkTo("/documents/import", invoicing)).toBe("/documents/import");
    expect(activeLinkTo("/documents/abc-123", invoicing)).toBe("/documents");
    expect(activeLinkTo("/documents/new/invoice", invoicing)).toBe("/documents");
  });

  it("matches nested self-billed pages", () => {
    expect(activeLinkTo("/self-billed/new", invoicing)).toBe("/self-billed");
  });

  it("does not match partial segments", () => {
    expect(activeLinkTo("/documentsx", invoicing)).toBeNull();
  });

  it("ignores query strings and hashes in link targets", () => {
    const account = buildAccountLinks({ cloud: false });
    expect(activeLinkTo("/settings", account)).toBe("/settings");
    expect(activeLinkTo("/tax/ledger", QUICK_CREATE)).toBe("/tax/ledger#add-line");
  });
});

describe("sectionForPath", () => {
  const sections = buildNavSections({ formB: false });

  it("maps pages to their section", () => {
    expect(sectionForPath("/tax/vault", sections)?.key).toBe("tax");
    expect(sectionForPath("/self-billed/x", sections)?.key).toBe("invoicing");
    expect(sectionForPath("/", sections)).toBeNull();
    expect(sectionForPath("/settings", sections)).toBeNull();
  });
});

describe("buildAccountLinks", () => {
  it("shows Team only in cloud mode and backup only in local mode", () => {
    const cloud = buildAccountLinks({ cloud: true }).map((link) => link.to);
    const local = buildAccountLinks({ cloud: false }).map((link) => link.to);
    expect(cloud).toContain("/team");
    expect(cloud).not.toContain("/settings?tab=backup");
    expect(local).toContain("/settings?tab=backup");
    expect(local).not.toContain("/team");
  });
});
