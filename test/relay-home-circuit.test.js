"use strict";

const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const { runInNewContext } = require("node:vm");
const { test } = require("node:test");

class FakeClassList {
  constructor() {
    this.values = new Set();
  }

  add(value) { this.values.add(value); }
  remove(value) { this.values.delete(value); }
  contains(value) { return this.values.has(value); }
  toggle(value, force = !this.contains(value)) {
    if (force) this.add(value);
    else this.remove(value);
    return force;
  }
}

function makeElement(dataset = {}) {
  const listeners = {};
  const attributes = {};
  return {
    dataset,
    listeners,
    attributes,
    classList: new FakeClassList(),
    disabled: false,
    checked: false,
    textContent: "",
    addEventListener: (name, callback) => { listeners[name] = callback; },
    setAttribute: (name, value) => { attributes[name] = value; },
    querySelector: () => ({ textContent: "" })
  };
}

function loadCircuit() {
  const source = readFileSync(path.join(__dirname, "..", "public", "relay-home-circuit.js"), "utf8");
  const contacts = ["kyc", "whatsapp", "uat"].map((name) => {
    const contact = makeElement({ circuitContact: name });
    const label = { textContent: "" };
    contact.querySelector = () => label;
    contact.stateLabel = label;
    return contact;
  });
  const routeOptions = [
    { value: "standard", checked: true, listeners: {}, addEventListener(name, callback) { this.listeners[name] = callback; } },
    { value: "enterprise", checked: false, listeners: {}, addEventListener(name, callback) { this.listeners[name] = callback; } }
  ];
  const wires = Array.from({ length: 3 }, () => makeElement());
  const preview = makeElement();
  const summary = { textContent: "" };
  const routeDetail = { textContent: "" };
  const gateState = { textContent: "" };
  const output = { textContent: "" };
  const reset = makeElement();
  preview.querySelectorAll = (selector) => selector === "[data-circuit-contact]" ? contacts
    : selector === 'input[name="circuit-route"]' ? routeOptions
      : selector === "[data-circuit-wire]" ? wires : [];
  preview.querySelector = (selector) => ({
    "[data-circuit-route-detail]": routeDetail,
    "[data-circuit-gate-state]": gateState,
    "[data-circuit-output]": output,
    "[data-circuit-summary]": summary,
    "[data-circuit-reset]": reset
  })[selector] || null;
  const window = {
    matchMedia: () => ({ matches: false }),
    clearTimeout: () => {},
    requestAnimationFrame: (callback) => callback(),
    setTimeout: () => 1
  };
  runInNewContext(source, { document: { querySelector: () => preview }, window, Object });
  return { contacts, gateState, output, preview, reset, routeDetail, routeOptions, summary, wires };
}

test("homepage circuit only lights when every selected route contact is closed", () => {
  const circuit = loadCircuit();
  const { contacts, gateState, output, preview, reset, routeDetail, routeOptions, summary, wires } = circuit;

  assert.equal(preview.dataset.circuitState, "open");
  assert.match(output.textContent, /complete GSTIN and KYC verification/i);
  assert.equal(contacts[1].attributes["aria-pressed"], "true");
  assert.equal(contacts[2].disabled, true);
  assert.equal(contacts[2].stateLabel.textContent, "Bypassed");
  assert.deepEqual(wires.map((wire) => wire.classList.contains("is-live")), [true, false, false]);

  contacts[0].listeners.click();
  assert.equal(preview.dataset.circuitState, "ready");
  assert.match(summary.textContent, /CLOSED/);
  assert.match(output.textContent, /ready for team review/i);
  assert.equal(contacts[0].attributes["aria-pressed"], "true");
  assert.equal(preview.classList.contains("is-pulsing"), true);
  assert.deepEqual(wires.map((wire) => wire.classList.contains("is-live")), [true, true, true]);

  routeOptions[0].checked = false;
  routeOptions[1].checked = true;
  routeOptions[1].listeners.change();
  assert.equal(contacts[2].disabled, false);
  assert.equal(preview.dataset.circuitState, "open");
  assert.equal(preview.classList.contains("is-pulsing"), false);
  assert.match(routeDetail.textContent, /GSTIN \+ callback \+ UAT/);
  assert.equal(gateState.textContent, "3 required contacts");
  assert.match(output.textContent, /sandbox UAT sign-off/i);

  contacts[2].listeners.click();
  assert.equal(preview.dataset.circuitState, "ready");
  assert.equal(preview.classList.contains("is-pulsing"), true);
  contacts[0].listeners.click();
  assert.equal(preview.dataset.circuitState, "open");
  assert.equal(preview.classList.contains("is-pulsing"), false);
  assert.doesNotMatch(output.textContent, /ready for team review/i);

  reset.listeners.click();
  assert.equal(routeOptions[0].checked, true);
  assert.equal(routeOptions[1].checked, false);
  assert.equal(preview.dataset.circuitState, "open");
  assert.equal(contacts[2].disabled, true);
  assert.equal(contacts[1].attributes["aria-pressed"], "true");
});
