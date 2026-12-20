"use client";

import React, { useState, useRef } from "react";
import Link from "next/link";
import {
  Upload,
  Presentation,
  Loader2,
  Trash2,
  ArrowLeft,
  Download,
  CheckCircle2,
  Info,
} from "lucide-react";
import confetti from "canvas-confetti";
import {
  loadPdfJs,
  openPdfDocument,
  closePdfDocument,
  renderPageToCanvas,
  downloadBlob,
  formatBytes,
  isPdfFile,
  getPdfErrorMessage,
} from "../../lib/pdfjs";

const LAYOUT_OPTIONS = [
  { id: "match", label: "Match PDF", desc: "Exact page aspect ratio" },
  { id: "16x9", label: "Widescreen 16:9", desc: "Modern presentation" },
  { id: "4x3", label: "Standard 4:3", desc: "Classic slide ratio" },
];

export default function PdfToPptxClient() {
  const [file, setFile] = useState(null);
  const [layoutMode, setLayoutMode] = useState("match");
  const [scale, setScale] = useState(2.0);
  const [includeNotes, setIncludeNotes] = useState(true);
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

  const convertToPptx = async () => {
    if (!file) return;
    setLoading(true);
    setProgress(0);
    setError("");
    setStatusText("Loading PDF & PowerPoint engines...");

    try {
      const [pdfjsLib, pptxMod] = await Promise.all([
        loadPdfJs(),
        import("pptxgenjs"),
      ]);
      const PptxGenJS = pptxMod.default || pptxMod;

      const arrayBuffer = await file.arrayBuffer();
      const pdf = await openPdfDocument(pdfjsLib, arrayBuffer);
      const numPages = pdf.numPages;
      const baseName = file.name.replace(/\.[^/.]+$/, "");

      const pptx = new PptxGenJS();
      pptx.title = baseName;
      pptx.author = "CVGrid Convert";

      // Configure presentation dimensions in inches
      let slideW = 10;
      let slideH = 5.625;

      try {
        const firstPage = await pdf.getPage(1);
        const firstViewport = firstPage.getViewport({ scale: 1.0 });

        if (layoutMode === "match") {
          const pdfWIn = firstViewport.width / 72;
          const pdfHIn = firstViewport.height / 72;
          // Normalize largest side to 13.333 in max so slides feel standard in PowerPoint
          const maxSide = Math.max(pdfWIn, pdfHIn);
          const factor = maxSide > 13.333 ? 13.333 / maxSide : maxSide < 7.5 ? 10 / maxSide : 1;
          slideW = Number((pdfWIn * factor).toFixed(3));
          slideH = Number((pdfHIn * factor).toFixed(3));
          pptx.defineLayout({ name: "PDF_MATCH", width: slideW, height: slideH });
          pptx.layout = "PDF_MATCH";
        } else if (layoutMode === "4x3") {
          pptx.layout = "LAYOUT_4x3";
          slideW = 10;
          slideH = 7.5;
        } else {
          pptx.layout = "LAYOUT_WIDE";
          slideW = 13.333;
          slideH = 7.5;
        }

        for (let i = 1; i <= numPages; i++) {
          setProgress(Math.round(((i - 1) / numPages) * 85));
          setStatusText(`Converting page ${i} of ${numPages} to slide...`);

          const page = await pdf.getPage(i);
          const baseViewport = page.getViewport({ scale: 1.0 });
          const { canvas } = await renderPageToCanvas(page, {
            scale,
            fillWhite: true,
            maxDimension: 2600,
          });

          const dataUrl = canvas.toDataURL("image/jpeg", 0.92);
          const slide = pptx.addSlide();
          slide.background = { color: "FFFFFF" };

          // Fit image into slide while preserving aspect ratio
          const imgRatio = baseViewport.width / baseViewport.height;
          const slideRatio = slideW / slideH;
          let drawW = slideW;
          let drawH = slideH;
          if (imgRatio > slideRatio) {
            drawH = slideW / imgRatio;
          } else {
            drawW = slideH * imgRatio;
          }
          const x = (slideW - drawW) / 2;
          const y = (slideH - drawH) / 2;

          slide.addImage({
            data: dataUrl,
            x,
            y,
            w: drawW,
            h: drawH,
          });

          if (includeNotes) {
            try {
              const textContent = await page.getTextContent();
              const text = textContent.items
                .map((it) => it.str || "")
                .join(" ")
                .replace(/\s+/g, " ")
                .trim();
              if (text) {
                slide.addNotes(text);
              }
            } catch {
              // ignore speaker notes extraction errors
            }
          }

          canvas.width = 0;
          canvas.height = 0;
          page.cleanup?.();
        }
      } finally {
        await closePdfDocument(pdf);
      }

      setProgress(92);
      setStatusText("Packaging PPTX presentation...");
      const blob = await pptx.write({ outputType: "blob" });
      const fileName = `${baseName}.pptx`;

      setProgress(100);
      setResult({ blob, fileName, size: blob.size, slides: numPages });
      downloadBlob(blob, fileName);

      confetti({
        particleCount: 90,
        spread: 70,
        origin: { y: 0.8 },
      });
    } catch (err) {
      console.error("PDF to PPTX error:", err);
      setError(
        getPdfErrorMessage(
          err,
          "Failed to convert PDF to PPTX. Make sure the file is not password protected."
        )
      );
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
          <span className="w-10 h-10 rounded-xl bg-gradient-to-tr from-orange-500 to-amber-600 flex items-center justify-center text-white shadow-md">
            <Presentation className="w-5.5 h-5.5" />
          </span>
          PDF to PPTX Converter
        </h1>
        <p className="text-gray-400 mt-2 max-w-2xl">
          Turn any PDF into a ready-to-present PowerPoint (.pptx) slide deck in seconds. Every page becomes a crisp slide with optional extracted speaker notes.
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
              ? "border-orange-500 bg-orange-500/10"
              : "border-white/10 hover:border-orange-500/40 bg-white/[0.01] hover:bg-white/[0.02]"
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
            <Upload className="w-8 h-8 text-orange-400" />
          </div>
          <h3 className="text-xl font-bold font-space-grotesk text-white mb-2">
            Drop your PDF file here
          </h3>
          <p className="text-sm text-gray-400 max-w-md leading-relaxed">
            Converts every page into a high-res PowerPoint slide locally in your browser.
          </p>
        </div>
      ) : loading ? (
        <div className="flex-grow min-h-[340px] glass-panel rounded-2xl p-12 flex flex-col items-center justify-center">
          <Loader2 className="w-10 h-10 text-orange-500 animate-spin mb-4" />
          <h3 className="text-lg font-bold font-space-grotesk text-white mb-2">
            {statusText || "Creating PPTX slides..."}
          </h3>
          <div className="w-56 bg-white/5 rounded-full h-1.5 overflow-hidden">
            <div
              className="bg-orange-500 h-1.5 rounded-full transition-all duration-200"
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
              PPTX Ready!
            </h2>
            <p className="text-sm text-gray-400 mt-1">
              {result.fileName} · {result.slides}{" "}
              {result.slides === 1 ? "slide" : "slides"} · {formatBytes(result.size)}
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
              className="flex-1 px-5 py-3 rounded-xl bg-gradient-to-r from-orange-600 to-amber-600 hover:from-orange-500 hover:to-amber-500 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-lg shadow-orange-600/20 transition-all"
            >
              <Download className="w-4 h-4" /> Download PPTX
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-8 flex-grow">
          <div className="lg:col-span-3 flex flex-col gap-6">
            <div className="glass-panel rounded-2xl p-6 border border-white/5 flex items-center gap-4">
              <div className="w-12 h-12 rounded-xl bg-orange-500/10 border border-orange-500/20 flex items-center justify-center text-orange-400 flex-shrink-0">
                <Presentation className="w-6 h-6" />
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

            <div className="glass-panel rounded-2xl p-6 border border-white/5 flex flex-col gap-5">
              <div>
                <span className="block text-xs font-bold uppercase tracking-wider text-gray-400 mb-3">
                  Slide Aspect Ratio
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {LAYOUT_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setLayoutMode(opt.id)}
                      className={`p-3 rounded-xl border text-left transition-all ${
                        layoutMode === opt.id
                          ? "border-orange-500/60 bg-orange-500/10 text-white"
                          : "border-white/10 bg-white/[0.02] text-gray-400 hover:bg-white/5"
                      }`}
                    >
                      <div className="text-sm font-bold">{opt.label}</div>
                      <div className="text-[10px] text-gray-400 mt-0.5">
                        {opt.desc}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 pt-4 border-t border-white/5">
                <div className="flex items-center gap-3">
                  <span className="text-xs font-bold uppercase tracking-wider text-gray-400">
                    Quality
                  </span>
                  <div className="inline-flex rounded-lg bg-black/30 p-1 border border-white/10">
                    <button
                      type="button"
                      onClick={() => setScale(1.5)}
                      className={`px-3 py-1 rounded-md text-xs font-semibold ${
                        scale === 1.5
                          ? "bg-orange-600 text-white"
                          : "text-gray-400 hover:text-white"
                      }`}
                    >
                      Standard (1.5×)
                    </button>
                    <button
                      type="button"
                      onClick={() => setScale(2.0)}
                      className={`px-3 py-1 rounded-md text-xs font-semibold ${
                        scale === 2.0
                          ? "bg-orange-600 text-white"
                          : "text-gray-400 hover:text-white"
                      }`}
                    >
                      High (2×)
                    </button>
                  </div>
                </div>

                <label className="flex items-center gap-2 text-xs text-gray-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={includeNotes}
                    onChange={(e) => setIncludeNotes(e.target.checked)}
                    className="accent-orange-500 w-4 h-4 rounded"
                  />
                  Extract PDF text into speaker notes
                </label>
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
                  100% private client-side conversion. Opens cleanly in PowerPoint, Keynote, and Google Slides.
                </span>
              </div>
              <div className="flex flex-col gap-3 border-t border-white/5 pt-6">
                <button
                  onClick={convertToPptx}
                  className="w-full px-5 py-3 rounded-xl bg-gradient-to-r from-orange-600 to-amber-600 hover:from-orange-500 hover:to-amber-500 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-md shadow-orange-600/20 transition-all"
                >
                  <Presentation className="w-4 h-4" /> Convert to PPTX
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
