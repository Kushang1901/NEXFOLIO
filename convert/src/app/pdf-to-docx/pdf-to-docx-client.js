"use client";

import React, { useState, useRef } from "react";
import Link from "next/link";
import {
  Upload,
  FileText,
  Loader2,
  Trash2,
  ArrowLeft,
  Download,
  CheckCircle2,
  Info,
} from "lucide-react";
import {
  Document,
  Packer,
  Paragraph,
  TextRun,
  ImageRun,
  HeadingLevel,
  PageBreak,
} from "docx";
import confetti from "canvas-confetti";
import {
  loadPdfJs,
  openPdfDocument,
  closePdfDocument,
  renderPageToCanvas,
  canvasToBlob,
  downloadBlob,
  formatBytes,
  isPdfFile,
  getPdfErrorMessage,
} from "../../lib/pdfjs";

function groupTextItemsIntoLines(items) {
  const valid = items.filter(
    (item) => item && typeof item.str === "string" && item.str.trim().length > 0
  );
  if (valid.length === 0) return [];

  // Sort top-to-bottom (higher Y first in PDF coordinates), then left-to-right
  const sorted = [...valid].sort((a, b) => {
    const ay = a.transform?.[5] ?? 0;
    const by = b.transform?.[5] ?? 0;
    if (Math.abs(by - ay) > 4) return by - ay;
    const ax = a.transform?.[4] ?? 0;
    const bx = b.transform?.[4] ?? 0;
    return ax - bx;
  });

  const lines = [];
  for (const item of sorted) {
    const y = item.transform?.[5] ?? 0;
    const x = item.transform?.[4] ?? 0;
    const height = Math.abs(item.height || item.transform?.[0] || 11);
    const fontName = String(item.fontName || "").toLowerCase();
    const isBold = fontName.includes("bold") || fontName.includes("black") || fontName.includes("heavy");
    const isItalic = fontName.includes("italic") || fontName.includes("oblique");

    const lastLine = lines[lines.length - 1];
    if (lastLine && Math.abs(lastLine.y - y) <= Math.max(4, height * 0.45)) {
      lastLine.items.push({ str: item.str, x, width: item.width || 0, height, isBold, isItalic });
    } else {
      lines.push({
        y,
        maxHeight: height,
        items: [{ str: item.str, x, width: item.width || 0, height, isBold, isItalic }],
      });
    }
    if (lastLine && Math.abs(lastLine.y - y) <= Math.max(4, height * 0.45)) {
      lastLine.maxHeight = Math.max(lastLine.maxHeight, height);
    }
  }

  // Sort each line's items left-to-right and add spacing between separated runs
  for (const line of lines) {
    line.items.sort((a, b) => a.x - b.x);
  }
  return lines;
}

