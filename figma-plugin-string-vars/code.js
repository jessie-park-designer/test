// === String Variables KR-CN Plugin ===
// Plain JavaScript, no build step required.

const COLLECTION_NAME = "App Strings";
const KR_MODE_NAME = "KR";
const CN_MODE_NAME = "CN";

figma.showUI(__html__, { width: 540, height: 720, themeColors: true });

let lastDryRunReport = null;

figma.ui.onmessage = async (msg) => {
  try {
    if (msg.type === "dry-run") {
      lastDryRunReport = await runDryRun(msg.data, msg.scope, msg.options);
      figma.ui.postMessage({ type: "dry-run-result", report: lastDryRunReport });
    } else if (msg.type === "apply") {
      if (!lastDryRunReport) {
        figma.ui.postMessage({ type: "error", message: "Apply 전에 Dry run을 먼저 실행하세요" });
        return;
      }
      const result = await runApply(msg.data, msg.scope, msg.options);
      figma.ui.postMessage({ type: "apply-result", result });
    } else if (msg.type === "unbind") {
      const result = await runUnbind(msg.scope, msg.unbindMode);
      figma.ui.postMessage({ type: "unbind-result", result });
    } else if (msg.type === "extract") {
      const result = await runExtract(msg.scope);
      figma.ui.postMessage({ type: "extract-result", result });
    } else if (msg.type === "bind-existing") {
      const result = await runBindExisting(msg.scope, msg.options || {});
      figma.ui.postMessage({ type: "bind-existing-result", result });
    } else if (msg.type === "close") {
      figma.closePlugin();
    }
  } catch (e) {
    figma.ui.postMessage({ type: "error", message: String(e && e.message ? e.message : e) });
    console.error(e);
  }
};

// === Input Parsing ===
function cleanJsonInput(s) {
  // Tolerant pre-processor for LLM/clipboard workflows.
  s = String(s);
  // Strip BOM
  s = s.replace(/^﻿/, "");
  // Strip zero-width chars (Claude sometimes inserts these)
  s = s.replace(/[​‌‍⁠]/g, "");
  s = s.trim();
  // Strip markdown code fences
  s = s.replace(/^```(?:json|JSON)?\s*\n?/, "").replace(/\n?\s*```\s*$/, "");
  // Slice to "[ { ... } ]" — first [{ pattern through last ]
  const startMatch = s.match(/\[\s*\{/);
  if (startMatch) {
    const lb = s.lastIndexOf("]");
    if (lb > startMatch.index) {
      s = s.slice(startMatch.index, lb + 1);
    }
  }
  // Normalize smart quotes
  s = s.replace(/[“”]/g, '"').replace(/[‘’]/g, "'");
  // Strip trailing commas before } or ]
  s = s.replace(/,(\s*[}\]])/g, "$1");
  return s;
}

// Best-effort diagnosis when JSON.parse fails without position info (QuickJS)
function diagnoseJsonFailure(s) {
  const hints = [];

  // Check trailing comma (should be stripped by cleaner, but check anyway)
  const tc = s.match(/,(\s*[}\]])/);
  if (tc) {
    const pos = s.indexOf(tc[0]);
    const line = (s.slice(0, pos).match(/\n/g) || []).length + 1;
    hints.push("• line " + line + ": trailing comma (` ,] ` 또는 ` ,} ` 패턴)");
  }

  // Check unbalanced brackets/braces (in-string occurrences cause false alarms but useful)
  let bracket = 0, brace = 0, inString = false, escaped = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (escaped) { escaped = false; continue; }
    if (c === "\\") { escaped = true; continue; }
    if (c === '"') { inString = !inString; continue; }
    if (inString) continue;
    if (c === "[") bracket++;
    else if (c === "]") bracket--;
    else if (c === "{") brace++;
    else if (c === "}") brace--;
  }
  if (bracket !== 0) hints.push("• [/] 개수 안 맞음 (차이: " + bracket + ")");
  if (brace !== 0) hints.push("• {/} 개수 안 맞음 (차이: " + brace + ")");

  // Find raw newlines inside string-looking spans (after a key colon, before next ")
  const nlInStr = s.match(/:\s*"[^"\n]*\n/);
  if (nlInStr) {
    const pos = s.indexOf(nlInStr[0]);
    const line = (s.slice(0, pos).match(/\n/g) || []).length + 1;
    hints.push("• line " + line + " 근처: 문자열 안에 escape 안 된 줄바꿈 (`\\n` 로 escape 필요)");
  }

  // Find a likely culprit position by scanning forward and binary-searching where parse first fails
  const failPos = findFirstFailPosition(s);
  if (failPos !== null) {
    const line = (s.slice(0, failPos).match(/\n/g) || []).length + 1;
    const col = failPos - (s.slice(0, failPos).lastIndexOf("\n") + 1) + 1;
    const start = Math.max(0, failPos - 40);
    const end = Math.min(s.length, failPos + 40);
    const at = s[failPos] || "";
    const snippet = s.slice(start, failPos) + "▶" + at + "◀" + s.slice(failPos + 1, end);
    hints.unshift("📍 첫 실패 추정: line " + line + ", col " + col + "\n..." + snippet.replace(/\n/g, "⏎") + "...");
  }

  return hints.length ? "\n\n" + hints.join("\n") : "";
}

