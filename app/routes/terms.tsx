import type { MetaFunction } from "react-router";
import { LegalDocument } from "../components/LegalDocument";
import document from "../legal/terms.md?raw";

export const meta: MetaFunction = () => [{ title: "Terms of Service · NavGuard" }];

export default function TermsPage() {
  return <LegalDocument document={document} type="terms" />;
}
