import assert from "node:assert/strict";

import {
  detectBrowserOnlyApiUsage,
  GeneratedCodeValidationError,
  validateGeneratedCode,
} from "./validateGeneratedCode.js";

function wrapComponent(body: string, extraImports = ""): string {
  return `import React from 'react';
import { View, Dimensions, useWindowDimensions } from 'react-native';
${extraImports}
export default function GeneratedScreen() {
  ${body}
  return <View />;
}
`;
}

function expectPass(snippet: string, extraImports = ""): void {
  const code = wrapComponent(snippet, extraImports);
  assert.doesNotThrow(() => validateGeneratedCode(code), `Expected pass: ${snippet}`);
  assert.equal(detectBrowserOnlyApiUsage(code), null, `Expected no browser API hit: ${snippet}`);
}

function expectFail(snippet: string, extraImports = ""): void {
  const code = wrapComponent(snippet, extraImports);
  assert.throws(
    () => validateGeneratedCode(code),
    (error: unknown) => error instanceof GeneratedCodeValidationError,
    `Expected validation failure: ${snippet}`,
  );
  assert.notEqual(
    detectBrowserOnlyApiUsage(code),
    null,
    `Expected browser API detection: ${snippet}`,
  );
}

expectPass("const width = Dimensions.get('window').width;");
expectPass('const height = Dimensions.get("window").height;');
expectPass("const { width, height } = useWindowDimensions();");
expectPass("// full window overlay sizing is handled via flex");

expectFail("const w = window.innerWidth;");
expectFail("const href = window.location.href;");
expectFail("const el = document.querySelector('#test');");
expectFail("const body = document.body;");
expectFail("const isBrowser = typeof window !== 'undefined';");
expectFail("const w = globalThis.window;");
expectFail("const d = globalThis.document;");
expectFail("const value = localStorage.getItem('x');");
expectFail("sessionStorage.setItem('x', 'y');");

console.log("validateGeneratedCode tests passed.");
