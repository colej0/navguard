import type { MetaFunction } from "react-router";
import { LegalDocument } from "../components/LegalDocument";
import document from "../legal/privacy.md?raw";

export const meta: MetaFunction = () => [{ title: "Privacy Policy · NavGuard" }];

export default function PrivacyPage() {
  return <LegalDocument document={document} type="privacy" />;
}
