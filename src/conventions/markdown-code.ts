/** A line that opens or closes a fenced code block, at any indentation and inside a quotation too. */
const FENCE = /^[ \t]*(?:>[ \t]*)*(`{3,}|~{3,})(.*)$/;

/** A code span: a run of backticks, the code, and a run of backticks of the same length. */
const CODE_SPAN = /(?<!`)(`+)(?!`)(.+?)(?<!`)\1(?!`)/g;

/**
 * Blanks out the code in markdown text, so that nothing inside a fenced code block or a code span
 * is read as an ID. Every character keeps its position, and the fences and backticks stay, so that
 * places found in the result are places in the text.
 */
export function blankOutCode(text: string): string {
  let openFence: string | undefined;
  return text
    .split('\n')
    .map((line) => {
      const [, fence, afterFence = ''] = FENCE.exec(line) ?? [];
      if (openFence !== undefined) {
        if (fence?.startsWith(openFence) === true && afterFence.trim() === '') {
          openFence = undefined;
          return line;
        }
        return blank(line);
      }
      // What follows a fence of backticks names the language and holds no backtick. A line that
      // only opens with a code span of three backticks is therefore no fence.
      if (fence !== undefined && !(fence.startsWith('`') && afterFence.includes('`'))) {
        openFence = fence;
        return line;
      }
      return line.replace(
        CODE_SPAN,
        (_span, ticks: string, code: string) => ticks + blank(code) + ticks,
      );
    })
    .join('\n');
}

function blank(code: string): string {
  return code.replace(/\S/g, ' ');
}
