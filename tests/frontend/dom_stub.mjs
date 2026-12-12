/**
 * Minimal pure-JS DOM & Event stub for Node.js `node:test` suites.
 * Supports attributes, dataset, classList, style CSS custom properties,
 * child/parent manipulation, querySelector / querySelectorAll / closest,
 * innerHTML parsing for Hemma's rendered markup, and addEventListener/dispatchEvent.
 */

class StubClassList {
  constructor(el) {
    this._el = el;
    this._set = new Set();
  }
  _syncFromString(str) {
    this._set = new Set(String(str || "").trim().split(/\s+/).filter(Boolean));
  }
  toString() {
    return [...this._set].join(" ");
  }
  add(...names) {
    for (const n of names) if (n) this._set.add(n);
    this._el._attrs.set("class", this.toString());
  }
  remove(...names) {
    for (const n of names) this._set.delete(n);
    this._el._attrs.set("class", this.toString());
  }
  toggle(name, force) {
    const on = force === undefined ? !this._set.has(name) : Boolean(force);
    if (on) this._set.add(name);
    else this._set.delete(name);
    this._el._attrs.set("class", this.toString());
    return on;
  }
  contains(name) {
    return this._set.has(name);
  }
}

class StubStyle {
  constructor() {
    this._props = new Map();
  }
  setProperty(k, v) {
    this._props.set(String(k), String(v));
  }
  getPropertyValue(k) {
    return this._props.get(String(k)) || "";
  }
  removeProperty(k) {
    this._props.delete(String(k));
  }
  get width() {
    return this._props.get("width") || "";
  }
  set width(v) {
    this._props.set("width", String(v));
  }
  get backgroundColor() {
    return this._props.get("background-color") || "";
  }
  set backgroundColor(v) {
    this._props.set("background-color", String(v));
  }
  get backgroundImage() {
    return this._props.get("background-image") || "";
  }
  set backgroundImage(v) {
    this._props.set("background-image", String(v));
  }
}

function camelToDataAttr(prop) {
  return "data-" + String(prop).replace(/[A-Z]/g, (m) => "-" + m.toLowerCase());
}

function matchesSimpleSelector(el, sel) {
  if (!el || el.nodeType !== 1) return false;
  let rest = sel.trim();
  if (!rest) return false;

  // Tag prefix
  const tagMatch = /^([a-zA-Z0-9_-]+)/.exec(rest);
  if (tagMatch) {
    if (el.tagName.toLowerCase() !== tagMatch[1].toLowerCase()) return false;
    rest = rest.slice(tagMatch[0].length);
  }

  // Remaining classes and attribute selectors
  const tokenRe = /(\.[a-zA-Z0-9_-]+)|(\[([^\]=]+)(?:=['"]?([^'"\]]*)['"]?)?\])/g;
  let m;
  let consumed = 0;
  while ((m = tokenRe.exec(rest)) !== null) {
    consumed += m[0].length;
    if (m[1]) {
      if (!el.classList.contains(m[1].slice(1))) return false;
    } else if (m[2]) {
      const attrName = m[3].trim();
      const expected = m[4];
      if (!el.hasAttribute(attrName)) return false;
      if (expected !== undefined && el.getAttribute(attrName) !== expected) return false;
    }
  }
  return consumed === rest.length;
}

function matchesSelectorList(el, selector) {
  return String(selector)
    .split(",")
    .some((part) => matchesSimpleSelector(el, part.trim()));
}

const VOID_TAGS = new Set(["img", "input", "br", "hr", "meta", "link"]);

function decodeEntities(str) {
  return str
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

function parseHtmlInto(parent, html, doc) {
  parent.children.length = 0;
  parent._textContent = "";
  const stack = [parent];
  const tokenRe = /<(\/?)([a-zA-Z0-9_-]+)([^>]*)>|([^<]+)/g;
  let m;
  while ((m = tokenRe.exec(String(html || ""))) !== null) {
    const cur = stack[stack.length - 1];
    if (m[4] !== undefined) {
      const txt = decodeEntities(m[4]);
      if (cur._textContent) cur._textContent += txt;
      else cur._textContent = txt;
      continue;
    }
    const isClose = m[1] === "/";
    const tag = m[2].toLowerCase();
    const attrsStr = m[3] || "";
    const selfClosing = attrsStr.trim().endsWith("/") || VOID_TAGS.has(tag);

    if (isClose) {
      for (let i = stack.length - 1; i >= 1; i--) {
        if (stack[i].tagName.toLowerCase() === tag) {
          stack.length = i;
          break;
        }
      }
      continue;
    }

    const el = doc.createElement(tag);
    const attrRe = /([a-zA-Z0-9_:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>/]+)))?/g;
    let am;
    while ((am = attrRe.exec(attrsStr)) !== null) {
      const k = am[1];
      if (k === "/") continue;
      const v = am[2] !== undefined ? am[2] : am[3] !== undefined ? am[3] : am[4] !== undefined ? am[4] : "";
      el.setAttribute(k, decodeEntities(v));
    }
    cur.appendChild(el);
    if (!selfClosing) stack.push(el);
  }
}

