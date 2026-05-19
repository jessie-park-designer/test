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
    } else if (msg.type === "close") {
      figma.closePlugin();
    }
  } catch (e) {
    figma.ui.postMessage({ type: "error", message: String(e && e.message ? e.message : e) });
    console.error(e);
  }
};

// === Input Parsing ===
function parseInput(jsonString) {
  let data;
  try {
    data = JSON.parse(jsonString);
  } catch (e) {
    throw new Error("JSON 파싱 실패: " + e.message);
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
    let v = existingVars[row.id];
    if (!v) {
      v = figma.variables.createVariable(row.id, collection, "STRING");
      created++;
    } else {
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
