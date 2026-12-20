import PdfToPptxClient from "./pdf-to-pptx-client";
import { generateToolSchema } from "../../lib/schemaMarkup";

export const metadata = {
  title: "PDF to PPTX Converter - Convert PDF to PowerPoint Online Free",
  description:
    "Convert PDF pages into crisp PowerPoint (.pptx) slides directly in your browser. Match PDF ratio or 16:9 widescreen, with optional extracted speaker notes.",
  alternates: {
    canonical: "https://convert.cvgrid.in/pdf-to-pptx",
  },
};

export default function PdfToPptxPage() {
  const structuredData = generateToolSchema({
    name: "PDF to PPTX Converter",
    slug: "pdf-to-pptx",
    description:
      "Free browser-native PDF to PowerPoint (.pptx) converter with high-resolution slide rendering and speaker notes extraction.",
    featureList: [
      "Converts every PDF page into a crisp PowerPoint slide",
      "Match PDF ratio, Widescreen 16:9, or Standard 4:3",
      "Optional PDF text extraction into speaker notes",
      "100% private local browser processing",
    ],
    howToSteps: [
      { title: "Upload PDF", text: "Drop or select your PDF presentation or document." },
      { title: "Choose Layout", text: "Select Match PDF, 16:9, or 4:3 slide ratio." },
      { title: "Download PPTX", text: "Your PowerPoint deck downloads automatically." },
    ],
    faqs: [
      {
        q: "Does the converted PPTX open in PowerPoint and Google Slides?",
        a: "Yes. The output is a standard .pptx file compatible with Microsoft PowerPoint, Google Slides, and Apple Keynote.",
      },
      {
        q: "Can I keep the text from my PDF?",
        a: "Yes. Enable 'Extract PDF text into speaker notes' to include the selectable text of every page inside each slide's speaker notes.",
      },
    ],
  });

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
      />
      <PdfToPptxClient />
    </>
  );
}
