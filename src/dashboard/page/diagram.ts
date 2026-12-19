/** Draws a Mermaid diagram as an SVG image, in the page, with Mermaid as it ships in the package. */
export type DiagramRenderer = (source: string) => Promise<string>;

let drawn = 0;

export const drawDiagram: DiagramRenderer = async (source) => {
  // Loaded when the first diagram is drawn: a Spec without one never pays for it.
  const { default: mermaid } = await import('mermaid');
  // `strict` keeps what a diagram says from adding script or links to the page.
  mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme: 'neutral' });
  drawn += 1;
  const { svg } = await mermaid.render(`diagram-${drawn}`, source);
  return svg;
};
