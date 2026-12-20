/**
 * Turns the formatted text of a store (a Jira description in Atlassian Document Format) into the
 * plain text that the parser of `conventions` reads. Paragraphs and list items become lines, a
 * two-column table becomes `Key: value` lines, any other table a markdown table, and code blocks stay marked as code.
 */
interface Node {
  type?: string;
  text?: string;
  attrs?: Record<string, unknown>;
  content?: Node[];
}

/** Plain text stays as it is, and so does a missing description, which is empty. */
export function linesOfRichText(description: unknown): string {
  if (typeof description === 'string') return description;
  if (typeof description !== 'object' || description === null) return '';
  return blocks((description as Node).content ?? [], '').join('\n\n');
}

function blocks(nodes: readonly Node[], indent: string): string[] {
  return nodes.map((node) => block(node, indent)).filter((text) => text !== '');
}

function block(node: Node, indent: string): string {
  const children = node.content ?? [];
  switch (node.type) {
    case 'heading':
      return `${'#'.repeat(Number(node.attrs?.level ?? 1))} ${inline(children)}`;
    case 'codeBlock': {
      const language = typeof node.attrs?.language === 'string' ? node.attrs.language : '';
      return `\`\`\`${language}\n${inline(children)}\n\`\`\``;
    }
    case 'bulletList':
    case 'orderedList':
      return children
        .map((item, index) =>
          listItem(item, node.type === 'orderedList' ? `${index + 1}.` : '-', indent),
        )
        .join('\n');
    case 'table':
      return table(children);
    case 'extension':
    case 'bodiedExtension':
    case 'multiBodiedExtension':
      return `${indent}${macro(node)}`;
    case 'blockquote':
    case 'panel':
    case 'expand':
      return blocks(children, indent).join('\n\n');
    default:
      return indent + inline(children);
  }
}

function listItem(item: Node, marker: string, indent: string): string {
  const [first, ...rest] = item.content ?? [];
  const head = first === undefined ? '' : inline(first.content ?? []);
  const nested = rest.map((node) => block(node, `${indent}  `)).filter((text) => text !== '');
  return [`${indent}${marker} ${head}`, ...nested].join('\n');
}

function table(rows: readonly Node[]): string {
  return rows
    .flatMap((row, index) => {
      const cells = (row.content ?? []).map((cell) => blocks(cell.content ?? [], '').join(' '));
      if (cells.length === 2) return [`${cells[0]}: ${cells[1]}`];
      const written = `| ${cells.join(' | ')} |`;
      // A header row is followed by the separator row that makes the table a markdown table.
      return index === 0 ? [written, `|${' --- |'.repeat(cells.length)}`] : [written];
    })
    .join('\n');
}

function inline(nodes: readonly Node[]): string {
  return nodes
    .map((node) => {
      switch (node.type) {
        case 'text':
          return node.text ?? '';
        case 'hardBreak':
          return '\n';
        case 'inlineCard':
        case 'blockCard':
        case 'embedCard':
          return typeof node.attrs?.url === 'string' ? node.attrs.url : '';
        case 'inlineExtension':
          return macro(node);
        case 'mention':
          return typeof node.attrs?.text === 'string' ? node.attrs.text : '';
        default:
          return inline(node.content ?? []);
      }
    })
    .join('');
}

/**
 * A macro of Confluence cannot be written as text. It stays as a marker that names it, which the
 * dashboard turns into a link that opens the Spec in the store.
 */
function macro(node: Node): string {
  const key = node.attrs?.extensionKey;
  return `[[macro:${typeof key === 'string' ? key : ''}]]`;
}
