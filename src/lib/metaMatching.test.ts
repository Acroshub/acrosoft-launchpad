import { afterEach, describe, expect, it } from "vitest";
import { getMetaBrowserIds } from "./metaMatching";
import { MARKETING_TREE_PIXEL_ID as FRONT_PIXEL, marketingTreeEventParams } from "./marketingTreeConfig";
import { MARKETING_TREE_PIXEL_ID as SERVER_PIXEL, marketingTreeLeadCustomData } from "../../supabase/functions/_shared/marketing-tree";

afterEach(() => {
  document.cookie = "_fbp=; expires=Thu, 01 Jan 1970 00:00:00 GMT";
  document.cookie = "_fbc=; expires=Thu, 01 Jan 1970 00:00:00 GMT";
  window.history.replaceState({}, "", "/");
});

describe("Conversions API de /marketing-tree", () => {
  it("el servidor y el front usan el mismo pixel y el mismo custom_data (si no, Meta no los une)", () => {
    expect(SERVER_PIXEL).toBe(FRONT_PIXEL);
    expect(marketingTreeLeadCustomData(null)).toEqual(marketingTreeEventParams());
    expect(marketingTreeLeadCustomData("pasos")).toEqual(marketingTreeEventParams("pasos"));
  });

  it("lee _fbp y _fbc de las cookies", () => {
    document.cookie = "_fbp=fb.1.1700000000000.123456789";
    document.cookie = "_fbc=fb.1.1700000000000.AbCd-123";
    expect(getMetaBrowserIds()).toEqual({ fbp: "fb.1.1700000000000.123456789", fbc: "fb.1.1700000000000.AbCd-123" });
  });

  it("sin cookie _fbc arma el fbc con el fbclid de la URL", () => {
    window.history.replaceState({}, "", "/marketing-tree?fbclid=IwAR_abc-1");
    const { fbc } = getMetaBrowserIds();
    expect(fbc).toMatch(/^fb\.1\.\d{13}\.IwAR_abc-1$/);
  });
});