// Binary search the longest prefix that can be extended into valid JSON.
// We append a closing tail and try to parse; the largest prefix that succeeds
// is where the input is still "salvageable". The first position after is the failure.
function findFirstFailPosition(s) {
  const tryParse = (n) => {
    let head = s.slice(0, n);
    // Try a few closing tails
    const tails = ["]", "\"]", "\"}]", "}]", "\"}}]", "}}]", "null}]", "\"\"}]"];
    for (const t of tails) {
      try { JSON.parse(head + t); return true; } catch (_) {}
    }
    return false;
  };
  // Sanity: is the whole input invalid?
  try { JSON.parse(s); return null; } catch (_) {}
  // Binary search the boundary
  let lo = 0, hi = s.length;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (tryParse(mid)) lo = mid; else hi = mid - 1;
  }
  return lo < s.length ? lo : null;
}

function parseInput(jsonString) {
  const cleaned = cleanJsonInput(jsonString);
  let data;
  try {
    data = JSON.parse(cleaned);
  } catch (e) {
    throw new Error("JSON 파싱 실패: " + e.message + diagnoseJsonFailure(cleaned));
  }
  if (!Array.isArray(data)) {
    throw new Error("JSON은 array 형식이어야 합니다");
  }
  const errors = [];
  const valid = [];
  data.forEach((row, idx) => {
    if (!row || typeof row !== "object") {
      errors.push("Row " + idx + ": object가 아님");
      return;
    }
    if (typeof row.id !== "string" || !row.id) {
      errors.push("Row " + idx + ": id 누락");
      return;
    }
    if (!row.id.includes("/")) {
      errors.push("Row " + idx + ": id에 '/' 없음 (screen 구분 필요): " + row.id);
      return;
    }
    if (typeof row.kr !== "string") {
      errors.push("Row " + idx + " (" + row.id + "): kr 누락");
      return;
    }
    valid.push(row);
  });
  if (errors.length > 0) {
    throw new Error("데이터 검증 실패:\n" + errors.slice(0, 5).join("\n") +
      (errors.length > 5 ? "\n... (" + (errors.length - 5) + "개 더)" : ""));
  }

  // Duplicate id detection — same id maps to one variable, so duplicates fail Apply.
  const counts = {};
  for (const row of valid) {
    counts[row.id] = (counts[row.id] || 0) + 1;
  }
  const dups = [];
  for (const id in counts) {
    if (counts[id] > 1) dups.push({ id: id, n: counts[id] });
  }
  if (dups.length > 0) {
    const lines = dups.slice(0, 10).map((d) => "  • " + d.id + " (×" + d.n + ")").join("\n");
    const more = dups.length > 10 ? "\n  ... (" + (dups.length - 10) + "개 더)" : "";
    throw new Error(
      "중복 id " + dups.length + "개 발견 (같은 id가 여러 번 나타남):\n" + lines + more +
      "\n\n해결: 같은 KR이라도 id는 unique 해야 합니다. " +
      "Claude에게 'id가 중복된 항목 제거하거나 disambiguate 해서 다시 줘' 라고 요청하세요."
    );
  }

  return valid;
}

