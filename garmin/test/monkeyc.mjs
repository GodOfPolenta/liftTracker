// SPDX-License-Identifier: AGPL-3.0-or-later
// Runs the watch's Monkey C source in Node, without Garmin's kit: each file is parsed and written again as
// JavaScript. It covers what ../source uses, and stops at mistakes JavaScript would let pass: == between strings,
// numbers that do not fit in 32 bits, unknown names. It does not prove that the source compiles.

import { readFileSync } from "node:fs";
import plugin from "@markw65/prettier-plugin-monkeyc";

const FILES = ["Core", "Routines", "Session", "Link", "App", "WorkoutView", "WorkoutDelegate"];

const has = (attrs, word) => attrs?.access?.includes(word) ?? false;

function names(pattern) {
  return pattern.type === "BinaryExpression" ? pattern.left.name : pattern.name;
}

class Writer {
  /** `members` of the class or module being written, `owner` how they are reached. */
  constructor(members = new Set(), owner = "", locals = new Set()) {
    Object.assign(this, { members, owner, locals });
  }

  name(id) {
    return !this.locals.has(id) && this.members.has(id) ? `${this.owner}.${id}` : id;
  }

  program(node) {
    return node.body.map((n) => this.top(n)).join("\n");
  }

  top(n) {
    if (n.type === "ImportModule") return "";
    if (n.type === "EnumDeclaration") {
      let next = 0;
      return n.body.members
        .map((m) => {
          if (m.init) next = m.init.value;
          return `const ${m.id?.name ?? m.name} = ${next++};`;
        })
        .join("\n");
    }
    if (n.type === "ModuleDeclaration") {
      const w = new Writer(new Set(n.body.body.flatMap(declared)), n.id.name);
      const lines = n.body.body.map((m) => w.member(m, `${n.id.name}.`));
      return `const ${n.id.name} = {};\n${lines.join("\n")}`;
    }
    if (n.type === "ClassDeclaration") return this.klass(n);
    throw new Error(`top level ${n.type}`);
  }

  member(n, prefix) {
    if (n.type === "FunctionDeclaration") return `${prefix}${n.id.name} = function ${this.fn(n)};`;
    return n.declarations.map((d) => `${prefix}${d.id.name} = ${d.init ? this.ex(d.init) : "null"};`).join("\n");
  }

  klass(n) {
    const items = n.body.body.map((e) => e.item);
    const w = new Writer(new Set([...items.flatMap(declared), "method"]), "this");
    const fields = items.filter((i) => i.type === "VariableDeclaration").map((i) => w.member(i, ""));
    const functions = items
      .filter((i) => i.type === "FunctionDeclaration")
      .map((i) => `${has(i.attrs, "static") ? "static " : ""}${i.id.name}${w.fn(i)}`);
    // `initialize` runs after the fields are set, unlike in a JavaScript constructor chain.
    const parent = n.superClass ? this.ex(n.superClass) : "Lang.Object";
    return `class ${n.id.name} extends ${parent} {\n${fields.join("\n")}\n${functions.join("\n")}\n}`;
  }

  fn(n) {
    const params = n.params.map(names);
    const w = new Writer(this.members, this.owner, new Set(params));
    return `(${params.join(", ")}) ${w.st(n.body)}`;
  }

  st(n) {
    if (!n) return "";
    switch (n.type) {
      case "BlockStatement": {
        const inner = new Writer(this.members, this.owner, new Set(this.locals));
        return `{\n${n.body.map((s) => inner.st(s)).join("\n")}\n}`;
      }
      case "VariableDeclaration":
        return `${n.declarations
          .map((d) => {
            const init = d.init ? this.ex(d.init) : "null";
            this.locals.add(d.id.name);
            return `let ${d.id.name} = ${init}`;
          })
          .join("; ")};`;
      case "ExpressionStatement":
        return `${this.ex(n.expression)};`;
      case "ReturnStatement":
        return `return ${n.argument ? this.ex(n.argument) : ""};`;
      case "IfStatement":
        return `if (${this.ex(n.test)}) ${this.st(n.consequent)}${n.alternate ? ` else ${this.st(n.alternate)}` : ""}`;
      case "WhileStatement":
        return `while (${this.ex(n.test)}) ${this.st(n.body)}`;
      case "ForStatement": {
        const w = new Writer(this.members, this.owner, new Set(this.locals));
        const init = w.st(n.init);
        return `for (${init} ${w.ex(n.test)}; ${w.ex(n.update)}) ${w.st(n.body)}`;
      }
      case "TryStatement":
        return `try ${this.st(n.block)} catch ${this.st((n.handler ?? n.handlers).body)}`;
      case "ContinueStatement":
        return "continue;";
      case "BreakStatement":
        return "break;";
      default:
        throw new Error(`statement ${n.type}`);
    }
  }

