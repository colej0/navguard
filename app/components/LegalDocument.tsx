import type { ReactNode } from "react";
import "../styles/navguard.css";

function inline(text: string): ReactNode[] {
  return text.split(/(https?:\/\/[^\s]+|linewire@mail\.grokbot\.com)/g).map((part, i) => {
    if (part === "linewire@mail.grokbot.com") {
      return <a key={i} href={"mailto:" + part}>{part}</a>;
    }
    if (part.startsWith("https://") || part.startsWith("http://")) {
      const match = part.match(/^(.*?)([.,;:)]*)$/);
      const url = match ? match[1] : part;
      const tail = match ? match[2] : "";
      const path = url.endsWith("/privacy") ? "/privacy" : url;
      return <span key={i}><a href={path}>{url}</a>{tail}</span>;
    }
    return part;
  });
}

export function LegalDocument({ document, type }: { document: string; type: "terms" | "privacy" }) {
  const blocks = document.trim().split(/\n\s*\n/);
  const heading = type === "terms" ? "Terms of Service" : "Privacy Policy";
  return (
    <main className="public-page">
      <p className="muted">NavGuard: Menus & Collections</p>
      <h1>{heading}</h1>
      {blocks.slice(1).map((block, i) => {
        if (/^(?:\d+\. [A-Z].*|SCHEDULE A: .*)$/.test(block)) {
          return <h2 key={i}>{block}</h2>;
        }
        const lines = block.split("\n");
        if (lines.every((line) => line.startsWith("- "))) {
          return <ul key={i}>{lines.map((line, j) => <li key={j}>{inline(line.slice(2))}</li>)}</ul>;
        }
        return (
          <p key={i}>
            {lines.map((line, j) => (
              <span key={j}>{j > 0 ? <br /> : null}{inline(line)}</span>
            ))}
          </p>
        );
      })}
    </main>
  );
}
