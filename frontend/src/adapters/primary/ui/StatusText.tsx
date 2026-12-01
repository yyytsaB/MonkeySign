/**
 * The bar's message as the design shows it: a short heading ("Not quite"), then the detail on its own line. The full
 * sentence stays one text for screen readers ("Not quite — the answer is Letter B").
 */
export function StatusText({ text }: { text: string }) {
  const at = text.indexOf(' — ');
  if (at < 0) return <span className="status-head">{text}</span>;
  return (
    <>
      <span className="status-head">{text.slice(0, at)}</span>
      <span className="status-detail">
        <span className="visually-hidden"> — </span>
        {text.slice(at + 3)}
      </span>
    </>
  );
}
