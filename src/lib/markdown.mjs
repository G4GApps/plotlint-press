/**
 * Zero-dependency Markdown + YAML/JSON frontmatter library.
 * Runs identically in Node.js and Cloudflare Workers (no `node:*` imports).
 */

const HTML_ESCAPE_MAP = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

/**
 * Escape HTML special characters for safe text/attribute output.
 * @param {string} str
 * @returns {string}
 */
export function escapeHtml(str) {
  return String(str ?? "").replace(/[&<>"']/g, (ch) => HTML_ESCAPE_MAP[ch]);
}

function stripInlineComment(line) {
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === "'" && !inDouble) {
      if (inSingle && line[i + 1] === "'") {
        i++;
        continue;
      }
      inSingle = !inSingle;
    } else if (ch === '"' && !inSingle) {
      if (ch === '"' && line[i - 1] !== "\\") {
        inDouble = !inDouble;
      }
    } else if (ch === "#" && !inSingle && !inDouble) {
      if (i === 0 || /\s/.test(line[i - 1])) {
        return line.slice(0, i).trimEnd();
      }
    }
  }
  return line;
}

function splitTopLevel(str, delimiter = ",") {
  const parts = [];
  let current = "";
  let inSingle = false;
  let inDouble = false;
  let depthBracket = 0;
  let depthBrace = 0;

  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (ch === "'" && !inDouble) {
      if (inSingle && str[i + 1] === "'") {
        current += "''";
        i++;
        continue;
      }
      inSingle = !inSingle;
      current += ch;
    } else if (ch === '"' && !inSingle) {
      if (str[i - 1] !== "\\") inDouble = !inDouble;
      current += ch;
    } else if (!inSingle && !inDouble) {
      if (ch === "[") depthBracket++;
      else if (ch === "]") depthBracket = Math.max(0, depthBracket - 1);
      else if (ch === "{") depthBrace++;
      else if (ch === "}") depthBrace = Math.max(0, depthBrace - 1);

      if (ch === delimiter && depthBracket === 0 && depthBrace === 0) {
        parts.push(current.trim());
        current = "";
        continue;
      }
      current += ch;
    } else {
      current += ch;
    }
  }
  if (current.trim().length > 0) {
    parts.push(current.trim());
  }
  return parts;
}

function unescapeDoubleQuoted(raw) {
  return raw.replace(/\\(["\\nrt0bf/]|u[0-9a-fA-F]{4})/g, (_, esc) => {
    switch (esc) {
      case '"':
        return '"';
      case "\\":
        return "\\";
      case "n":
        return "\n";
      case "r":
        return "\r";
      case "t":
        return "\t";
      case "0":
        return "\0";
      case "b":
        return "\b";
      case "f":
        return "\f";
      case "/":
        return "/";
      default:
        if (esc.startsWith("u")) {
          return String.fromCharCode(parseInt(esc.slice(1), 16));
        }
        return esc;
    }
  });
}

function parseScalar(raw) {
  const val = raw.trim();
  if (val === "" || val === "null" || val === "~") return null;
  if (val === "true") return true;
  if (val === "false") return false;

  if (val.startsWith('"') && val.endsWith('"') && val.length >= 2) {
    return unescapeDoubleQuoted(val.slice(1, -1));
  }
  if (val.startsWith("'") && val.endsWith("'") && val.length >= 2) {
    return val.slice(1, -1).replace(/''/g, "'");
  }
  if (/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(val)) {
    const num = Number(val);
    if (Number.isFinite(num)) return num;
  }
  if (val.startsWith("[") && val.endsWith("]")) {
    const inner = val.slice(1, -1).trim();
    if (!inner) return [];
    return splitTopLevel(inner, ",").map(parseScalar);
  }
  if (val.startsWith("{") && val.endsWith("}")) {
    const inner = val.slice(1, -1).trim();
    const obj = {};
    if (!inner) return obj;
    for (const pair of splitTopLevel(inner, ",")) {
      const colonIdx = findKeyColon(pair);
      if (colonIdx !== -1) {
        const k = unquoteKey(pair.slice(0, colonIdx).trim());
        const v = pair.slice(colonIdx + 1).trim();
        obj[k] = parseScalar(v);
      }
    }
    return obj;
  }
  return val;
}

function unquoteKey(raw) {
  const s = raw.trim();
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    return s.slice(1, -1);
  }
  return s;
}

