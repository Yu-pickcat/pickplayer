// src/formats/bcmkn.ts
var KN_TOOL_TYPES = /* @__PURE__ */ new Set(["KN", "TANYUE_KN", "GUYU_KN", "EXAM_KN"]);
var LITERAL_FIELDS = {
  math_number: "NUM",
  math_number_with_dial: "NUM",
  text: "TEXT",
  multiline_text: "TEXT",
  shadow_text: "TEXT",
  broadcast_input: "message",
  get_play_audio: "audio_id",
  pure_list_get: "list",
  temporary_list: "list"
};
var LITERAL_NUMERIC = /* @__PURE__ */ new Set(["math_number", "math_number_with_dial"]);
var LITERAL_BOOLEAN = /* @__PURE__ */ new Set(["logic_boolean"]);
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
function shadowXmlValue(xml) {
  const type = /type="([^"]+)"/.exec(xml)?.[1];
  if (!type) return null;
  const fields = {};
  const re = /<field[^>]*name="([^"]+)"[^>]*>([\s\S]*?)<\/field>/g;
  let m;
  while (m = re.exec(xml)) fields[m[1]] = m[2];
  return { type, fields };
}
function literalFromBlock(type, fields) {
  const key = LITERAL_FIELDS[type];
  if (key !== void 0 && fields[key] !== void 0) {
    const raw = fields[key];
    if (LITERAL_NUMERIC.has(type)) return num(raw, NaN);
    if (LITERAL_BOOLEAN.has(type)) return raw === "true" || raw === "1";
    return raw;
  }
  if (fields["TEXT"] !== void 0) return fields["TEXT"];
  if (fields["message"] !== void 0) return fields["message"];
  if (fields["NUM"] !== void 0) return num(fields["NUM"], 0);
  const keys = Object.keys(fields);
  return keys.length ? keys.map((k) => fields[k]).join(" ") : 0;
}
function parseBlock(node, depth = 0) {
  if (!isObject(node) || depth > 200) return null;
  const type = str(node["type"]);
  if (!type) return null;
  const fields = {};
  for (const [k, v] of Object.entries(obj(node["fields"]))) {
    if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") fields[k] = String(v);
  }
  const inputs = {};
  for (const [name, raw] of Object.entries(obj(node["inputs"]))) {
    if (typeof raw === "string") {
      const parsed = shadowXmlValue(raw);
      inputs[name] = parsed ? { kind: "literal", value: literalFromBlock(parsed.type, parsed.fields) } : { kind: "literal", value: raw };
      continue;
    }
    if (!isObject(raw)) continue;
    const childType = str(raw["type"]);
    if (LITERAL_FIELDS[childType] !== void 0 || childType === "logic_boolean") {
      const childFields = {};
      for (const [k, v] of Object.entries(obj(raw["fields"]))) childFields[k] = String(v);
      inputs[name] = { kind: "literal", value: literalFromBlock(childType, childFields) };
      continue;
    }
    const child = parseBlock(raw, depth + 1);
    inputs[name] = child ? { kind: "block", block: child } : { kind: "literal", value: null };
  }
  const statements = {};
  for (const [name, raw] of Object.entries(obj(node["statements"]))) {
    statements[name] = parseBlock(raw, depth + 1);
  }
  const mutation = node["mutation"];
  return {
    type,
    id: str(node["id"]),
    inputs,
    statements,
    fields,
    mutation: typeof mutation === "string" ? mutation : void 0,
    next: parseBlock(node["next"], depth + 1)
  };
}
function parseScripts(list, issues, actorName) {
  const out = [];
  for (const node of arr(list)) {
    if (!isObject(node)) continue;
    const hat = str(node["type"]);
    if (!hat) continue;
    if (/^procedures_2_def/.test(hat)) continue;
    const hatBlock = parseBlock(node);
    if (!hatBlock) continue;
    const bodyName = Object.keys(obj(node["statements"]))[0];
    const body = (bodyName ? hatBlock.statements[bodyName] ?? null : null) ?? hatBlock.next ?? null;
    const hatInputs = {};
    for (const [k, v] of Object.entries(hatBlock.inputs)) {
      hatInputs[k] = v.kind === "literal" ? v.value : v.block;
    }
    out.push({ id: `${out.length}#${str(node["id"])}`, hat, hatInputs, body, raw: node });
    void issues;
    void actorName;
  }
  return out;
}
function parseBcmkn(json) {
  const root = obj(json);
  const issues = [];
  const toolType = str(root["toolType"]);
  if (toolType && !KN_TOOL_TYPES.has(toolType)) {
    issues.push({ level: "unverified", message: `toolType=${toolType}\uFF0C\u975E\u6807\u51C6 KN \u4F5C\u54C1` });
  }
  const styles = /* @__PURE__ */ new Map();
  for (const [id, raw] of Object.entries(obj(obj(root["styles"])["stylesDict"]))) {
    const s = obj(raw);
    const cp = obj(s["centerPoint"]);
    styles.set(id, {
      id: str(s["id"], id),
      name: str(s["name"]),
      url: str(s["url"]),
      centerPoint: { x: num(cp["x"]), y: num(cp["y"]) }
    });
  }
  const audios = /* @__PURE__ */ new Map();
  for (const [id, raw] of Object.entries(obj(obj(root["audios"])["audiosDict"]))) {
    const a = obj(raw);
    audios.set(id, { id: str(a["id"], id), name: str(a["name"]), url: str(a["url"]) });
  }
  const variables = /* @__PURE__ */ new Map();
  for (const [id, raw] of Object.entries(obj(obj(root["variables"])["variablesDict"]))) {
    const v = obj(raw);
    variables.set(id, {
      id: str(v["id"], id),
      name: str(v["name"]),
      value: v["value"],
      isGlobal: v["isGlobal"] !== false
    });
  }
  const lists = /* @__PURE__ */ new Map();
  for (const [id, raw] of Object.entries(obj(obj(root["lists"])["listsDict"]))) {
    const l = obj(raw);
    lists.set(id, { id: str(l["id"], id), name: str(l["name"]), value: arr(l["value"]) });
  }
  const broadcasts = /* @__PURE__ */ new Map();
  for (const [id, raw] of Object.entries(obj(obj(root["broadcasts"])["broadcastsDict"]))) {
    const name = Array.isArray(raw) ? str(raw[0], id) : str(obj(raw)["name"], id);
    broadcasts.set(id, { id, name });
  }
  const procedures = /* @__PURE__ */ new Map();
  for (const [id, raw] of Object.entries(obj(obj(root["procedures"])["proceduresDict"]))) {
    const p = obj(raw);
    const params = arr(p["params"]).filter((raw2) => isObject(raw2) && str(obj(raw2)["type"]) !== "Label").map((raw2) => {
      const x = obj(raw2);
      return { id: str(x["id"]), name: str(x["name"]), kind: str(x["type"], "Number") };
    });
    const defRoot = arr(p["nekoBlockJsonList"]).map((x) => isObject(x) ? parseBlock(x) : null).find((b) => b && /^procedures_2_def/.test(b.type)) ?? null;
    const body = defRoot ? (Object.keys(defRoot.statements)[0] ? defRoot.statements[Object.keys(defRoot.statements)[0]] : null) ?? defRoot.next : null;
    procedures.set(id, { id: str(p["id"], id), name: str(p["name"]), params, body });
    if (!body) issues.push({ level: "unverified", message: `\u8FC7\u7A0B\u300C${str(p["name"])}\u300D\u6CA1\u6709\u627E\u5230\u5B9A\u4E49\u4F53` });
  }
  const scenesDict = obj(obj(root["scenes"])["scenesDict"]);
  const actorsDict = obj(obj(root["actors"])["actorsDict"]);
  const currentSceneId = str(obj(root["scenes"])["currentSceneId"]);
  const actors = /* @__PURE__ */ new Map();
  for (const [id, raw] of Object.entries(actorsDict)) {
    const a = obj(raw);
    const pos = obj(a["position"]);
    const scripts = parseScripts(a["nekoBlockJsonList"], issues, str(a["name"]));
    actors.set(id, {
      id: str(a["id"], id),
      name: str(a["name"], "\u89D2\u8272"),
      x: num(pos["x"]),
      y: num(pos["y"]),
      scale: num(a["scale"], 100),
      rotation: num(a["rotation"]),
      visible: a["visible"] !== false,
      styles: arr(a["styles"]).map(String),
      currentStyleId: str(a["currentStyleId"]),
      scripts
    });
  }
  const scenes = [];
  for (const [id, raw] of Object.entries(scenesDict)) {
    const s = obj(raw);
    scenes.push({
      id: str(s["id"], id),
      name: str(s["name"], "\u80CC\u666F"),
      actorIds: arr(s["actorIds"]).map(String),
      currentStyleId: str(s["currentStyleId"]),
      styles: arr(s["styles"]).map(String),
      scripts: parseScripts(s["nekoBlockJsonList"], issues, str(s["name"]))
    });
  }
  if (scenes.length === 0) issues.push({ level: "unsupported", message: "\u4F5C\u54C1\u6CA1\u6709\u573A\u666F" });
  const size = obj(root["stageSize"]);
  const width = num(size["width"], 480);
  const height = num(size["height"], 360);
  return {
    name: str(root["projectName"], "\u672A\u547D\u540D\u4F5C\u54C1"),
    stage: { width, height },
    platform: "kn",
    scenes: scenes.length ? scenes : [{ id: "default", name: "\u80CC\u666F", actorIds: [], currentStyleId: "", styles: [], scripts: [] }],
    actorMap: actors,
    styles,
    audios,
    variables,
    lists,
    broadcasts,
    procedures,
    issues,
    currentSceneId
  };
}
function sniff(json) {
  const root = obj(json);
  if (str(root["work_type"]) === "KITTEN" && isObject(root["theatre"])) {
    if (!isObject(root["size"]) && Number(root["width"]) > 0) return "k3";
    return "k4";
  }
  if (KN_TOOL_TYPES.has(str(root["toolType"]))) return "kn";
  return "k3";
}