export class StubElement {
  constructor(tagName, ownerDocument) {
    this.nodeType = 1;
    this.tagName = String(tagName || "div").toUpperCase();
    this.ownerDocument = ownerDocument;
    this.parentNode = null;
    this.children = [];
    this._attrs = new Map();
    this._textContent = "";
    this._listeners = new Map();
    this.classList = new StubClassList(this);
    this.style = new StubStyle();
    this.disabled = false;
    this.hidden = false;
    this.value = "";
    this.isConnected = true;

    this.dataset = new Proxy(
      {},
      {
        get: (_, prop) => this._attrs.get(camelToDataAttr(prop)),
        set: (_, prop, val) => {
          this.setAttribute(camelToDataAttr(prop), String(val));
          return true;
        },
        deleteProperty: (_, prop) => {
          this.removeAttribute(camelToDataAttr(prop));
          return true;
        },
      }
    );
  }

  get className() {
    return this.classList.toString();
  }
  set className(val) {
    this.classList._syncFromString(val);
    this._attrs.set("class", this.classList.toString());
  }

  get textContent() {
    if (this.children.length === 0) return this._textContent;
    return this._textContent + this.children.map((c) => c.textContent).join("");
  }
  set textContent(val) {
    this.children.length = 0;
    this._textContent = String(val ?? "");
  }

  set innerHTML(html) {
    parseHtmlInto(this, html, this.ownerDocument);
  }

  get firstElementChild() {
    return this.children[0] || null;
  }

  get nextElementSibling() {
    if (!this.parentNode) return null;
    const idx = this.parentNode.children.indexOf(this);
    return idx >= 0 ? this.parentNode.children[idx + 1] || null : null;
  }

  setAttribute(k, v) {
    const key = String(k);
    const val = String(v ?? "");
    this._attrs.set(key, val);
    if (key === "class") this.classList._syncFromString(val);
    else if (key === "disabled") this.disabled = true;
    else if (key === "hidden") this.hidden = true;
    else if (key === "value") this.value = val;
  }

  getAttribute(k) {
    return this._attrs.has(String(k)) ? this._attrs.get(String(k)) : null;
  }

  hasAttribute(k) {
    return this._attrs.has(String(k));
  }

  removeAttribute(k) {
    const key = String(k);
    this._attrs.delete(key);
    if (key === "disabled") this.disabled = false;
    else if (key === "hidden") this.hidden = false;
  }

  appendChild(child) {
    if (child.parentNode) child.remove();
    child.parentNode = this;
    this.children.push(child);
    return child;
  }

  insertBefore(child, ref) {
    if (child.parentNode) child.remove();
    child.parentNode = this;
    const idx = ref ? this.children.indexOf(ref) : -1;
    if (idx === -1) this.children.push(child);
    else this.children.splice(idx, 0, child);
    return child;
  }

  removeChild(child) {
    const idx = this.children.indexOf(child);
    if (idx !== -1) {
      this.children.splice(idx, 1);
      child.parentNode = null;
    }
    return child;
  }

  remove() {
    if (this.parentNode) this.parentNode.removeChild(this);
  }

  contains(node) {
    let cur = node;
    while (cur) {
      if (cur === this) return true;
      cur = cur.parentNode;
    }
    return false;
  }

  matches(selector) {
    return matchesSelectorList(this, selector);
  }

  closest(selector) {
    let cur = this;
    while (cur) {
      if (cur.matches(selector)) return cur;
      cur = cur.parentNode;
    }
    return null;
  }

  querySelectorAll(selector) {
    const out = [];
    const walk = (node) => {
      for (const child of node.children) {
        if (matchesSelectorList(child, selector)) out.push(child);
        walk(child);
      }
    };
    walk(this);
    return out;
  }

  querySelector(selector) {
    return this.querySelectorAll(selector)[0] || null;
  }

  addEventListener(type, fn) {
    let set = this._listeners.get(type);
    if (!set) {
      set = new Set();
      this._listeners.set(type, set);
    }
    set.add(fn);
  }

  removeEventListener(type, fn) {
    const set = this._listeners.get(type);
    if (set) set.delete(fn);
  }

  dispatchEvent(event) {
    event.target = event.target || this;
    let cur = this;
    while (cur) {
      const set = cur._listeners.get(event.type);
      if (set) {
        for (const fn of [...set]) fn(event);
      }
      if (event._stopped) break;
      cur = cur.parentNode;
    }
  }
}

export class StubDocument {
  constructor() {
    this.hidden = false;
    this._listeners = new Map();
  }
  createElement(tag) {
    return new StubElement(tag, this);
  }
  addEventListener(type, fn) {
    let set = this._listeners.get(type);
    if (!set) {
      set = new Set();
      this._listeners.set(type, set);
    }
    set.add(fn);
  }
  removeEventListener(type, fn) {
    const set = this._listeners.get(type);
    if (set) set.delete(fn);
  }
  dispatchEvent(event) {
    const set = this._listeners.get(event.type);
    if (set) {
      for (const fn of [...set]) fn(event);
    }
  }
}

export function createStubDom() {
  const doc = new StubDocument();
  const root = doc.createElement("div");
  return { doc, root };
}
