// Unit tests for modules/reverseGeocode.js — the zoom-merge policy.
//
// Every fixture below is a verbatim Nominatim response for the SAME
// coordinate (13.5146, 78.2258), captured live. That point is 7 m from
// Gaunipalli's own centroid, yet zoom 18 answers "Kottahudya" and zoom 14
// answers "Gaunipalli". These tests lock in the rule that resolves that.
import { test, expect, describe, beforeEach, vi } from "vitest";
import {
  pickSettlement,
  mergeReverseAddresses,
  labelFromReverse,
  reverseUrls,
  reverseGeocode,
  verifiedNameOrCoordinates,
  clearGeocodeCache,
  getGeocodeCache,
} from "../modules/reverseGeocode.js";

// zoom=14 -> the correct settlement
const GAUNIPALLI_Z14 = {
  lat: 13.5146,
  lon: 78.2258,
  name: "Gaunipalli",
  display_name: "Gaunipalli, Srinivasapura taluku, Kolar, Karnataka, 563161, India",
  address: {
    village: "Gaunipalli",
    county: "Srinivasapura taluku",
    state_district: "Kolar",
    state: "Karnataka",
    country: "India",
    country_code: "in",
  },
};

// zoom=18 -> the parent of the nearest address node, a DIFFERENT village
const KOTTAHUDYA_Z18 = {
  lat: 13.5146,
  lon: 78.2258,
  name: "AP Model School & Jr College, B. Kottakota",
  display_name:
    "AP Model School & Jr College, B. Kottakota, Kottahudya, Srinivasapura taluku, Kolar, Karnataka, 563161, India",
  address: {
    road: "AP Model School & Jr College, B. Kottakota",
    village: "Kottahudya",
    county: "Srinivasapura taluku",
    state_district: "Kolar",
    state: "Karnataka",
    postcode: "563161",
    country: "India",
    country_code: "in",
  },
};

// A city where both zooms agree, and the fine one is strictly richer.
const ASHOKANAGAR_Z14 = {
  lat: 12.9716,
  lon: 77.5946,
  name: "Bengaluru",
  address: { city: "Bengaluru", state: "Karnataka", country: "India" },
};
const ASHOKANAGAR_Z18 = {
  lat: 12.9716,
  lon: 77.5946,
  name: "St. Joseph's Indian High School",
  address: {
    suburb: "Ashokanagar",
    quarter: "Shanthala Nagar",
    city: "Bengaluru",
    state: "Karnataka",
    country: "India",
    postcode: "560001",
  },
};

describe("pickSettlement", () => {
  test("reads the settlement from whichever level is present", () => {
    expect(pickSettlement({ village: "Gaunipalli" })).toBe("Gaunipalli");
    expect(pickSettlement({ town: "Mysuru" })).toBe("Mysuru");
    expect(pickSettlement({ city: "Bengaluru" })).toBe("Bengaluru");
  });

  test("prefers city over town over village", () => {
    expect(pickSettlement({ village: "V", town: "T", city: "C" })).toBe("C");
  });

  test("returns empty when there is no settlement", () => {
    expect(pickSettlement({ state: "Karnataka" })).toBe("");
    expect(pickSettlement(null)).toBe("");
    expect(pickSettlement(undefined)).toBe("");
  });
});

describe("mergeReverseAddresses", () => {
  test("detects the settlement disagreement", () => {
    const m = mergeReverseAddresses(
      GAUNIPALLI_Z14.address,
      KOTTAHUDYA_Z18.address,
    );
    expect(m.disagreed).toBe(true);
    expect(m.settlement).toBe("Gaunipalli");
  });

  test("the coarse settlement wins, and the fine one is gone", () => {
    const m = mergeReverseAddresses(
      GAUNIPALLI_Z14.address,
      KOTTAHUDYA_Z18.address,
    );
    expect(pickSettlement(m.address)).toBe("Gaunipalli");
    expect(m.address.village).toBe("Gaunipalli");
    expect(m.address.road).toBe("AP Model School & Jr College, B. Kottakota");
  });

  test("no disagreement when both agree — the finer address is used", () => {
    const m = mergeReverseAddresses(ASHOKANAGAR_Z14.address, ASHOKANAGAR_Z18.address);
    expect(m.disagreed).toBe(false);
    expect(m.address.suburb).toBe("Ashokanagar");
  });

  test("survives one or both responses being null", () => {
    expect(mergeReverseAddresses(GAUNIPALLI_Z14.address, null).settlement)
      .toBe("Gaunipalli");
    expect(mergeReverseAddresses(null, ASHOKANAGAR_Z18.address).settlement)
      .toBe("Bengaluru");
    const both = mergeReverseAddresses(null, null);
    expect(both.address).toEqual({});
    expect(both.settlement).toBe("");
  });
});

