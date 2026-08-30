import type { Page } from "playwright";

import { extractStructureInBrowser } from "./extractStructure.browser.js";

export interface ElementBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ElementStyles {
  display: string;
  position: string;
  color: string;
  backgroundColor: string;
  fontSize: string;
  fontWeight: string;
  fontFamily: string;
  textAlign: string;
  borderRadius: string;
  paddingTop: string;
  paddingRight: string;
  paddingBottom: string;
  paddingLeft: string;
  marginTop: string;
  marginRight: string;
  marginBottom: string;
  marginLeft: string;
  gap: string;
}

export interface ExtractedElement {
  tag: string;
  text: string | null;
  role: string | null;
  ariaLabel: string | null;
  href: string | null;
  src: string | null;
  alt: string | null;
  type: string | null;
  placeholder: string | null;
  name: string | null;
  checked: boolean | null;
  selected: boolean | null;
  bounds: ElementBounds;
  styles: ElementStyles;
}

export interface PageStructure {
  url: string;
  viewport: { width: number; height: number };
  document: { scrollWidth: number; scrollHeight: number };
  elementCount: number;
  elements: ExtractedElement[];
}

const MAX_TEXT_LENGTH = 400;
const MAX_ELEMENTS = 600;
const MIN_DIMENSION = 2;

export async function extractStructure(
  page: Page,
  url: string,
  viewport: { width: number; height: number },
): Promise<PageStructure> {
  return page.evaluate(extractStructureInBrowser, {
    url,
    viewport,
    maxTextLength: MAX_TEXT_LENGTH,
    maxElements: MAX_ELEMENTS,
    minDimension: MIN_DIMENSION,
  });
}
