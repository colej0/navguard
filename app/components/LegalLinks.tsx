import { useLocation } from "react-router";

export function LegalLinks({ embedded = false }: { embedded?: boolean }) {
  return (
    <nav aria-label="Legal">
      <a href="/terms" target={embedded ? "_blank" : undefined} rel={embedded ? "noopener noreferrer" : undefined}>
        Terms of Service
      </a>
      {" · "}
      <a href="/privacy" target={embedded ? "_blank" : undefined} rel={embedded ? "noopener noreferrer" : undefined}>
        Privacy Policy
      </a>
    </nav>
  );
}

export function LegalFooter() {
  const { pathname } = useLocation();
  const embedded = pathname === "/app" || pathname.startsWith("/app/");
  return (
    <footer
      style={{
        padding: "24px 20px",
        textAlign: "center",
        fontFamily: 'Inter, "Segoe UI", Helvetica, Arial, sans-serif',
        fontSize: "14px",
        color: "#202223",
        background: "#ffffff",
      }}
    >
      <nav aria-label="Legal footer">
        <a style={{ color: "#005bd3" }} href="/terms" target={embedded ? "_blank" : undefined} rel={embedded ? "noopener noreferrer" : undefined}>
          Terms of Service
        </a>
        {" · "}
        <a style={{ color: "#005bd3" }} href="/privacy" target={embedded ? "_blank" : undefined} rel={embedded ? "noopener noreferrer" : undefined}>
          Privacy Policy
        </a>
      </nav>
    </footer>
  );
}