function findKeyColon(line) {
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === "'" && !inDouble) inSingle = !inSingle;
    else if (ch === '"' && !inSingle && line[i - 1] !== "\\") inDouble = !inDouble;
    else if (ch === ":" && !inSingle && !inDouble) {
      if (i + 1 === line.length || /\s/.test(line[i + 1])) {
        return i;
      }
    }
  }
  return -1;
}

function leadingSpaces(line) {
  let count = 0;
  while (count < line.length && line[count] === " ") count++;
  return count;
}

function parseBlockScalar(lines, startIdx, parentIndent, indicator) {
  const style = indicator[0]; // '|' or '>'
  const chomp = indicator.includes("-") ? "strip" : indicator.includes("+") ? "keep" : "clip";

  const rawLines = [];
  let blockIndent = -1;
  let i = startIdx;

  while (i < lines.length) {
    const line = lines[i];
    if (line.trim() === "") {
      rawLines.push("");
      i++;
      continue;
    }
    const indent = leadingSpaces(line);
    if (indent <= parentIndent) {
      break;
    }
    if (blockIndent === -1) {
      blockIndent = indent;
    }
    rawLines.push(line.slice(Math.min(indent, blockIndent)));
    i++;
  }

  while (rawLines.length > 0 && rawLines[rawLines.length - 1] === "" && chomp !== "keep") {
    rawLines.pop();
  }

  let text;
  if (style === "|") {
    text = rawLines.join("\n");
  } else {
    // Folded scalar '>': collapse single newlines to spaces, keep blank lines as paragraph breaks
    const out = [];
    for (let idx = 0; idx < rawLines.length; idx++) {
      const curr = rawLines[idx];
      if (curr === "") {
        out.push("\n");
      } else if (out.length === 0 || out[out.length - 1] === "\n") {
        out.push(curr);
      } else {
        out.push(" " + curr);
      }
    }
    text = out.join("");
  }

  if (chomp === "keep" && rawLines.length > 0) {
    text += "\n";
  }

  return { value: text, nextIdx: i };
}

function skipIgnorable(lines, idx) {
  while (idx < lines.length) {
    const stripped = stripInlineComment(lines[idx]);
    if (stripped.trim() === "") idx++;
    else break;
  }
  return idx;
}

function parseYamlBlock(lines, startIdx, minIndent) {
  let idx = skipIgnorable(lines, startIdx);
  if (idx >= lines.length) return { value: {}, nextIdx: idx };

  const firstClean = stripInlineComment(lines[idx]);
  const firstIndent = leadingSpaces(firstClean);
  if (firstIndent < minIndent) return { value: {}, nextIdx: idx };

  const trimmedFirst = firstClean.trimStart();
  if (trimmedFirst === "-" || trimmedFirst.startsWith("- ")) {
    return parseYamlSequence(lines, idx, firstIndent);
  }
  return parseYamlMapping(lines, idx, firstIndent);
}

