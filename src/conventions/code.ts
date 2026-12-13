const FENCE = /^ {0,3}(`{3,}|~{3,})(.*)$/;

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
      const [, fence, afterFence] = FENCE.exec(line) ?? [];
      if (openFence === undefined) {
        if (fence === undefined) {
          return line.replace(
            CODE_SPAN,
            (_span, ticks: string, code: string) => ticks + blank(code) + ticks,
          );
        }
        openFence = fence;
        return line;
      }
      const closes =
        fence !== undefined &&
        fence.startsWith(openFence) &&
        (afterFence ?? '').trim() === '';
      if (closes) {
        openFence = undefined;
        return line;
      }
      return blank(line);
    })
    .join('\n');
}

function blank(code: string): string {
  return code.replace(/\S/g, ' ');
}
