import DocxToPdfClient from "./docx-to-pdf-client";
import { generateToolSchema } from "../../lib/schemaMarkup";

export const metadata = {
  title: "DOCX to PDF Converter - Convert Word to PDF Online Free",
  description:
    "Convert Word (.docx) files to clean, paginated PDF documents directly in your browser. 100% private, zero uploads, no watermarks.",
  alternates: {
    canonical: "https://convert.cvgrid.in/docx-to-pdf",
  },
};

export default function DocxToPdfPage() {
  const structuredData = generateToolSchema({
    name: "DOCX to PDF Converter",
    slug: "docx-to-pdf",
    description:
      "Free browser-native Word (.docx) to PDF converter with A4 and US Letter page formatting.",
    featureList: [
      "Preserves headings, lists, tables, and embedded images",
      "A4 and US Letter page output",
      "100% private local browser processing",
      "No sign-up and no watermarks",
    ],
    howToSteps: [
      { title: "Upload DOCX", text: "Drop or select your .docx Word document." },
      { title: "Choose Page Size", text: "Select A4 or US Letter." },
      { title: "Download PDF", text: "Your PDF downloads automatically." },
    ],
    faqs: [
      {
        q: "Does this support .doc files?",
        a: "Modern .docx files are supported locally in the browser. For legacy .doc files, save them as .docx in Word or Google Docs first.",
      },
      {
        q: "Are my Word documents uploaded to a server?",
        a: "No. Everything runs locally in your browser with zero uploads.",
      },
    ],
  });

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
      />
      <DocxToPdfClient />
    </>
  );
}