function parseYamlSequence(lines, startIdx, seqIndent) {
  const arr = [];
  let idx = startIdx;

  while (idx < lines.length) {
    idx = skipIgnorable(lines, idx);
    if (idx >= lines.length) break;

    const clean = stripInlineComment(lines[idx]);
    const indent = leadingSpaces(clean);
    if (indent < seqIndent) break;
    if (indent > seqIndent) break;

    const trimmed = clean.trimStart();
    if (!(trimmed === "-" || trimmed.startsWith("- "))) break;

    const afterDash = trimmed.length === 1 ? "" : trimmed.slice(2);
    const itemIndent = indent + 2;

    if (afterDash.trim() === "") {
      const next = skipIgnorable(lines, idx + 1);
      if (next < lines.length && leadingSpaces(stripInlineComment(lines[next])) > indent) {
        const nested = parseYamlBlock(lines, next, indent + 1);
        arr.push(nested.value);
        idx = nested.nextIdx;
      } else {
        arr.push(null);
        idx++;
      }
      continue;
    }

    if (/^[|>][+-]?$/.test(afterDash.trim())) {
      const blk = parseBlockScalar(lines, idx + 1, indent, afterDash.trim());
      arr.push(blk.value);
      idx = blk.nextIdx;
      continue;
    }

    const colonIdx = findKeyColon(afterDash);
    if (colonIdx !== -1) {
      const obj = {};
      const key = unquoteKey(afterDash.slice(0, colonIdx).trim());
      const valPart = afterDash.slice(colonIdx + 1).trim();

      if (/^[|>][+-]?$/.test(valPart)) {
        const blk = parseBlockScalar(lines, idx + 1, itemIndent, valPart);
        obj[key] = blk.value;
        idx = blk.nextIdx;
      } else if (valPart === "") {
        const next = skipIgnorable(lines, idx + 1);
        if (next < lines.length && leadingSpaces(stripInlineComment(lines[next])) > itemIndent) {
          const nested = parseYamlBlock(lines, next, itemIndent + 1);
          obj[key] = nested.value;
          idx = nested.nextIdx;
        } else {
          obj[key] = null;
          idx++;
        }
      } else {
        obj[key] = parseScalar(valPart);
        idx++;
      }

      // Read remaining keys at itemIndent
      const rest = parseYamlMapping(lines, idx, itemIndent, /* exactIndent */ true);
      Object.assign(obj, rest.value);
      idx = rest.nextIdx;
      arr.push(obj);
    } else {
      arr.push(parseScalar(afterDash));
      idx++;
    }
  }

  return { value: arr, nextIdx: idx };
}

function parseYamlMapping(lines, startIdx, mapIndent, exactIndent = false) {
  const obj = {};
  let idx = startIdx;

  while (idx < lines.length) {
    idx = skipIgnorable(lines, idx);
    if (idx >= lines.length) break;

    const clean = stripInlineComment(lines[idx]);
    const indent = leadingSpaces(clean);
    if (indent < mapIndent) break;
    if (exactIndent && indent !== mapIndent) break;

    const trimmed = clean.trimStart();
    if (trimmed === "-" || trimmed.startsWith("- ")) break;

    const colonIdx = findKeyColon(trimmed);
    if (colonIdx === -1) {
      idx++;
      continue;
    }

    const key = unquoteKey(trimmed.slice(0, colonIdx).trim());
    const valPart = trimmed.slice(colonIdx + 1).trim();

    if (/^[|>][+-]?$/.test(valPart)) {
      const blk = parseBlockScalar(lines, idx + 1, indent, valPart);
      obj[key] = blk.value;
      idx = blk.nextIdx;
    } else if (valPart === "") {
      const next = skipIgnorable(lines, idx + 1);
      if (next < lines.length) {
        const nextClean = stripInlineComment(lines[next]);
        const nextIndent = leadingSpaces(nextClean);
        const nextTrimmed = nextClean.trimStart();
        const isSeqAtSameOrGreater =
          nextIndent >= indent && (nextTrimmed === "-" || nextTrimmed.startsWith("- "));
        if (nextIndent > indent || isSeqAtSameOrGreater) {
          const nested = parseYamlBlock(lines, next, nextIndent);
          obj[key] = nested.value;
          idx = nested.nextIdx;
        } else {
          obj[key] = null;
          idx++;
        }
      } else {
        obj[key] = null;
        idx++;
      }
    } else {
      obj[key] = parseScalar(valPart);
      idx++;
    }
  }

  return { value: obj, nextIdx: idx };
}

function parseYamlSubset(yamlText) {
  const lines = yamlText.split("\n");
  const { value } = parseYamlMapping(lines, 0, 0);
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}

