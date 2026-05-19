// App Strings Language Toggle — Figma Widget
// Drop this widget inside a Section. Tapping KR / CN sets the
// variable mode (App Strings collection) on every direct frame
// child of that Section.

const { widget } = figma;
const { AutoLayout, Text, useSyncedState } = widget;

const COLLECTION_NAME = "App Strings";
const MODES = ["KR", "CN"] as const;
type Lang = (typeof MODES)[number];

function LanguageToggle() {
  const [active, setActive] = useSyncedState<Lang>("active", "KR");
  const [status, setStatus] = useSyncedState<string>("status", "");

  async function apply(lang: Lang) {
    setStatus("적용 중…");
    try {
      const self = findSelf();
      if (!self) {
        setStatus("위젯을 먼저 선택하세요");
        return;
      }

      const section = findSectionAncestor(self);
      if (!section) {
        setStatus("Section 안에 배치하세요");
        return;
      }

      const collection = await findAppStringsCollection(section);
      if (!collection) {
        setStatus('"' + COLLECTION_NAME + '" 컬렉션 못 찾음');
        return;
      }

      const mode = collection.modes.find((m) => m.name === lang);
      if (!mode) {
        setStatus(lang + " 모드 없음");
        return;
      }

      let applied = 0;
      let failed = 0;
      for (const child of section.children) {
        if (
          child.type === "FRAME" ||
          child.type === "COMPONENT" ||
          child.type === "COMPONENT_SET" ||
          child.type === "INSTANCE"
        ) {
          try {
            (child as FrameNode).setExplicitVariableModeForCollection(
              collection,
              mode.modeId
            );
            applied++;
          } catch (_e) {
            failed++;
          }
        }
      }

      setActive(lang);
      if (applied === 0 && failed === 0) {
        setStatus("Section에 프레임 없음");
      } else if (failed > 0) {
        setStatus(applied + "개 적용 (" + failed + "개 실패)");
      } else {
        setStatus(applied + "개 프레임 → " + lang);
      }
    } catch (e) {
      const msg = e && (e as Error).message ? (e as Error).message : String(e);
      setStatus("오류: " + msg);
    }
  }

  return (
    <AutoLayout
      direction="vertical"
      padding={12}
      spacing={8}
      cornerRadius={12}
      fill="#FFFFFF"
      stroke="#E5E5E5"
      effect={{
        type: "drop-shadow",
        color: { r: 0, g: 0, b: 0, a: 0.08 },
        offset: { x: 0, y: 2 },
        blur: 8,
      }}
    >
      <Text fontSize={11} fill="#666666" fontWeight={500}>
        App Strings
      </Text>
      <AutoLayout
        direction="horizontal"
        spacing={4}
        padding={4}
        fill="#F4F4F4"
        cornerRadius={8}
      >
        {MODES.map((lang) => {
          const isActive = active === lang;
          return (
            <AutoLayout
              key={lang}
              padding={{ vertical: 8, horizontal: 20 }}
              cornerRadius={6}
              fill={isActive ? "#FFFFFF" : "#F4F4F4"}
              stroke={isActive ? "#E0E0E0" : { r: 0, g: 0, b: 0, a: 0 }}
              onClick={() => apply(lang)}
              hoverStyle={isActive ? undefined : { fill: "#EAEAEA" }}
            >
              <Text
                fontSize={14}
                fontWeight={isActive ? 600 : 400}
                fill={isActive ? "#111111" : "#666666"}
              >
                {lang}
              </Text>
            </AutoLayout>
          );
        })}
      </AutoLayout>
      {status ? (
        <Text fontSize={10} fill="#999999">
          {status}
        </Text>
      ) : null}
    </AutoLayout>
  );
}

