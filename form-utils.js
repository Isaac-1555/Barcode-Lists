const FormUtils = (() => {
  const FORM_GROUPS = {
    N: ["12", "1", "4", "9", "i9"],
    R: ["r1", "r4", "r9"]
  };

  const ALL_SIZES = [...FORM_GROUPS.N, ...FORM_GROUPS.R];
  const KG_TO_LB = 2.20462;

  const TICKET_SIZE_TEMPLATES = {
    "12": '//*[@id="container"]/div[3]/ppr-card-component/div/div[1]',
    "1": '//*[@id="container"]/div[12]/ppr-card-component/div/div[1]',
    "4": '//*[@id="container"]/div[19]/ppr-card-component/div/div[1]',
    "9": '//*[@id="container"]/div[26]/ppr-card-component/div/div[1]',
    "i9": '//*[@id="container"]/div[29]/ppr-card-component/div/div[1]',
    "r1": '//*[@id="container"]/div[10]/ppr-card-component/div/div[1]',
    "r4": '//*[@id="container"]/div[17]/ppr-card-component/div/div[1]',
    "r9": '//*[@id="container"]/div[24]/ppr-card-component/div/div[1]'
  };

  const DEFAULT_FIELD_XPATHS = {
    N: {
      price: '//*[@id="6964"]',
      desc1: '//*[@id="6967"]',
      desc2: '//*[@id="6968"]',
      desc3: '//*[@id="6969"]',
      bullet1: '//*[@id="6970"]',
      bullet2: '//*[@id="6971"]',
      bullet3: '//*[@id="6972"]'
    },
    R: {
      priceKg: '//*[@id="6983"]',
      priceLb: '//*[@id="6984"]',
      desc1: '//*[@id="6985"]',
      desc2: '//*[@id="6986"]',
      desc3: '//*[@id="6987"]',
      bullet1: '//*[@id="6988"]',
      bullet2: '//*[@id="6989"]',
      bullet3: '//*[@id="6990"]'
    }
  };

  const VALUE_KEYS = {
    N: ["price", "desc1", "desc2", "desc3", "bullet1", "bullet2", "bullet3"],
    R: ["priceKg", "priceLb", "desc1", "desc2", "desc3", "bullet1", "bullet2", "bullet3"]
  };

  function copyFieldXPaths(map) {
    const copy = {};
    Object.keys(DEFAULT_FIELD_XPATHS).forEach((format) => {
      copy[format] = {
        ...DEFAULT_FIELD_XPATHS[format],
        ...((map && map[format]) || {})
      };
    });
    return copy;
  }

  function formatGroup(value) {
    const raw = String(value || "").trim().toUpperCase();
    return FORM_GROUPS[raw] ? raw : null;
  }

  function sizesFor(format) {
    const group = formatGroup(format) || "N";
    return FORM_GROUPS[group].slice();
  }

  function normalizeTicketSize(value, format) {
    const group = formatGroup(format) || "N";
    const sizes = FORM_GROUPS[group];
    const raw = String(value === null || value === undefined ? "" : value).trim().toLowerCase();

    if (sizes.includes(raw)) return raw;

    if (typeof TCOUtils !== "undefined" && TCOUtils.normaliseTicketSize) {
      const normalised = TCOUtils.normaliseTicketSize(raw);
      if (normalised && sizes.includes(normalised)) return normalised;
    }

    return sizes[0];
  }

  function normalizeForm(form) {
    const source = form && typeof form === "object" ? form : {};
    const format = formatGroup(source.format) || "N";
    const normalized = {
      format,
      ticketSize: normalizeTicketSize(source.ticketSize, format)
    };

    VALUE_KEYS[format].forEach((key) => {
      const value = source[key];
      normalized[key] = value === null || value === undefined ? "" : String(value).trim();
    });

    return normalized;
  }

  function isEmptyForm(form) {
    if (!form) return true;
    const format = formatGroup(form.format) || "N";
    return VALUE_KEYS[format].every((key) => String(form[key] || "").trim() === "");
  }

  function hasFormFields(form) {
    return !isEmptyForm(form);
  }

  function roundPrice(value) {
    const number = parseFloat(value);
    if (!Number.isFinite(number)) return "";
    return number.toFixed(2);
  }

  function kgToLb(value) {
    const number = parseFloat(value);
    if (!Number.isFinite(number)) return "";
    return roundPrice(number / KG_TO_LB);
  }

  function lbToKg(value) {
    const number = parseFloat(value);
    if (!Number.isFinite(number)) return "";
    return roundPrice(number * KG_TO_LB);
  }

  // Random Weight has two price boxes. Both filled -> keep exact values.
  // One filled -> calculate the other with the same KG_TO_LB ratio as TCO.
  function applyPriceConversion(form) {
    const normalized = normalizeForm(form);
    if (normalized.format !== "R") return normalized;

    if (normalized.priceKg && !normalized.priceLb) {
      normalized.priceLb = kgToLb(normalized.priceKg);
    } else if (normalized.priceLb && !normalized.priceKg) {
      normalized.priceKg = lbToKg(normalized.priceLb);
    }

    return normalized;
  }

  function buildFieldList(form, fieldXPaths) {
    const normalized = normalizeForm(form);
    const map = fieldXPaths || DEFAULT_FIELD_XPATHS[normalized.format] || {};

    return VALUE_KEYS[normalized.format]
      .map((key) => ({
        key,
        xpath: map[key] || "",
        value: String(normalized[key] || "").trim()
      }))
      .filter((field) => field.value !== "");
  }

  return {
    FORM_GROUPS,
    ALL_SIZES,
    TICKET_SIZE_TEMPLATES,
    DEFAULT_FIELD_XPATHS,
    VALUE_KEYS,
    KG_TO_LB,
    copyFieldXPaths,
    formatGroup,
    sizesFor,
    normalizeTicketSize,
    normalizeForm,
    isEmptyForm,
    hasFormFields,
    kgToLb,
    lbToKg,
    applyPriceConversion,
    buildFieldList
  };
})();

if (typeof module !== "undefined" && module.exports) {
  module.exports = FormUtils;
}