  target(n, value) {
    if (n.type === "MemberExpression" && n.computed) return `$.set(${this.ex(n.object)}, ${this.ex(n.property)}, ${value})`;
    return `(${this.ex(n)} = ${value})`;
  }

  ex(n) {
    switch (n.type) {
      case "Identifier":
        return this.name(n.name);
      case "ThisExpression":
        return "this";
      case "Literal":
        return typeof n.value === "string" ? n.raw : n.value === null ? "null" : String(n.value);
      case "ParenthesizedExpression":
        return `(${this.ex(n.expression)})`;
      case "ArrayExpression":
        return `[${n.elements.map((e) => this.ex(e)).join(", ")}]`;
      case "ObjectExpression":
        return `new Map([${n.properties.map((p) => `[${this.ex(p.key)}, ${this.ex(p.value)}]`).join(", ")}])`;
      case "UnaryExpression":
        if (n.operator === ":") return `Symbol.for("${n.argument.name}")`;
        if (n.operator === "-") return `(-${this.ex(n.argument)})`;
        return `(${n.operator}$.bool(${this.ex(n.argument)}))`;
      case "UpdateExpression":
        return this.target(n.argument, `$.op("${n.operator[0]}", ${this.ex(n.argument)}, 1)`);
      case "AssignmentExpression":
        return this.target(n.left, n.operator === "=" ? this.ex(n.right) : `$.op("${n.operator.slice(0, -1)}", ${this.ex(n.left)}, ${this.ex(n.right)})`);
      case "LogicalExpression":
        return `($.bool(${this.ex(n.left)}) ${n.operator} $.bool(${this.ex(n.right)}))`;
      case "ConditionalExpression":
        return `($.bool(${this.ex(n.test)}) ? ${this.ex(n.consequent)} : ${this.ex(n.alternate)})`;
      case "BinaryExpression":
        if (n.operator === "as") return this.ex(n.left);
        if (n.operator === "instanceof") return `$.is(${this.ex(n.left)}, ${this.ex(n.right)})`;
        if (n.operator === "has") return `$.has(${this.ex(n.left)}, ${this.ex(n.right)})`;
        return `$.op("${n.operator}", ${this.ex(n.left)}, ${this.ex(n.right)})`;
      case "MemberExpression":
        return n.computed ? `$.get(${this.ex(n.object)}, ${this.ex(n.property)})` : `${this.ex(n.object)}.${n.property.name}`;
      case "NewExpression":
        return `$.make(${this.ex(n.callee)}, [${n.arguments.map((a) => this.ex(a)).join(", ")}])`;
      case "CallExpression": {
        const args = n.arguments.map((a) => this.ex(a)).join(", ");
        const c = n.callee;
        if (c.type !== "MemberExpression") return `${this.ex(c)}(${args})`;
        // AppBase.initialize() and the like: the parent class.
        if (c.property.name === "initialize") return `super.initialize?.(${args})`;
        return `$.call(${this.ex(c.object)}, "${c.property.name}", [${args}])`;
      }
      default:
        throw new Error(`expression ${n.type}`);
    }
  }
}

function declared(n) {
  if (n.type === "FunctionDeclaration") return [n.id.name];
  return n.type === "VariableDeclaration" ? n.declarations.map((d) => d.id.name) : [];
}

function whole(value) {
  if (typeof value === "number" && (!Number.isInteger(value) || Math.abs(value) > 0x7fffffff)) throw new Error(`not a 32-bit number: ${value}`);
  return value;
}

const builtin = {
  string: {
    equals: (s, o) => s === o,
    length: (s) => s.length,
    substring: (s, a, b) => s.slice(a, b),
    find: (s, o) => (s.includes(o) ? s.indexOf(o) : null),
    toString: (s) => s,
    toNumber: (s) => parseInt(s, 10),
    toNumberWithBase: (s, base) => parseInt(s, base),
  },
  number: {
    equals: (n, o) => n === o,
    toString: (n) => String(n),
    toNumber: (n) => Math.trunc(n),
    format: (n, f) => {
      const [, zero, width, kind] = /^%(0?)(\d*)([dx])$/.exec(f);
      return n.toString(kind === "x" ? 16 : 10).padStart(Number(width), zero || " ");
    },
  },
  array: {
    size: (a) => a.length,
    add: (a, v) => (a.push(v), a),
    addAll: (a, b) => (a.push(...b), a),
    slice: (a, from, to) => a.slice(from ?? 0, to ?? undefined),
  },
};

