/**
 * Renders admin-authored plain text safely: paragraphs split on blank lines,
 * "- " lines become lists. Never uses dangerouslySetInnerHTML (no XSS surface).
 */
export function TextContent({ text, className }: { text: string | null | undefined; className?: string }) {
  if (!text) return null;
  const blocks = text.replace(/\r\n/g, "\n").split(/\n{2,}/);
  return (
    <div className={`prose-content text-[15px] text-ink-soft ${className ?? ""}`}>
      {blocks.map((b, i) => {
        const lines = b.split("\n");
        if (lines.every((l) => /^\s*[-*•]\s+/.test(l))) {
          return (
            <ul key={i}>
              {lines.map((l, j) => (
                <li key={j}>{l.replace(/^\s*[-*•]\s+/, "")}</li>
              ))}
            </ul>
          );
        }
        if (/^#{1,3}\s/.test(b)) return <h2 key={i}>{b.replace(/^#{1,3}\s/, "")}</h2>;
        return (
          <p key={i}>
            {lines.map((l, j) => (
              <span key={j}>
                {l}
                {j < lines.length - 1 ? <br /> : null}
              </span>
            ))}
          </p>
        );
      })}
    </div>
  );
}
