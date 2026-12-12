// tools/block-gaps.ts
import { readFileSync, readdirSync } from "node:fs";

// src/formats/k4.ts
function isObject(v) {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}
function obj(v) {
  return isObject(v) ? v : {};
}
function arr(v) {
  return Array.isArray(v) ? v : [];
}
function str(v, fallback = "") {
  return typeof v === "string" ? v : fallback;
}
function num(v, fallback = 0) {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : fallback;
}
var RAD = Math.PI / 180;
var KEY_CODE = {
  "32": " ",
  "37": "ArrowLeft",
  "38": "ArrowUp",
  "39": "ArrowRight",
  "40": "ArrowDown",
  "13": "Enter",
  "27": "Escape",
  "16": "Shift",
  "17": "Control",
  "18": "Alt"
};
var LITERAL_TYPES = /* @__PURE__ */ new Set(["math_number", "text", "multiline_text", "logic_boolean", "broadcast_input"]);
function parseScripts(bd, issues) {
  const data = obj(bd);
  const blocks = obj(data["blocks"]);
  const conns = obj(data["connections"]);
  const out = [];
  if (!blocks || !Object.keys(blocks).length) return out;
  const connOf = (id) => {
    const c = obj(conns[id]);
    const map = {};
    for (const [child, raw] of Object.entries(c)) {
      const v = obj(raw);
      map[child] = {
        type: str(v["type"], "input"),
        inputName: str(v["input_name"]),
        inputType: str(v["input_type"])
      };
    }
    return map;
  };
  const build = (id, depth = 0) => {
    if (depth > 200 || !id) return null;
    const raw = obj(blocks[id]);
    const type = str(raw["type"]);
    if (!type) return null;
    const fields = {};
    for (const [k, v] of Object.entries(obj(raw["fields"]))) {
      if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") fields[k] = String(v);
    }
    for (const [pk, pv] of Object.entries(obj(raw["params"]))) {
      const p = obj(pv);
      if (p["params"] || p["type"]) {
        const inner = obj(p["params"]);
        const innerScene = str(inner["scene"]);
        if (innerScene) fields[`__scene_${pk}`] = innerScene;
        const innerType = str(p["type"]);
        if (innerType) fields[`__type_${pk}`] = innerType;
        const innerKind = str(p["kind"]);
        if (innerKind) fields[`__kind_${pk}`] = innerKind;
      } else if (typeof pv === "string" || typeof pv === "number" || typeof pv === "boolean") {
        fields[`__p_${pk}`] = String(pv);
        fields[pk] = String(pv);
      }
    }
    const inputs = {};
    const statements = {};
    let next = null;
    const usedNames = /* @__PURE__ */ new Map();
    for (const [childId, c] of Object.entries(connOf(id))) {
      if (c.type === "next") {
        next = build(childId, depth + 1);
        continue;
      }
      const childRaw = obj(blocks[childId]);
      const child = build(childId, depth + 1);
      if (!child) continue;
      if (LITERAL_TYPES.has(child.type) || childRaw["is_shadow"] === true) {
        inputs[c.inputName] = { kind: "literal", value: literalOf(child) };
      } else if (childRaw["is_output"] === true) {
        inputs[c.inputName] = { kind: "block", block: child };
      } else {
        const n = usedNames.get(c.inputName) ?? 0;
        usedNames.set(c.inputName, n + 1);
        statements[n === 0 ? c.inputName : `${c.inputName}${n}`] = child;
      }
    }
    return normalize({ type, id, inputs, statements, fields, next }, issues);
  };
  for (const [id, raw] of Object.entries(blocks)) {
    const b = obj(raw);
    if (b["parent_id"] !== null && b["parent_id"] !== void 0) continue;
    const hat = str(b["type"]);
    if (!hat) continue;
    const hatBlock = build(id);
    if (!hatBlock) continue;
    const body = hatBlock.next ?? null;
    const hatInputs = {};
    for (const [k, v] of Object.entries(hatBlock.inputs)) {
      hatInputs[k] = v.kind === "literal" ? v.value : v.block;
    }
    const hatType = mapHat(hat, hatBlock.fields);
    if (hatType) {
      out.push({ id: `${out.length}#${id}`, hat: hatType, hatInputs, body, raw });
      if (hat === "start_on_click") hatInputs["__k4_start"] = true;
    } else {
      issues.push({ level: "unverified", message: `K4 \u672A\u77E5\u4E8B\u4EF6\u79EF\u6728 ${hat}` });
    }
  }
  return out;
}
function literalOf(b) {
  const numv = b.fields["NUM"] ?? b.fields["__p_NUM"];
  const txt = b.fields["TEXT"] ?? b.fields["__p_TEXT"] ?? b.fields["MESSAGE"] ?? b.fields["__p_MESSAGE"];
  if (b.type === "math_number" || b.type === "math_number_with_dial") return num(numv, 0);
  if (b.type === "logic_boolean") return (b.fields["BOOL"] ?? b.fields["__p_BOOL"]) === "true";
  if (b.type === "broadcast_input") return b.fields["message"] ?? txt ?? "";
  if (b.type === "controller_shadow" || b.type === "default_value") {
    if (numv !== void 0) return num(numv, 0);
    if (txt !== void 0) return txt;
  }
  return txt ?? "";
}
function mapHat(type, fields) {
  if (type === "start_on_click" || type === "start_as_a_mirror") return "on_running_group_activated";
  if (type === "on_keydown") {
    const code = fields["key"] ?? "";
    const name = KEY_CODE[code] ?? code;
    fields["key"] = name;
    return "on_keydown";
  }
  if (type === "sprite_on_tap" || type === "on_click" || type === "start_on_tap" || type === "self_on_tap") return "sprite_on_tap";
  if (type === "when") return "when";
  if (type === "self_listen" || type === "received_broadcast" || type === "on_broadcast") return "self_listen";
  if (type === "on_clone_start") return "on_clone_start";
  return type.endsWith("_activated") ? type : null;
}
var TYPE_MAP = {
  change_variable: "variables_change",
  self_change_coordinate: "self_change_coordinate_x",
  self_point_towards: "set_rotation",
  self_say: "self_dialog",
  self_think: "self_dialog"
};
function aliasListBlocks(b) {
  const move = (from, to, keys) => {
    if (b.type !== from) return false;
    b.type = to;
    for (const [src, dst] of keys) {
      if (b.inputs[src] && !b.inputs[dst]) {
        b.inputs[dst] = b.inputs[src];
        delete b.inputs[src];
      }
    }
    return true;
  };
  if (move("lists_append", "list_append", [["VAR", "list"], ["VALUE", "list_item_value"]])) return;
  if (move("lists_insert_value", "list_insert_value", [["VAR", "list"], ["INDEX", "list_index"], ["VALUE", "list_item_value"]])) return;
  if (move("lists_replace", "replace_list_item", [["VAR", "list"], ["INDEX", "list_index"], ["VALUE", "list_item_value"]])) return;
  if (move("lists_length", "list_length", [["VAR", "list"]])) return;
  if (move("lists_get_value", "k3_list_value", [["VAR", "list"], ["INDEX", "list_index"]])) return;
  if (b.type === "lists_get") {
    b.type = "k3_list_ref";
    return;
  }
  if (move("lists_is_exist", "list_is_exist", [["VAR", "list"], ["VALUE", "list_item_value"]])) return;
  if (move("lists_copy", "list_copy", [["TARGET", "target_list"], ["VALUE", "list"]])) return;
  if (b.type === "get_timer") {
    b.type = "timer";
    return;
  }
  if (b.type === "self_out_of_boundary") {
    b.type = "k3_out_of_boundary";
    return;
  }
  if (b.type === "dispose") {
    b.type = "dispose_clone";
    return;
  }
  if (b.type === "self_set_draggable") b.type = "set_draggable";
}
function normalize(b, issues) {
  const mapped = TYPE_MAP[b.type];
  if (mapped) b.type = mapped;
  aliasListBlocks(b);
  if (b.type === "self_change_coordinate_x" && b.fields["coordinary"] === "y") {
    b.type = "self_change_coordinate_y";
  }
  if (b.type === "variables_change") {
    if (b.fields["valname"]) b.fields["variable"] = b.fields["valname"];
    if (b.inputs["n"]) b.inputs["value"] = b.inputs["n"];
  }
  if (b.type === "set_rotation") {
    if (b.inputs["degrees"]) b.inputs["direction"] = b.inputs["degrees"];
  }
  if (b.type === "self_dialog" && b.fields["type"] === void 0) b.fields["type"] = "talk";
  if (b.type === "variables_get" || b.type === "variables_set") {
    if (b.fields["VAR"] && !b.fields["variable"]) b.fields["variable"] = b.fields["VAR"];
  }
  if (b.type === "math_arithmetic" && !b.fields["OP"] && b.fields["OPERATOR"]) b.fields["OP"] = b.fields["OPERATOR"];
  void issues;
  return b;
}
var DOMAIN_LITERALS = /* @__PURE__ */ new Set([
  "default_value",
  "math_number",
  "math_number_with_dial",
  "text",
  "multiline_text",
  "broadcast_input",
  "logic_boolean",
  "controller_shadow"
]);
function litOfDomain(b) {
  const p = obj(b["params"]);
  const take = (k) => {
    const v = p[k];
    if (v && typeof v === "object") {
      const inner = obj(obj(v)["params"]);
      return inner["TEXT"] ?? inner["NUM"] ?? inner["MESSAGE"] ?? "";
    }
    return v;
  };
  if (b["type"] === "math_number" || b["type"] === "math_number_with_dial") return num(take("NUM"));
  if (b["type"] === "controller_shadow" || b["type"] === "default_value") {
    const n = take("NUM");
    if (n !== void 0 && n !== null && n !== "") return num(n);
    const t = take("TEXT");
    return t === void 0 || t === null ? "" : t;
  }
  if (b["type"] === "logic_boolean") return String(take("BOOL")) === "true";
  if (b["type"] === "broadcast_input") return String(take("MESSAGE") ?? "");
  const text = take("TEXT");
  if (typeof text === "string" && /^-?\d+(\.\d+)?$/.test(text.trim())) return Number(text);
  return text;
}
function fixK3(b) {
  switch (b.type) {
    case "self_change_position":
      b.type = (b.fields["coordinary"] ?? "x") === "y" ? "self_change_coordinate_y" : "self_change_coordinate_x";
      return;
    case "self_next_style":
      b.type = "next_style";
      return;
    case "self_move_specify":
      b.type = "k3_move_to_sprite";
      return;
    case "controls_if_no_else": {
      b.type = "controls_if";
      if (b.inputs["condition"] && !b.inputs["IF0"]) {
        b.inputs["IF0"] = b.inputs["condition"];
        delete b.inputs["condition"];
      }
      if (b.statements["DO"] && !b.statements["DO0"]) {
        b.statements["DO0"] = b.statements["DO"];
        delete b.statements["DO"];
      }
      return;
    }
    case "lists_append":
      b.type = "list_append";
      if (b.inputs["VAR"] && !b.inputs["list"]) b.inputs["list"] = b.inputs["VAR"];
      if (b.inputs["TEXT"] && !b.inputs["list_item_value"]) b.inputs["list_item_value"] = b.inputs["TEXT"];
      if (b.inputs["VALUE"] && !b.inputs["list_item_value"]) b.inputs["list_item_value"] = b.inputs["VALUE"];
      return;
    case "lists_insert_value":
      b.type = "list_insert_value";
      if (b.inputs["VAR"] && !b.inputs["list"]) b.inputs["list"] = b.inputs["VAR"];
      if (b.inputs["INDEX"] && !b.inputs["list_index"]) b.inputs["list_index"] = b.inputs["INDEX"];
      if (b.inputs["VALUE"] && !b.inputs["list_item_value"]) b.inputs["list_item_value"] = b.inputs["VALUE"];
      return;
    case "show_stage_dialog":
      b.type = "create_stage_dialog";
      return;
    case "get_2":
      b.type = "k3_attr";
      return;
    case "self_out_of_boundary":
      b.type = "k3_out_of_boundary";
      return;
    case "lists_get":
      b.type = "k3_list_ref";
      return;
    case "lists_get_value":
      b.type = "k3_list_value";
      return;
    case "dispose":
      b.type = "dispose_clone";
      return;
    case "mouse_click":
      b.type = "mouse_down";
      return;
    default:
      return;
  }
}
function parseDomain(raw, issues, depth = 0, k3 = false) {
  if (depth > 200 || !raw || typeof raw !== "object") return null;
  const b = obj(raw);
  const type = str(b["type"]);
  if (!type) return null;
  const fields = {};
  const inputs = {};
  const statements = {};
  const nestedKeys = /* @__PURE__ */ new Set(["params", "next_block", "child_block", "conditions", "if_dropdown_conditions"]);
  for (const [k, v] of Object.entries(b)) {
    if (nestedKeys.has(k)) continue;
    if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") {
      if (k === "procedure_name") {
        if (v) fields["NAME"] = String(v);
        continue;
      }
      if (k === "id" || k === "kind" || k === "type") continue;
      fields[k] = String(v);
    }
  }
  for (const [k, v] of Object.entries(obj(b["params"]))) {
    if (v && typeof v === "object" && str(obj(v)["type"])) {
      const child = parseDomain(v, issues, depth + 1, k3);
      if (!child) continue;
      if (DOMAIN_LITERALS.has(str(obj(v)["type"]))) {
        inputs[k] = { kind: "literal", value: litOfDomain(obj(v)) };
      } else {
        inputs[k] = { kind: "block", block: child };
      }
    } else {
      fields[k] = String(v);
    }
  }
  const branches = arr(b["child_block"]);
  const multi = branches.length > 0 && Array.isArray(branches[0]);
  const condLen = arr(b["conditions"]).length;
  if (multi) {
    branches.forEach((seg, i) => {
      statements[`DO${i}`] = chainOf(arr(seg), issues, depth + 1, k3);
    });
  } else if (branches.length && condLen >= 2 && branches.length >= condLen) {
    for (let i = 0; i < condLen; i += 1) {
      const one = branches[i];
      statements[`DO${i}`] = one ? parseDomain(one, issues, depth + 1, k3) : null;
    }
    if (branches.length > condLen) {
      statements["ELSE"] = chainOf(branches.slice(condLen), issues, depth + 1, k3);
    }
  } else if (branches.length && condLen === 1 && branches.length === 1) {
    const one = branches[0];
    statements["DO0"] = one ? parseDomain(one, issues, depth + 1, k3) : null;
  } else if (branches.length) {
    statements["DO"] = chainOf(branches, issues, depth + 1, k3);
  }
  arr(b["conditions"]).forEach((c, i) => {
    const cb = parseDomain(c, issues, depth + 1, k3);
    if (cb) inputs[`IF${i}`] = { kind: "block", block: cb };
  });
  const elseIfs = arr(b["if_dropdown_conditions"]);
  elseIfs.forEach((c, i) => {
    const cb = parseDomain(c, issues, depth + 1, k3);
    if (cb) inputs[`IF${i + arr(b["conditions"]).length}`] = { kind: "block", block: cb };
  });
  const block = normalize({ type, id: str(b["id"]), inputs, statements, fields, next: null }, issues);
  if (k3) fixK3(block);
  const nextRaw = b["next_block"];
  if (nextRaw && typeof nextRaw === "object") block.next = parseDomain(nextRaw, issues, depth + 1, k3);
  return block;
}
function chainOf(list, issues, depth = 0, k3 = false) {
  let head = null;
  let tail = null;
  for (const raw of list) {
    const blk = parseDomain(raw, issues, depth + 1, k3);
    if (!blk) continue;
    if (tail) tail.next = blk;
    else head = blk;
    tail = blk;
  }
  return head;
}
function isHatDomain(type) {
  return (/* @__PURE__ */ new Set([
    "start_on_click",
    "start_as_a_mirror",
    "on_running_group_activated",
    "self_listen",
    "sprite_on_tap",
    "self_on_tap",
    "when",
    "on_keydown",
    "on_broadcast",
    "received_broadcast",
    "on_clone_start"
  ])).has(type);
}
function parseK4v411(root) {
  const issues = [];
  const theatre = obj(root["theatre"]);
  const sizeObj = obj(root["size"]);
  const isK3 = !Object.keys(sizeObj).length && num(root["width"]) > 0;
  const stageW = num(sizeObj["width"], num(root["width"], 480));
  const stageH = num(sizeObj["height"], num(root["height"], 360));
  const styles = /* @__PURE__ */ new Map();
  for (const [id, raw] of Object.entries(obj(theatre["styles"]))) {
    const s = obj(raw);
    styles.set(id, {
      id: str(s["id"], id),
      name: str(s["name"], "\u9020\u578B"),
      url: str(s["cdn_url"]) || str(s["url"]),
      centerPoint: { x: 0, y: 0 }
    });
  }
  const variables = /* @__PURE__ */ new Map();
  for (const [id, raw] of Object.entries(obj(root["variables"]))) {
    const v = obj(raw);
    variables.set(id, {
      id: str(v["id"], id),
      name: str(v["name"], id),
      value: v["value"] ?? 0,
      isGlobal: v["is_global"] !== false
    });
  }
  const broadcasts = /* @__PURE__ */ new Map();
  for (const [id, raw] of Object.entries(obj(root["broadcasts"]))) {
    for (const n of arr(raw)) broadcasts.set(`${id}:${String(n)}`, { id: String(n), name: String(n) });
  }
  const graphs = /* @__PURE__ */ new Map();
  for (const ent of arr(root["compile_result"])) {
    const e = obj(ent);
    const id = str(e["id"]);
    if (id) graphs.set(id, obj(e["compiled_block_map"]));
  }
  const scriptsOf = (entityId) => {
    const map = graphs.get(entityId);
    const out = [];
    if (!map) return out;
    for (const [bid, raw] of Object.entries(map)) {
      const b = obj(raw);
      const type = str(b["type"]);
      if (!isHatDomain(type)) continue;
      const hatBlock = parseDomain(b, issues, 0, isK3);
      if (!hatBlock) continue;
      const hatInputs = {};
      for (const [k, v] of Object.entries(hatBlock.inputs)) hatInputs[k] = v.kind === "literal" ? v.value : v.block;
      const hatType = mapHat(type, hatBlock.fields);
      if (!hatType) {
        issues.push({ level: "unverified", message: `K4 \u672A\u77E5\u4E8B\u4EF6\u79EF\u6728 ${type}` });
        continue;
      }
      out.push({ id: `${out.length}#${bid}`, hat: hatType, hatInputs, body: hatBlock.next ?? hatBlock.statements["DO"] ?? null, raw: b });
    }
    return out;
  };
  const actors = /* @__PURE__ */ new Map();
  for (const [id, raw] of Object.entries(obj(theatre["actors"]))) {
    const a = obj(raw);
    actors.set(id, {
      id: str(a["id"], id),
      name: str(a["name"], "\u89D2\u8272"),
      x: num(a["x"]),
      y: num(a["y"]),
      rotation: num(a["rotation"]) * 180 / Math.PI,
      scale: num(a["scale"], 100),
      visible: a["visible"] !== false,
      styles: arr(a["styles"]).map(String),
      currentStyleId: str(a["current_style_id"]),
      scripts: scriptsOf(str(a["id"], id))
    });
  }
  const scenes = [];
  for (const [id, raw] of Object.entries(obj(theatre["scenes"]))) {
    const s = obj(raw);
    const sid = str(s["id"], id);
    scenes.push({
      id: sid,
      name: str(s["name"], "\u80CC\u666F"),
      actorIds: arr(s["actors"]).map(String),
      currentStyleId: str(s["current_style_id"]),
      styles: [],
      scripts: scriptsOf(sid)
    });
  }
  const currentSceneId = str(theatre["current_scene"], scenes[0]?.id ?? "");
  if (!scenes.length) issues.push({ level: "unsupported", message: "K4 \u4F5C\u54C1\u6CA1\u6709\u573A\u666F" });
  const kinds = [...graphs.values()].reduce((n, g) => n + Object.keys(g ?? {}).length, 0);
  if (!kinds) issues.push({ level: "unverified", message: "K4 \u4F5C\u54C1\u672A\u89E3\u6790\u51FA\u4EFB\u4F55\u79EF\u6728" });
  const procedures = /* @__PURE__ */ new Map();
  for (const ent of arr(root["compile_result"])) {
    for (const [name, raw] of Object.entries(obj(obj(ent)["procedures"]))) {
      const p = obj(raw);
      const pid = str(p["id"], name);
      const params = Object.entries(obj(p["params"])).map(([pn]) => ({ id: pn, name: pn, kind: "Number" }));
      procedures.set(pid, { id: pid, name, params, body: chainOf(arr(p["child_block"]), issues, 0, isK3) });
    }
  }
  const audios = /* @__PURE__ */ new Map();
  for (const [id, raw] of Object.entries(obj(root["audio"]))) {
    const a = obj(raw);
    const url = str(a["url"] ?? a["cdn_url"]);
    if (!url) continue;
    audios.set(id, { id: str(a["id"], id), name: str(a["name"], id), url });
  }
  return {
    name: str(root["project_name"], "\u672A\u547D\u540D\u4F5C\u54C1"),
    stage: { width: stageW, height: stageH },
    platform: isK3 ? "k3" : "k4",
    scenes: scenes.length ? scenes : [{ id: "default", name: "\u80CC\u666F", actorIds: [], currentStyleId: "", styles: [], scripts: [] }],
    actorMap: actors,
    currentSceneId,
    styles,
    audios,
    variables,
    lists: /* @__PURE__ */ new Map(),
    broadcasts,
    procedures,
    issues
  };
}
function parseK4(json) {
  const root = obj(json);
  if (Array.isArray(root["compile_result"])) {
    return parseK4v411(root);
  }
  const issues = [];
  const theatre = obj(root["theatre"]);
  const size = obj(root["size"]);
  const styles = /* @__PURE__ */ new Map();
  for (const [id, raw] of Object.entries(obj(theatre["styles"]))) {
    const s = obj(raw);
    styles.set(id, {
      id: str(s["id"], id),
      name: str(s["name"], "\u9020\u578B"),
      url: str(s["url"]),
      centerPoint: { x: 0, y: 0 }
    });
  }
  const variables = /* @__PURE__ */ new Map();
  for (const [id, raw] of Object.entries(obj(root["variables"]))) {
    const v = obj(raw);
    variables.set(id, {
      id: str(v["id"], id),
      name: str(v["name"], id),
      value: v["value"] ?? 0,
      isGlobal: v["is_global"] !== false
    });
  }
  const lists = /* @__PURE__ */ new Map();
  for (const [id, raw] of Object.entries(obj(root["lists"]))) {
    const l = obj(raw);
    lists.set(id, { id: str(l["id"], id), name: str(l["name"]), value: arr(l["value"]) });
  }
  const broadcasts = /* @__PURE__ */ new Map();
  for (const [id, raw] of Object.entries(obj(root["broadcasts"]))) {
    if (Array.isArray(raw)) {
      for (const n of raw) broadcasts.set(String(n), { id: String(n), name: String(n) });
    } else {
      const b = obj(raw);
      broadcasts.set(id, { id, name: str(b["name"], id) });
    }
  }
  const actors = /* @__PURE__ */ new Map();
  for (const [id, raw] of Object.entries(obj(theatre["actors"]))) {
    const a = obj(raw);
    actors.set(id, {
      id: str(a["id"], id),
      name: str(a["name"], "\u89D2\u8272"),
      x: num(a["x"]),
      y: num(a["y"]),
      rotation: num(a["rotation"]) * 180 / Math.PI,
      scale: num(a["scale"], 100),
      visible: a["visible"] !== false,
      styles: arr(a["styles"]).map(String),
      currentStyleId: str(a["current_style_id"]),
      scripts: parseScripts(a["block_data_json"], issues)
    });
  }
  const scenes = [];
  for (const [id, raw] of Object.entries(obj(theatre["scenes"]))) {
    const s = obj(raw);
    scenes.push({
      id: str(s["id"], id),
      name: str(s["name"], "\u80CC\u666F"),
      actorIds: arr(s["actors"]).map(String),
      currentStyleId: str(s["current_style_id"]),
      styles: arr(s["styles"]).map(String),
      scripts: parseScripts(s["block_data_json"], issues)
    });
  }
  const currentSceneId = str(theatre["current_scene"], scenes[0]?.id ?? "");
  if (!scenes.length) issues.push({ level: "unsupported", message: "K4 \u4F5C\u54C1\u6CA1\u6709\u573A\u666F" });
  const audios = /* @__PURE__ */ new Map();
  for (const [id, raw] of Object.entries(obj(root["audio"]))) {
    const a = obj(raw);
    const url = str(a["url"] ?? a["cdn_url"]);
    if (!url) continue;
    audios.set(id, { id: str(a["id"], id), name: str(a["name"], id), url });
  }
  return {
    name: str(root["project_name"], "\u672A\u547D\u540D\u4F5C\u54C1"),
    stage: { width: num(size["width"], 480), height: num(size["height"], 360) },
    platform: "k4",
    scenes: scenes.length ? scenes : [{ id: "default", name: "\u80CC\u666F", actorIds: [], currentStyleId: "", styles: [], scripts: [] }],
    actorMap: actors,
    currentSceneId,
    styles,
    audios,
    variables,
    lists,
    broadcasts,
    procedures: /* @__PURE__ */ new Map(),
    issues
  };
}

