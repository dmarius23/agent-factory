import { describe, expect, it } from 'vitest';
import { linesOfRichText } from './rich-text.js';

const text = (value: string, marks?: unknown[]) => ({
  type: 'text',
  text: value,
  ...(marks === undefined ? {} : { marks }),
});
const paragraph = (...content: unknown[]) => ({ type: 'paragraph', content });
const doc = (...content: unknown[]) => ({ type: 'doc', version: 1, content });

describe('linesOfRichText', () => {
  it.each([
    [
      'an embedded macro, as a marker that names it',
      doc(
        paragraph(text('Before')),
        { type: 'extension', attrs: { extensionKey: 'jira-issues' } },
        {
          type: 'bodiedExtension',
          attrs: { extensionKey: 'details' },
          content: [paragraph(text('Inside'))],
        },
        paragraph(text('Mixed '), { type: 'inlineExtension', attrs: { extensionKey: 'status' } }),
      ),
      'Before\n\n[[macro:jira-issues]]\n\n[[macro:details]]\n\nMixed [[macro:status]]',
    ],
    ['nothing', null, ''],
    ['plain text', 'Feature: payments', 'Feature: payments'],
    [
      'paragraphs, each with a blank line between',
      doc(paragraph(text('Feature: stores')), paragraph(text('Depends on: core@spec-approved'))),
      'Feature: stores\n\nDepends on: core@spec-approved',
    ],
    [
      'bold, italic and linked text as their words',
      doc(
        paragraph(
          text('Traces to: ', [{ type: 'strong' }]),
          text('stores/S1', [{ type: 'link', attrs: { href: 'https://example.com' } }]),
        ),
      ),
      'Traces to: stores/S1',
    ],
    [
      'a hard break as a new line',
      doc(
        paragraph(text('Feature: stores'), { type: 'hardBreak' }, text('Depends on: core@shipped')),
      ),
      'Feature: stores\nDepends on: core@shipped',
    ],
    [
      'a heading with its hashes',
      doc({ type: 'heading', attrs: { level: 2 }, content: [text('What to build')] }),
      '## What to build',
    ],
    [
      'bullet and numbered list items, one line each',
      doc(
        {
          type: 'bulletList',
          content: [
            { type: 'listItem', content: [paragraph(text('S1: As a developer'))] },
            { type: 'listItem', content: [paragraph(text('S2: As a member'))] },
          ],
        },
        {
          type: 'orderedList',
          content: [{ type: 'listItem', content: [paragraph(text('first'))] }],
        },
      ),
      '- S1: As a developer\n- S2: As a member\n\n1. first',
    ],
    [
      'a code block kept as code',
      doc({
        type: 'codeBlock',
        attrs: { language: 'ticket' },
        content: [text('payments.T3\nTraces to: payments/S3')],
      }),
      '```ticket\npayments.T3\nTraces to: payments/S3\n```',
    ],
    [
      'a two-column table as Key: value lines',
      doc({
        type: 'table',
        content: [
          {
            type: 'tableRow',
            content: [
              { type: 'tableCell', content: [paragraph(text('Feature'))] },
              { type: 'tableCell', content: [paragraph(text('stores'))] },
            ],
          },
          {
            type: 'tableRow',
            content: [
              { type: 'tableCell', content: [paragraph(text('Epic'))] },
              { type: 'tableCell', content: [paragraph(text('AF-22'))] },
            ],
          },
        ],
      }),
      'Feature: stores\nEpic: AF-22',
    ],
    [
      'a table of more columns as a markdown table, with a separator row under its header',
      doc({
        type: 'table',
        content: [
          {
            type: 'tableRow',
            content: [
              { type: 'tableHeader', content: [paragraph(text('Entry point'))] },
              { type: 'tableHeader', content: [paragraph(text('Kind'))] },
              { type: 'tableHeader', content: [paragraph(text('Feature'))] },
            ],
          },
          {
            type: 'tableRow',
            content: [
              {
                type: 'tableCell',
                content: [
                  paragraph({ type: 'text', text: 'GET /invoices', marks: [{ type: 'code' }] }),
                ],
              },
              { type: 'tableCell', content: [paragraph(text('route'))] },
              { type: 'tableCell', content: [paragraph()] },
            ],
          },
        ],
      }),
      '| Entry point | Kind | Feature |\n| --- | --- | --- |\n| GET /invoices | route |  |',
    ],
    [
      'a smart link as its address and a mention as its name',
      doc(
        paragraph(
          text('Spec: '),
          { type: 'inlineCard', attrs: { url: 'https://example.atlassian.net/wiki/x/1' } },
          text(' for '),
          { type: 'mention', attrs: { id: 'account-1', text: '@Ana Pop' } },
        ),
      ),
      'Spec: https://example.atlassian.net/wiki/x/1 for @Ana Pop',
    ],
  ])('turns %s into plain lines', (_name, input, lines) => {
    expect(linesOfRichText(input)).toBe(lines);
  });
});
