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

  const ANCHOR_WRAPPER_CHILD_TAGS = new Set(["button", "div", "span"]);
  const ALLOWED_LINK_PROTOCOLS = new Set(["http:", "https:", "mailto:", "tel:"]);
  const INTERACTIVE_TAGS = new Set(["button", "a", "input", "select", "textarea"]);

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
    '[role="button"]',
    '[role="tab"]',
    '[tabindex]:not([tabindex="-1"])',
  ].join(",");

  const groupIdByContainer = new WeakMap();
  const containerByGroupId = new Map();
  let carouselCounter = 0;
  let tabCounter = 0;
  let accordionCounter = 0;
  let menuCounter = 0;
  let modalCounter = 0;

  function resolveAbsoluteUrl(rawHref, baseUrl) {
    if (!rawHref) {
      return null;
    }

    const trimmed = rawHref.trim();
    if (trimmed.length === 0 || trimmed.startsWith("#")) {
      return null;
    }

    const lower = trimmed.toLowerCase();
    if (
      lower.startsWith("javascript:") ||
      lower.startsWith("data:") ||
      lower.startsWith("vbscript:")
    ) {
      return null;
    }

    try {
      const resolved = new URL(trimmed, baseUrl);
      if (!ALLOWED_LINK_PROTOCOLS.has(resolved.protocol)) {
        return null;
      }
      return resolved.href;
    } catch {
      return null;
    }
  }

  function getAnchorElement(el) {
    if (el.tagName.toLowerCase() === "a" && el.hasAttribute("href")) {
      return el;
    }

    return el.closest("a[href]");
  }

  function getInteractionDestination(el, baseUrl) {
    const anchor = getAnchorElement(el);
    if (!anchor) {
      return null;
    }

    return resolveAbsoluteUrl(anchor.getAttribute("href"), baseUrl);
  }

  function isAnchorWrapperOnly(anchorEl) {
    const children = Array.from(anchorEl.children).filter(function (child) {
      const tag = child.tagName.toLowerCase();
      return !SKIP_TAGS.has(tag);
    });

    if (children.length !== 1) {
      return false;
    }

    return ANCHOR_WRAPPER_CHILD_TAGS.has(children[0].tagName.toLowerCase());
  }

  function isInsideAnchorWrapper(el) {
    const anchor = el.closest("a[href]");
    if (!anchor || anchor === el) {
      return false;
    }

    return isAnchorWrapperOnly(anchor);
  }

  function normalizeText(value) {
    return (value ?? "").replace(/\s+/g, " ").trim().toLowerCase();
  }

  function getAccessibleName(el) {
    return normalizeText(
      el.getAttribute("aria-label") ||
        el.getAttribute("title") ||
        el.getAttribute("aria-labelledby") ||
        el.textContent?.slice(0, 120) ||
        "",
    );
  }

  function isInteractiveCandidate(el, tag, role) {
    if (INTERACTIVE_TAGS.has(tag)) {
      return true;
    }

    if (role === "button" || role === "tab" || role === "menuitem") {
      return true;
    }

    const tabindex = el.getAttribute("tabindex");
    return tabindex !== null && tabindex !== "-1";
  }

  function classifyInteractionHint(el, tag, role, href) {
    if (href) {
      return "navigation-link";
    }

    const name = getAccessibleName(el);
    const ariaExpanded = el.getAttribute("aria-expanded");
    const ariaControls = el.getAttribute("aria-controls");
    const ariaSelected = el.getAttribute("aria-selected");
    const ariaHaspopup = el.getAttribute("aria-haspopup");
    const dataState = el.getAttribute("data-state");

    if (role === "tab" || ariaSelected !== null) {
      return "tab";
    }

    if (
      /next|forward|arrow\s*right|slide\s*next|go\s*forward/.test(name) ||
      el.getAttribute("data-action") === "next"
    ) {
      if (!/next\s*page|page\s*next|go\s*to\s*next\s*page/.test(name)) {
        return "carousel-next";
      }
    }

    if (
      /prev|previous|back|arrow\s*left|slide\s*prev|go\s*back/.test(name) ||
      el.getAttribute("data-action") === "prev"
    ) {
      if (!/previous\s*page|page\s*prev/.test(name)) {
        return "carousel-previous";
      }
    }

    if (/dot|pagination|indicator|bullet|slide\s*\d/.test(name)) {
      return "carousel-dot";
    }

    if (/close|dismiss|cancel|hide|understand|got it|ok/.test(name) && (tag === "button" || role === "button")) {
      if (el.closest('[role="dialog"], [class*="modal"], [class*="overlay"], [class*="popup"]')) {
        return "modal-close";
      }
      return "modal-close";
    }

    if (/open|show|launch|view/.test(name) && (ariaHaspopup || dataState === "closed")) {
      return "modal-open";
    }

    if (
      /menu|hamburger|navigation toggle|toggle menu|open menu/.test(name) ||
      (ariaExpanded !== null && ariaControls && /menu|nav|drawer|sidebar/.test(name))
    ) {
      return "menu-toggle";
    }

    if (
      /accordion|collapse|expand|show more|read more|toggle section/.test(name) ||
      (ariaExpanded !== null && ariaControls && tag !== "a")
    ) {
      return "accordion-toggle";
    }

    if (tag === "button" || role === "button" || (tag === "input" && el.type === "button")) {
      return "unknown-button";
    }

    return null;
  }

  function isLikelyCarouselContainer(el) {
    const classId = `${el.className || ""} ${el.id || ""}`.toLowerCase();
    if (/carousel|slider|swiper|gallery|slideshow|splide|glide/.test(classId)) {
      return true;
    }

    const roleDesc = (el.getAttribute("aria-roledescription") || "").toLowerCase();
    if (roleDesc.includes("carousel") || roleDesc.includes("slide")) {
      return true;
    }

    return el.hasAttribute("data-carousel") || el.hasAttribute("data-slider");
  }

  function isLikelyTabContainer(el) {
    const classId = `${el.className || ""} ${el.id || ""}`.toLowerCase();
    return (
      el.getAttribute("role") === "tablist" ||
      /tablist|tabs|tab-group/.test(classId) ||
      el.querySelector('[role="tab"]') !== null
    );
  }

  function isLikelyAccordionContainer(el) {
    const classId = `${el.className || ""} ${el.id || ""}`.toLowerCase();
    return /accordion|collapsible|expandable/.test(classId);
  }

  function isLikelyMenuContainer(el) {
    const classId = `${el.className || ""} ${el.id || ""}`.toLowerCase();
    return (
      el.getAttribute("role") === "menu" ||
      el.getAttribute("role") === "navigation" ||
      /mobile-menu|nav-menu|hamburger|drawer/.test(classId)
    );
  }

  function isLikelyModalContainer(el) {
    const classId = `${el.className || ""} ${el.id || ""}`.toLowerCase();
    const role = el.getAttribute("role");
    return role === "dialog" || role === "alertdialog" || /modal|lightbox|popup|overlay/.test(classId);
  }

  function getOrCreateGroupId(container, type) {
    if (!container) {
      return null;
    }

    if (groupIdByContainer.has(container)) {
      return groupIdByContainer.get(container);
    }

    let id;
    if (type === "carousel") {
      carouselCounter += 1;
      id = `carousel-${carouselCounter}`;
    } else if (type === "tabs") {
      tabCounter += 1;
      id = `tab-group-${tabCounter}`;
    } else if (type === "accordion") {
      accordionCounter += 1;
      id = `accordion-${accordionCounter}`;
    } else if (type === "menu") {
      menuCounter += 1;
      id = `menu-${menuCounter}`;
    } else {
      modalCounter += 1;
      id = `modal-${modalCounter}`;
    }

    groupIdByContainer.set(container, id);
    containerByGroupId.set(id, container);
    return id;
  }

  function findInteractionContainer(el, hint) {
    if (!hint) {
      return null;
    }

    if (hint.startsWith("carousel-")) {
      return (
        el.closest(
          '[class*="carousel"], [class*="slider"], [class*="swiper"], [class*="gallery"], [data-carousel], [data-slider], [role="region"]',
        ) || el.parentElement
      );
    }

    if (hint === "tab") {
      return el.closest('[role="tablist"], [class*="tab"]') || el.parentElement;
    }

    if (hint === "accordion-toggle") {
      return (
        el.closest('[class*="accordion"], [class*="collapsible"], section, article') ||
        el.parentElement
      );
    }

    if (hint === "menu-toggle") {
      return el.closest("nav, header, [role='navigation'], [class*='menu']") || el.parentElement;
    }

    if (hint === "modal-open" || hint === "modal-close") {
      return (
        el.closest('[role="dialog"], [class*="modal"], [class*="overlay"], [class*="lightbox"]') ||
        document.body
      );
    }

    return null;
  }

  function resolveInteractionGroup(el, hint) {
    if (!hint || hint === "navigation-link" || hint === "unknown-button") {
      return null;
    }

    const container = findInteractionContainer(el, hint);
    if (!container) {
      return null;
    }

    if (hint.startsWith("carousel-") || isLikelyCarouselContainer(container)) {
      return getOrCreateGroupId(container, "carousel");
    }

    if (hint === "tab" || isLikelyTabContainer(container)) {
      return getOrCreateGroupId(container, "tabs");
    }

    if (hint === "accordion-toggle" || isLikelyAccordionContainer(container)) {
      return getOrCreateGroupId(container, "accordion");
    }

    if (hint === "menu-toggle" || isLikelyMenuContainer(container)) {
      return getOrCreateGroupId(container, "menu");
    }

    if (hint === "modal-open" || hint === "modal-close" || isLikelyModalContainer(container)) {
      return getOrCreateGroupId(container, "modal");
    }

    return null;
  }

  function collectCarouselItems(container) {
    const items = [];
    const seen = new Set();
    const images = container.querySelectorAll("img[src], img[data-src], source[srcset]");

    for (const img of Array.from(images)) {
      let src = img.currentSrc || img.src || img.getAttribute("data-src");
      if (!src && img.tagName.toLowerCase() === "source") {
        src = (img.getAttribute("srcset") || "").split(",")[0]?.trim().split(" ")[0] || null;
      }

      if (!src) {
        continue;
      }

      const resolved = resolveAbsoluteUrl(src, url);
      if (!resolved || seen.has(resolved)) {
        continue;
      }

      seen.add(resolved);
      items.push({
        src: resolved,
        alt: img.alt || img.getAttribute("aria-label") || null,
      });
    }

    return items;
  }

  function buildInteractionGroups(elements) {
    const groups = new Map();

    for (const element of elements) {
      if (!element.interactionGroup || !element.interactionHint) {
        continue;
      }

      if (!groups.has(element.interactionGroup)) {
        let type = "modal";
        if (element.interactionGroup.startsWith("carousel-")) {
          type = "carousel";
        } else if (element.interactionGroup.startsWith("tab-group-")) {
          type = "tabs";
        } else if (element.interactionGroup.startsWith("accordion-")) {
          type = "accordion";
        } else if (element.interactionGroup.startsWith("menu-")) {
          type = "menu";
        }

        groups.set(element.interactionGroup, {
          id: element.interactionGroup,
          type,
          items: [],
          controls: [],
        });
      }

      const group = groups.get(element.interactionGroup);
      group.controls.push({
        interactionHint: element.interactionHint,
        text: element.text,
        ariaLabel: element.ariaLabel,
        role: element.role,
      });
    }

    for (const [groupId, container] of containerByGroupId.entries()) {
      if (!groupId.startsWith("carousel-")) {
        continue;
      }

      const items = collectCarouselItems(container);
      if (items.length === 0) {
        continue;
      }

      if (!groups.has(groupId)) {
        groups.set(groupId, {
          id: groupId,
          type: "carousel",
          items,
          controls: [],
        });
      } else {
        groups.get(groupId).items = items;
      }
    }

    const carouselContainers = document.querySelectorAll(
      '[class*="carousel"], [class*="slider"], [class*="swiper"], [class*="gallery"], [data-carousel], [data-slider]',
    );

    for (const container of Array.from(carouselContainers)) {
      if (!isLikelyCarouselContainer(container)) {
        continue;
      }

      const groupId = getOrCreateGroupId(container, "carousel");
      const items = collectCarouselItems(container);
      if (items.length === 0) {
        continue;
      }

      if (!groups.has(groupId)) {
        groups.set(groupId, {
          id: groupId,
          type: "carousel",
          items,
          controls: [],
        });
      } else if (!groups.get(groupId).items || groups.get(groupId).items.length === 0) {
        groups.get(groupId).items = items;
      }
    }

    return Array.from(groups.values());
  }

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

    if (tag === "a" && isAnchorWrapperOnly(el)) {
      return false;
    }

    if (tag === "span") {
      return shouldIncludeSpan(el);
    }

    if (tag === "div") {
      return shouldIncludeDiv(el, rect);
    }

    return ALWAYS_INCLUDE_TAGS.has(tag) || el.hasAttribute("role") || el.hasAttribute("tabindex");
  }

  function getElementText(el, tag) {
    if (tag === "input" || tag === "textarea" || tag === "select" || tag === "img") {
      return null;
    }

    const interactionDestination = getInteractionDestination(el, url);
    if (interactionDestination && (isInsideAnchorWrapper(el) || tag === "button")) {
      const linkText = (el.textContent ?? "").replace(/\s+/g, " ").trim();
      if (linkText.length > 0) {
        return truncate(linkText);
      }
    }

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

  function getCuratedDataState(el) {
    const dataState = el.getAttribute("data-state");
    if (!dataState) {
      return null;
    }

    const normalized = dataState.toLowerCase();
    if (["open", "closed", "active", "inactive", "expanded", "collapsed"].includes(normalized)) {
      return dataState;
    }

    return null;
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
    const href = getInteractionDestination(el, url);
    const interactionHint = isInteractiveCandidate(el, tag, role)
      ? classifyInteractionHint(el, tag, role, href)
      : href
        ? "navigation-link"
        : null;
    const interactionGroup = resolveInteractionGroup(el, interactionHint);

    elements.push({
      tag,
      text: getElementText(el, tag),
      role,
      ariaLabel,
      title: el.getAttribute("title"),
      href,
      src: tag === "img" ? resolveAbsoluteUrl(el.currentSrc || el.src || el.getAttribute("data-src"), url) : null,
      alt: tag === "img" ? el.alt || null : null,
      type: tag === "input" ? el.type || "text" : tag === "button" ? "button" : null,
      placeholder: tag === "input" || tag === "textarea" ? el.placeholder || null : null,
      name: formMeta.name,
      id: el.id || null,
      ariaExpanded: el.getAttribute("aria-expanded"),
      ariaControls: el.getAttribute("aria-controls"),
      ariaSelected: el.getAttribute("aria-selected"),
      ariaHaspopup: el.getAttribute("aria-haspopup"),
      dataState: getCuratedDataState(el),
      interactionHint,
      interactionGroup,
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

  const interactionGroups = buildInteractionGroups(elements);

  const interactionCount = elements.filter(function (element) {
    return element.href !== null;
  }).length;

  const interactionHintCount = elements.filter(function (element) {
    return element.interactionHint !== null;
  }).length;

  const carouselCount = interactionGroups.filter(function (group) {
    return group.type === "carousel";
  }).length;

  return {
    url,
    viewport,
    document: {
      scrollWidth: document.documentElement.scrollWidth,
      scrollHeight: document.documentElement.scrollHeight,
    },
    elementCount: elements.length,
    interactionCount,
    interactionHintCount,
    carouselCount,
    interactionGroups,
    elements,
  };
}