describe("labelFromReverse", () => {
  test("the reported bug: map says Gaunipalli, card must not say Kottahudya", () => {
    const { name } = labelFromReverse(GAUNIPALLI_Z14, KOTTAHUDYA_Z18);
    expect(name.startsWith("Gaunipalli")).toBe(true);
    expect(name).not.toContain("Kottahudya");
    expect(name).toBe("Gaunipalli, Srinivasapura taluku, Kolar, Karnataka, India");
  });

  test("keeps the village name when a nearby suburb is also returned", () => {
    const { name } = labelFromReverse(
      { address: { village: "Gaunipalli", county: "Srinivasapura taluku", state: "Karnataka", country: "India" } },
      { address: {
        village: "Gaunipalli",
        suburb: "Diguvamarampalli",
        county: "Srinivasapura taluku",
        state: "Karnataka",
        country: "India",
      } },
    );

    expect(name.startsWith("Gaunipalli")).toBe(true);
    expect(name).not.toContain("Diguvamarampalli");
  });

  test("uses the selected settlement before a repeated fine-level suburb", () => {
    const fineAddress = {
      suburb: "Peddanachapali",
      village: "Ketaganahalli",
      county: "Srinivasapura taluku",
      state_district: "Kolar",
      state: "Karnataka",
      country: "India",
    };
    const first = labelFromReverse(
      { address: { ...fineAddress, village: "Yalduru" } },
      { address: fineAddress },
    );
    const second = labelFromReverse(
      { address: { ...fineAddress, village: "Unikili" } },
      { address: { ...fineAddress, village: undefined, town: "Srinivaspur" } },
    );

    expect(first.name.startsWith("Yalduru")).toBe(true);
    expect(second.name.startsWith("Unikili")).toBe(true);
    expect(first.name).not.toBe(second.name);
  });

  test("agrees with the finer level inside a city", () => {
    const { name } = labelFromReverse(ASHOKANAGAR_Z14, ASHOKANAGAR_Z18);
    expect(name.startsWith("Ashokanagar")).toBe(true);
    expect(name).toContain("Bengaluru");
  });

  test("falls back to the fine display_name when the address is empty", () => {
    const { name } = labelFromReverse(
      null,
      { display_name: "Somewhere, India", address: {} },
    );
    expect(name).toBe("Somewhere, India");
  });

  test("falls back to the descriptor when nothing is named", () => {
    const { name } = labelFromReverse(null, null, {
      describeFallback: "North Atlantic Ocean",
    });
    expect(name).toBe("North Atlantic Ocean");
  });

  test("runs the sanitizer over fallbacks", () => {
    const { name } = labelFromReverse(
      null,
      { display_name: "<img src=x>Bad</img>", address: {} },
      { sanitize: (s) => String(s || "").replace(/[<>&]/g, "") },
    );
    expect(name).not.toContain("<");
  });

  test("works with only the coarse response", () => {
    const { name } = labelFromReverse(GAUNIPALLI_Z14, null);
    expect(name.startsWith("Gaunipalli")).toBe(true);
  });
});

describe("verifiedNameOrCoordinates", () => {
  test("uses a verified settlement name for the selected coordinates", () => {
    expect(verifiedNameOrCoordinates(
      { name: "Yalduru", coordinateMatch: { verified: true } },
      13.28,
      78.2957,
    )).toBe("Yalduru");
  });

  test("discards a stale supplied name when the reverse result is unverified", () => {
    expect(verifiedNameOrCoordinates(
      { name: "Peddanachapali", coordinateMatch: { verified: false } },
      13.28,
      78.2957,
    )).toBe("13.2800°N, 78.2957°E");
  });
});

describe("reverseUrls", () => {
  test("asks for both zoom levels", () => {
    const { coarse, fine } = reverseUrls(13.5146, 78.2258);
    expect(coarse).toContain("zoom=14");
    expect(fine).toContain("zoom=18");
    expect(coarse).toContain("addressdetails=1");
    expect(fine).toContain("addressdetails=1");
    expect(coarse).toContain("lat=13.5146");
    expect(fine).toContain("lon=78.2258");
  });

  test("encodes the language parameter", () => {
    const { coarse } = reverseUrls(1, 2, "pt-BR");
    expect(coarse).toContain("accept-language=pt-BR");
  });

  test("defaults to English", () => {
    expect(reverseUrls(1, 2).coarse).toContain("accept-language=en");
  });
});