// src/formats/k4.ts
function isObject2(v) {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}
function obj2(v) {
  return isObject2(v) ? v : {};
}
function arr2(v) {
  return Array.isArray(v) ? v : [];
}
function str2(v, fallback = "") {
  return typeof v === "string" ? v : fallback;
}
function num2(v, fallback = 0) {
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
function parseScripts2(bd, issues) {
  const data = obj2(bd);
  const blocks = obj2(data["blocks"]);
  const conns = obj2(data["connections"]);
  const out = [];
  if (!blocks || !Object.keys(blocks).length) return out;
  const connOf = (id) => {
    const c = obj2(conns[id]);
    const map = {};
    for (const [child, raw] of Object.entries(c)) {
      const v = obj2(raw);
      map[child] = {
        type: str2(v["type"], "input"),
        inputName: str2(v["input_name"]),
        inputType: str2(v["input_type"])
      };
    }
    return map;
  };
  const build = (id, depth = 0) => {
    if (depth > 200 || !id) return null;
    const raw = obj2(blocks[id]);
    const type = str2(raw["type"]);
    if (!type) return null;
    const fields = {};
    for (const [k, v] of Object.entries(obj2(raw["fields"]))) {
      if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") fields[k] = String(v);
    }
    for (const [pk, pv] of Object.entries(obj2(raw["params"]))) {
      const p = obj2(pv);
      if (p["params"] || p["type"]) {
        const inner = obj2(p["params"]);
        const innerScene = str2(inner["scene"]);
        if (innerScene) fields[`__scene_${pk}`] = innerScene;
        const innerType = str2(p["type"]);
        if (innerType) fields[`__type_${pk}`] = innerType;
        const innerKind = str2(p["kind"]);
        if (innerKind) fields[`__kind_${pk}`] = innerKind;
      } else if (typeof pv === "string" || typeof pv === "number" || typeof pv === "boolean") {
        fields[`__p_${pk}`] = String(pv);
      }
    }
    const inputs = {};
    const statements = {};
    let next = null;
    for (const [childId, c] of Object.entries(connOf(id))) {
      if (c.type === "next") {
        next = build(childId, depth + 1);
        continue;
      }
      const childRaw = obj2(blocks[childId]);
      const child = build(childId, depth + 1);
      if (!child) continue;
      if (LITERAL_TYPES.has(child.type) || childRaw["is_shadow"] === true) {
        inputs[c.inputName] = { kind: "literal", value: literalOf(child) };
      } else if (childRaw["is_output"] === true) {
        inputs[c.inputName] = { kind: "block", block: child };
      } else {
        statements[c.inputName] = child;
      }
    }
    return normalize({ type, id, inputs, statements, fields, next }, issues);
  };
  for (const [id, raw] of Object.entries(blocks)) {
    const b = obj2(raw);
    if (b["parent_id"] !== null && b["parent_id"] !== void 0) continue;
    const hat = str2(b["type"]);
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
  if (b.type === "math_number" || b.type === "math_number_with_dial") return num2(b.fields["NUM"], 0);
  if (b.type === "logic_boolean") return b.fields["BOOL"] === "true";
  if (b.type === "broadcast_input") return b.fields["message"] ?? b.fields["TEXT"] ?? "";
  return b.fields["TEXT"] ?? b.fields["message"] ?? "";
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
  const p = obj2(b["params"]);
  const take = (k) => {
    const v = p[k];
    if (v && typeof v === "object") {
      const inner = obj2(obj2(v)["params"]);
      return inner["TEXT"] ?? inner["NUM"] ?? inner["MESSAGE"] ?? "";
    }
    return v;
  };
  if (b["type"] === "math_number" || b["type"] === "math_number_with_dial") return num2(take("NUM"));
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
  const b = obj2(raw);
  const type = str2(b["type"]);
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
  for (const [k, v] of Object.entries(obj2(b["params"]))) {
    if (v && typeof v === "object" && str2(obj2(v)["type"])) {
      const child = parseDomain(v, issues, depth + 1, k3);
      if (!child) continue;
      if (DOMAIN_LITERALS.has(str2(obj2(v)["type"]))) {
        inputs[k] = { kind: "literal", value: litOfDomain(obj2(v)) };
      } else {
        inputs[k] = { kind: "block", block: child };
      }
    } else {
      fields[k] = String(v);
    }
  }
  const branches = arr2(b["child_block"]);
  const multi = branches.length > 0 && Array.isArray(branches[0]);
  if (multi) {
    branches.forEach((seg, i) => {
      statements[`DO${i}`] = chainOf(arr2(seg), issues, depth + 1, k3);
    });
  } else if (branches.length) {
    statements["DO"] = chainOf(branches, issues, depth + 1, k3);
  }
  arr2(b["conditions"]).forEach((c, i) => {
    const cb = parseDomain(c, issues, depth + 1, k3);
    if (cb) inputs[`IF${i}`] = { kind: "block", block: cb };
  });
  const elseIfs = arr2(b["if_dropdown_conditions"]);
  elseIfs.forEach((c, i) => {
    const cb = parseDomain(c, issues, depth + 1, k3);
    if (cb) inputs[`IF${i + arr2(b["conditions"]).length}`] = { kind: "block", block: cb };
  });
  const block = normalize({ type, id: str2(b["id"]), inputs, statements, fields, next: null }, issues);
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
  const theatre = obj2(root["theatre"]);
  const sizeObj = obj2(root["size"]);
  const isK3 = !Object.keys(sizeObj).length && num2(root["width"]) > 0;
  const stageW = num2(sizeObj["width"], num2(root["width"], 480));
  const stageH = num2(sizeObj["height"], num2(root["height"], 360));
  const styles = /* @__PURE__ */ new Map();
  for (const [id, raw] of Object.entries(obj2(theatre["styles"]))) {
    const s = obj2(raw);
    styles.set(id, {
      id: str2(s["id"], id),
      name: str2(s["name"], "\u9020\u578B"),
      url: str2(s["cdn_url"]) || str2(s["url"]),
      centerPoint: { x: 0, y: 0 }
    });
  }
  const variables = /* @__PURE__ */ new Map();
  for (const [id, raw] of Object.entries(obj2(root["variables"]))) {
    const v = obj2(raw);
    variables.set(id, {
      id: str2(v["id"], id),
      name: str2(v["name"], id),
      value: v["value"] ?? 0,
      isGlobal: v["is_global"] !== false
    });
  }
  const broadcasts = /* @__PURE__ */ new Map();
  for (const [id, raw] of Object.entries(obj2(root["broadcasts"]))) {
    for (const n of arr2(raw)) broadcasts.set(`${id}:${String(n)}`, { id: String(n), name: String(n) });
  }
  const graphs = /* @__PURE__ */ new Map();
  for (const ent of arr2(root["compile_result"])) {
    const e = obj2(ent);
    const id = str2(e["id"]);
    if (id) graphs.set(id, obj2(e["compiled_block_map"]));
  }
  const scriptsOf = (entityId) => {
    const map = graphs.get(entityId);
    const out = [];
    if (!map) return out;
    for (const [bid, raw] of Object.entries(map)) {
      const b = obj2(raw);
      const type = str2(b["type"]);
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
  for (const [id, raw] of Object.entries(obj2(theatre["actors"]))) {
    const a = obj2(raw);
    actors.set(id, {
      id: str2(a["id"], id),
      name: str2(a["name"], "\u89D2\u8272"),
      x: num2(a["x"]),
      y: num2(a["y"]),
      rotation: num2(a["rotation"]) * 180 / Math.PI,
      scale: num2(a["scale"], 100),
      visible: a["visible"] !== false,
      styles: arr2(a["styles"]).map(String),
      currentStyleId: str2(a["current_style_id"]),
      scripts: scriptsOf(str2(a["id"], id))
    });
  }
  const scenes = [];
  for (const [id, raw] of Object.entries(obj2(theatre["scenes"]))) {
    const s = obj2(raw);
    const sid = str2(s["id"], id);
    scenes.push({
      id: sid,
      name: str2(s["name"], "\u80CC\u666F"),
      actorIds: arr2(s["actors"]).map(String),
      currentStyleId: str2(s["current_style_id"]),
      styles: [],
      scripts: scriptsOf(sid)
    });
  }
  const currentSceneId = str2(theatre["current_scene"], scenes[0]?.id ?? "");
  if (!scenes.length) issues.push({ level: "unsupported", message: "K4 \u4F5C\u54C1\u6CA1\u6709\u573A\u666F" });
  const kinds = [...graphs.values()].reduce((n, g) => n + Object.keys(g ?? {}).length, 0);
  if (!kinds) issues.push({ level: "unverified", message: "K4 \u4F5C\u54C1\u672A\u89E3\u6790\u51FA\u4EFB\u4F55\u79EF\u6728" });
  const procedures = /* @__PURE__ */ new Map();
  for (const ent of arr2(root["compile_result"])) {
    for (const [name, raw] of Object.entries(obj2(obj2(ent)["procedures"]))) {
      const p = obj2(raw);
      const pid = str2(p["id"], name);
      const params = Object.entries(obj2(p["params"])).map(([pn]) => ({ id: pn, name: pn, kind: "Number" }));
      procedures.set(pid, { id: pid, name, params, body: chainOf(arr2(p["child_block"]), issues, 0, isK3) });
    }
  }
  const audios = /* @__PURE__ */ new Map();
  for (const [id, raw] of Object.entries(obj2(root["audio"]))) {
    const a = obj2(raw);
    const url = str2(a["url"] ?? a["cdn_url"]);
    if (!url) continue;
    audios.set(id, { id: str2(a["id"], id), name: str2(a["name"], id), url });
  }
  return {
    name: str2(root["project_name"], "\u672A\u547D\u540D\u4F5C\u54C1"),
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
  const root = obj2(json);
  if (Array.isArray(root["compile_result"])) {
    return parseK4v411(root);
  }
  const issues = [];
  const theatre = obj2(root["theatre"]);
  const size = obj2(root["size"]);
  const styles = /* @__PURE__ */ new Map();
  for (const [id, raw] of Object.entries(obj2(theatre["styles"]))) {
    const s = obj2(raw);
    styles.set(id, {
      id: str2(s["id"], id),
      name: str2(s["name"], "\u9020\u578B"),
      url: str2(s["url"]),
      centerPoint: { x: 0, y: 0 }
    });
  }
  const variables = /* @__PURE__ */ new Map();
  for (const [id, raw] of Object.entries(obj2(root["variables"]))) {
    const v = obj2(raw);
    variables.set(id, {
      id: str2(v["id"], id),
      name: str2(v["name"], id),
      value: v["value"] ?? 0,
      isGlobal: v["is_global"] !== false
    });
  }
  const lists = /* @__PURE__ */ new Map();
  for (const [id, raw] of Object.entries(obj2(root["lists"]))) {
    const l = obj2(raw);
    lists.set(id, { id: str2(l["id"], id), name: str2(l["name"]), value: arr2(l["value"]) });
  }
  const broadcasts = /* @__PURE__ */ new Map();
  for (const [id, raw] of Object.entries(obj2(root["broadcasts"]))) {
    if (Array.isArray(raw)) {
      for (const n of raw) broadcasts.set(String(n), { id: String(n), name: String(n) });
    } else {
      const b = obj2(raw);
      broadcasts.set(id, { id, name: str2(b["name"], id) });
    }
  }
  const actors = /* @__PURE__ */ new Map();
  for (const [id, raw] of Object.entries(obj2(theatre["actors"]))) {
    const a = obj2(raw);
    actors.set(id, {
      id: str2(a["id"], id),
      name: str2(a["name"], "\u89D2\u8272"),
      x: num2(a["x"]),
      y: num2(a["y"]),
      rotation: num2(a["rotation"]) * 180 / Math.PI,
      scale: num2(a["scale"], 100),
      visible: a["visible"] !== false,
      styles: arr2(a["styles"]).map(String),
      currentStyleId: str2(a["current_style_id"]),
      scripts: parseScripts2(a["block_data_json"], issues)
    });
  }
  const scenes = [];
  for (const [id, raw] of Object.entries(obj2(theatre["scenes"]))) {
    const s = obj2(raw);
    scenes.push({
      id: str2(s["id"], id),
      name: str2(s["name"], "\u80CC\u666F"),
      actorIds: arr2(s["actors"]).map(String),
      currentStyleId: str2(s["current_style_id"]),
      styles: arr2(s["styles"]).map(String),
      scripts: parseScripts2(s["block_data_json"], issues)
    });
  }
  const currentSceneId = str2(theatre["current_scene"], scenes[0]?.id ?? "");
  if (!scenes.length) issues.push({ level: "unsupported", message: "K4 \u4F5C\u54C1\u6CA1\u6709\u573A\u666F" });
  const audios = /* @__PURE__ */ new Map();
  for (const [id, raw] of Object.entries(obj2(root["audio"]))) {
    const a = obj2(raw);
    const url = str2(a["url"] ?? a["cdn_url"]);
    if (!url) continue;
    audios.set(id, { id: str2(a["id"], id), name: str2(a["name"], id), url });
  }
  return {
    name: str2(root["project_name"], "\u672A\u547D\u540D\u4F5C\u54C1"),
    stage: { width: num2(size["width"], 480), height: num2(size["height"], 360) },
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

// tools/probe-entry.ts
function dumpActor(json, actorName) {
  const kind = sniff(json);
  const p = kind === "k4" || kind === "k3" ? parseK4(json) : parseBcmkn(json);
  const out = [];
  for (const [, a] of p.actorMap) {
    if (a.name !== actorName) continue;
    out.push(`actor ${a.name} scripts=${a.scripts.length}`);
    for (const s of a.scripts) {
      out.push(`  hat=${s.hat} inputs=${JSON.stringify(s.hatInputs).slice(0, 120)}`);
      let n = 0;
      const walk = (b, depth) => {
        if (!b || typeof b !== "object" || n >= 160) return;
        const blk = b;
        n++;
        const fs = blk.fields ? Object.entries(blk.fields).filter(([k]) => k.startsWith("__p_") || k.startsWith("__scene_") || k === "NUM" || k === "TEXT" || k === "MESSAGE").map(([k, v]) => `${k}=${String(v).slice(0, 24)}`).join(" ") : "";
        out.push(`${"  ".repeat(depth)}- ${blk.type} ${fs} #${blk.id ?? ""}`);
        for (const [k, v] of Object.entries(blk.statements ?? {})) {
          out.push(`${"  ".repeat(depth + 1)}[${k}]`);
          walk(v, depth + 2);
        }
        for (const [k, v] of Object.entries(blk.inputs ?? {})) {
          if (v && typeof v === "object" && v.kind === "block") {
            out.push(`${"  ".repeat(depth + 1)}<${k}>`);
            walk(v.block, depth + 2);
          }
        }
        walk(blk.next, depth);
      };
      walk(s.body, 2);
    }
  }
  return out.join("\n") || `\u672A\u627E\u5230\u89D2\u8272 ${actorName}`;
}
function inspect(json) {
  const kind = sniff(json);
  const p = kind === "k4" || kind === "k3" ? parseK4(json) : parseBcmkn(json);
  const lines = [`name=${p.name} kind=${kind} stage=${p.stageWidth ?? "?"}x${p.stageHeight ?? "?"}`];
  for (const [id, a] of p.actorMap) {
    const hats = a.scripts.map((s) => s.hat);
    const tap = hats.filter((h) => /tap|click/.test(h));
    lines.push(
      `- ${a.name} id=${id.slice(0, 6)} x=${a.x} y=${a.y} vis=${a.visible} scripts=${hats.length} tap=${tap.join(",") || "-"} hats=${[...new Set(hats)].join("|")}`
    );
  }
  return lines.join("\n");
}
export {
  dumpActor,
  inspect
};
