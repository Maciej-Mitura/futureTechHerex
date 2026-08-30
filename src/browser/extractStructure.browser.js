export function extractStructureInBrowser(config) {
  const { url, viewport, maxTextLength, maxElements, minDimension } = config;

  const SKIP_TAGS = new Set([
    "script",
    "style",
    "noscript",
    "meta",
    "link",
    "head",
    "template",
    "iframe",
    "object",
    "embed",
    "svg",
    "path",
    "g",
    "defs",
    "clippath",
    "symbol",
    "use",
  ]);

  const ALWAYS_INCLUDE_TAGS = new Set([
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
    "p",
    "a",
    "button",
    "img",
    "input",
    "textarea",
    "select",
    "nav",
    "header",
    "footer",
    "main",
    "section",
    "article",
    "li",
  ]);

  const TEXT_PARENT_TAGS = new Set([
    "button",
    "a",
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
    "label",
    "option",
  ]);

  const LAYOUT_CONTAINER_TAGS = new Set([
    "div",
    "section",
    "main",
    "header",
    "footer",
    "nav",
    "article",
  ]);

  const CANDIDATE_SELECTOR = [
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
    "p",
    "span",
    "a",
    "button",
    "img",
    "input",
    "textarea",
    "select",
    "nav",
    "header",
    "footer",
    "main",
    "section",
    "article",
    "li",
    "div",
  ].join(",");

  function truncate(text) {
    const trimmed = text.replace(/\s+/g, " ").trim();
    if (trimmed.length <= maxTextLength) {
      return trimmed;
    }
    return trimmed.slice(0, maxTextLength) + "…";
  }

  function getDirectText(el) {
    let text = "";
    for (const node of Array.from(el.childNodes)) {
      if (node.nodeType === Node.TEXT_NODE) {
        text += node.textContent ?? "";
      }
    }
    return text.replace(/\s+/g, " ").trim();
  }

  function isTransparent(color) {
    return (
      color === "transparent" ||
      color === "rgba(0, 0, 0, 0)" ||
      color.endsWith(", 0)") ||
      color.endsWith(",0)")
    );
  }

  function collectStyles(el) {
    const style = window.getComputedStyle(el);
    return {
      display: style.display,
      position: style.position,
      color: style.color,
      backgroundColor: style.backgroundColor,
      fontSize: style.fontSize,
      fontWeight: style.fontWeight,
      fontFamily: style.fontFamily,
      textAlign: style.textAlign,
      borderRadius: style.borderRadius,
      paddingTop: style.paddingTop,
      paddingRight: style.paddingRight,
      paddingBottom: style.paddingBottom,
      paddingLeft: style.paddingLeft,
      marginTop: style.marginTop,
      marginRight: style.marginRight,
      marginBottom: style.marginBottom,
      marginLeft: style.marginLeft,
      gap: style.gap,
    };
  }

  function isInsideSkippedAncestor(el) {
    let node = el.parentElement;
    while (node) {
      if (SKIP_TAGS.has(node.tagName.toLowerCase())) {
        return true;
      }
      node = node.parentElement;
    }
    return false;
  }

  function isVisible(el, rect) {
    if (rect.width < minDimension || rect.height < minDimension) {
      return false;
    }

    const style = window.getComputedStyle(el);
    if (
      style.display === "none" ||
      style.visibility === "hidden" ||
      style.visibility === "collapse" ||
      Number.parseFloat(style.opacity) === 0
    ) {
      return false;
    }

    return true;
  }

  function hasVisualContainerStyle(el) {
    const style = window.getComputedStyle(el);
    const hasBackground = !isTransparent(style.backgroundColor);
    const hasBorder =
      style.borderTopWidth !== "0px" ||
      style.borderRightWidth !== "0px" ||
      style.borderBottomWidth !== "0px" ||
      style.borderLeftWidth !== "0px";
    const hasShadow = style.boxShadow !== "none";
    const hasRadius = style.borderRadius !== "0px" && style.borderRadius !== "";
    const hasPadding =
      style.paddingTop !== "0px" ||
      style.paddingRight !== "0px" ||
      style.paddingBottom !== "0px" ||
      style.paddingLeft !== "0px";

    return hasBackground || hasBorder || hasShadow || hasRadius || hasPadding;
  }

  function shouldIncludeDiv(el, rect) {
    const directText = getDirectText(el);
    if (directText.length > 0) {
      return true;
    }

    if (el.getAttribute("role")) {
      return true;
    }

    const visibleElementChildren = Array.from(el.children).filter(function (child) {
      const tag = child.tagName.toLowerCase();
      return !SKIP_TAGS.has(tag);
    });

    if (visibleElementChildren.length === 0) {
      return false;
    }

    if (visibleElementChildren.length === 1 && !hasVisualContainerStyle(el)) {
      return false;
    }

    if (hasVisualContainerStyle(el) && rect.width >= 40 && rect.height >= 24) {
      return true;
    }

    return visibleElementChildren.length >= 2 && rect.width >= 60 && rect.height >= 32;
  }

  function shouldIncludeSpan(el) {
    const parentTag = el.parentElement ? el.parentElement.tagName.toLowerCase() : "";
    if (TEXT_PARENT_TAGS.has(parentTag)) {
      return false;
    }

    const text = getDirectText(el) || (el.textContent ?? "").replace(/\s+/g, " ").trim();
    return text.length >= 2;
  }

  function shouldIncludeElement(el, rect) {
    const tag = el.tagName.toLowerCase();

    if (SKIP_TAGS.has(tag)) {
      return false;
    }

    if (isInsideSkippedAncestor(el)) {
      return false;
    }

    if (!isVisible(el, rect)) {
      return false;
    }

    if (tag === "img" && rect.width < 8 && rect.height < 8) {
      return false;
    }

    if (tag === "span") {
      return shouldIncludeSpan(el);
    }

    if (tag === "div") {
      return shouldIncludeDiv(el, rect);
    }

    return ALWAYS_INCLUDE_TAGS.has(tag);
  }

  function getElementText(el, tag) {
    if (tag === "input" || tag === "textarea" || tag === "select" || tag === "img") {
      return null;
    }

    // Layout containers: only direct text nodes, never aggregated descendant text.
    if (LAYOUT_CONTAINER_TAGS.has(tag)) {
      const directText = getDirectText(el);
      if (directText.length === 0) {
        return null;
      }
      return truncate(directText);
    }

    const text = (el.textContent ?? "").replace(/\s+/g, " ").trim();
    if (text.length === 0) {
      return null;
    }

    return truncate(text);
  }

  function getFormControlMetadata(el, tag) {
    if (tag !== "input" && tag !== "textarea" && tag !== "select") {
      return { name: null, checked: null, selected: null };
    }

    const name = el.name || el.getAttribute("name") || null;
    let checked = null;
    let selected = null;

    if (tag === "input") {
      const inputType = (el.type ?? "text").toLowerCase();
      if (inputType === "checkbox" || inputType === "radio") {
        checked = el.checked;
      }
    }

    if (tag === "select") {
      selected = el.selectedIndex >= 0;
    }

    return { name, checked, selected };
  }

  const elements = [];
  const candidates = document.querySelectorAll(CANDIDATE_SELECTOR);

  for (const el of Array.from(candidates)) {
    if (elements.length >= maxElements) {
      break;
    }

    const rect = el.getBoundingClientRect();
    if (!shouldIncludeElement(el, rect)) {
      continue;
    }

    const tag = el.tagName.toLowerCase();
    const role = el.getAttribute("role");
    const ariaLabel = el.getAttribute("aria-label");
    const formMeta = getFormControlMetadata(el, tag);

    elements.push({
      tag,
      text: getElementText(el, tag),
      role,
      ariaLabel,
      href: tag === "a" ? el.href || null : null,
      src: tag === "img" ? el.currentSrc || el.src || null : null,
      alt: tag === "img" ? el.alt || null : null,
      type: tag === "input" ? el.type || "text" : tag === "button" ? "button" : null,
      placeholder: tag === "input" || tag === "textarea" ? el.placeholder || null : null,
      name: formMeta.name,
      checked: formMeta.checked,
      selected: formMeta.selected,
      bounds: {
        x: Math.round(rect.x),
        y: Math.round(rect.y),
        width: Math.round(rect.width),
        height: Math.round(rect.height),
      },
      styles: collectStyles(el),
    });
  }

  return {
    url,
    viewport,
    document: {
      scrollWidth: document.documentElement.scrollWidth,
      scrollHeight: document.documentElement.scrollHeight,
    },
    elementCount: elements.length,
    elements,
  };
}