// src/core/compile.ts
var UnsupportedBlock = class extends Error {
  constructor(blockType, blockId) {
    super(`\u4E0D\u652F\u6301\u7684\u79EF\u6728\uFF1A${blockType}`);
    this.blockType = blockType;
    this.blockId = blockId;
    this.name = "UnsupportedBlock";
  }
  blockType;
  blockId;
};
var LIST_FALLBACK = "__missing_list__";
function strLit(v) {
  return JSON.stringify(typeof v === "string" ? v : String(v ?? ""));
}
var num2 = (expr) => `w.num(${expr})`;
var str2 = (expr) => `w.str(${expr})`;
var bool = (expr) => `w.bool(${expr})`;
function sceneIdOf(b) {
  return b.fields["scene"] ?? b.fields["screen"] ?? b.fields["SCENE"] ?? b.fields["__p_scene"] ?? b.fields["__p_screen"] ?? b.fields["__scene_screen"] ?? b.fields["__scene_scene"] ?? "";
}
var BIN_OPS = {
  ADD: "+",
  SUB: "-",
  MUL: "*",
  DIV: "/",
  MOD: "%",
  SUBTRACT: "-",
  MULTIPLY: "*",
  DIVIDE: "/"
};
var CMP_OPS = {
  EQ: "===",
  NEQ: "!==",
  LT: "<",
  LTE: "<=",
  GT: ">",
  GTE: ">="
};
var NUMERIC_TYPES = /* @__PURE__ */ new Set([
  "math_number",
  "math_number_with_dial",
  "math_arithmetic",
  "math_modulo",
  "math_round",
  "math_trig",
  "math_function",
  "list_length",
  "list_index_of",
  "text_length",
  "random_num",
  "traverse_number_value",
  "traverse_number_param",
  "get_choice_and_index"
]);
var BOOLEAN_TYPES = /* @__PURE__ */ new Set([
  "logic_boolean",
  "logic_compare",
  "logic_operation",
  "logic_negate",
  "list_is_exist"
]);
function pickInput(b, input) {
  if (b.inputs[input]) return b.inputs[input];
  const up = input.toUpperCase();
  const low = input.toLowerCase();
  const hit = b.inputs[up] ?? b.inputs[low];
  if (hit) return hit;
  const f = b.fields ?? {};
  const raw = f[input] ?? f[up] ?? f[low];
  if (raw === void 0 || raw === null || raw === "") return void 0;
  return { kind: "literal", value: /^-?\d+(\.\d+)?$/.test(raw) ? Number(raw) : raw };
}
var Compiler = class {
  constructor(procedures = /* @__PURE__ */ new Map(), globals = /* @__PURE__ */ new Set(), knownLists = /* @__PURE__ */ new Set()) {
    this.procedures = procedures;
    this.globals = globals;
    this.knownLists = knownLists;
  }
  procedures;
  globals;
  knownLists;
  used = /* @__PURE__ */ new Set();
  /** 当前正在编译的过程体的参数名 → 下标 */
  paramIndex = null;
  compile(script) {
    const out = ["const __v = w.vars.raw, __l = w.lists.raw;"];
    this.emitChain(script.body, out);
    return { body: out.join("\n"), hat: script.hat };
  }
  /** 编译过程体（不含 function 头，参数由 __args 数组传入）
   *  首尾包 try/finally 维护调用深度，替代运行时 generator 包装（包装会让每次过程调用多一层迭代开销） */
  compileProcedure(p) {
    const saved = this.paramIndex;
    this.paramIndex = new Map(p.params.map((x, i) => [x.name, i]));
    const out = ["const __v = w.vars.raw, __l = w.lists.raw;", "w.procDepth++;", "try {"];
    this.emitChain(p.body, out);
    out.push("} finally { w.procDepth--; }");
    this.paramIndex = saved;
    return out.join("\n");
  }
  blockTypes() {
    return this.used;
  }
  emitChain(block, out) {
    let cur = block;
    let guard = 0;
    while (cur) {
      if (guard++ > 5e3) throw new Error("\u8BED\u53E5\u94FE\u8FC7\u957F");
      this.emitStatement(cur, out);
      cur = cur.next;
    }
  }
  emitStatement(b, out) {
    this.used.add(b.type);
    switch (b.type) {
      case "variables_set": {
        const v = this.varId(b);
        out.push(this.setVarCode(v, this.exprOf(b, "value", 0)));
        return;
      }
      case "variables_change": {
        const v = this.varId(b);
        out.push(this.setVarCode(v, `(w.num(${this.getVarCode(v)}) + ${this.nIn(b.inputs["value"], 1)})`));
        return;
      }
      case "traverse_number": {
        const fromE = this.nIn(b.inputs["from"] ?? b.inputs["FROM"]);
        const toE = this.nIn(b.inputs["to"] ?? b.inputs["TO"]);
        const byE = this.nIn(b.inputs["by"] ?? b.inputs["BY"]);
        const v = b.inputs["value"];
        const name = v && v.kind === "block" ? v.block.fields["TEXT"] ?? "index" : "index";
        out.push(`{ const __from = ${fromE}, __to = ${toE}, __step = ${byE} || 1;`);
        out.push(`  for (let __i = __from, __c = 0; __step > 0 ? __i <= __to : __i >= __to; __i += __step) {`);
        out.push(`    if (((++__c) & 255) === 0 && w.gate()) yield;`);
        out.push(`    w.loopVars[${strLit(name)}] = __i;`);
        this.emitChain(b.statements["DO"] ?? null, out);
        out.push("  } }");
        return;
      }
      case "repeat_forever": {
        out.push("for (;;) {");
        this.emitChain(b.statements["DO"] ?? null, out);
        out.push("  yield;");
        out.push("}");
        return;
      }
      case "repeat_n_times": {
        const body = b.statements["DO"] ?? null;
        out.push(`for (let __n = 0, __max = ${this.nIn(b.inputs["times"] ?? b.inputs["TIMES"])}; __n < __max; __n++) {`);
        const animated = this.isAnimatedChain(body);
        out.push(animated ? "  if ((__n & 3) === 3) yield;" : "  if ((__n & 255) === 255 && w.gate()) yield;");
        this.emitChain(body, out);
        out.push("}");
        return;
      }
      case "warp": {
        this.emitChain(b.statements["DO"] ?? null, out);
        return;
      }
      case "self_set_pen_color": {
        out.push(`w.setPenColor(${strLit(b.fields["color"] ?? "#333333")});`);
        return;
      }
      case "self_set_pen_size": {
        out.push(`w.setPenSize(${num2(this.inputExpr(b.inputs["size"] ?? b.inputs["SIZE"]))});`);
        return;
      }
      case "self_pen_down":
        out.push("w.penDown();");
        return;
      case "self_pen_up":
        out.push("w.penUp();");
        return;
      case "self_appear": {
        const mode = this.exprOf(b, "show_hide", b.fields["MODE"] ?? b.fields["mode"] ?? "");
        out.push(`w.appear(${mode});`);
        return;
      }
      case "self_move_specify": {
        out.push(`w.moveSpecify(${this.nIn(b.inputs["x"] ?? b.inputs["X"])}, ${this.nIn(b.inputs["y"] ?? b.inputs["Y"])});`);
        return;
      }
      // ---- Kitten 3 专有积木 ----
      case "k3_move_to_sprite": {
        const target = strLit(b.fields["target"] ?? "");
        out.push(`w.moveTo(w.coordOfSprite(${target}, 'x'), w.coordOfSprite(${target}, 'y'));`);
        return;
      }
      case "show_hide_list":
        out.push(`w.showHudList(${strLit(this.listRef(b, "VAR"))}, ${(b.fields["FUNC"] ?? "show") === "show" ? "true" : "false"});`);
        return;
      case "self_change_layer":
        out.push(`w.changeLayer(${this.nIn(b.inputs["n"] ?? b.inputs["N"], 1)});`);
        return;
      case "set_costume_by_id":
        out.push(`w.setStyleById(${strLit(b.fields["sid"] ?? b.fields["SID"] ?? "")});`);
        return;
      case "set_entity_show_hide":
        out.push(`w.setVisibleByName(${strLit(b.fields["sprite"] ?? "")}, ${(b.fields["type"] ?? "show") === "show" ? "true" : "false"});`);
        return;
      case "self_set_effect": {
        const kind = this.exprOf(b, "effect", b.fields["EFFECT"] ?? b.fields["effect"] ?? "");
        out.push(`w.setEffect(${kind}, ${this.nIn(b.inputs["value"] ?? b.inputs["VALUE"])});`);
        return;
      }
      case "self_change_effect": {
        const kind = this.exprOf(b, "effect", b.fields["EFFECT"] ?? b.fields["effect"] ?? "");
        out.push(`w.changeEffect(${kind}, ${this.nIn(b.inputs["value"] ?? b.inputs["VALUE"])});`);
        return;
      }
      case "self_clear_effects":
        out.push("w.clearEffects();");
        return;
      // ---- K4 4.11 线上作品的别名积木 ----
      case "self_change_scale_2": {
        const inc = b.fields["increase"] ?? "increase";
        out.push(`w.changeScale(${this.nIn(b.inputs["scale"] ?? b.inputs["SCALE"], 1)}, ${inc === "decrease" ? -1 : 1});`);
        return;
      }
      case "self_set_effect_2":
        out.push(`w.setEffect(${strLit(b.fields["scope"] ?? b.fields["effect"] ?? "")}, ${this.nIn(b.inputs["val"] ?? b.inputs["value"], 0)});`);
        return;
      case "self_change_effect_3": {
        const inc = b.fields["increase"] ?? "increase";
        out.push(`w.changeEffect(${strLit(b.fields["scope"] ?? "")}, ${inc === "decrease" ? "-" : ""}${this.nIn(b.inputs["steps"] ?? b.inputs["value"], 0)});`);
        return;
      }
      case "self_face_to":
        out.push(`w.faceTo(${this.exprOf(b, "sprite", "")});`);
        return;
      case "set_layer_with_pen":
        out.push("w.stampActor();");
        return;
      case "show_ranking":
        out.push(`w.showRanking(${strLit(b.fields["VAR"] ?? "")});`);
        return;
      case "set_scene_transition":
        return;
      case "set_theatre_layer":
        out.push(`w.setLayerMode(${strLit(b.fields["layer"] ?? "peak")});`);
        return;
      case "show_hide_variable":
        out.push(`w.showVar(${strLit(b.fields["VAR"] ?? "")}, ${b.fields["FUNC"] !== "hide"});`);
        return;
      case "set_draggable":
      case "self_set_draggable":
        out.push(`w.setDraggable(true);`);
        return;
      case "self_set_role_camp":
        out.push(`w.setCamp(${strLit(b.fields["role_camp"] ?? "")});`);
        return;
      case "play_words_audio":
        out.push(`w.speakWords(${this.exprOf(b, "text", "")});`);
        return;
      case "create_stage_dialog":
        out.push(`w.say(${this.exprOf(b, "text", "")}, 2);`);
        return;
      case "set_midimusic_instrument":
      case "play_midimusic":
      case "play_midimusic_till_end":
        return;
      case "change_cloud_variable":
        out.push(`w.cloudChange(${strLit(b.fields["valname"] ?? "")}, ${this.nIn(b.inputs["n"] ?? b.inputs["value"], 1)}, ${strLit(b.fields["method"] ?? "increase")});`);
        return;
      case "cloud_variables_set":
        out.push(`w.cloudSet(${strLit(b.fields["VAR"] ?? "")}, ${this.exprOf(b, "VALUE", 0)});`);
        return;
      case "cloud_lists_append":
        out.push(`w.cloudListAppend(${strLit(b.fields["VAR"] ?? "")}, ${this.inputExpr(pickInput(b, "VALUE"), "")}, ${strLit(b.fields["POS"] ?? "last")});`);
        return;
      case "cloud_lists_delete":
        out.push(`w.cloudListDelete(${strLit(b.fields["VAR"] ?? "")}, ${this.nIn(pickInput(b, "INDEX"), 1)}, ${strLit(b.fields["TYPE"] ?? "nth")});`);
        return;
      case "set_costume":
        out.push(`w.setStyleByIndex(w.current, ${this.nIn(b.inputs["index"] ?? b.inputs["INDEX"], 1)});`);
        return;
      case "self_set_position": {
        const v = this.nIn(b.inputs["value"] ?? b.inputs["VALUE"], 0);
        const coord = b.fields["coordinary"] ?? "x";
        out.push(coord === "y" ? `w.setPosition(w.current, w.current.x, ${v});` : `w.setPosition(w.current, ${v}, w.current.y);`);
        return;
      }
      // ---- K4 常用控制/显示积木 ----
      case "wait_until": {
        const cond = this.bIn(pickInput(b, "condition") ?? b.inputs["CONDITION"], false);
        out.push(`while (!(${cond})) { yield; }`);
        return;
      }
      case "self_disappear":
        out.push(`w.appear('hide');`);
        return;
      case "stop":
        out.push("return;");
        return;
      case "physics2_create_body":
        out.push(`w.editorOnly('${b.type}');`);
        return;
      case "physics2_apply_force":
      case "physics2_set_force":
      case "please_force":
      case "physics2_set_force_in_time": {
        const f = this.nIn(pickInput(b, "value") ?? pickInput(b, "force"), 0);
        const dir2 = this.nIn(pickInput(b, "dir") ?? pickInput(b, "direction"), 0);
        out.push(`w.addImpulse(${num2(`(${f}) * Math.cos((${dir2}) * Math.PI / 180)`)}, ${num2(`(${f}) * Math.sin((${dir2}) * Math.PI / 180)`)});`);
        return;
      }
      case "set_force":
        out.push(`w.addImpulse(${this.nIn(pickInput(b, "x") ?? pickInput(b, "X"), 0)}, ${this.nIn(pickInput(b, "y") ?? pickInput(b, "Y"), 0)});`);
        return;
      case "physics2_set_speed":
      case "set_velocity":
        out.push(`w.setPhysVelocity(${this.nIn(pickInput(b, "value"), 0)}, ${this.nIn(pickInput(b, "dir"), 0)});`);
        return;
      case "physics2_set_gravity": {
        const g = this.nIn(pickInput(b, "value"), 980);
        out.push(`w.setWorldGravity(${g});`);
        return;
      }
      case "self_set_rotation_type":
        out.push(`w.setRotationType(${strLit(b.fields["rotation_type"] ?? "0")});`);
        return;
      case "self_flip":
        out.push(`w.flip(${strLit(b.fields["options"] ?? "0")});`);
        return;
      case "add_width_height_scale_2":
        out.push(`w.changeSizeScale(${strLit(b.fields["type"] ?? "width")}, ${this.nIn(pickInput(b, "value"), 0)}, ${strLit(b.fields["increase"] ?? "increase")});`);
        return;
      case "self_shake":
        out.push(`w.shake(${this.nIn(pickInput(b, "time") ?? pickInput(b, "duration"), 0.4)});`);
        return;
      case "set_layer_with_pen":
      case "image_stamp":
        out.push("w.stampActor();");
        return;
      case "physics2_set_boundary":
        out.push(`w.setBoundary(${strLit(b.fields["physics_bound_type"] ?? "not_bound")});`);
        return;
      case "physics2_set_actor_as":
      case "self_enable_physics":
      case "self_physics_enable": {
        const mode = b.fields["physics_body_type"] ?? b.fields["is_enable"] ?? b.fields["VALUE"] ?? "";
        const on = mode === "attend_physics_world" || mode === "true" || mode === "1";
        out.push(`w.setPhysics(${on});`);
        return;
      }
      case "physics2_enable_force":
        out.push(`w.setGravity(${b.fields["is_enable"] !== "false"});`);
        return;
      case "self_bounce_off_edge":
        out.push("w.bounceOffEdge();");
        return;
      case "self_glide_coordinate":
        out.push(`w.glideTo(${this.nIn(b.inputs["x"] ?? b.inputs["X"])}, ${this.nIn(b.inputs["y"] ?? b.inputs["Y"])}, ${this.nIn(b.inputs["seconds"] ?? b.inputs["SECONDS"], 1)});`);
        return;
      case "self_glide_coordinate_x":
        out.push(`w.glideTo(${this.nIn(b.inputs["value"] ?? b.inputs["x"] ?? b.inputs["X"])}, w.current ? w.current.y : 0, ${this.nIn(b.inputs["seconds"] ?? b.inputs["time"], 1)});`);
        return;
      case "self_glide_coordinate_y":
        out.push(`w.glideTo(w.current ? w.current.x : 0, ${this.nIn(b.inputs["value"] ?? b.inputs["y"] ?? b.inputs["Y"])}, ${this.nIn(b.inputs["seconds"] ?? b.inputs["time"], 1)});`);
        return;
      case "show_hide_cloud_variable":
        out.push(`w.showCloudVar(${strLit(b.fields["VAR"] ?? "")}, ${(b.fields["FUNC"] ?? "show") === "show"});`);
        return;
      case "set_actor_as":
        out.push(`w.setPhysics(${b.fields["physics_body_type"] !== "exit_physics_world"});`);
        return;
      case "self_rotate_around":
        out.push(`w.rotateAround(${this.exprOf(b, "sprite", "")}, ${this.nIn(pickInput(b, "degrees"), 0)});`);
        return;
      case "play_words_audio_wait": {
        const t = this.exprOf(b, "text", "");
        out.push(`w.speakWords(${t});`);
        out.push(`yield; yield;`);
        return;
      }
      case "show_hide_video":
      case "continue_pause_video":
      case "play_video_until_end":
        out.push(`w.editorOnly('\u5E73\u53F0\u9650\u5236:\u89C6\u9891');`);
        return;
      // ---- KN 公开作品常用积木（社区样本暴露）----
      case "set_sprite_style":
        out.push(`w.setStyleByIndex(w.current, ${this.nIn(b.inputs["style_id"] ?? b.inputs["value"], 1)});`);
        return;
      case "self_point_towards":
        out.push(`w.rotateTo(${this.nIn(b.inputs["degrees"] ?? b.inputs["direction"], 90)});`);
        return;
      case "add_width_height_scale": {
        const inc = b.fields["increase"] ?? "increase";
        out.push(`w.changeScale(${this.nIn(b.inputs["value"] ?? b.inputs["VALUE"], 1)}, ${inc === "decrease" ? -1 : 1});`);
        return;
      }
      case "set_width_height_scale":
        out.push(`w.setScale(w.current, ${this.nIn(b.inputs["value"] ?? b.inputs["VALUE"], 100)});`);
        return;
      case "self_change_scale":
        out.push(`w.changeScale(${this.nIn(b.inputs["value"] ?? b.inputs["scale"], 1)}, 1);`);
        return;
      case "self_broadcast_with_param":
      case "broadcast_with_param":
      case "self_broadcast_and_wait_with_param":
        out.push(`w.dispatch(${this.exprOf(b, "message", "")}, ${this.exprOf(b, "param", 0)});`);
        return;
      case "tell": {
        const text = this.exprOf(b, "text", "");
        const secs = this.nIn(b.inputs["time"] ?? b.inputs["seconds"], 2);
        out.push(`w.say(${text}, ${secs});`);
        return;
      }
      case "self_dialog_wait": {
        const text = this.exprOf(b, "text", "");
        const secs = this.nIn(b.inputs["time"] ?? b.inputs["seconds"], 2);
        out.push(`w.say(${text}, ${secs}); yield ${secs};`);
        return;
      }
      case "clear_all_effects":
        out.push("w.clearEffects();");
        return;
      case "set_top_bottom_layer":
      case "set_pen_layer":
      case "image_stamp":
      case "self_stress_animation":
      case "self_text_effect_color":
      case "self_text_effect_text":
      case "self_text_effect_size":
        out.push(`w.editorOnly('${b.type}');`);
        return;
      case "restart":
        out.push("w.restart();");
        return;
      case "play_video":
        out.push(`w.editorOnly('\u5E73\u53F0\u9650\u5236:\u89C6\u9891');`);
        return;
      case "set_draggable":
        out.push(`w.editorOnly('${b.type}');`);
        return;
      case "physics2_set_resilience":
        out.push(`w.setBounce(${this.nIn(pickInput(b, "value"), 0)});`);
        return;
      case "physics2_set_mass":
        out.push(`w.setMass(${this.nIn(pickInput(b, "value"), 1)});`);
        return;
      case "physics2_set_flexibility":
        out.push(`w.setFriction(${this.nIn(pickInput(b, "value"), 0)});`);
        return;
      case "self_set_boundary":
        out.push(`w.setBoundary(${strLit(b.fields["physics_bound_type"] ?? b.fields["bound_type"] ?? "all_bounds")});`);
        return;
      case "translate":
        return;
      case "self_ask_listen":
        out.push(`w.say(${this.exprOf(b, "text", "")});`);
        return;
      case "voice_recognition":
        return;
      case "physics2_set_texture":
        return;
      case "play_audio":
      case "play_audio_2": {
        const id = this.audioId(b);
        const vol = this.nIn(b.inputs["volume"] ?? b.inputs["VOLUME"], 100);
        const rate = this.nIn(b.inputs["rate"] ?? b.inputs["RATE"] ?? b.inputs["speed"], 1);
        out.push(`w.playAudio(${id}, ${vol}, ${rate});`);
        return;
      }
      case "play_audio_and_wait":
      case "play_audio_and_wait_2": {
        const id = this.audioId(b);
        const vol = this.nIn(b.inputs["volume"] ?? b.inputs["VOLUME"], 100);
        const rate = this.nIn(b.inputs["rate"] ?? b.inputs["RATE"] ?? b.inputs["speed"], 1);
        out.push(`{ const __d = w.playAudioAndWait(${id}, ${vol}, ${rate}); if (__d > 0) yield __d; }`);
        return;
      }
      case "stop_audio":
      case "stop_audio_2": {
        out.push(`w.stopAudio(${this.audioId(b)});`);
        return;
      }
      case "stop_all_audios": {
        out.push("w.stopAllAudios();");
        return;
      }
      case "temporary_list":
      case "script_variables":
      case "list_item":
      case "list_length":
        out.push(`w.editorOnly('${b.type}');`);
        return;
      case "set_screen_transition": {
        out.push(`w.switchScreen(${this.exprOf(b, "screen", b.fields["SCREEN"] ?? b.fields["screen"] ?? "")});`);
        return;
      }
      case "set_timer_state": {
        out.push(`w.setTimerRunning(${this.exprOf(b, "state", b.fields["STATE"] ?? b.fields["state"] ?? "")});`);
        return;
      }
      case "show_hide_timer":
        out.push(`w.showHud('timer', ${this.bIn(b.inputs["show"] ?? b.inputs["SHOW"], true)});`);
        return;
      case "show_hide_variables":
        out.push(`w.showHud('variables', ${this.bIn(b.inputs["show"] ?? b.inputs["SHOW"], true)});`);
        return;
      case "mirror":
        out.push("w.mirror();");
        return;
      case "global_animation":
        out.push(`w.editorOnly('global_animation');`);
        return;
      case "update_ranking":
        out.push(`w.editorOnly('update_ranking');`);
        return;
      case "show_hide_ranking":
        out.push(`w.editorOnly('show_hide_ranking');`);
        return;
      case "color_size_slider":
        out.push(`w.editorOnly('color_size_slider');`);
        return;
      case "self_gradually_show_hide": {
        const mode = this.exprOf(b, "show_hide", b.fields["MODE"] ?? b.fields["mode"] ?? b.fields["is_show"] ?? "");
        const secs = this.nIn(b.inputs["time"] ?? b.inputs["seconds"], 0.5);
        out.push(`w.appearGradually(${mode}, ${secs}); yield ${secs};`);
        return;
      }
      case "switch_to_screen": {
        out.push(`w.switchScreen(${this.exprOf(b, "screen", b.fields["SCREEN"] ?? b.fields["screen"] ?? "")});`);
        return;
      }
      case "sync_tell": {
        const text = this.exprOf(b, "text", "");
        const secs = this.nIn(b.inputs["seconds"] ?? b.inputs["SECONDS"], 2);
        out.push(`w.say(${text}, ${secs}); yield ${secs};`);
        return;
      }
      // ---- Kitten 3 公开作品批量体检暴露的补齐项 ----
      case "self_glide_position": {
        out.push(`w.glideTo(${this.nIn(b.inputs["x"] ?? b.inputs["X"])}, ${this.nIn(b.inputs["y"] ?? b.inputs["Y"])}, ${this.nIn(b.inputs["seconds"] ?? b.inputs["SECONDS"], 1)});`);
        return;
      }
      case "set_costume_by_index": {
        out.push(`w.setStyleByIndex(w.current, ${this.nIn(b.inputs["index"] ?? b.inputs["INDEX"] ?? b.inputs["value"], 1)});`);
        return;
      }
      case "self_gradually_disappear":
        out.push(`w.setEffect('transparency', 100);`);
        return;
      case "self_gradually_appear":
        out.push(`w.setEffect('transparency', 0);`);
        return;
      case "set_scene":
      case "set_scene_by_index":
        out.push(`w.switchScreen(${this.exprOf(b, "scene", b.fields["SCENE"] ?? b.fields["scene"] ?? "")});`);
        return;
      case "terminate":
        out.push("return;");
        return;
      case "logic_empty":
        out.push("void 0;");
        return;
      case "set_top":
        out.push("w.changeLayer(999);");
        return;
      case "reset_timer":
        out.push("w.resetTimer();");
        return;
      // ---- 画笔颜色 / 路径 / 填充 ----
      case "self_set_pen_color_property":
        out.push(`w.setPenColorProp(${strLit(b.fields["scope"] ?? "hue")}, ${this.nIn(pickInput(b, "val"), 0)});`);
        return;
      case "self_change_pen_color_property":
      case "self_change_pen_color_property_2":
        out.push(`w.changePenColorProp(${strLit(b.fields["scope"] ?? "hue")}, ${(b.fields["increase"] ?? "increase") === "decrease" ? "-" : ""}${this.nIn(pickInput(b, "steps"), 0)});`);
        return;
      case "self_change_pen_size":
        out.push(`w.changePenSize(${this.nIn(pickInput(b, "steps"), 0)});`);
        return;
      case "set_pen_path":
        out.push(`w.setPenPath(${strLit(b.fields["point"] ?? "start_point")});`);
        return;
      case "set_fill_style":
        out.push(`w.setFillStyle(${strLit(b.fields["color"] ?? "#cc66cc")});`);
        return;
      // ---- 云列表 ----
      case "cloud_lists_append":
        out.push(`w.cloudListAppend(${strLit(b.fields["VAR"] ?? "")}, ${this.inputExpr(pickInput(b, "VALUE"), "")}, ${strLit(b.fields["POS"] ?? "last")});`);
        return;
      case "cloud_lists_insert_value":
        out.push(`w.cloudListInsert(${strLit(b.fields["VAR"] ?? "")}, ${this.nIn(pickInput(b, "INDEX"), 1)}, ${this.inputExpr(pickInput(b, "VALUE"), "")});`);
        return;
      case "cloud_lists_replace":
        out.push(`w.cloudListReplace(${strLit(b.fields["VAR"] ?? "")}, ${this.nIn(pickInput(b, "INDEX"), 1)}, ${this.inputExpr(pickInput(b, "VALUE"), "")}, ${strLit(b.fields["TYPE"] ?? "nth")});`);
        return;
      case "cloud_lists_delete":
        out.push(`w.cloudListDelete(${strLit(b.fields["VAR"] ?? "")}, ${this.nIn(pickInput(b, "INDEX"), 1)}, ${strLit(b.fields["TYPE"] ?? "nth")});`);
        return;
      case "cloud_lists_index_of":
        out.push(`void w.cloudListIndexOf(${strLit(b.fields["VAR"] ?? "")}, ${this.inputExpr(pickInput(b, "VALUE"), "")});`);
        return;
      case "show_hide_cloud_list": {
        const fn = b.fields["FUNC"] ?? "show";
        out.push(`${fn === "hide" ? "w.cloudVisible.delete" : "w.cloudVisible.add"}(${strLit(b.fields["VAR"] ?? "")});`);
        return;
      }
      // ---- 排行榜 / 音量 / MIDI ----
      case "show_ranking":
        out.push(`w.showRanking(${strLit(b.fields["VAR"] ?? "")});`);
        return;
      case "hide_ranking":
        out.push("w.hideRanking();");
        return;
      case "set_volume_or_rate_2":
        out.push(`w.setAudioParam(${this.inputExpr(pickInput(b, "audio"), "")}, ${strLit(b.fields["audio_key"] ?? "volume")}, ${this.nIn(pickInput(b, "audio_value"), 100)});`);
        return;
      case "set_volume_or_rate":
        out.push(`w.setAudioParam(${this.inputExpr(pickInput(b, "audio"), "")}, ${strLit(b.fields["audio_key"] ?? "volume")}, ${this.nIn(pickInput(b, "audio_value") ?? pickInput(b, "value"), 100)});`);
        return;
      case "change_volume_or_rate_2":
      case "change_volume_or_rate":
        out.push(`w.setAudioParam(${this.inputExpr(pickInput(b, "audio"), "")}, ${strLit(b.fields["audio_key"] ?? "volume")}, ${this.nIn(pickInput(b, "audio_value") ?? pickInput(b, "value"), 100)});`);
        return;
      case "midi_play_num_note":
        out.push(`w.midiNote(${this.nIn(pickInput(b, "num_note"), 60)}, ${this.nIn(pickInput(b, "beats"), 1)});`);
        return;
      case "play_midimusic":
      case "play_midimusic_till_end":
      case "play_midimusic_column":
      case "stop_midimusic":
      case "set_midimusic_speed":
        return;
      case "show_hide_cloud_variable":
        return;
      case "auto_player_run_game_ai":
      case "auto_player_train_save_restart":
      case "auto_player_init_new_model":
      case "auto_player_use_model_unsupervised":
      case "auto_player_use_model_supervised":
        out.push(`w.editorOnly('\u5E73\u53F0\u9650\u5236:AI');`);
        return;
      case "set_camera_status":
      case "set_camera_opcity":
      case "enable_voice_detection":
        out.push(`w.editorOnly('\u5E73\u53F0\u9650\u5236:\u6444\u50CF\u5934/\u8BED\u97F3');`);
        return;
      case "self_set_boundary":
      case "self_texture":
      case "self_set_restitution":
      case "set_force":
      case "set_actor_as":
      case "self_rotate_around":
      case "self_change_effect_2":
      case "self_flip":
      case "stop_midimusic":
      case "play_midimusic":
      case "play_midimusic_till_end":
      case "play_midimusic_column":
      case "set_midimusic_speed":
      case "midi_play_num_note":
      case "change_volume_or_rate_2":
      case "play_words_audio_wait":
      case "cloud_lists_replace":
      case "cloud_lists_index_of":
      case "set_pen_path":
      case "set_velocity":
      case "set_fill_style":
      case "close_self_dialog":
      case "sound_color":
      case "self_set_draggable":
      case "self_change_pen_color_property":
      case "self_change_pen_size":
      case "play_word_audio_wait":
      case "ai_chat_answer":
      case "ai_chat_ask":
      case "set_system_preset":
      case "new_conversation":
      case "shadow_number":
      case "set_volume_or_rate":
      case "get":
      case "get_choice_index":
      case "check_running_device":
      case "text_select_changeable":
        out.push(`w.editorOnly('${b.type}');`);
        return;
      case "clone":
        out.push("w.mirror();");
        return;
      case "self_glide_to": {
        out.push(`w.glideTo(${this.nIn(b.inputs["x"] ?? b.inputs["X"])}, ${this.nIn(b.inputs["y"] ?? b.inputs["Y"])}, ${this.nIn(b.inputs["seconds"] ?? b.inputs["SECONDS"], 1)});`);
        return;
      }
      case "dispose_clone":
        out.push("w.disposeClone();");
        return;
      case "break":
        out.push("break;");
        return;
      case "self_go_forward": {
        out.push(`w.goForward(${num2(this.inputExpr(b.inputs["steps"] ?? b.inputs["STEPS"]))});`);
        return;
      }
      case "self_rotate": {
        out.push(`w.rotateBy(${num2(this.inputExpr(b.inputs["degrees"] ?? b.inputs["DEGREES"]))});`);
        return;
      }
      case "self_move_to": {
        out.push(`w.moveTo(${num2(this.inputExpr(b.inputs["x"] ?? b.inputs["X"]))}, ${num2(this.inputExpr(b.inputs["y"] ?? b.inputs["Y"]))});`);
        return;
      }
      case "self_set_position_x":
      case "self_set_x": {
        out.push(`w.setX(${num2(this.inputExpr(b.inputs["value"] ?? b.inputs["VALUE"]))});`);
        return;
      }
      case "self_set_position_y":
      case "self_set_y": {
        out.push(`w.setY(${num2(this.inputExpr(b.inputs["value"] ?? b.inputs["VALUE"]))});`);
        return;
      }
      case "self_change_coordinate_x":
      case "self_change_x": {
        const sign = (b.fields["increase"] ?? b.fields["INCREASE"] ?? "increase") === "decrease" ? -1 : 1;
        out.push(`w.setX(w.getX() + ${sign} * ${num2(this.inputExpr(b.inputs["value"] ?? b.inputs["VALUE"]))});`);
        return;
      }
      case "self_change_coordinate_y":
      case "self_change_y": {
        const sign = (b.fields["increase"] ?? b.fields["INCREASE"] ?? "increase") === "decrease" ? -1 : 1;
        out.push(`w.setY(w.getY() + ${sign} * ${num2(this.inputExpr(b.inputs["value"] ?? b.inputs["VALUE"]))});`);
        return;
      }
      case "change_variables":
      case "variables_change_by": {
        const id = b.fields["variable"] ?? b.fields["VAR"] ?? "";
        const dec = (b.fields["method"] ?? b.fields["METHOD"] ?? "increase") === "decrease";
        const val = this.nIn(b.inputs["value"] ?? b.inputs["VALUE"], 1);
        out.push(this.setVarCode(id, `(w.num(${this.getVarCode(id)}) ${dec ? "-" : "+"} ${val})`));
        return;
      }
      case "self_dialog": {
        out.push(`w.say(${str2(this.inputExpr(b.inputs["text"] ?? b.inputs["TEXT"]))}, ${num2(this.inputExpr(b.inputs["time"] ?? b.inputs["TIME"]))}, ${strLit(b.fields["type"] ?? "talk")});`);
        return;
      }
      case "self_prev_next_style": {
        out.push(`w.prevNextStyle(${strLit(b.fields["prev_next"] ?? "next")});`);
        return;
      }
      case "wait": {
        out.push(`yield ${num2(this.exprOf(b, "time", 0))};`);
        return;
      }
      case "console_log": {
        out.push(`w.log(${str2(this.exprOf(b, "console_log", ""))});`);
        return;
      }
      case "controls_if": {
        this.emitIf(b, out);
        return;
      }
      case "repeat_forever_until": {
        const cond = this.bIn(b.inputs["condition"], false);
        out.push("for (;;) {");
        out.push(`  if (${cond}) break;`);
        this.emitChain(b.statements["DO"] ?? null, out);
        out.push("  yield;");
        out.push("}");
        return;
      }
      case "self_broadcast":
      case "broadcast": {
        out.push(`w.dispatch(${str2(this.exprOf(b, "message", ""))});`);
        return;
      }
      case "self_broadcast_and_wait":
      case "broadcast_and_wait": {
        out.push(`yield* w.dispatchAndWait(${str2(this.exprOf(b, "message", ""))});`);
        return;
      }
      case "stamp": {
        out.push(`w.stamp(${str2(this.exprOf(b, "text", ""))}, ${num2(this.exprOf(b, "size", 14))}, ${strLit(b.fields["align"] ?? "left")});`);
        return;
      }
      case "clear_drawing": {
        out.push("w.clearDrawing();");
        return;
      }
      case "self_ask": {
        out.push(`w.ask(${str2(this.exprOf(b, "text", ""))});`);
        return;
      }
      case "ask_and_choose": {
        const choices = [];
        for (const k of Object.keys(b.inputs).sort()) {
          if (/^CHOICE\d+$/.test(k)) choices.push(this.inputExpr(b.inputs[k]));
        }
        out.push(`w.askChoices(${str2(this.exprOf(b, "question", ""))}, [${choices.join(", ")}]);`);
        return;
      }
      case "show":
      case "hide": {
        out.push(`w.setVisible(w.current, ${b.type === "show"});`);
        return;
      }
      case "set_position": {
        out.push(`w.setPosition(w.current, ${num2(this.exprOf(b, "x", 0))}, ${num2(this.exprOf(b, "y", 0))});`);
        return;
      }
      case "change_position": {
        out.push(`w.changePosition(w.current, ${num2(this.exprOf(b, "x", 0))}, ${num2(this.exprOf(b, "y", 0))});`);
        return;
      }
      case "set_rotation": {
        out.push(`w.setRotation(w.current, ${num2(this.exprOf(b, "direction", 0))});`);
        return;
      }
      case "set_scale":
      case "set_size": {
        out.push(`w.setScale(w.current, ${num2(this.exprOf(b, "size", 100))});`);
        return;
      }
      case "next_style": {
        out.push("w.nextStyle(w.current);");
        return;
      }
      case "list_append": {
        const id = this.listRef(b, "list");
        const val = this.inputExpr(b.inputs["list_item_value"]);
        out.push(this.knownLists.has(id) ? `${this.listArr(id)}.push(${val});` : `w.listAppend(${strLit(id)}, ${val});`);
        return;
      }
      case "list_insert_value": {
        out.push(`w.listInsert(${strLit(this.listRef(b, "list"))}, ${num2(this.inputExpr(b.inputs["list_index"]))}, ${this.inputExpr(b.inputs["list_item_value"])});`);
        return;
      }
      case "replace_list_item": {
        const last = (b.fields["item"] ?? "any") === "last";
        const idx = last ? "null" : num2(this.inputExpr(b.inputs["list_index"]));
        out.push(`w.listReplace(${strLit(this.listRef(b, "list"))}, ${idx}, ${this.inputExpr(b.inputs["list_item_value"])});`);
        return;
      }
      case "delete_list_item": {
        const id = this.listRef(b, "list");
        const mode = b.fields["item"] ?? "any";
        if (this.knownLists.has(id) && mode === "all") {
          out.push(`${this.listArr(id)}.length = 0;`);
          return;
        }
        if (this.knownLists.has(id) && mode === "last") {
          out.push(`${this.listArr(id)}.pop();`);
          return;
        }
        const idx = mode === "any" ? this.nIn(b.inputs["list_index"]) : "null";
        out.push(`w.listDelete(${strLit(id)}, ${strLit(mode)}, ${idx});`);
        return;
      }
      case "list_copy": {
        out.push(`w.listCopy(${strLit(this.listRef(b, "list"))}, ${strLit(this.listRef(b, "target_list"))});`);
        return;
      }
      // Kitten 4 的删除列表项：列表引用挂在 params.VAR，模式在 TYPE（all / last / any）
      case "lists_delete": {
        const id = this.listRef(b, "VAR");
        const mode = String(b.fields["TYPE"] ?? b.fields["type"] ?? "all").toLowerCase();
        if (this.knownLists.has(id) && mode === "all") {
          out.push(`${this.listArr(id)}.length = 0;`);
          return;
        }
        if (this.knownLists.has(id) && (mode === "last" || mode === "final")) {
          out.push(`${this.listArr(id)}.pop();`);
          return;
        }
        const idx = b.inputs["INDEX"] ? num2(this.inputExpr(b.inputs["INDEX"])) : "null";
        out.push(`w.listDelete(${strLit(id)}, ${strLit(mode)}, ${idx});`);
        return;
      }
      case "procedures_2_callnoreturn":
      case "procedures_callnoreturn": {
        try {
          const proc = this.resolveProc(b);
          out.push(`yield* w.invokeProc(${strLit(proc.id)}, [${this.callArgs(b, proc)}]);`);
        } catch {
          out.push(`w.editorOnly('missing_proc:${b.fields["NAME"] ?? ""}');`);
        }
        return;
      }
      case "procedures_2_return_value":
      case "procedures_return_value": {
        out.push(`return ${this.inputExpr(b.inputs["VALUE"] ?? b.inputs["value"])};`);
        return;
      }
      // ---- 物理世界族：轻量实现（重力/摩擦/边界/矩形碰撞）----
      case "physics2_set_actor_as":
      case "self_enable_physics":
      case "self_physics_enable": {
        const mode = b.fields["physics_body_type"] ?? b.fields["is_enable"] ?? b.fields["VALUE"] ?? "";
        const on = mode === "attend_physics_world" || mode === "true" || mode === "1";
        out.push(`w.setPhysics(${on});`);
        return;
      }
      case "physics2_enable_force":
        out.push(`w.setGravity(${b.fields["is_enable"] !== "false"});`);
        return;
      case "physics2_set_boundary":
        out.push(`w.setBoundary(${strLit(b.fields["physics_bound_type"] ?? "not_bound")});`);
        return;
      case "self_set_friction":
        out.push(`w.setFriction(${this.nIn(b.inputs["friction"] ?? b.inputs["VALUE"], 0)});`);
        return;
      case "self_set_mass":
      case "self_set_density":
        out.push(`w.setMass(${this.nIn(b.inputs["mass"] ?? b.inputs["VALUE"] ?? b.inputs["density"], 1)});`);
        return;
      case "physics2_set_roughness":
        out.push(`w.setBounce(${this.nIn(b.inputs["value"] ?? b.inputs["VALUE"], 0)});`);
        return;
      case "physics2_forbid_bump_with": {
        const forbid = b.fields["is_bump"] !== "true";
        out.push(`w.forbidBumpWith(${strLit(b.fields["sprite"] ?? "")}, ${forbid});`);
        return;
      }
      case "physics2_allow_rotate":
      case "allow_rotate":
        out.push(`w.setAllowRotate(${b.fields["is_allow"] !== "false"});`);
        return;
      case "physics2_set_texture":
        return;
      default:
        if (b.type.startsWith("physics2_") || b.type.startsWith("self_physics") || b.type.endsWith("_physics")) {
          out.push(`w.editorOnly('${b.type}');`);
          return;
        }
        throw new UnsupportedBlock(b.type, b.id);
    }
  }
  /** 循环体是不是在「动」：位移/旋转/造型/克隆/画笔/等待/说话。
   *  这类循环官方是一帧推进一步，必须让出帧，否则动画会在单帧内跑完。 */
  isAnimatedChain(head) {
    const RE = /move|rotate|glide|position|style|costume|clone|mirror|shake|scale|forward|face|bounce|screen|say|wait|pen|stamp|physics|jump|drag/i;
    let b = head;
    let guard = 0;
    while (b && guard++ < 200) {
      if (RE.test(b.type)) return true;
      for (const v of Object.values(b.inputs)) {
        if (v.kind === "block" && RE.test(v.block.type)) return true;
      }
      for (const s of Object.values(b.statements)) {
        if (s && this.isAnimatedChain(s)) return true;
      }
      b = b.next;
    }
    return false;
  }
  emitIf(b, out) {
    const condKeys = Object.keys(b.inputs).filter((k) => k.startsWith("IF")).sort((x, y) => Number(x.slice(2)) - Number(y.slice(2)));
    const elseBody = b.statements["ELSE"] ?? null;
    if (condKeys.length === 0) {
      if (elseBody) this.emitChain(elseBody, out);
      return;
    }
    condKeys.forEach((ck, i) => {
      const cond = this.bIn(b.inputs[ck]);
      out.push(`${i === 0 ? "if" : "else if"} (${cond}) {`);
      this.emitChain(b.statements[`DO${i}`] ?? (i === 0 ? b.statements["DO"] ?? null : null), out);
      out.push("}");
    });
    if (elseBody) {
      out.push("else {");
      this.emitChain(elseBody, out);
      out.push("}");
    }
  }
  /** 音效 id：各平台键名不一，取值后再退回逐个候选；解析不出就退化成空串，不让整条脚本失败 */
  audioId(b) {
    for (const key of ["audio", "AUDIO", "audio_id", "AUDIO_ID", "sound", "SOUND", "value", "VALUE"]) {
      const v = b.inputs[key];
      if (!v) continue;
      try {
        return str2(this.inputExpr(v));
      } catch {
        break;
      }
    }
    return strLit(b.fields["audio"] ?? b.fields["AUDIO"] ?? b.fields["audio_id"] ?? "");
  }
  varId(b) {
    const id = b.fields["variable"] ?? b.fields["VAR"] ?? b.fields["var"] ?? b.fields["VARIABLE"];
    if (!id) throw new UnsupportedBlock(b.type, b.id);
    return id;
  }
  exprOf(b, input, fallback) {
    const v = pickInput(b, input);
    return this.inputExpr(v, fallback);
  }
  /** 输入是否必为数字 */
  isNum(v) {
    if (!v) return false;
    if (v.kind === "literal") return typeof v.value === "number";
    return NUMERIC_TYPES.has(v.block.type);
  }
  isBool(v) {
    if (!v) return false;
    if (v.kind === "literal") return typeof v.value === "boolean";
    return BOOLEAN_TYPES.has(v.block.type);
  }
  /** 数字化输入：已知数字则免包装 */
  nIn(v, fallback = 0) {
    const code = this.inputExpr(v, fallback);
    return this.isNum(v) ? code : num2(code);
  }
  bIn(v, fallback = false) {
    const code = this.inputExpr(v, fallback);
    return this.isBool(v) ? code : bool(code);
  }
  /** 全局变量直读/直写（固定形状对象属性访问，JIT 可内联；__v/__l 为函数序言局部别名） */
  getVarCode(id) {
    return this.globals.has(id) ? `(__v[${strLit(id)}] ?? 0)` : `w.getVar(${strLit(id)})`;
  }
  setVarCode(id, value) {
    return this.globals.has(id) ? `__v[${strLit(id)}] = ${value};` : `w.setVar(${strLit(id)}, ${value});`;
  }
  /** 列表数组表达式：已知列表直读 raw */
  listArr(id) {
    return this.knownLists.has(id) ? `__l[${strLit(id)}]` : `w.getList(${strLit(id)})`;
  }
  inputExpr(v, fallback = "") {
    if (!v) return JSON.stringify(fallback);
    if (v.kind === "literal") {
      const value = v.value;
      if (typeof value === "number") return Number.isFinite(value) ? String(value) : "0";
      return JSON.stringify(value ?? fallback);
    }
    return this.expr(v.block);
  }
  expr(b) {
    this.used.add(b.type);
    switch (b.type) {
      case "math_number":
      case "math_number_with_dial": {
        const n = Number(b.fields["NUM"] ?? 0);
        return Number.isFinite(n) ? String(n) : "0";
      }
      case "text":
      case "multiline_text":
      case "shadow_text":
        return JSON.stringify(b.fields["TEXT"] ?? "");
      case "translate":
        return this.inputExpr(pickInput(b, "TEXT") ?? pickInput(b, "text"), "");
      case "calculate":
        return "0";
      case "get_voice_answer":
        return JSON.stringify("");
      case "get_whole_audios":
        return JSON.stringify("__all_audios");
      case "midi_get":
        return "0";
      case "logic_boolean":
        return b.fields["BOOL"] === "true" ? "true" : "false";
      case "variables_get":
        return this.getVarCode(this.varId(b));
      case "math_arithmetic": {
        const raw = (b.fields["OPERATOR"] ?? b.fields["OP"] ?? b.fields["type"] ?? "ADD").toUpperCase();
        const op = BIN_OPS[raw] ?? "+";
        return `(${this.nIn(b.inputs["A"])} ${op} ${this.nIn(b.inputs["B"])})`;
      }
      case "math_modulo":
        return `(w.mod(${num2(this.inputExpr(b.inputs["A"]))}, ${num2(this.inputExpr(b.inputs["B"]))}))`;
      case "math_round": {
        const op = (b.fields["OP"] ?? b.fields["type"] ?? "ROUND").toUpperCase();
        const fn = op === "FLOOR" || op === "ROUND_DOWN" ? "Math.floor" : op === "CEIL" || op === "ROUND_UP" ? "Math.ceil" : "Math.round";
        return `(${fn}(${num2(this.inputExpr(b.inputs["NUM"] ?? b.inputs["num"]))}))`;
      }
      case "logic_compare": {
        const va = b.inputs["A"];
        const vb = b.inputs["B"];
        const op = CMP_OPS[b.fields["OP"] ?? "EQ"] ?? "===";
        if (this.isNum(va) && this.isNum(vb)) {
          return `(${this.inputExpr(va)} ${op} ${this.inputExpr(vb)})`;
        }
        return `w.compare(${this.inputExpr(va)}, ${this.inputExpr(vb)}, ${strLit(op)})`;
      }
      case "logic_operation": {
        const op = (b.fields["OP"] ?? "AND").toUpperCase();
        const a = this.bIn(b.inputs["A"]);
        const bb = this.bIn(b.inputs["B"]);
        return `(${a} ${op === "OR" ? "||" : "&&"} ${bb})`;
      }
      case "logic_negate":
        return `(!${this.bIn(b.inputs["BOOL"])})`;
      case "logic_ternary": {
        const cond = this.bIn(b.inputs["condition"]);
        const a = this.inputExpr(b.inputs["ifTrue"]);
        const c = this.inputExpr(b.inputs["ifFalse"]);
        return `(${cond} ? ${a} : ${c})`;
      }
      case "text_join": {
        const parts = [];
        for (const k of Object.keys(b.inputs).sort()) {
          if (k.startsWith("ADD")) parts.push(str2(this.inputExpr(b.inputs[k])));
        }
        return parts.length ? `(${parts.join(" + ")})` : "''";
      }
      case "convert_type": {
        const t = (b.fields["TYPE"] ?? b.fields["type"] ?? "number").toLowerCase();
        const v = this.inputExpr(b.inputs["value"] ?? b.inputs["VALUE"] ?? b.inputs["text"] ?? b.inputs["TEXT"]);
        if (t.includes("string") || t === "str") return str2(v);
        if (t.includes("bool")) return bool(v);
        return num2(v);
      }
      case "get_answer":
        return "w.answer";
      case "get_choice_and_index":
        return "w.choiceIndex";
      case "list_length":
        return `${this.listArr(this.listRef(b, "list"))}.length`;
      case "list_item":
        return `w.listItem(${strLit(this.listRef(b, "list"))}, ${this.nIn(b.inputs["list_index"])})`;
      case "list_index_of":
        return `w.listIndexOf(${strLit(this.listRef(b, "list"))}, ${this.inputExpr(b.inputs["list_item_value"])})`;
      case "list_is_exist":
        return `w.listIsExist(${strLit(this.listRef(b, "list"))}, ${this.inputExpr(b.inputs["list_item_value"])})`;
      case "procedures_2_callreturn":
      case "procedures_callreturn": {
        const proc = this.resolveProc(b);
        return `(yield* w.invokeProc(${strLit(proc.id)}, [${this.callArgs(b, proc)}]))`;
      }
      case "procedures_2_parameter":
      case "procedures_parameter": {
        const pname = b.fields["param_name"] ?? b.fields["PARAM"] ?? b.fields["name"] ?? "";
        if (this.paramIndex && this.paramIndex.has(pname)) return `__args[${this.paramIndex.get(pname)}]`;
        throw new UnsupportedBlock(b.type, b.id);
      }
      case "procedure_boolean":
        return b.fields["VALUE"] === "true" || b.fields["VALUE"] === "1" ? "true" : "false";
      case "limit_length_text":
        return strLit(b.fields["TEXT"] ?? b.fields["text"] ?? "");
      case "broadcast_input":
        return strLit(b.fields["NAME"] ?? b.fields["name"] ?? "");
      case "translate_result":
        return "''";
      case "color_size_slider":
        return "0";
      case "timer":
        return "w.timerValue()";
      // ---- K4 4.11 线上作品的别名积木 ----
      case "mouse_down":
        return "w.mouseDown()";
      case "mouse_click":
        return `w.clickedOn(${strLit(b.fields["__p_actor"] ?? b.fields["actor"] ?? "")})`;
      case "get_3":
        return `w.actorProp(${strLit(b.fields["sprite"] ?? b.fields["SPRITE"] ?? "")}, ${strLit(b.fields["attribute"] ?? b.fields["ATTRIBUTE"] ?? "0")})`;
      case "cloud_variables_get":
      case "cloud_lists_length":
      case "cloud_lists_get_value":
        return "0";
      case "cloud_lists_is_exist":
        return `w.listIsExist(${strLit(this.listRef(b, "VAR"))}, ${this.inputExpr(b.inputs["VALUE"])})`;
      case "lists_index_of":
        return `w.listIndexOf(${strLit(this.listRef(b, "VAR"))}, ${this.inputExpr(b.inputs["VALUE"] ?? b.inputs["list_item_value"])})`;
      case "is_ranking_show_hide":
        return "false";
      // 碰到颜色：需要舞台像素采样，P3 渲染阶段实现；先返回 false 保证可编译
      case "bump_into_color":
        return "false";
      // K3 里少数积木同时存在语句/表达式两种用法，表达式位置统一静默降级
      case "logic_empty":
        return "undefined";
      case "get":
      case "get_choice_index":
      case "text_select_changeable":
      case "text_select_changeable_2":
      case "auto_player_run_game_ai":
        return "0";
      case "connected_users_get":
        return "0";
      case "get_current_scene":
        return strLit(sceneIdOf(b));
      case "get_current_costume":
        return "w.currentCostume()";
      case "get_time":
        return `w.timePart(${strLit(b.fields["op"] ?? "")})`;
      case "self_distance_to":
        return `w.distanceToName(${this.exprOf(b, "sprite", "")})`;
      case "distance_to":
        return `w.distanceToName(${strLit(b.fields["sprite"] ?? "")})`;
      case "received_broadcast":
      case "self_listen_value":
        return "w.broadcastParam";
      case "math_function": {
        const op = (b.fields["OP"] ?? b.fields["op"] ?? "abs").toLowerCase();
        const v = this.nIn(b.inputs["NUM"] ?? b.inputs["num"] ?? b.inputs["VALUE"], 0);
        if (String(b.fields["TYPE"] ?? b.fields["type"] ?? "") === "6") return `(Math.pow(2, ${v}))`;
        if (op === "sqrt") return `Math.sqrt(Math.max(0, ${v}))`;
        if (op === "floor") return `Math.floor(${v})`;
        if (op === "ceiling") return `Math.ceil(${v})`;
        if (op === "ln") return `Math.log(Math.max(1e-9, ${v}))`;
        return `Math.abs(${v})`;
      }
      case "check_key":
        return `w.keyDown(${this.exprOf(b, "key", b.fields["key"] ?? b.fields["KEY"] ?? b.fields["__p_key"] ?? "")})`;
      case "check_screen": {
        const cond = this.exprOf(b, "screen", "true");
        const stay = (b.fields["is_stay"] ?? b.fields["__p_is_stay"] ?? "true") !== "false";
        return stay ? `(${cond})` : `(!(${cond}))`;
      }
      case "check_sence":
        return `w.sceneName() === ${this.exprOf(b, "scene", b.fields["SCENE"] ?? "")}`;
      case "check_running_device":
        return "true";
      case "divisible_by": {
        const a = this.nIn(b.inputs["A"] ?? b.inputs["a"] ?? b.inputs["NUM1"], 0);
        const c = this.nIn(b.inputs["B"] ?? b.inputs["b"] ?? b.inputs["NUM2"], 1);
        return `((${c}) !== 0 && ((${a}) % (${c})) === 0)`;
      }
      case "get_stage_info":
        return "0";
      case "get_camera_data":
        return "0";
      case "cloud_lists_index_of":
        return `w.listIndexOf(${strLit(this.listRef(b, "VAR"))}, ${this.inputExpr(b.inputs["VALUE"] ?? b.inputs["INDEX"])})`;
      case "shadow_number":
        return "0";
      case "ai_chat_answer":
        return '""';
      case "get_sensing_current_scene":
        return `w.sceneIdIs(${strLit(sceneIdOf(b))})`;
      case "bump":
        return `w.bumping(${this.exprOf(b, "sprite1", "")}, ${this.exprOf(b, "sprite2", "")})`;
      case "math_number_property":
        return "false";
      case "get_current_clone_index":
        return "w.cloneIndexOf()";
      case "get_clone_num":
        return "w.cloneNum()";
      case "user_id_get":
        return "0";
      case "username_get":
        return "w.userName";
      case "coordinate_of_sprite":
        return `w.coordOfSprite(${strLit(b.fields["sprite"] ?? "--self")}, ${strLit(b.fields["coordinate"] ?? "x")})`;
      case "bump_into":
        return `w.bumpInto(${strLit(b.fields["sprite1"] ?? b.fields["sprite"] ?? "")})`;
      case "style_of_sprite":
        return `w.styleNameOf(${strLit(b.fields["sprite"] ?? "--self")})`;
      case "script_variables_value":
        return `w.scriptVar(${strLit(b.fields["TEXT"] ?? b.fields["name"] ?? "")})`;
      // ---- Kitten 3 专有表达式 ----
      case "k3_attr":
        return `w.attrOf(${strLit(b.fields["sprite"] ?? "--self")}, ${strLit(b.fields["attribute"] ?? "1")})`;
      case "k3_out_of_boundary":
        return "w.outOfBoundary()";
      case "k3_list_ref":
        return `w.getList(${strLit(this.listRef(b, "VAR"))})`;
      case "k3_list_value":
        return `w.listGetValue(${strLit(this.listRef(b, "VAR"))}, ${strLit(b.fields["TYPE"] ?? "any")}, ${this.nIn(b.inputs["INDEX"] ?? b.inputs["list_index"], 1)})`;
      case "get_mouse_info":
        return (b.fields["type"] ?? "x").toLowerCase() === "y" ? "w.pointerY" : "w.pointerX";
      case "pure_list_get":
        return this.listArr(this.listRef(b, "list"));
      case "list_get":
        return `w.listItem(${strLit(this.listRef(b, "list"))}, ${this.nIn(b.inputs["list_index"] ?? b.inputs["INDEX"] ?? b.inputs["index"] ?? b.inputs["index_value"])})`;
      case "get_audios":
        return strLit(b.fields["sound_id"] ?? b.fields["SOUND_ID"] ?? b.fields["audio_id"] ?? "");
      case "appearance_of_sprite":
      case "effect_of_sprite":
      case "get_play_audio":
      case "get_stop_audio":
      case "get_styles":
      case "get_screens":
      case "get_orientation":
      case "user_info_of_th":
      case "user_ranking_info":
      case "script_variables_param":
      case "procedures_2_stable_parameter":
        return "0";
      case "get_clone_index_property":
        return `w.cloneProperty(${this.exprOf(b, "index", "0")}, ${strLit(b.fields["sprite"] ?? "--self")}, ${this.exprOf(b, "attribute", "0")})`;
      case "on_bump_actor_value":
      case "sprite_effect_value":
        return `w.actorEffect(${strLit(b.fields["sprite"] ?? "--self")}, ${this.exprOf(b, "attribute", "0")})`;
      case "text_contain":
        return "false";
      case "out_of_boundary":
        return "false";
      case "random":
        return `w.random(${this.nIn(b.inputs["from"] ?? b.inputs["min"] ?? b.inputs["A"], 1)}, ${this.nIn(b.inputs["to"] ?? b.inputs["max"] ?? b.inputs["B"], 10)})`;
      case "math_single": {
        const op = (b.fields["op"] ?? b.fields["OP"] ?? "abs").toLowerCase();
        const inner = this.nIn(b.inputs["NUM"] ?? b.inputs["num"]);
        const fn = op === "sqrt" ? `Math.sqrt(Math.max(0, ${inner}))` : op === "abs" ? `Math.abs(${inner})` : op === "floor" ? `Math.floor(${inner})` : op === "ceiling" ? `Math.ceil(${inner})` : op === "ln" ? `Math.log(Math.max(1e-9, ${inner}))` : op === "log" ? `Math.log10(Math.max(1e-9, ${inner}))` : op === "sin" || op === "cos" || op === "tan" ? `Math.${op}(${inner} * Math.PI / 180)` : `Math.abs(${inner})`;
        return fn;
      }
      case "get_choice_or_index":
        return "w.choiceIndex";
      case "random_num":
        return `w.random(${num2(this.inputExpr(b.inputs["from"] ?? b.inputs["A"]))}, ${num2(this.inputExpr(b.inputs["to"] ?? b.inputs["B"]))})`;
      case "traverse_number_value":
      case "traverse_number_param":
        return `w.loopGet(${strLit(b.fields["TEXT"] ?? "index")})`;
      case "text_split":
        return `w.splitText(${str2(this.inputExpr(b.inputs["TEXT_TO_SPLIT"] ?? b.inputs["text"]))}, ${str2(this.inputExpr(b.inputs["SPLIT_TEXT"] ?? b.inputs["separator"] ?? b.inputs["sep"]))})`;
      case "text_select":
        return `w.textSelect(${this.inputExpr(b.inputs["text"] ?? b.inputs["TEXT"])}, ${this.nIn(b.inputs["start_index"] ?? b.inputs["INDEX"])}${b.inputs["end_index"] || b.inputs["END"] ? `, ${this.nIn(b.inputs["end_index"] ?? b.inputs["END"])}` : ""})`;
      case "text_length":
        return `w.textLength(${this.inputExpr(b.inputs["text"] ?? b.inputs["TEXT"])})`;
      case "math_trig": {
        const t = String(b.fields["type"] ?? b.fields["TYPE"] ?? "sin").toLowerCase();
        const v = `(${num2(this.inputExpr(b.inputs["num"] ?? b.inputs["NUM"] ?? b.inputs["value"]))} * Math.PI / 180)`;
        const fn = t === "cos" ? "Math.cos" : t === "tan" ? "Math.tan" : t === "asin" ? "Math.asin" : t === "acos" ? "Math.acos" : t === "atan" ? "Math.atan" : "Math.sin";
        if (t.startsWith("a")) return `(${fn}(${num2(this.inputExpr(b.inputs["num"] ?? b.inputs["NUM"]))}) * 180 / Math.PI)`;
        return `((${fn}(${v}) + 0))`;
      }
      default:
        if (b.type.startsWith("physics2_") || b.type.startsWith("self_physics") || b.type.endsWith("_physics")) return "0";
        throw new UnsupportedBlock(b.type, b.id);
    }
  }
  /** 列表引用：优先输入块里的列表标识，回退自身字段 */
  listRef(b, inputName) {
    const pick = b.inputs[inputName] ? inputName : b.inputs["list"] ? "list" : b.inputs["VAR"] ? "VAR" : inputName;
    const v = b.inputs[pick];
    if (v && v.kind === "block") {
      const f = v.block.fields;
      const id = f["list"] ?? f["LIST"] ?? f["variable"] ?? f["VAR"] ?? f["name"];
      if (id) return id;
    } else if (v && v.kind === "literal") {
      if (typeof v.value === "string" && v.value) return v.value;
      return LIST_FALLBACK;
    }
    const own = b.fields["list"] ?? b.fields["LIST"] ?? b.fields["variable"] ?? b.fields["VAR"];
    if (own) return own;
    return LIST_FALLBACK;
  }
  resolveProc(b) {
    const defId = b.mutation ? /def_id="([^"]+)"/.exec(b.mutation)?.[1] : void 0;
    const name = b.fields["NAME"] ?? b.fields["name"] ?? "";
    const hit = (defId ? this.procedures.get(defId) : void 0) ?? [...this.procedures.values()].find((p) => p.name === name || p.id === name);
    if (!hit) throw new UnsupportedBlock(b.type, b.id);
    return hit;
  }
  callArgs(b, proc) {
    return proc.params.map((p) => this.inputExpr(b.inputs[p.id], p.kind === "String" ? "" : 0)).join(", ");
  }
};