export default function PdfToDocxClient() {
  const [file, setFile] = useState(null);
  const [mode, setMode] = useState("editable"); // editable | visual
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusText, setStatusText] = useState("");
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [dragActive, setDragActive] = useState(false);
  const fileInputRef = useRef(null);

  const handleDragOver = (e) => {
    e.preventDefault();
    setDragActive(true);
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    setDragActive(false);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragActive(false);
    const dropped = e.dataTransfer.files[0];
    if (isPdfFile(dropped)) {
      setFile(dropped);
      setError("");
      setResult(null);
    } else {
      setError("Please drop a valid PDF file.");
    }
  };

  const handleFileChange = (e) => {
    const selected = e.target.files?.[0];
    if (isPdfFile(selected)) {
      setFile(selected);
      setError("");
      setResult(null);
    } else if (selected) {
      setError("Please select a valid PDF file.");
    }
    if (e.target) e.target.value = "";
  };

  const convertToDocx = async () => {
    if (!file) return;
    setLoading(true);
    setProgress(0);
    setError("");
    setStatusText("Loading PDF engine...");

    try {
      const pdfjsLib = await loadPdfJs();
      const arrayBuffer = await file.arrayBuffer();
      const pdf = await openPdfDocument(pdfjsLib, arrayBuffer);
      const numPages = pdf.numPages;
      const baseName = file.name.replace(/\.[^/.]+$/, "");
      let extractedChars = 0;

      let docxDocument;

      try {
        if (mode === "editable") {
          const allChildren = [];

          // First pass: estimate body font size across document for heading detection
          const pageLinesList = [];
          const sizeCounts = new Map();

          for (let i = 1; i <= numPages; i++) {
            setProgress(Math.round(((i - 1) / numPages) * 60));
            setStatusText(`Extracting text from page ${i} of ${numPages}...`);
            const page = await pdf.getPage(i);
            const textContent = await page.getTextContent();
            const lines = groupTextItemsIntoLines(textContent.items);
            pageLinesList.push(lines);

            for (const line of lines) {
              const bucket = Math.round(line.maxHeight);
              sizeCounts.set(bucket, (sizeCounts.get(bucket) || 0) + 1);
            }
            page.cleanup?.();
          }

          let bodySize = 11;
          let maxCount = 0;
          for (const [size, count] of sizeCounts.entries()) {
            if (size >= 7 && size <= 18 && count > maxCount) {
              maxCount = count;
              bodySize = size;
            }
          }

          for (let pIdx = 0; pIdx < pageLinesList.length; pIdx++) {
            const lines = pageLinesList[pIdx];
            if (pIdx > 0) {
              allChildren.push(
                new Paragraph({
                  children: [new PageBreak()],
                })
              );
            }

            if (lines.length === 0) {
              allChildren.push(new Paragraph({ children: [new TextRun("")] }));
              continue;
            }

            for (const line of lines) {
              const isH1 = line.maxHeight >= bodySize * 1.5;
              const isH2 = !isH1 && line.maxHeight >= bodySize * 1.22;
              const runs = [];

              for (let rIdx = 0; rIdx < line.items.length; rIdx++) {
                const it = line.items[rIdx];
                const prev = line.items[rIdx - 1];
                let prefix = "";
                if (prev) {
                  const gap = it.x - (prev.x + prev.width);
                  if (gap > Math.max(2, it.height * 0.22)) {
                    prefix = " ";
                  }
                }
                const text = prefix + it.str;
                extractedChars += text.trim().length;
                runs.push(
                  new TextRun({
                    text,
                    bold: it.isBold || isH1 || isH2,
                    italics: it.isItalic,
                    size: Math.min(72, Math.max(16, Math.round(it.height * 2))),
                  })
                );
              }

              allChildren.push(
                new Paragraph({
                  heading: isH1
                    ? HeadingLevel.HEADING_1
                    : isH2
                    ? HeadingLevel.HEADING_2
                    : undefined,
                  spacing: { after: isH1 ? 160 : isH2 ? 120 : 80 },
                  children: runs,
                })
              );
            }
          }

          if (extractedChars === 0) {
            throw new Error(
              "NO_TEXT_FOUND"
            );
          }

          docxDocument = new Document({
            sections: [
              {
                properties: {
                  page: {
                    margin: { top: 720, right: 720, bottom: 720, left: 720 },
                  },
                },
                children: allChildren,
              },
            ],
          });
        } else {
          // Visual layout mode: embed each PDF page as a crisp full-page image
          const sections = [];

          for (let i = 1; i <= numPages; i++) {
            setProgress(Math.round(((i - 1) / numPages) * 85));
            setStatusText(`Rendering page ${i} of ${numPages}...`);

            const page = await pdf.getPage(i);
            const baseViewport = page.getViewport({ scale: 1.0 });
            const { canvas } = await renderPageToCanvas(page, {
              scale: 1.8,
              fillWhite: true,
              maxDimension: 2600,
            });

            const pngBlob = await canvasToBlob(canvas, "image/png");
            const imgData = new Uint8Array(await pngBlob.arrayBuffer());

            // Convert PDF points (72/in) to Word twips (1440/in) and CSS px (96/in)
            const twipW = Math.round((baseViewport.width / 72) * 1440);
            const twipH = Math.round((baseViewport.height / 72) * 1440);
            const pxW = Math.round((baseViewport.width / 72) * 96);
            const pxH = Math.round((baseViewport.height / 72) * 96);

            sections.push({
              properties: {
                page: {
                  size: { width: twipW, height: twipH },
                  margin: { top: 0, right: 0, bottom: 0, left: 0 },
                },
              },
              children: [
                new Paragraph({
                  spacing: { before: 0, after: 0 },
                  children: [
                    new ImageRun({
                      data: imgData,
                      type: "png",
                      transformation: { width: pxW, height: pxH },
                    }),
                  ],
                }),
              ],
            });

            canvas.width = 0;
            canvas.height = 0;
            page.cleanup?.();
          }

          docxDocument = new Document({ sections });
        }
      } finally {
        await closePdfDocument(pdf);
      }

      setProgress(92);
      setStatusText("Packaging DOCX document...");
      const blob = await Packer.toBlob(docxDocument);
      const fileName = `${baseName}.docx`;

      setProgress(100);
      setResult({
        blob,
        fileName,
        size: blob.size,
        pages: numPages,
        mode,
      });

      downloadBlob(blob, fileName);

      confetti({
        particleCount: 90,
        spread: 70,
        origin: { y: 0.8 },
      });
    } catch (err) {
      if (err?.message === "NO_TEXT_FOUND") {
        setError(
          "This PDF looks like a scanned or image-only document (no selectable text found). Switch to Exact Layout (Image) mode to convert it to DOCX."
        );
      } else {
        console.error("PDF to DOCX error:", err);
        setError(
          getPdfErrorMessage(
            err,
            "Failed to convert PDF to DOCX. Make sure the file is not password protected."
          )
        );
      }
    } finally {
      setLoading(false);
      setStatusText("");
    }
  };

  const reset = () => {
    setFile(null);
    setResult(null);
    setError("");
    setProgress(0);
    setStatusText("");
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  return (
    <div className="flex-grow max-w-5xl mx-auto px-6 py-12 w-full flex flex-col">
      <div className="mb-8">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-sm text-gray-400 hover:text-white transition-colors duration-200 decoration-none"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Dashboard
        </Link>
      </div>

      <div className="mb-10 text-center md:text-left">
        <h1 className="text-3xl md:text-4xl font-extrabold font-space-grotesk text-white flex items-center justify-center md:justify-start gap-3">
          <span className="w-10 h-10 rounded-xl bg-gradient-to-tr from-blue-500 to-indigo-600 flex items-center justify-center text-white shadow-md">
            <FileText className="w-5.5 h-5.5" />
          </span>
          PDF to DOCX Converter
        </h1>
        <p className="text-gray-400 mt-2 max-w-2xl">
          Convert PDF documents into editable Microsoft Word (.docx) files directly in your browser. Choose editable text extraction or exact visual page layout.
        </p>
      </div>

      {error && (
        <div className="mb-6 p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-red-300 text-sm">
          {error}
        </div>
      )}

      {!file ? (
        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          className={`flex-grow min-h-[340px] rounded-2xl border-2 border-dashed transition-all duration-300 flex flex-col items-center justify-center cursor-pointer p-8 group text-center ${
            dragActive
              ? "border-blue-500 bg-blue-500/10"
              : "border-white/10 hover:border-blue-500/40 bg-white/[0.01] hover:bg-white/[0.02]"
          }`}
        >
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleFileChange}
            accept=".pdf,application/pdf"
            className="hidden"
          />
          <div className="w-16 h-16 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center mb-6 group-hover:scale-110 transition-transform duration-300">
            <Upload className="w-8 h-8 text-blue-400" />
          </div>
          <h3 className="text-xl font-bold font-space-grotesk text-white mb-2">
            Drop your PDF file here
          </h3>
          <p className="text-sm text-gray-400 max-w-md leading-relaxed">
            Converts locally inside your browser. Zero uploads, zero watermarks.
          </p>
        </div>
      ) : loading ? (
        <div className="flex-grow min-h-[340px] glass-panel rounded-2xl p-12 flex flex-col items-center justify-center">
          <Loader2 className="w-10 h-10 text-blue-500 animate-spin mb-4" />
          <h3 className="text-lg font-bold font-space-grotesk text-white mb-2">
            {statusText || "Converting PDF to DOCX..."}
          </h3>
          <div className="w-56 bg-white/5 rounded-full h-1.5 overflow-hidden">
            <div
              className="bg-blue-500 h-1.5 rounded-full transition-all duration-200"
              style={{ width: `${progress}%` }}
            />
          </div>
          <span className="text-xs text-gray-400 mt-2">{progress}% completed</span>
        </div>
      ) : result ? (
        <div className="glass-panel rounded-2xl p-8 max-w-2xl mx-auto w-full text-center flex flex-col items-center gap-6">
          <div className="w-14 h-14 rounded-full bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
            <CheckCircle2 className="w-8 h-8" />
          </div>
          <div>
            <h2 className="text-2xl font-bold font-space-grotesk text-white">
              DOCX Ready!
            </h2>
            <p className="text-sm text-gray-400 mt-1">
              {result.fileName} · {result.pages}{" "}
              {result.pages === 1 ? "page" : "pages"} · {formatBytes(result.size)}
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-3 w-full max-w-sm">
            <button
              onClick={reset}
              className="flex-1 px-5 py-3 rounded-xl border border-white/10 hover:border-white/20 text-gray-300 hover:text-white font-semibold text-sm transition-all"
            >
              Convert Another
            </button>
            <button
              onClick={() => downloadBlob(result.blob, result.fileName)}
              className="flex-1 px-5 py-3 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-lg shadow-blue-600/20 transition-all"
            >
              <Download className="w-4 h-4" /> Download DOCX
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-8 flex-grow">
          <div className="lg:col-span-3 flex flex-col gap-6">
            <div className="glass-panel rounded-2xl p-6 border border-white/5 flex items-center gap-4">
              <div className="w-12 h-12 rounded-xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-400 flex-shrink-0">
                <FileText className="w-6 h-6" />
              </div>
              <div className="min-w-0 flex-grow">
                <h4 className="text-sm font-bold text-white truncate">
                  {file.name}
                </h4>
                <p className="text-xs text-gray-400 mt-0.5">
                  {formatBytes(file.size)}
                </p>
              </div>
              <button
                onClick={reset}
                className="p-2 rounded-lg hover:bg-red-500/10 text-gray-500 hover:text-red-400 transition-colors"
                title="Remove file"
              >
                <Trash2 className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div
                onClick={() => setMode("editable")}
                className={`glass-panel rounded-2xl p-6 border transition-all cursor-pointer flex flex-col gap-3 ${
                  mode === "editable"
                    ? "border-blue-500 bg-blue-500/5 shadow-[0_4px_20px_rgba(59,130,246,0.15)]"
                    : "border-white/5 hover:border-white/20"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-lg font-bold font-space-grotesk text-white">
                    Editable Text
                  </h3>
                  <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-blue-500/10 text-blue-300 border border-blue-500/20">
                    Recommended
                  </span>
                </div>
                <p className="text-xs text-gray-400 leading-relaxed">
                  Extracts headings, paragraphs, bold/italic styles, and page breaks so you can freely edit the text in Word or Google Docs.
                </p>
              </div>

              <div
                onClick={() => setMode("visual")}
                className={`glass-panel rounded-2xl p-6 border transition-all cursor-pointer flex flex-col gap-3 ${
                  mode === "visual"
                    ? "border-blue-500 bg-blue-500/5 shadow-[0_4px_20px_rgba(59,130,246,0.15)]"
                    : "border-white/5 hover:border-white/20"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-lg font-bold font-space-grotesk text-white">
                    Exact Layout (Image)
                  </h3>
                  <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-amber-500/10 text-amber-300 border border-amber-500/20">
                    Visual Fidelity
                  </span>
                </div>
                <p className="text-xs text-gray-400 leading-relaxed">
                  Places each rendered PDF page inside a matching Word page. Preserves exact design, tables, graphics, and scanned documents.
                </p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-1">
            <div className="glass-panel rounded-2xl p-6 flex flex-col gap-6">
              <h3 className="text-base font-bold font-space-grotesk text-white">
                Convert Action
              </h3>
              <div className="flex gap-2 items-start text-xs text-gray-400 leading-relaxed bg-white/[0.01] border border-white/5 rounded-xl p-3.5">
                <Info className="w-4 h-4 text-gray-500 flex-shrink-0 mt-0.5" />
                <span>
                  100% browser-native conversion. Your document never leaves your device.
                </span>
              </div>
              <div className="flex flex-col gap-3 border-t border-white/5 pt-6">
                <button
                  onClick={convertToDocx}
                  className="w-full px-5 py-3 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-md shadow-blue-600/20 transition-all"
                >
                  <FileText className="w-4 h-4" /> Convert to DOCX
                </button>
                <button
                  onClick={reset}
                  className="w-full px-5 py-3 rounded-xl border border-white/10 hover:border-red-500/30 hover:bg-red-500/10 text-gray-400 hover:text-red-300 text-sm font-semibold transition-all"
                >
                  Clear File
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