function extractLeadingJsonBlock(normalized) {
  let depth = 0;
  let inString = false;
  let escaped = false;
  let endIdx = -1;

  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
    } else if (ch === "{") {
      depth++;
    } else if (ch === "}") {
      depth--;
      if (depth === 0) {
        endIdx = i;
        break;
      }
    }
  }

  if (endIdx === -1) return null;
  const candidate = normalized.slice(0, endIdx + 1);
  const after = normalized.slice(endIdx + 1);
  if (after.length > 0 && after[0] !== "\n" && after.trimStart() !== "") {
    return null;
  }
  try {
    const parsed = JSON.parse(candidate);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      const body = after.replace(/^\n+/, "");
      return { data: parsed, body, hasFrontmatter: true };
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Parse YAML-subset or JSON frontmatter from a Markdown document.
 * @param {string} raw
 * @returns {{ data: Record<string, any>, body: string, hasFrontmatter: boolean }}
 */
export function parseFrontmatter(raw) {
  const normalized = String(raw ?? "")
    .replace(/^\uFEFF/, "")
    .replace(/\r\n?/g, "\n");

  // Bare leading JSON frontmatter
  if (normalized.startsWith("{")) {
    const jsonRes = extractLeadingJsonBlock(normalized);
    if (jsonRes) return jsonRes;
  }

  // Fenced frontmatter (--- or ---json)
  const openMatch = normalized.match(/^---(?:json)?[ \t]*(?:\n|$)/);
  if (!openMatch) {
    return { data: {}, body: normalized, hasFrontmatter: false };
  }

  const afterOpen = normalized.slice(openMatch[0].length);
  const closeMatch = afterOpen.match(/^(?:---|\.\.\.)[ \t]*(?:\n|$)/m);
  if (!closeMatch) {
    return { data: {}, body: normalized, hasFrontmatter: false };
  }

  const fmContent = afterOpen.slice(0, closeMatch.index);
  const body = afterOpen.slice(closeMatch.index + closeMatch[0].length).replace(/^\n/, "");

  const trimmed = fmContent.trim();
  if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return { data: parsed, body, hasFrontmatter: true };
      }
    } catch {
      // fall back to YAML subset
    }
  }

  return {
    data: parseYamlSubset(fmContent),
    body,
    hasFrontmatter: true,
  };
}

function isSafeUrl(url) {
  const trimmed = String(url ?? "").trim();
  if (!trimmed) return false;
  // Strip ASCII control characters & whitespace when checking scheme
  const normalized = trimmed.replace(/[\u0000-\u0020]+/g, "").toLowerCase();
  if (
    normalized.startsWith("javascript:") ||
    normalized.startsWith("data:") ||
    normalized.startsWith("vbscript:")
  ) {
    return false;
  }
  if (
    normalized.startsWith("https://") ||
    normalized.startsWith("http://") ||
    normalized.startsWith("mailto:") ||
    normalized.startsWith("/") ||
    normalized.startsWith("#") ||
    normalized.startsWith("./") ||
    normalized.startsWith("../")
  ) {
    return true;
  }
  // Allow relative paths with no scheme colon
  if (!/^[a-z][a-z0-9+.-]*:/i.test(normalized)) {
    return true;
  }
  return false;
}

