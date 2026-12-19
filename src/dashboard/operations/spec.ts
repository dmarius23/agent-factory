import { marked } from 'marked';
import sanitizeHtml from 'sanitize-html';
import type { ProjectRead } from '../../cli/read-project.js';

/** What the Spec of a Feature operation answers to the page. */
export type SpecAnswer =
  | {
      ok: true;
      feature: string;
      /** The version of the Spec as its store names it. */
      version: string;
      /** The place where the store shows the Spec. */
      link: string;
      /** The Spec as a document: HTML that was cleaned, so that nothing in it can run in the page. */
      html: string;
    }
  | { ok: false; status: 404 | 503; error: string };

/** What the store of Confluence leaves for a macro that the text cannot hold: see `stores/rich-text`. */
const MACRO = /\[\[macro:([^\]\s]*)\]\]/g;

/** What may stay in the document. Everything else, scripts, frames, images, styles and handlers included, goes. */
const CLEANING: sanitizeHtml.IOptions = {
  allowedTags: [
    'h1',
    'h2',
    'h3',
    'h4',
    'h5',
    'h6',
    'p',
    'br',
    'hr',
    'ul',
    'ol',
    'li',
    'blockquote',
    'pre',
    'code',
    'em',
    'strong',
    'del',
    'a',
    'table',
    'thead',
    'tbody',
    'tr',
    'th',
    'td',
  ],
  allowedAttributes: { a: ['href', 'rel', 'target'], code: ['class'], ol: ['start'] },
  allowedClasses: { code: [/^language-[\w-]+$/] },
  allowedSchemes: ['http', 'https', 'mailto'],
  allowProtocolRelative: false,
  // A link opens in a new tab, which gets no way back to the dashboard.
  transformTags: {
    a: (tag, attribs) => ({
      tagName: tag,
      attribs: { ...attribs, rel: 'noopener noreferrer', target: '_blank' },
    }),
  },
  disallowedTagsMode: 'discard',
};

/** Spec text to a document that is safe to show. The content is cleaned after it is drawn, never before. */
export function documentOf(text: string, link: string): string {
  const withLinks = text.replace(
    MACRO,
    (_all, key: string) => `[Open the ${key || 'embedded'} macro in the store](${link})`,
  );
  const drawn = marked.parse(withLinks, { async: false, breaks: false, gfm: true });
  return sanitizeHtml(drawn, CLEANING);
}

/**
 * The Spec of a Feature operation: the content of the Spec as the store gave it, drawn as a
 * document and cleaned, with its version and its link. The dashboard never edits a Spec.
 */
export async function specOperation(options: {
  read: () => Promise<ProjectRead>;
  name: string;
}): Promise<SpecAnswer> {
  const projectRead = await options.read();
  if (!projectRead.ok) {
    return { ok: false, status: 503, error: projectRead.lines.join(' ') };
  }
  const spec = projectRead.sources.specStore.specs.find(({ feature }) => feature === options.name);
  if (spec === undefined) {
    return {
      ok: false,
      status: 404,
      error: `The Spec store has no Spec for the Feature ${options.name}.`,
    };
  }
  return {
    ok: true,
    feature: spec.feature,
    version: spec.version,
    link: spec.link,
    html: documentOf(spec.text, spec.link),
  };
}
