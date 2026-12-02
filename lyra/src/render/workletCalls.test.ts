/**
 * The worklet directive audit — the repo-wide guard for the crash `EffectsLayer.tsx` shipped.
 *
 * # The bug this exists to catch
 *
 * A Reanimated worklet runs on the UI runtime, a second JS VM with no module graph: a value
 * captured into one is copied, and a *function* captured into one is not callable there. Calling
 * it throws `Tried to synchronously call a non-worklet function` the first time the worklet
 * evaluates — which, for a `useDerivedValue`, is the frame its component mounts.
 *
 * That failure is invisible to every other check this repository has. `tsc` sees an ordinary call
 * to an ordinary function; `node --test` never loads a Skia component, and even if it did, the
 * `'worklet'` directive is a bare string expression that `tsx` strips. Phase 9 milestone 2
 * (`b9d55cd`) shipped exactly that: `burstAt` in `EffectsLayer.tsx`, called from the two
 * `useDerivedValue`s that draw a slot's ring and its sparks, with no directive. Every test passed
 * and the app red-boxed about a second after Play — the layer mounting, not anything the player
 * did.
 *
 * # Why the scan is an AST walk and not a regex
 *
 * The neighbouring scans in `bursts.test.ts`, `breakStar.test.ts` and `carousel.test.ts` match
 * text, which is right for the one claim each of them makes. It is wrong for this one: finding a
 * function's body by counting braces hits the `{` of a destructured parameter or of an object
 * return type first, and a regex prototype of this check duly reported `breakStarFrame` and
 * `sparkOffset` as plain functions when both carry the directive. `typescript` is already a
 * devDependency, so the honest version parses the same source `tsc` typechecks.
 *
 * # What is checked, and the two things it deliberately does not check
 *
 * Every function passed to `useDerivedValue`, `useAnimatedStyle`, `useAnimatedReaction` or
 * `useFrameCallback` is walked, and each identifier *called* from its body must be either
 *
 * - declared inside the worklet itself (compiled into its body, so reachable), or
 * - a function whose every declaration — in this file, or in the module it is imported from —
 *   carries the directive.
 *
 * Numbers, strings and records captured by value are fine and are not looked at, because that is
 * the whole point of the pattern `bursts.ts` documents: a lookup table of numbers is safe where a
 * call to `hitRadiusPxFor` is not. Calls through a property (`Math.max`, `bursts.value.push`) are
 * not identifier calls and are ignored; only a bare identifier can name a captured function.
 */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, test } from 'node:test';

import ts from 'typescript';

/** `lyra/`, resolved from this module's URL. */
const ROOT = fileURLToPath(new URL('../..', import.meta.url));

/** The hooks whose function arguments become worklets. `useAnimatedReaction` takes two. */
const WORKLET_HOOKS = new Set([
  'useDerivedValue',
  'useAnimatedStyle',
  'useAnimatedReaction',
  'useFrameCallback',
]);

/* -------------------------------------------------------------------------- */
/* Parsing                                                                    */
/* -------------------------------------------------------------------------- */

const parsed = new Map<string, ts.SourceFile>();

function parse(file: string): ts.SourceFile {
  const cached = parsed.get(file);
  if (cached) return cached;

  const source = ts.createSourceFile(
    file,
    readFileSync(file, 'utf8'),
    ts.ScriptTarget.Latest,
    true,
    file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  parsed.set(file, source);
  return source;
}

/** Every `.ts`/`.tsx` under `src/` and `app/`, tests and declarations excluded, as absolute paths. */
function sourceFiles(): readonly string[] {
  const files: string[] = [];
  const walk = (directory: string): void => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (
        /\.tsx?$/.test(entry.name) &&
        !/\.test\.tsx?$/.test(entry.name) &&
        !/\.d\.ts$/.test(entry.name)
      ) {
        files.push(path);
      }
    }
  };
  walk(join(ROOT, 'src'));
  walk(join(ROOT, 'app'));
  return files.sort();
}

/** The specifier a call's callee names, when the callee is a bare identifier. */
function calledName(call: ts.CallExpression): string | null {
  return ts.isIdentifier(call.expression) ? call.expression.text : null;
}

/**
 * Whether a function-like node opens with the `'worklet'` directive.
 *
 * The same test the Babel plugin makes: the *first statement* of the body must be a string
 * expression. A directive anywhere else in the body does nothing, so checking the whole body
 * would pass a function the plugin does not workletize.
 */