function renderInline(text) {
  const tokens = [];
  const stash = (html) => {
    const idx = tokens.length;
    tokens.push(html);
    return `\u0000TOK${idx}\u0000`;
  };

  // 1. Stash inline code spans first so markers/HTML inside backticks stay literal
  let s = String(text ?? "").replace(/`([^`\n]+)`/g, (_, code) =>
    stash(`<code>${escapeHtml(code)}</code>`)
  );

  // 2. Stash images ![alt](url) before HTML escaping so URLs aren't double-escaped
  s = s.replace(/!\[([^\]]*)\]\(([^)\s]+(?:\s+"[^"]*")?)\)/g, (_, alt, rawTarget) => {
    const url = rawTarget.replace(/\s+"[^"]*"$/, "").trim();
    if (!isSafeUrl(url)) return escapeHtml(alt);
    return stash(`<img src="${escapeHtml(url)}" alt="${escapeHtml(alt)}">`);
  });

  // 3. Stash links [label](url) before HTML escaping so query params (&) aren't double-escaped
  s = s.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, label, rawTarget) => {
    const url = rawTarget.trim().replace(/\s+"[^"]*"$/, "").trim();
    const inner = renderInlineFormatted(label, tokens);
    if (!isSafeUrl(url)) return inner;
    return stash(`<a href="${escapeHtml(url)}">${inner}</a>`);
  });

  let out = renderInlineFormatted(s, tokens);
  // Restore stashed tokens (may be nested if a link label held a code span)
  for (let pass = 0; pass < 3 && out.includes("\u0000TOK"); pass++) {
    out = out.replace(/\u0000TOK(\d+)\u0000/g, (_, i) => tokens[Number(i)]);
  }
  return out;
}

function renderInlineFormatted(text, tokens) {
  let out = escapeHtml(text);

  // Strong (**...** or __...__)
  out = out.replace(/\*\*([^*\n]+?)\*\*/g, "<strong>$1</strong>");
  out = out.replace(/(^|[^\w])__([^_\n]+?)__(?=[^\w]|$)/g, "$1<strong>$2</strong>");

  // Emphasis (*...* or _..._)
  out = out.replace(/\*([^*\n]+?)\*/g, "<em>$1</em>");
  out = out.replace(/(^|[^\w])_([^_\n]+?)_(?=[^\w]|$)/g, "$1<em>$2</em>");

  return out.replace(/\u0000TOK(\d+)\u0000/g, (_, i) => tokens[Number(i)]);
}

/**
 * Render a clean GFM-subset Markdown string to HTML with HTML escaping and safe links.
 * @param {string} md
 * @returns {string}
 */
export function renderMarkdown(md) {
  const lines = String(md ?? "").replace(/\r\n?/g, "\n").split("\n");
  const blocks = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Blank line
    if (line.trim() === "") {
      i++;
      continue;
    }

    // Fenced code block (``` or ~~~)
    const fenceMatch = line.match(/^\s*(```|~~~)([A-Za-z0-9_+-]*)\s*$/);
    if (fenceMatch) {
      const fence = fenceMatch[1];
      const lang = fenceMatch[2];
      const codeLines = [];
      i++;
      while (i < lines.length && !new RegExp(`^\\s*${fence}\\s*$`).test(lines[i])) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++; // skip closing fence
      const cls = lang ? ` class="language-${escapeHtml(lang)}"` : "";
      blocks.push(`<pre><code${cls}>${escapeHtml(codeLines.join("\n"))}</code></pre>`);
      continue;
    }

    // Horizontal rule
    if (/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
      blocks.push("<hr>");
      i++;
      continue;
    }

    // Heading (#..######)
    const headingMatch = line.match(/^(#{1,6})\s+(.+?)\s*#*$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      blocks.push(`<h${level}>${renderInline(headingMatch[2])}</h${level}>`);
      i++;
      continue;
    }

    // Blockquote
    if (/^\s*>/.test(line)) {
      const quoteLines = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) {
        quoteLines.push(lines[i].replace(/^\s*>\s?/, ""));
        i++;
      }
      const inner = renderMarkdown(quoteLines.join("\n"));
      blocks.push(`<blockquote>${inner}</blockquote>`);
      continue;
    }

    // Unordered list
    if (/^\s*[-*+]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
        items.push(`<li>${renderInline(lines[i].replace(/^\s*[-*+]\s+/, ""))}</li>`);
        i++;
      }
      blocks.push(`<ul>${items.join("")}</ul>`);
      continue;
    }

    // Ordered list
    if (/^\s*\d+\.\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(`<li>${renderInline(lines[i].replace(/^\s*\d+\.\s+/, ""))}</li>`);
        i++;
      }
      blocks.push(`<ol>${items.join("")}</ol>`);
      continue;
    }

    // Paragraph
    const paraLines = [];
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !/^\s*(```|~~~)/.test(lines[i]) &&
      !/^(#{1,6})\s+/.test(lines[i]) &&
      !/^\s*>/.test(lines[i]) &&
      !/^\s*[-*+]\s+/.test(lines[i]) &&
      !/^\s*\d+\.\s+/.test(lines[i]) &&
      !/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(lines[i])
    ) {
      paraLines.push(lines[i].trim());
      i++;
    }
    if (paraLines.length > 0) {
      blocks.push(`<p>${renderInline(paraLines.join(" "))}</p>`);
    }
  }

  return blocks.join("\n");
}

/**
 * Estimate reading time at ~220 words per minute.
 * @param {string} text
 * @returns {string}
 */
export function estimateReadTime(text) {
  const cleaned = String(text ?? "")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/[#>*_`[\]()!-]/g, " ")
    .trim();
  const words = cleaned ? cleaned.split(/\s+/).filter(Boolean).length : 0;
  return `${Math.max(1, Math.ceil(words / 220))} min read`;
}