// tools/block-gaps.ts
var dir = "works";
var files = readdirSync(dir).filter((f) => f.startsWith("k4-")).slice(0, Number(process.argv[2] ?? 40));
var tally = /* @__PURE__ */ new Map();
var errs = /* @__PURE__ */ new Map();
var scripts = 0;
var fail = 0;
for (const f of files) {
  let project;
  try {
    project = parseK4(JSON.parse(readFileSync(`${dir}/${f}`, "utf8")));
  } catch {
    fail++;
    continue;
  }
  const c = new Compiler(project.procedures, /* @__PURE__ */ new Set(), /* @__PURE__ */ new Set());
  const all = [];
  for (const a of project.actorMap.values()) all.push(...a.scripts ?? []);
  for (const sc of project.scenes) all.push(...sc.scripts ?? []);
  for (const s of all) {
    try {
      const code = c.compile(s).body;
      scripts++;
      for (const m of code.matchAll(/w\.editorOnly\('([^']+)'\)/g)) {
        const k = m[1].split(":")[0];
        tally.set(k, (tally.get(k) ?? 0) + 1);
      }
    } catch (e) {
      fail++;
      errs.set(String(e).slice(0, 80), (errs.get(String(e).slice(0, 80)) ?? 0) + 1);
      if (fail < 4) console.log("ERR", String(e).slice(0, 160));
    }
  }
}
console.log(`\u6587\u4EF6 ${files.length} \u4E2A\uFF0C\u811A\u672C ${scripts} \u6761\uFF0C\u7F16\u8BD1\u5931\u8D25 ${fail}`);
console.log([...errs.entries()].map(([k, n]) => `${k} \xD7${n}`).join("\n"));
console.log([...tally.entries()].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} \xD7${n}`).join("\n"));