function isWorklet(node: ts.FunctionLikeDeclaration): boolean {
  const body = node.body;
  if (!body || !ts.isBlock(body)) return false;
  const [first] = body.statements;
  return (
    first !== undefined &&
    ts.isExpressionStatement(first) &&
    ts.isStringLiteralLike(first.expression) &&
    first.expression.text === 'worklet'
  );
}

/** The identifiers a binding name introduces, destructuring included. */
function boundNames(name: ts.BindingName, out: Set<string>): void {
  if (ts.isIdentifier(name)) {
    out.add(name.text);
    return;
  }
  for (const element of name.elements) {
    if (ts.isBindingElement(element)) boundNames(element.name, out);
  }
}

/**
 * Every function declared anywhere in a file, by name, with its directive status.
 *
 * A name may appear more than once (a helper inside two components, say). All declarations are
 * kept so the check can demand that *every* one is a worklet: a name that is a worklet in one
 * place and a plain function in another is a trap whether or not this scan can tell which one a
 * given worklet closes over.
 */
function functionsIn(source: ts.SourceFile): Map<string, { worklet: boolean; line: number }[]> {
  const found = new Map<string, { worklet: boolean; line: number }[]>();

  const record = (name: string, node: ts.FunctionLikeDeclaration): void => {
    const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
    const entries = found.get(name) ?? [];
    entries.push({ worklet: isWorklet(node), line });
    found.set(name, entries);
  };

  const visit = (node: ts.Node): void => {
    if (ts.isFunctionDeclaration(node) && node.name) record(node.name.text, node);
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
      const initializer = node.initializer;
      if (ts.isArrowFunction(initializer) || ts.isFunctionExpression(initializer)) {
        record(node.name.text, initializer);
      }
    }
    ts.forEachChild(node, visit);
  };

  visit(source);
  return found;
}

const functionsByFile = new Map<string, ReturnType<typeof functionsIn>>();

function functionsOf(file: string) {
  const cached = functionsByFile.get(file);
  if (cached) return cached;
  const computed = functionsIn(parse(file));
  functionsByFile.set(file, computed);
  return computed;
}

/** The file a module specifier names, or `null` for a package or a path that does not exist. */
function resolveSpecifier(fromFile: string, specifier: string): string | null {
  const base = specifier.startsWith('@/')
    ? join(ROOT, 'src', specifier.slice(2))
    : specifier.startsWith('.')
      ? resolve(dirname(fromFile), specifier)
      : null;
  if (base === null) return null;

  for (const candidate of [`${base}.ts`, `${base}.tsx`, join(base, 'index.ts'), join(base, 'index.tsx')]) {
    try {
      readFileSync(candidate);
      return candidate;
    } catch {
      continue;
    }
  }
  return null;
}

/** The module each bare identifier in a file is imported from, for the `./x` and `@/x` forms. */
function importsIn(source: ts.SourceFile, file: string): Map<string, string> {
  const imports = new Map<string, string>();

  for (const statement of source.statements) {
    if (!ts.isImportDeclaration(statement)) continue;
    if (!ts.isStringLiteral(statement.moduleSpecifier)) continue;
    // A type-only import cannot name a value a worklet calls, so its entries are skipped and the
    // name simply resolves to nothing — which the caller treats as "not our business".
    if (statement.importClause?.isTypeOnly) continue;
    const named = statement.importClause?.namedBindings;
    if (!named || !ts.isNamedImports(named)) continue;

    const target = resolveSpecifier(file, statement.moduleSpecifier.text);
    if (target === null) continue;

    for (const element of named.elements) {
      // `import type { X }` inside a value import list.
      if (element.isTypeOnly) continue;
      imports.set(element.name.text, target);
    }
  }

  return imports;
}

const importsByFile = new Map<string, Map<string, string>>();

function importsOf(file: string): Map<string, string> {
  const cached = importsByFile.get(file);
  if (cached) return cached;
  const source = parse(file);
  const computed = importsIn(source, file);
  importsByFile.set(file, computed);
  return computed;
}

/* -------------------------------------------------------------------------- */
/* The scan                                                                   */
/* -------------------------------------------------------------------------- */

type Violation = { file: string; line: number; hook: string; name: string; why: string };

/** Every worklet callback in a file: the node, and the hook it was passed to. */
function workletCallbacks(source: ts.SourceFile): { hook: string; node: ts.FunctionLikeDeclaration }[] {
  const callbacks: { hook: string; node: ts.FunctionLikeDeclaration }[] = [];

  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
      const hook = node.expression.text;
      if (WORKLET_HOOKS.has(hook)) {
        for (const argument of node.arguments) {
          if (ts.isArrowFunction(argument) || ts.isFunctionExpression(argument)) {
            callbacks.push({ hook, node: argument });
          }
        }
      }
    }
    ts.forEachChild(node, visit);
  };

  visit(source);
  return callbacks;
}