// Locate the widget's own node. Strategy:
//   1. Look in the current selection for a widget of our manifest id.
//   2. If exactly one widget of our id exists on the page, use it.
// Clicking a widget's interactive UI generally selects the widget,
// so (1) covers the typical case. (2) covers the cold-start case.
function findSelf(): WidgetNode | null {
  const myId = figma.widgetId;
  const fromSelection = figma.currentPage.selection.find(
    (n) => n.type === "WIDGET" && (n as WidgetNode).widgetId === myId
  );
  if (fromSelection) return fromSelection as WidgetNode;

  const all = figma.currentPage.findAll(
    (n) => n.type === "WIDGET" && (n as WidgetNode).widgetId === myId
  ) as WidgetNode[];
  if (all.length === 1) return all[0];

  return null;
}

function findSectionAncestor(node: BaseNode): SectionNode | null {
  let cur: BaseNode | null = node.parent;
  while (cur) {
    if (cur.type === "SECTION") return cur as SectionNode;
    cur = cur.parent;
  }
  return null;
}

// Locate the "App Strings" collection regardless of whether it lives in this
// file (local) or is referenced as a library import (remote).
//
// Pasted-from-another-file case: the new file has no local App Strings
// collection, but pasted frames still carry bound variables pointing at the
// remote collection. Strategy:
//   1. Walk the section's frame children. For each, read
//      `inferredVariables` / `resolvedVariableModes` / `boundVariables` and
//      resolve any variable found → its parent collection. Match by name.
//   2. Fall back to local collections (original-file workflow).
async function findAppStringsCollection(
  section: SectionNode
): Promise<VariableCollection | null> {
  const seenCollectionIds = new Set<string>();

  async function checkCollectionId(
    id: string
  ): Promise<VariableCollection | null> {
    if (seenCollectionIds.has(id)) return null;
    seenCollectionIds.add(id);
    try {
      const c = await figma.variables.getVariableCollectionByIdAsync(id);
      if (c && c.name === COLLECTION_NAME) return c;
    } catch (_e) {
      // ignore — id may be stale
    }
    return null;
  }

  // Path A: scan resolvedVariableModes on each frame in the section.
  // This is the fastest hit when the frame has any mode resolved for App Strings.
  for (const child of section.children) {
    const resolved =
      "resolvedVariableModes" in child
        ? (child as FrameNode).resolvedVariableModes
        : null;
    if (!resolved) continue;
    for (const collectionId of Object.keys(resolved)) {
      const hit = await checkCollectionId(collectionId);
      if (hit) return hit;
    }
  }

  // Path B: walk into each frame, find any node with boundVariables, resolve
  // the variable → collection. Covers the case where modes aren't explicitly
  // resolved on the frame itself but the bindings point at App Strings.
  for (const child of section.children) {
    const hit = await scanBoundVariables(child, checkCollectionId);
    if (hit) return hit;
  }

  // Path C: local collections (original-file workflow).
  const locals = await figma.variables.getLocalVariableCollectionsAsync();
  return locals.find((c) => c.name === COLLECTION_NAME) || null;
}

async function scanBoundVariables(
  root: BaseNode,
  check: (collectionId: string) => Promise<VariableCollection | null>
): Promise<VariableCollection | null> {
  const stack: BaseNode[] = [root];
  let budget = 500; // hard cap on nodes scanned to keep click responsive
  while (stack.length > 0 && budget-- > 0) {
    const n = stack.pop()!;
    const bv = (n as SceneNode).boundVariables as
      | { [key: string]: unknown }
      | undefined;
    if (bv) {
      for (const key in bv) {
        const entry = bv[key];
        const list = Array.isArray(entry) ? entry : [entry];
        for (const ref of list) {
          const id =
            ref && typeof ref === "object" && "id" in (ref as object)
              ? (ref as { id?: string }).id
              : undefined;
          if (!id) continue;
          try {
            const v = await figma.variables.getVariableByIdAsync(id);
            if (!v) continue;
            const hit = await check(v.variableCollectionId);
            if (hit) return hit;
          } catch (_e) {
            // ignore
          }
        }
      }
    }
    if ("children" in n) {
      for (const c of (n as ChildrenMixin).children) stack.push(c);
    }
  }
  return null;
}

widget.register(LanguageToggle);
