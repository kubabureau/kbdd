/* The linter: two checks esbuild does not make, a name used from nowhere and a
 * binding nobody reads.
 *
 * esbuild bundles the scripts and checks neither. Without a linter, an import
 * removed along with the function that needed it leaves `DATA is not defined`
 * in a path no test walks, and it reaches a browser.
 *
 * Nothing about style is enforced here. The house has a style and the diff shows
 * it; what a person cannot see by reading is whether a name resolves.
 */
import globals from "globals";
import tseslint from "typescript-eslint";

export default [
  { ignores: ["node_modules/**", "test-results/**", "playwright-report/**", "dist/**"] },
  {
    /* The specs are deliberately outside this: half of what they contain runs
       inside `page.evaluate`, where `document` and `window` are the ordinary
       globals and `no-undef` would report every one of them: linted as node
       code, they draw complaints about correct code by the hundred. */
    files: ["eslint.config.js", "shell/kbdd.js"],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: "module",
      globals: globals.node,
    },
    rules: {
      "no-undef": "error",
      "no-unused-vars": ["error", { args: "none", caughtErrors: "none" }],
    },
  },
  {
    /* TypeScript, ring by ring (ADR-0015). The same two checks, and one fewer:
       a name that resolves nowhere is the compiler's to report, and `no-undef`
       would call every type an undefined variable. */
    files: ["**/*.ts", "**/*.tsx"],
    languageOptions: { parser: tseslint.parser, ecmaVersion: 2023, sourceType: "module" },
    plugins: { "@typescript-eslint": tseslint.plugin },
    /* `ignoreRestSiblings`: taking a field out with `const { a, ...rest }` names
       the field to say it is dropped, and reading it would be the mistake. */
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { args: "none", caughtErrors: "none",
                                                      ignoreRestSiblings: true }],
    },
  },
  {
    /* A spec takes `test` from tests-e2e/words.ts, which makes the `ru` project
       Russian. Taken from Playwright itself it still runs in both projects, and
       the `ru` one quietly reads English. */
    files: ["tests-e2e/**/*.spec.ts"],
    rules: {
      "no-restricted-imports": ["error", { paths: [{ name: "@playwright/test", importNames: ["test"],
        message: "Take `test` from ./words.ts: it makes the `ru` project Russian." }] }],
    },
  },
  {
    /* The words of the interface live in core/words/ and reach a plane through
       `t()`. JSX text with a word in it, and a literal in an
       attribute a person sees or hears, are a string written past the dictionary.
       The glyphs `A−` and `A+` of the text-size buttons are written as
       expressions, not as JSX text. */
    files: ["templates/**/*.tsx"],
    rules: {
      "no-restricted-syntax": ["error",
        { selector: "JSXText[value=/\\p{L}/u]",
          message: "Text for a person goes through t(), not into the JSX: add a key to core/words/en.ts and ru.ts." },
        { selector: "JSXAttribute[name.name=/^(aria-label|title|placeholder|alt)$/] > Literal",
          message: "A label a person sees or hears goes through t(), not a literal: add a key to core/words/en.ts and ru.ts." },
      ],
    },
  },
];