/** What the written code calls for everything that differs from JavaScript. */
const $ = {
  bool: (v) => v,
  has: (o, name) => name.description in o,
  is: (o, type) => (type === Lang.Dictionary ? o instanceof Map : type === Lang.Array ? Array.isArray(o) : o instanceof type),
  make(type, args) {
    const o = new type();
    if (type.prototype.initialize) o.initialize(...args);
    return o;
  },
  get(o, key) {
    if (o instanceof Map) return o.has(key) ? o.get(key) : null;
    if (Array.isArray(o) && Number.isInteger(key) && key >= 0 && key < o.length) return o[key];
    if (o instanceof Uint8Array) return o[key];
    throw new Error(`no index ${String(key)} of ${o}`);
  },
  set(o, key, value) {
    if (o instanceof Map) o.set(key, value);
    else if (Array.isArray(o) && key >= 0 && key < o.length) o[key] = value;
    else throw new Error(`no index ${String(key)}`);
    return value;
  },
  call(o, name, args) {
    if (o === null || o === undefined) throw new Error(`${name} of null`);
    const kind = Array.isArray(o) || o instanceof Uint8Array ? "array" : typeof o;
    const own = builtin[kind]?.[name];
    if (own) return own(o, ...args);
    if (typeof o[name] !== "function") throw new Error(`no method ${name}`);
    return o[name](...args);
  },
  op(kind, a, b) {
    if (kind === "==" || kind === "!=") {
      if (typeof a === "string" && typeof b === "string") throw new Error("strings are compared with equals()");
      return (a ?? null) === (b ?? null) === (kind === "==");
    }
    if (kind === "+" && (typeof a === "string" || typeof b === "string")) return `${a}${b}`;
    if (typeof a !== "number" || typeof b !== "number") throw new Error(`${a} ${kind} ${b}`);
    switch (kind) {
      case "+": return whole(a + b);
      case "-": return whole(a - b);
      case "*": return whole(a * b);
      case "/":
        if (b === 0) throw new Error("division by zero");
        return Math.trunc(a / b);
      case "%": return a % b;
      case "&": return a & b;
      case "|": return a | b;
      case "<": return a < b;
      case ">": return a > b;
      case "<=": return a <= b;
      case ">=": return a >= b;
      default: throw new Error(`operator ${kind}`);
    }
  },
};

export const Lang = {
  format: (text, values) => text.replace(/\$(\d)\$/g, (_, n) => String(values[n - 1])),
  Array: Symbol("Array"),
  Dictionary: Symbol("Dictionary"),
  Object: class {
    method(symbol) {
      return { invoke: (...args) => this[symbol.description](...args) };
    }
  },
};

/** The source with `toybox` as Garmin's modules; gives its classes and `Core`. */
export function load(toybox = {}) {
  const code = FILES.map((file) => {
    const text = readFileSync(new URL(`../source/${file}.mc`, import.meta.url), "utf8");
    return new Writer().program(plugin.parsers.monkeyc.parse(text, plugin.parsers, {}));
  }).join("\n");
  const given = { Lang, ...toybox };
  const exported = "{ Core, Heart, Routines, Session, Link, LiftTrackerApp, WorkoutView, WorkoutDelegate, WorkoutMenuDelegate, make: $.make }";
  return new Function("$", ...Object.keys(given), `"use strict";\n${code}\nreturn ${exported};`)($, ...Object.values(given));
}

/** JSON as Connect IQ hands it over, and back. */
export function fromJson(value) {
  if (Array.isArray(value)) return value.map(fromJson);
  if (value !== null && typeof value === "object") return new Map(Object.entries(value).map(([k, v]) => [k, fromJson(v)]));
  return whole(value);
}

export function toJson(value) {
  if (Array.isArray(value)) return value.map(toJson);
  if (value instanceof Map) return Object.fromEntries([...value].map(([k, v]) => [k, toJson(v)]));
  return value;
}