// === Text Normalize ===
function normalize(text, enabled) {
  if (!enabled) return text == null ? "" : text;
  if (text == null) return "";
  return text
    .replace(/\u3000/g, " ")
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

// === Collect Text Nodes (recursive) ===
function collectTextNodes(node, out) {
  if (!out) out = [];
  if (node.type === "TEXT") out.push(node);
  if ("children" in node) {
    for (const c of node.children) collectTextNodes(c, out);
  }
  return out;
}

// === Find Frames By Name (recursive) ===
function findFramesByName(scopeNodes, name) {
  const matches = [];
  function recurse(n) {
    if (n.name === name &&
        (n.type === "FRAME" || n.type === "INSTANCE" ||
         n.type === "COMPONENT" || n.type === "COMPONENT_SET")) {
      matches.push(n);
    }
    if ("children" in n) {
      for (const c of n.children) recurse(c);
    }
  }
  for (const n of scopeNodes) recurse(n);
  return matches;
}

// === Scope Resolution ===
function getScopeNodes(scope) {
  const selection = figma.currentPage.selection;
  if (scope === "page") {
    return figma.currentPage.children.slice();
  }
  if (scope === "section") {
    if (selection.length === 0) {
      throw new Error("Section 모드: 먼저 노드를 하나 선택하세요 (그 노드가 속한 section을 찾습니다)");
    }
    let cur = selection[0];
    while (cur && cur.type !== "SECTION") cur = cur.parent;
    if (!cur) throw new Error("선택한 노드의 상위에 Section이 없음");
    return cur.children.slice();
  }
  // selection
  if (selection.length === 0) {
    throw new Error("선택한 영역이 없음. Frame을 하나 이상 선택하세요");
  }
  return selection.slice();
}

// === Collection / Variables Helpers ===
async function findCollection() {
  const collections = await figma.variables.getLocalVariableCollectionsAsync();
  return collections.find((c) => c.name === COLLECTION_NAME);
}

async function loadVariablesByName(collection) {
  const map = {};
  for (const id of collection.variableIds) {
    const v = await figma.variables.getVariableByIdAsync(id);
    if (v) map[v.name] = v;
  }
  return map;
}

// === Dry Run ===
async function runDryRun(jsonString, scope, options) {
  const rows = parseInput(jsonString);
  const scopeNodes = getScopeNodes(scope);

  const collection = await findCollection();
  const existingVars = collection ? await loadVariablesByName(collection) : {};

  const report = {
    collectionExists: !!collection,
    modes: collection ? collection.modes.map((m) => m.name) : [],
    variablesToCreate: [],
    variablesToUpdate: [],
    bindingsToApply: [],
    unmatched: [],
    duplicates: [],
  };

  const rowsByScreen = {};
  for (const row of rows) {
    const screen = row.id.split("/")[0];
    if (!rowsByScreen[screen]) rowsByScreen[screen] = [];
    rowsByScreen[screen].push(row);
  }

  for (const screenName of Object.keys(rowsByScreen)) {
    const screenRows = rowsByScreen[screenName];
    const frames = findFramesByName(scopeNodes, screenName);

    // Duplicate KR within same screen
    const krToRows = {};
    for (const row of screenRows) {
      const k = normalize(row.kr, options.normalize);
      if (!krToRows[k]) krToRows[k] = [];
      krToRows[k].push(row);
    }
    for (const k of Object.keys(krToRows)) {
      if (krToRows[k].length > 1) {
        report.duplicates.push({
          screen: screenName,
          kr: k,
          variables: krToRows[k].map((r) => r.id),
        });
      }
    }

    for (const row of screenRows) {
      if (existingVars[row.id]) {
        report.variablesToUpdate.push(row.id);
      } else {
        report.variablesToCreate.push(row.id);
      }

      if (frames.length === 0) {
        report.unmatched.push({
          id: row.id,
          kr: row.kr,
          reason: "screen '" + screenName + "' not found in scope"
        });
        continue;
      }

      const target = normalize(row.kr, options.normalize);
      const matches = [];
      for (const frame of frames) {
        const textNodes = collectTextNodes(frame);
        for (const tn of textNodes) {
          if (normalize(tn.characters, options.normalize) === target) {
            matches.push(tn);
          }
        }
      }

      if (matches.length === 0) {
        report.unmatched.push({
          id: row.id,
          kr: row.kr,
          reason: "text not found in '" + screenName + "'"
        });
      } else {
        for (const tn of matches) {
          const bound = tn.boundVariables && tn.boundVariables.characters;
          report.bindingsToApply.push({
            id: row.id,
            nodeName: tn.name,
            kr: row.kr,
            existingBindingId: bound ? bound.id : null,
          });
        }
      }
    }
  }

  return report;
}

// === Apply ===
async function runApply(jsonString, scope, options) {
  const rows = parseInput(jsonString);
  const scopeNodes = getScopeNodes(scope);

  // Ensure collection + modes
  let collection = await findCollection();
  if (!collection) {
    collection = figma.variables.createVariableCollection(COLLECTION_NAME);
    collection.renameMode(collection.modes[0].modeId, KR_MODE_NAME);
  } else if (!collection.modes.find((m) => m.name === KR_MODE_NAME)) {
    collection.renameMode(collection.modes[0].modeId, KR_MODE_NAME);
  }

  let cnMode = collection.modes.find((m) => m.name === CN_MODE_NAME);
  if (!cnMode) {
    try {
      const id = collection.addMode(CN_MODE_NAME);
      cnMode = collection.modes.find((m) => m.modeId === id);
    } catch (e) {
      throw new Error("CN 모드 추가 실패. Variables의 multi-mode는 Figma Professional 이상 플랜이 필요합니다.\n" + e.message);
    }
  }
  const krMode = collection.modes.find((m) => m.name === KR_MODE_NAME);

  // Create/update variables
  const existingVars = await loadVariablesByName(collection);
  const variableByName = {};
  let created = 0;
  let updated = 0;

  for (const row of rows) {
    // Defensive: reuse cache so a duplicate id in this run does not retrigger createVariable.
    let v = variableByName[row.id] || existingVars[row.id];
    if (!v) {
      v = figma.variables.createVariable(row.id, collection, "STRING");
      created++;
    } else if (!variableByName[row.id]) {
      updated++;
    }
    v.setValueForMode(krMode.modeId, row.kr);
    if (row.cn) v.setValueForMode(cnMode.modeId, row.cn);
    variableByName[row.id] = v;
  }

  // Apply bindings
  let applied = 0;
  let skipped = 0;

  const rowsByScreen = {};
  for (const row of rows) {
    const s = row.id.split("/")[0];
    if (!rowsByScreen[s]) rowsByScreen[s] = [];
    rowsByScreen[s].push(row);
  }

  for (const screenName of Object.keys(rowsByScreen)) {
    const frames = findFramesByName(scopeNodes, screenName);
    if (frames.length === 0) continue;

    for (const row of rowsByScreen[screenName]) {
      const v = variableByName[row.id];
      const target = normalize(row.kr, options.normalize);

      for (const frame of frames) {
        const textNodes = collectTextNodes(frame);
        for (const tn of textNodes) {
          if (normalize(tn.characters, options.normalize) !== target) continue;

          // Load font(s) — required before any text mutation
          const fonts = tn.fontName === figma.mixed
            ? tn.getRangeAllFontNames(0, tn.characters.length)
            : [tn.fontName];
          try {
            await Promise.all(fonts.map((f) => figma.loadFontAsync(f)));
          } catch (e) {
            console.warn("Font load failed for", tn.name, ":", e.message);
            skipped++;
            continue;
          }

          const existing = tn.boundVariables && tn.boundVariables.characters;
          if (existing && existing.id === v.id) {
            skipped++;
            continue;
          }
          if (existing && !options.overwrite) {
            skipped++;
            continue;
          }
          try {
            tn.setBoundVariable("characters", v);
            applied++;
          } catch (e) {
            console.warn("Bind failed for", tn.name, ":", e.message);
            skipped++;
          }
        }
      }
    }
  }

  return {
    collectionName: COLLECTION_NAME,
    variablesCreated: created,
    variablesUpdated: updated,
    bindingsApplied: applied,
    bindingsSkipped: skipped,
  };
}

// === Extract ===
// Generates {id: "{screen}/{slot}", kr, cn:""} for each text node in scope.
// Slot derivation, in order:
//   1. Text node's own layer name (if meaningful)
//   2. Nearest meaningful ancestor's name (typically an Instance/Component/named Frame)
//   3. Sequential fallback: text_1, text_2, ... (per screen)
// Collisions within the same screen get _2, _3 suffix.
// Skips text nodes with an existing `characters` variable binding.

const GENERIC_LAYER_NAMES = new Set([
  "text", "Text",
  "Frame", "Group", "Rectangle", "Ellipse", "Vector", "Line", "Star", "Polygon",
  "Component", "Instance",
]);
const DEFAULT_NAME_RE = /^(Frame|Group|Auto layout|Component|Instance|Rectangle|Ellipse|Vector|Line) \d+$/i;

// Translation filters
const HANGUL_RE = /[가-힯ᄀ-ᇿ㄰-㆏]/;
const CHROME_NAME_PATTERNS = [
  /status\s*bar/i,
  /keyboard/i,
  /home\s*indicator/i,
  /\bnotch\b/i,
  /dynamic\s*island/i,
  /system\s*ui/i,
  /\bnav(igation)?\s*bar\s*\(os\)/i,
];
const NON_SCREEN_NAME_PATTERNS = [
  /^notes?$/i,
  /^description$/i,
  /^annotations?$/i,
  /^docs?$/i,
  /^comments?$/i,
  /^spec(s|ification)?$/i,
  /^memo$/i,
  /^설명$/,
  /^메모$/,
  /^주석$/,
];

function hasChromeAncestor(node, stopAt) {
  let cur = node.parent;
  while (cur && cur !== stopAt) {
    const name = cur.name || "";
    for (const re of CHROME_NAME_PATTERNS) {
      if (re.test(name)) return true;
    }
    cur = cur.parent;
  }
  return false;
}

function looksLikeScreen(node) {
  if (!("children" in node)) return false;
  if (typeof node.width !== "number" || typeof node.height !== "number") return false;
  if (node.width < 200 || node.height < 400) return false;
  const name = node.name || "";
  for (const re of NON_SCREEN_NAME_PATTERNS) {
    if (re.test(name)) return false;
  }
  return true;
}

function isMeaningfulName(name, ownText) {
  if (!name) return false;
  if (ownText != null && name === ownText) return false;
  if (GENERIC_LAYER_NAMES.has(name)) return false;
  if (DEFAULT_NAME_RE.test(name)) return false;
  return true;
}

function findMeaningfulAncestorName(node, stopAt) {
  let cur = node.parent;
  while (cur && cur !== stopAt) {
    if (isMeaningfulName(cur.name)) return cur.name;
    cur = cur.parent;
  }
  return null;
}

async function runExtract(scope) {
  const scopeNodes = getScopeNodes(scope);
  // Trust selection mode (user is explicit); apply screen-shape filter for section/page
  const applyScreenFilter = scope !== "selection";

  // Pre-load existing variables in App Strings collection (for TM + collision avoidance)
  const existingKrById = {}; // "Adding/title" -> "기기 등록 중"
  const existingIds = new Set(); // all known existing ids
  const collection = await findCollection();
  if (collection) {
    const krMode = collection.modes.find((m) => m.name === KR_MODE_NAME) || collection.modes[0];
    for (const vid of collection.variableIds) {
      const v = await figma.variables.getVariableByIdAsync(vid);
      if (!v) continue;
      existingIds.add(v.name);
      const krVal = v.valuesByMode && v.valuesByMode[krMode.modeId];
      existingKrById[v.name] = typeof krVal === "string" ? krVal : "";
    }
  }

  const data = [];
  const fallbackIds = []; // entries that fell back to text_N (warn user)
  const parentDerivedIds = []; // entries derived from parent name (FYI)
  const mergedScreens = []; // screen names that had multiple frames merged
  const reusedIds = []; // ids that match an existing variable (TM hit)
  const avoidedCollisions = []; // ids that bumped past an existing var with conflicting KR
  let textNodesSeen = 0;
  let skippedBound = 0;
  let skippedEnglish = 0;
  let skippedChrome = 0;
  let skippedEmpty = 0;
  let skippedNonScreen = 0;
  let consolidated = 0; // text nodes that share an existing entry by KR

  // Group scope nodes by screen name. Same-name frames are treated as ONE logical screen
  // because dry-run/apply use findFramesByName which already returns all matching frames.
  // Disambiguating screen names in JSON would break that lookup.
  const screensByName = new Map(); // name -> [{ tn, screenNode }, ...]
  for (const node of scopeNodes) {
    if (!("children" in node)) continue;
    if (applyScreenFilter && !looksLikeScreen(node)) {
      skippedNonScreen++;
      continue;
    }
    const name = node.name;
    if (!screensByName.has(name)) screensByName.set(name, []);
    else if (screensByName.get(name).length > 0) {
      if (mergedScreens.indexOf(name) < 0) mergedScreens.push(name);
    }
    const bucket = screensByName.get(name);
    for (const tn of collectTextNodes(node)) {
      bucket.push({ tn: tn, screenNode: node });
    }
  }

  for (const [screenName, pairs] of screensByName) {
    // Pass 1: filter and group by normalized KR across all frames sharing this name.
    const krGroups = new Map(); // normalizedKr -> { firstTn, firstScreenNode, rawKr }
    for (const { tn, screenNode } of pairs) {
      textNodesSeen++;
      if (tn.boundVariables && tn.boundVariables.characters) {
        skippedBound++;
        continue;
      }
      if (!tn.characters || tn.characters.trim() === "") {
        skippedEmpty++;
        continue;
      }
      if (!HANGUL_RE.test(tn.characters)) {
        skippedEnglish++;
        continue;
      }
      if (hasChromeAncestor(tn, screenNode)) {
        skippedChrome++;
        continue;
      }
      const key = normalize(tn.characters, true);
      if (!krGroups.has(key)) {
        krGroups.set(key, { firstTn: tn, firstScreenNode: screenNode, rawKr: tn.characters });
      } else {
        consolidated++;
      }
    }

    // Pass 2: derive slot from each KR group's first text node.
    const entries = [];
    let fallbackIdx = 1;
    for (const group of krGroups.values()) {
      const tn = group.firstTn;
      let slot, source;
      if (isMeaningfulName(tn.name, tn.characters)) {
        slot = tn.name;
        source = "layer";
      } else {
        const parentName = findMeaningfulAncestorName(tn, group.firstScreenNode);
        if (parentName) {
          slot = parentName;
          source = "parent";
        } else {
          slot = "text_" + fallbackIdx;
          fallbackIdx++;
          source = "fallback";
        }
      }
      entries.push({ rawKr: group.rawKr, slot: slot, source: source });
    }

    // Pass 3: assign unique ids, avoiding both in-extract collisions AND existing variables
    //         whose KR differs. If an existing variable matches by KR, REUSE its id (TM hit).
    const takenInRun = new Set();
    for (const e of entries) {
      const baseSlot = e.slot;
      const newKrNorm = normalize(e.rawKr, true);
      let chosenSlot = baseSlot;
      let suffix = 1;
      while (true) {
        const candidateId = screenName + "/" + chosenSlot;
        const blockedByRun = takenInRun.has(candidateId);
        const existingKr = existingKrById[candidateId];
        let blockedByExisting = false;
        if (existingKr !== undefined) {
          // Existing variable with this id. OK to reuse only if KR matches.
          if (normalize(existingKr, true) !== newKrNorm) blockedByExisting = true;
        }
        if (!blockedByRun && !blockedByExisting) break;
        suffix++;
        chosenSlot = baseSlot + "_" + suffix;
      }
      const id = screenName + "/" + chosenSlot;
      takenInRun.add(id);
      if (existingKrById[id] !== undefined) {
        reusedIds.push(id);
      } else if (chosenSlot !== baseSlot && existingIds.has(screenName + "/" + baseSlot)) {
        avoidedCollisions.push(id);
      }
      data.push({ id: id, kr: e.rawKr, cn: "" });
      if (e.source === "fallback") fallbackIds.push(id);
      else if (e.source === "parent") parentDerivedIds.push(id);
    }
  }

  return {
    data: data,
    textNodesSeen: textNodesSeen,
    skippedBound: skippedBound,
    skippedEnglish: skippedEnglish,
    skippedChrome: skippedChrome,
    skippedEmpty: skippedEmpty,
    skippedNonScreen: skippedNonScreen,
    consolidated: consolidated,
    mergedScreens: mergedScreens,
    reusedIds: reusedIds,
    avoidedCollisions: avoidedCollisions,
    fallbackIds: fallbackIds,
    parentDerivedIds: parentDerivedIds,
  };
}

// === Bind existing variables ===
// Scans scope and binds text nodes to App Strings variables whose KR exactly matches,
// using {screenName}/{slot} → screen-prefix routing. Useful when designs have many
// new text nodes that need to inherit existing translations.
async function runBindExisting(scope, options) {
  const scopeNodes = getScopeNodes(scope);
  options = options || {};
  const overwrite = options.overwrite !== false;
  const normalizeOn = options.normalize !== false;

  const collection = await findCollection();
  if (!collection) {
    return { bound: 0, note: "Collection 'App Strings' 없음 — 먼저 Apply로 변수 생성 필요" };
  }
  const krMode = collection.modes.find((m) => m.name === KR_MODE_NAME) || collection.modes[0];

  // Build screen → (normalized KR) → variable map
  const byScreenKr = {};
  for (const vid of collection.variableIds) {
    const v = await figma.variables.getVariableByIdAsync(vid);
    if (!v) continue;
    const slashIdx = v.name.indexOf("/");
    if (slashIdx < 0) continue;
    const screen = v.name.slice(0, slashIdx);
    const kr = v.valuesByMode && v.valuesByMode[krMode.modeId];
    if (typeof kr !== "string") continue;
    const krKey = normalize(kr, normalizeOn);
    if (!byScreenKr[screen]) byScreenKr[screen] = {};
    if (!byScreenKr[screen][krKey]) byScreenKr[screen][krKey] = v;
  }

  let bound = 0;
  let skippedAlready = 0;
  let skippedNoMatch = 0;
  let skippedConflict = 0;
  let fontFailed = 0;
  const screensSeen = new Set();
  const screensMatched = new Set();

  for (const screen of scopeNodes) {
    if (!("children" in screen)) continue;
    screensSeen.add(screen.name);
    const krMap = byScreenKr[screen.name];
    if (!krMap) continue;
    screensMatched.add(screen.name);

    const textNodes = collectTextNodes(screen);
    for (const tn of textNodes) {
      if (!tn.characters || tn.characters.trim() === "") continue;
      const key = normalize(tn.characters, normalizeOn);
      const v = krMap[key];
      if (!v) {
        skippedNoMatch++;
        continue;
      }
      const existingBinding = tn.boundVariables && tn.boundVariables.characters;
      if (existingBinding && existingBinding.id === v.id) {
        skippedAlready++;
        continue;
      }
      if (existingBinding && !overwrite) {
        skippedConflict++;
        continue;
      }
      // Load font
      try {
        const fonts = tn.fontName === figma.mixed
          ? tn.getRangeAllFontNames(0, tn.characters.length)
          : [tn.fontName];
        await Promise.all(fonts.map((f) => figma.loadFontAsync(f)));
      } catch (e) {
        fontFailed++;
        continue;
      }
      try {
        tn.setBoundVariable("characters", v);
        bound++;
      } catch (e) {
        fontFailed++;
      }
    }
  }

  return {
    bound: bound,
    skippedAlready: skippedAlready,
    skippedNoMatch: skippedNoMatch,
    skippedConflict: skippedConflict,
    fontFailed: fontFailed,
    screensSeen: screensSeen.size,
    screensMatched: screensMatched.size,
  };
}

// === Unbind ===
// Walks scope, finds text nodes with `characters` binding, removes it.
// mode = "ours" → only unbind bindings to variables in our COLLECTION_NAME
// mode = "all" → unbind ALL characters bindings regardless of source collection
async function runUnbind(scope, mode) {
  const scopeNodes = getScopeNodes(scope);
  mode = mode || "ours";

  // Build set of variable IDs in our collection (for "ours" mode)
  let ourVarIds = null;
  if (mode === "ours") {
    const collection = await findCollection();
    if (!collection) {
      return { unbound: 0, skipped: 0, fontFailed: 0, mode, note: "Collection 'App Strings' 없음 — 해제할 대상 0개" };
    }
    ourVarIds = new Set(collection.variableIds);
  }

  // Collect all text nodes in scope
  const allText = [];
  for (const n of scopeNodes) collectTextNodes(n, allText);

  let unbound = 0;
  let skipped = 0;
  let fontFailed = 0;

  for (const tn of allText) {
    const bound = tn.boundVariables && tn.boundVariables.characters;
    if (!bound) continue;

    // Filter by mode
    if (mode === "ours" && !ourVarIds.has(bound.id)) {
      skipped++;
      continue;
    }

    // Load font (required before mutation)
    try {
      const fonts = tn.fontName === figma.mixed
        ? tn.getRangeAllFontNames(0, tn.characters.length)
        : [tn.fontName];
      await Promise.all(fonts.map((f) => figma.loadFontAsync(f)));
    } catch (e) {
      console.warn("Font load failed for", tn.name, ":", e.message);
      fontFailed++;
      continue;
    }

    try {
      tn.setBoundVariable("characters", null);
      unbound++;
    } catch (e) {
      console.warn("Unbind failed for", tn.name, ":", e.message);
      fontFailed++;
    }
  }

  return { unbound, skipped, fontFailed, mode };
}