/** Names a worklet declares for itself: parameters and local bindings, destructuring included. */
function localsOf(callback: ts.FunctionLikeDeclaration): Set<string> {
  const locals = new Set<string>();
  for (const parameter of callback.parameters) boundNames(parameter.name, locals);

  const visit = (node: ts.Node): void => {
    if (ts.isVariableDeclaration(node)) boundNames(node.name, locals);
    if ((ts.isFunctionDeclaration(node) || ts.isClassDeclaration(node)) && node.name) {
      locals.add(node.name.text);
    }
    if (ts.isCatchClause(node) && node.variableDeclaration) {
      boundNames(node.variableDeclaration.name, locals);
    }
    ts.forEachChild(node, visit);
  };

  if (callback.body) visit(callback.body as ts.Node);
  return locals;
}

/** How a called identifier resolves, or `null` when it is nothing this scan can see. */
function resolveCalled(
  name: string,
  file: string,
): { status: 'worklet' | 'plain' | 'unknown'; where: string; line: number } {
  const local = functionsOf(file).get(name);
  if (local) {
    const plain = local.filter(entry => !entry.worklet);
    return plain.length === 0
      ? { status: 'worklet', where: file, line: local[0].line }
      : { status: 'plain', where: file, line: plain[0].line };
  }

  const module = importsOf(file).get(name);
  if (module === undefined) return { status: 'unknown', where: file, line: 0 };

  const imported = functionsOf(module).get(name);
  if (!imported) return { status: 'unknown', where: module, line: 0 };

  const plain = imported.filter(entry => !entry.worklet);
  return plain.length === 0
    ? { status: 'worklet', where: module, line: imported[0].line }
    : { status: 'plain', where: module, line: plain[0].line };
}

/** Every plain function called from a worklet in one file. */
function violationsIn(file: string): Violation[] {
  const source = parse(file);
  const violations: Violation[] = [];
  const shown = relative(ROOT, file);

  for (const { hook, node } of workletCallbacks(source)) {
    const locals = localsOf(node);
    const hookLine = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;

    const visit = (child: ts.Node): void => {
      if (ts.isCallExpression(child)) {
        const name = calledName(child);
        // A local is compiled into the worklet's own body, so it is reachable there.
        if (name !== null && !locals.has(name)) {
          const found = resolveCalled(name, file);
          if (found.status === 'plain') {
            violations.push({
              file: shown,
              line: hookLine,
              hook,
              name,
              why: `declared without 'worklet' at ${relative(ROOT, found.where)}:${found.line}`,
            });
          }
        }
      }
      ts.forEachChild(child, visit);
    };

    if (node.body) visit(node.body as ts.Node);
  }

  return violations;
}

const FILES = sourceFiles();
const VIOLATIONS = FILES.flatMap(violationsIn);

describe('every function a worklet calls is itself a worklet', () => {
  test('the scan sees real worklets, so a clean result means something', () => {
    // A parser or a path that broke would report zero callbacks and pass silently — the exact
    // shape of the bug this file exists for. `EffectsLayer` alone mounts three; the menu and the
    // HUD add a dozen more.
    const callbacks = FILES.reduce((total, file) => total + workletCallbacks(parse(file)).length, 0);
    assert.ok(FILES.length >= 100, `the walk found ${FILES.length} source files; it is looking at the wrong tree`);
    assert.ok(callbacks >= 30, `the scan found ${callbacks} worklet callbacks; the hook detection is broken`);
  });

  test('the two derived values that crashed the app are scanned', () => {
    // The regression itself, named: `EffectsLayer.tsx` calls `burstAt` from both of its slot
    // worklets. If the scan ever stops seeing that component, it has stopped guarding the bug.
    const layer = join(ROOT, 'src', 'render', 'effects', 'EffectsLayer.tsx');
    assert.ok(FILES.includes(layer), 'the walk missed EffectsLayer.tsx');
    const callbacks = workletCallbacks(parse(layer));
    assert.ok(callbacks.length >= 3, `EffectsLayer.tsx has ${callbacks.length} worklet callbacks; expected at least 3`);
  });

  test("no worklet calls a plain function, which throws on the UI runtime", () => {
    assert.deepEqual(
      VIOLATIONS.map(v => `${v.file}:${v.line} ${v.hook} calls ${v.name}() — ${v.why}`),
      [],
      'a worklet calls a function with no \'worklet\' directive; it works under tsx and throws on the device',
    );
  });
});
