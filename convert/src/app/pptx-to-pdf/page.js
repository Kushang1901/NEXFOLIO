import PptxToPdfClient from "./pptx-to-pdf-client";
import { generateToolSchema } from "../../lib/schemaMarkup";

export const metadata = {
  title: "PPTX to PDF Converter - Convert PowerPoint to PDF Online Free",
  description:
    "Convert PowerPoint (.pptx) presentations to PDF documents directly in your browser. 100% private, zero uploads, no watermarks.",
  alternates: {
    canonical: "https://convert.cvgrid.in/pptx-to-pdf",
  },
};

export default function PptxToPdfPage() {
  const structuredData = generateToolSchema({
    name: "PPTX to PDF Converter",
    slug: "pptx-to-pdf",
    description:
      "Free browser-native PowerPoint (.pptx) to PDF converter preserving slide size, images, backgrounds, and text.",
    featureList: [
      "Converts .pptx slides into a multi-page PDF",
      "Preserves slide aspect ratio and embedded media",
      "100% private local browser processing",
      "No sign-up and no watermarks",
    ],
    howToSteps: [
      { title: "Upload PPTX", text: "Drop or select your .pptx PowerPoint file." },
      { title: "Convert", text: "Click 'Convert to PDF' to render slides locally." },
      { title: "Download PDF", text: "Your PDF presentation downloads automatically." },
    ],
    faqs: [
      {
        q: "Does this support legacy .ppt files?",
        a: "Modern .pptx files are supported locally in the browser. For legacy .ppt files, save them as .pptx in PowerPoint or Google Slides first.",
      },
      {
        q: "Are my presentations uploaded anywhere?",
        a: "No. Everything is parsed and rendered directly inside your browser with zero uploads.",
      },
    ],
  });

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
      />
      <PptxToPdfClient />
    </>
  );
}
