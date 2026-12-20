import PdfToDocxClient from "./pdf-to-docx-client";
import { generateToolSchema } from "../../lib/schemaMarkup";

export const metadata = {
  title: "PDF to DOCX Converter - Convert PDF to Word Online Free",
  description:
    "Convert PDF to editable Word (.docx) documents directly in your browser. Choose editable text extraction or exact visual page layout. 100% private, zero uploads.",
  alternates: {
    canonical: "https://convert.cvgrid.in/pdf-to-docx",
  },
};

export default function PdfToDocxPage() {
  const structuredData = generateToolSchema({
    name: "PDF to DOCX Converter",
    slug: "pdf-to-docx",
    description:
      "Free browser-native PDF to Word (.docx) converter with editable text and layout-preserving modes.",
    featureList: [
      "Editable text extraction with headings and styles",
      "Exact visual layout mode for scanned or complex PDFs",
      "100% private local browser processing",
      "No sign-up and no watermarks",
    ],
    howToSteps: [
      { title: "Upload PDF", text: "Drop or select your PDF file." },
      { title: "Choose Mode", text: "Pick Editable Text or Exact Layout (Image)." },
      { title: "Download DOCX", text: "Your Word document downloads automatically." },
    ],
    faqs: [
      {
        q: "Can I edit the converted Word document?",
        a: "Yes. In Editable Text mode, text, headings, bold/italic styles, and page breaks are extracted into real Word paragraphs you can edit freely.",
      },
      {
        q: "What if my PDF is scanned?",
        a: "Switch to Exact Layout (Image) mode to embed each scanned page cleanly inside a matching Word page.",
      },
    ],
  });

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
      />
      <PdfToDocxClient />
    </>
  );
}
