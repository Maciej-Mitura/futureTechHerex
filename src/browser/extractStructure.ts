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

export type InteractionHint =
  | "navigation-link"
  | "carousel-next"
  | "carousel-previous"
  | "carousel-dot"
  | "menu-toggle"
  | "accordion-toggle"
  | "tab"
  | "modal-open"
  | "modal-close"
  | "unknown-button";

export interface ExtractedElement {
  tag: string;
  text: string | null;
  role: string | null;
  ariaLabel: string | null;
  title: string | null;
  href: string | null;
  src: string | null;
  alt: string | null;
  type: string | null;
  placeholder: string | null;
  name: string | null;
  id: string | null;
  ariaExpanded: string | null;
  ariaControls: string | null;
  ariaSelected: string | null;
  ariaHaspopup: string | null;
  dataState: string | null;
  interactionHint: InteractionHint | null;
  interactionGroup: string | null;
  checked: boolean | null;
  selected: boolean | null;
  bounds: ElementBounds;
  styles: ElementStyles;
}

export interface CarouselItem {
  src: string;
  alt: string | null;
}

export interface InteractionGroupControl {
  interactionHint: InteractionHint;
  text: string | null;
  ariaLabel: string | null;
  role: string | null;
}

export interface InteractionGroup {
  id: string;
  type: "carousel" | "tabs" | "accordion" | "menu" | "modal";
  items?: CarouselItem[];
  controls?: InteractionGroupControl[];
}

export interface PageStructure {
  url: string;
  viewport: { width: number; height: number };
  document: { scrollWidth: number; scrollHeight: number };
  elementCount: number;
  interactionCount: number;
  interactionHintCount: number;
  carouselCount: number;
  interactionGroups: InteractionGroup[];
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
