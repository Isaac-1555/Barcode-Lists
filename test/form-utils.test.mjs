import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const FormUtils = require("../form-utils.js");

test("format groups split normal and random weight sizes", () => {
  assert.deepEqual(FormUtils.sizesFor("N"), ["12", "1", "4", "9", "i9"]);
  assert.deepEqual(FormUtils.sizesFor("R"), ["r1", "r4", "r9"]);
});

test("ticket size templates ship a card XPath for every size", () => {
  assert.deepEqual(Object.keys(FormUtils.TICKET_SIZE_TEMPLATES).sort(), [...FormUtils.ALL_SIZES].sort());
  assert.deepEqual(FormUtils.TICKET_SIZE_TEMPLATES, {
    "12": '//*[@id="container"]/div[3]/ppr-card-component/div/div[1]',
    "1": '//*[@id="container"]/div[12]/ppr-card-component/div/div[1]',
    "4": '//*[@id="container"]/div[19]/ppr-card-component/div/div[1]',
    "9": '//*[@id="container"]/div[26]/ppr-card-component/div/div[1]',
    "i9": '//*[@id="container"]/div[29]/ppr-card-component/div/div[1]',
    "r1": '//*[@id="container"]/div[10]/ppr-card-component/div/div[1]',
    "r4": '//*[@id="container"]/div[17]/ppr-card-component/div/div[1]',
    "r9": '//*[@id="container"]/div[24]/ppr-card-component/div/div[1]'
  });
});

test("normalizeForm defaults to N/12 and keeps valid sizes", () => {
  const empty = FormUtils.normalizeForm();
  assert.equal(empty.format, "N");
  assert.equal(empty.ticketSize, "12");

  const random = FormUtils.normalizeForm({ format: "r", ticketSize: "r4" });
  assert.equal(random.format, "R");
  assert.equal(random.ticketSize, "r4");

  const wrongGroup = FormUtils.normalizeForm({ format: "R", ticketSize: "12" });
  assert.equal(wrongGroup.ticketSize, "r1");
});

test("isEmptyForm ignores format, size and whitespace", () => {
  assert.equal(FormUtils.isEmptyForm({ format: "R", ticketSize: "r9" }), true);
  assert.equal(FormUtils.isEmptyForm({ format: "R", ticketSize: "r9", desc1: "   " }), true);
  assert.equal(FormUtils.isEmptyForm({ format: "N", ticketSize: "4", bullet2: "Save" }), false);
});

test("hasFormFields distinguishes template-only forms from value forms", () => {
  assert.equal(FormUtils.hasFormFields({ format: "N", ticketSize: "4" }), false);
  assert.equal(FormUtils.hasFormFields({ format: "R", ticketSize: "r9", priceKg: "10" }), true);
});

test("random weight converts the missing price field", () => {
  const fromKg = FormUtils.applyPriceConversion({ format: "R", ticketSize: "r9", priceKg: "10" });
  assert.equal(fromKg.priceLb, "4.54");

  const fromLb = FormUtils.applyPriceConversion({ format: "R", ticketSize: "r9", priceLb: "4.54" });
  assert.equal(fromLb.priceKg, "10.01");
});

test("random weight keeps both entered prices untouched", () => {
  const form = FormUtils.applyPriceConversion({
    format: "R",
    ticketSize: "r1",
    priceKg: "10.00",
    priceLb: "4.40"
  });
  assert.equal(form.priceKg, "10.00");
  assert.equal(form.priceLb, "4.40");
});

test("buildFieldList skips empty fields and keeps N order", () => {
  const form = {
    format: "N",
    ticketSize: "9",
    price: "2.99",
    desc2: "Second",
    bullet3: "Third bullet"
  };
  const list = FormUtils.buildFieldList(form, FormUtils.DEFAULT_FIELD_XPATHS.N);
  assert.deepEqual(list.map(f => f.key), ["price", "desc2", "bullet3"]);
  assert.equal(list[0].xpath, '//*[@id="6964"]');
});

test("buildFieldList includes both R prices when present", () => {
  const form = {
    format: "R",
    ticketSize: "r4",
    priceKg: "10.00",
    priceLb: "4.54",
    desc1: "Desc"
  };
  const list = FormUtils.buildFieldList(form, FormUtils.DEFAULT_FIELD_XPATHS.R);
  assert.deepEqual(list.map(f => f.key), ["priceKg", "priceLb", "desc1"]);
  assert.equal(list[1].xpath, '//*[@id="6984"]');
});
