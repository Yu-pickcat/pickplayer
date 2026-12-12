// tools/probe-if.ts
import { readFileSync } from "node:fs";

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
      const p2 = obj(pv);
      if (p2["params"] || p2["type"]) {
        const inner = obj(p2["params"]);
        const innerScene = str(inner["scene"]);
        if (innerScene) fields[`__scene_${pk}`] = innerScene;
        const innerType = str(p2["type"]);
        if (innerType) fields[`__type_${pk}`] = innerType;
        const innerKind = str(p2["kind"]);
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
    const name2 = KEY_CODE[code] ?? code;
    fields["key"] = name2;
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
  const p2 = obj(b["params"]);
  const take = (k) => {
    const v = p2[k];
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
  const trailingEmpty = branches.length === condLen + 1 && !branches[condLen];
  if (multi) {
    branches.forEach((seg, i) => {
      statements[`DO${i}`] = chainOf(arr(seg), issues, depth + 1, k3);
    });
  } else if (branches.length && condLen > 0 && (branches.length === condLen || trailingEmpty)) {
    for (let i = 0; i < condLen; i += 1) {
      const one = branches[i];
      statements[`DO${i}`] = one ? parseDomain(one, issues, depth + 1, k3) : null;
    }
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
    for (const [name2, raw] of Object.entries(obj(obj(ent)["procedures"]))) {
      const p2 = obj(raw);
      const pid = str(p2["id"], name2);
      const params = Object.entries(obj(p2["params"])).map(([pn]) => ({ id: pn, name: pn, kind: "Number" }));
      procedures.set(pid, { id: pid, name: name2, params, body: chainOf(arr(p2["child_block"]), issues, 0, isK3) });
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

// tools/probe-if.ts
var p = parseK4(JSON.parse(readFileSync(process.argv[2], "utf8")));
var name = process.argv[3];
function walk(b, depth, out) {
  if (!b) return;
  if (b.type === "controls_if" || b.type === "controls_if_elseif") {
    out.push({ depth, type: b.type, conds: Object.keys(b.inputs).filter((k) => /cond/i.test(k)), stmts: Object.keys(b.statements ?? {}) });
  }
  for (const v of Object.values(b.inputs ?? {})) if (v && v.kind === "block") walk(v.block, depth + 1, out);
  for (const s of Object.values(b.statements ?? {})) if (s) walk(s, depth + 1, out);
  if (b.next) walk(b.next, depth, out);
}
for (const a of p.actorMap.values()) {
  if (a.name !== name) continue;
  const out = [];
  for (const s of a.scripts ?? []) if (s.body) walk(s.body, 0, out);
  console.log(JSON.stringify(out, null, 1).slice(0, 1500));
}