describe("reverseGeocode service", () => {
  beforeEach(() => {
    clearGeocodeCache();
  });

  test("resolves and caches location successfully", async () => {
    let fetchCount = 0;
    const mockFetch = vi.fn(async (url) => {
      fetchCount++;
      if (url.includes("zoom=14")) {
        return { ok: true, json: async () => GAUNIPALLI_Z14 };
      }
      return { ok: true, json: async () => KOTTAHUDYA_Z18 };
    });

    const res1 = await reverseGeocode(13.5146, 78.2258, { fetchFn: mockFetch });
    expect(res1.name).toContain("Gaunipalli");
    expect(res1.cached).toBe(false);
    expect(fetchCount).toBe(2);

    // Second call should hit cache (0 fetch calls)
    const res2 = await reverseGeocode(13.5146, 78.2258, { fetchFn: mockFetch });
    expect(res2.name).toContain("Gaunipalli");
    expect(res2.cached).toBe(true);
    expect(fetchCount).toBe(2);
  });

  test("deduplicates simultaneous in-flight requests", async () => {
    let fetchCount = 0;
    const mockFetch = vi.fn(async (url) => {
      fetchCount++;
      await new Promise((r) => setTimeout(r, 20));
      return { ok: true, json: async () => ASHOKANAGAR_Z14 };
    });

    // Fire 3 simultaneous lookups for identical coordinates
    const [p1, p2, p3] = await Promise.all([
      reverseGeocode(12.9716, 77.5946, { fetchFn: mockFetch }),
      reverseGeocode(12.9716, 77.5946, { fetchFn: mockFetch }),
      reverseGeocode(12.9716, 77.5946, { fetchFn: mockFetch }),
    ]);

    expect(p1.name).toBe(p2.name);
    expect(p2.name).toBe(p3.name);
    // Coarse + Fine = 2 fetches only, not 6
    expect(fetchCount).toBe(2);
  });

  test("falls back gracefully when network fails", async () => {
    const mockFetch = vi.fn(async () => {
      throw new Error("Network error");
    });

    const res = await reverseGeocode(0, 0, {
      fetchFn: mockFetch,
      describeFallback: "Middle of the Ocean",
    });

    expect(res.name).toBe("Middle of the Ocean");
    expect(res.cached).toBe(false);
  });

  test("never returns an ocean fallback for land coordinates when network fails", async () => {
    const mockFetch = vi.fn(async () => {
      throw new Error("Network error");
    });

    // Coordinates in Ambur / Tamil Nadu, India (12.8148°N, 78.7334°E)
    const res = await reverseGeocode(12.8148, 78.7334, {
      fetchFn: mockFetch,
      describeFallback: "Indian Ocean",
    });

    expect(res.name).not.toBe("Indian Ocean");
    expect(res.name).toContain("12.8148");
  });

  test("rejects names whose geocoder feature coordinates are far from the query", async () => {
    const farVillage = {
      ...GAUNIPALLI_Z14,
      lat: 14.57251,
      lon: 78.65566,
      name: "Peddacheppali",
      display_name: "Peddacheppali, Kamalapuram, Y.S.R. Kadapa, Andhra Pradesh, India",
      address: { village: "Peddacheppali", county: "Kamalapuram", state: "Andhra Pradesh", country: "India" },
    };
    const mockFetch = vi.fn(async () => ({ ok: true, json: async () => farVillage }));

    const res = await reverseGeocode(13.28, 78.2957, {
      fetchFn: mockFetch,
      describeFallback: "13.2800°N, 78.2957°E",
    });

    expect(res.name).toBe("13.2800°N, 78.2957°E");
    expect(res.address).toEqual({});
    expect(res.coordinateMatch.verified).toBe(false);
  });

  test("accepts a feature when the query coordinate is inside its bounds", async () => {
    const boundedVillage = {
      ...GAUNIPALLI_Z14,
      // Representative point is several kilometres away, but the settlement
      // bounds still contain the requested coordinate.
      lat: 13.60,
      lon: 78.2258,
      boundingbox: ["13.45", "13.65", "78.10", "78.35"],
    };
    const mockFetch = vi.fn(async () => ({ ok: true, json: async () => boundedVillage }));

    const res = await reverseGeocode(13.5146, 78.2258, {
      fetchFn: mockFetch,
      describeFallback: "13.5146°N, 78.2258°E",
    });

    expect(res.name).toContain("Gaunipalli");
    expect(res.coordinateMatch.verified).toBe(true);
    expect(res.coordinateMatch.coarseDistanceM).toBeGreaterThan(5000);
  });

  test("rejects a nearby feature when the coordinate is outside its bounds and tolerance", async () => {
    const nearbyWrongVillage = {
      ...GAUNIPALLI_Z14,
      lat: 13.57,
      lon: 78.2258,
      boundingbox: ["13.56", "13.62", "78.20", "78.28"],
      name: "Different Village",
      display_name: "Different Village, India",
      address: { village: "Different Village", country: "India" },
    };
    const mockFetch = vi.fn(async () => ({ ok: true, json: async () => nearbyWrongVillage }));

    const res = await reverseGeocode(13.5146, 78.2258, {
      fetchFn: mockFetch,
      describeFallback: "13.5146°N, 78.2258°E",
    });

    expect(res.name).toBe("13.5146°N, 78.2258°E");
    expect(res.address).toEqual({});
    expect(res.coordinateMatch.verified).toBe(false);
  });
});
