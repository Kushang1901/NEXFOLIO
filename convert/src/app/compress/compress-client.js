"use client";

import React, { useState, useRef, useEffect } from "react";
import Link from "next/link";
import {
  Upload,
  FileText,
  Loader2,
  Trash2,
  ArrowLeft,
  Zap,
  Download,
  Info,
  CheckCircle2,
} from "lucide-react";
import { PDFDocument } from "pdf-lib";
import confetti from "canvas-confetti";
import {
  loadPdfJs,
  openPdfDocument,
  closePdfDocument,
  renderPageToCanvas,
  canvasToBlob,
  formatBytes,
  isPdfFile,
  getPdfErrorMessage,
} from "../../lib/pdfjs";

const RASTER_PRESETS = {
  balanced: { label: "Balanced", scale: 1.5, quality: 0.72, desc: "Sharp text, good reduction" },
  strong: { label: "Strong", scale: 1.2, quality: 0.58, desc: "Smaller size, readable" },
  extreme: { label: "Extreme", scale: 1.0, quality: 0.42, desc: "Maximum shrink" },
};

export default function CompressPdf() {
  const [file, setFile] = useState(null);
  const [loading, setLoading] = useState(false);
  const [loadingProgress, setLoadingProgress] = useState(0);
  const [compressLevel, setCompressLevel] = useState("speedy"); // speedy | max
  const [rasterPreset, setRasterPreset] = useState("strong"); // balanced | strong | extreme
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [dragActive, setDragActive] = useState(false);
  const fileInputRef = useRef(null);
  const resultUrlRef = useRef(null);

  useEffect(() => {
    return () => {
      if (resultUrlRef.current) {
        URL.revokeObjectURL(resultUrlRef.current);
      }
    };
  }, []);

  const setResultWithCleanup = (nextResult) => {
    if (resultUrlRef.current) {
      URL.revokeObjectURL(resultUrlRef.current);
      resultUrlRef.current = null;
    }
    if (nextResult?.downloadUrl) {
      resultUrlRef.current = nextResult.downloadUrl;
    }
    setResult(nextResult);
  };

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
    const droppedFile = e.dataTransfer.files[0];
    if (isPdfFile(droppedFile)) {
      setFile(droppedFile);
      setError("");
      setResultWithCleanup(null);
    } else {
      setError("Please drop a valid PDF file.");
    }
  };

  const handleFileChange = (e) => {
    const selectedFile = e.target.files?.[0];
    if (isPdfFile(selectedFile)) {
      setFile(selectedFile);
      setError("");
      setResultWithCleanup(null);
    } else if (selectedFile) {
      setError("Please select a valid PDF file.");
    }
    if (e.target) e.target.value = "";
  };

  const compressPdf = async () => {
    if (!file) return;
    setLoading(true);
    setLoadingProgress(0);
    setError("");

    try {
      const arrayBuffer = await file.arrayBuffer();

      if (compressLevel === "speedy") {
        setLoadingProgress(25);
        const pdfDoc = await PDFDocument.load(arrayBuffer.slice(0));
        setLoadingProgress(65);
        const compressedBytes = await pdfDoc.save({
          useObjectStreams: true,
        });
        setLoadingProgress(100);
        handleCompressionSuccess(compressedBytes, arrayBuffer);
      } else {
        const preset = RASTER_PRESETS[rasterPreset] || RASTER_PRESETS.strong;
        const pdfjsLib = await loadPdfJs();
        const pdf = await openPdfDocument(pdfjsLib, arrayBuffer);
        const numPages = pdf.numPages;

        const newPdfDoc = await PDFDocument.create();

        try {
          for (let i = 1; i <= numPages; i++) {
            setLoadingProgress(Math.round(((i - 1) / numPages) * 100));
            const page = await pdf.getPage(i);

            // Preserve original PDF point dimensions so the compressed PDF prints at the right size
            const baseViewport = page.getViewport({ scale: 1.0 });
            const { canvas } = await renderPageToCanvas(page, {
              scale: preset.scale,
              fillWhite: true,
              maxDimension: 2600,
            });

            const jpegBlob = await canvasToBlob(
              canvas,
              "image/jpeg",
              preset.quality
            );
            const jpegBytes = new Uint8Array(await jpegBlob.arrayBuffer());

            const embeddedImage = await newPdfDoc.embedJpg(jpegBytes);
            const newPage = newPdfDoc.addPage([
              baseViewport.width,
              baseViewport.height,
            ]);
            newPage.drawImage(embeddedImage, {
              x: 0,
              y: 0,
              width: baseViewport.width,
              height: baseViewport.height,
            });

            canvas.width = 0;
            canvas.height = 0;
            page.cleanup?.();
          }
        } finally {
          await closePdfDocument(pdf);
        }

        const compressedBytes = await newPdfDoc.save({
          useObjectStreams: true,
        });
        setLoadingProgress(100);
        handleCompressionSuccess(compressedBytes, arrayBuffer);
      }
    } catch (err) {
      console.error("Compression error:", err);
      setError(
        getPdfErrorMessage(
          err,
          "Failed to compress PDF. The document might be password protected or corrupted."
        )
      );
    } finally {
      setLoading(false);
    }
  };

  const handleCompressionSuccess = (compressedBytes, originalArrayBuffer) => {
    const alreadyOptimal = compressedBytes.length >= file.size;
    const finalBytes = alreadyOptimal
      ? new Uint8Array(originalArrayBuffer)
      : compressedBytes;
    const finalSize = finalBytes.length;
    const savingsPercent = alreadyOptimal
      ? 0
      : Number(((1 - finalSize / file.size) * 100).toFixed(1));

    const blob = new Blob([finalBytes], { type: "application/pdf" });
    const downloadUrl = URL.createObjectURL(blob);

    setResultWithCleanup({
      size: finalSize,
      savings: savingsPercent,
      alreadyOptimal,
      mode: compressLevel,
      downloadUrl,
      fileName: `${file.name.replace(/\.[^/.]+$/, "")}_compressed.pdf`,
    });

    if (!alreadyOptimal) {
      confetti({
        particleCount: 100,
        spread: 70,
        origin: { y: 0.8 },
      });
    }
  };

  const downloadResult = () => {
    if (!result) return;
    const link = document.createElement("a");
    link.href = result.downloadUrl;
    link.download = result.fileName;
    link.style.display = "none";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const tryMaxShrink = () => {
    setResultWithCleanup(null);
    setCompressLevel("max");
  };

  const reset = () => {
    setFile(null);
    setResultWithCleanup(null);
    setError("");
    setLoadingProgress(0);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  return (
    <div className="flex-grow max-w-5xl mx-auto px-6 py-12 w-full flex flex-col">
      {/* Back Navigation */}
      <div className="mb-8">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-sm text-gray-400 hover:text-white transition-colors duration-200 decoration-none"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Dashboard
        </Link>
      </div>

      {/* Header */}
      <div className="mb-10 text-center md:text-left">
        <h1 className="text-3xl md:text-4xl font-extrabold font-space-grotesk text-white flex items-center justify-center md:justify-start gap-3">
          <span className="w-10 h-10 rounded-xl bg-gradient-to-tr from-rose-500 to-red-600 flex items-center justify-center text-white shadow-md">
            <Zap className="w-5.5 h-5.5" />
          </span>
          Compress PDF Size
        </h1>
        <p className="text-gray-400 mt-2 max-w-xl">
          Reduce the file size of your PDF document. Ideal for optimizing resume files to bypass upload limits on job application portals.
        </p>
      </div>

      {error && (
        <div className="mb-6 p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-red-300 text-sm">
          {error}
        </div>
      )}

      {/* Workspace Area */}
      {!file ? (
        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          className={`flex-grow min-h-[350px] rounded-2xl border-2 border-dashed transition-all duration-300 flex flex-col items-center justify-center cursor-pointer p-8 group text-center ${
            dragActive
              ? "border-rose-500 bg-rose-500/10"
              : "border-white/10 hover:border-rose-500/40 bg-white/[0.01] hover:bg-white/[0.02]"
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
            <Upload className="w-8 h-8 text-gray-400 group-hover:text-rose-400 transition-colors" />
          </div>
          <h3 className="text-xl font-bold font-space-grotesk text-white mb-2">
            Drag &amp; drop your PDF file here
          </h3>
          <p className="text-sm text-gray-400 max-w-xs leading-relaxed">
            Select a PDF document. Processing is 100% private.
          </p>
        </div>
      ) : loading ? (
        <div className="flex-grow min-h-[350px] glass-panel rounded-2xl p-12 flex flex-col items-center justify-center">
          <Loader2 className="w-10 h-10 text-rose-500 animate-spin mb-4" />
          <h3 className="text-lg font-bold font-space-grotesk text-white mb-2">
            Optimizing Document...
          </h3>
          <div className="w-48 bg-white/5 rounded-full h-1.5 overflow-hidden">
            <div
              className="bg-rose-500 h-1.5 rounded-full transition-all duration-200"
              style={{ width: `${loadingProgress}%` }}
            ></div>
          </div>
          <span className="text-xs text-gray-400 mt-2">
            {loadingProgress}% completed
          </span>
        </div>
      ) : result ? (
        /* Results View */
        <div className="glass-panel rounded-2xl p-8 max-w-2xl mx-auto w-full text-center flex flex-col items-center gap-6">
          <div
            className={`w-14 h-14 rounded-full flex items-center justify-center border ${
              result.alreadyOptimal
                ? "bg-amber-500/10 border-amber-500/20 text-amber-400"
                : "bg-emerald-500/10 border-emerald-500/20 text-emerald-400"
            }`}
          >
            {result.alreadyOptimal ? (
              <Info className="w-8 h-8" />
            ) : (
              <CheckCircle2 className="w-8 h-8" />
            )}
          </div>

          <div>
            <h2 className="text-2xl font-bold font-space-grotesk text-white">
              {result.alreadyOptimal
                ? "Already Well Optimized"
                : "Compression Complete!"}
            </h2>
            {result.alreadyOptimal && (
              <p className="text-xs text-gray-400 mt-2 max-w-md">
                {result.mode === "speedy"
                  ? "Vector optimization could not shrink this file further without altering its content. Original file kept. Try Max Shrink mode if you need a smaller file size."
                  : "This PDF is already smaller than the selected raster preset. Original file kept. Try the Extreme preset to reduce further."}
              </p>
            )}
          </div>

          <div className="grid grid-cols-3 gap-4 w-full max-w-md my-2">
            <div className="p-4 rounded-xl bg-white/5 border border-white/10">
              <span className="text-xs text-gray-400 block mb-1">Original</span>
              <span className="text-base font-bold text-gray-300">
                {formatBytes(file.size)}
              </span>
            </div>
            <div className="p-4 rounded-xl bg-indigo-500/10 border border-indigo-500/20">
              <span className="text-xs text-indigo-300 block mb-1">Result</span>
              <span className="text-base font-bold text-white">
                {formatBytes(result.size)}
              </span>
            </div>
            <div
              className={`p-4 rounded-xl border ${
                result.alreadyOptimal
                  ? "bg-white/5 border-white/10"
                  : "bg-emerald-500/10 border-emerald-500/20"
              }`}
            >
              <span
                className={`text-xs block mb-1 ${
                  result.alreadyOptimal ? "text-gray-400" : "text-emerald-300"
                }`}
              >
                Saved
              </span>
              <span
                className={`text-base font-bold ${
                  result.alreadyOptimal ? "text-gray-300" : "text-emerald-400"
                }`}
              >
                {result.savings}%
              </span>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-3 w-full max-w-md">
            <button
              onClick={reset}
              className="flex-1 px-5 py-3 rounded-xl border border-white/10 hover:border-white/20 text-gray-400 hover:text-white font-semibold text-sm transition-all duration-200"
            >
              Compress Another
            </button>
            {result.alreadyOptimal && result.mode === "speedy" && (
              <button
                onClick={tryMaxShrink}
                className="flex-1 px-5 py-3 rounded-xl border border-amber-500/30 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 font-semibold text-sm transition-all duration-200"
              >
                Try Max Shrink
              </button>
            )}
            <button
              onClick={downloadResult}
              className="flex-1 px-5 py-3 rounded-xl bg-gradient-to-r from-rose-600 to-red-600 hover:from-rose-500 hover:to-red-500 text-white font-semibold text-sm flex items-center justify-center gap-1.5 shadow-md shadow-rose-600/20 hover:scale-102 transition-all duration-200"
            >
              <Download className="w-4.5 h-4.5" />
              Download PDF
            </button>
          </div>
        </div>
      ) : (
        /* Settings Options View */
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-8 flex-grow">
          {/* File details */}
          <div className="lg:col-span-3 flex flex-col gap-6">
            <div className="glass-panel rounded-2xl p-6 border border-white/5 flex items-center gap-4">
              <div className="w-12 h-12 rounded-xl bg-rose-500/10 border border-rose-500/20 flex items-center justify-center text-rose-400 flex-shrink-0">
                <FileText className="w-6 h-6" />
              </div>
              <div className="min-w-0 flex-grow">
                <h4 className="text-sm font-bold text-white truncate max-w-[300px] md:max-w-[500px]">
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

            {/* Config selectors */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Option 1: Speedy */}
              <div
                onClick={() => setCompressLevel("speedy")}
                className={`glass-panel rounded-2xl p-6 border transition-all duration-200 cursor-pointer text-left flex flex-col gap-4 ${
                  compressLevel === "speedy"
                    ? "border-rose-500 bg-rose-500/5 shadow-[0_4px_20px_rgba(244,63,94,0.15)]"
                    : "border-white/5 hover:border-white/20"
                }`}
              >
                <div className="flex justify-between items-center gap-2">
                  <h3 className="text-lg font-bold font-space-grotesk text-white">
                    Vector Optimize
                  </h3>
                  <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-rose-500/10 text-rose-300 border border-rose-500/20">
                    Text Selectable
                  </span>
                </div>
                <p className="text-xs text-gray-400 leading-relaxed">
                  Rebuilds the PDF with object stream compression while keeping all text vector-selectable, crisp, and ATS-friendly. Best for digital CVs.
                </p>
              </div>

              {/* Option 2: Max */}
              <div
                onClick={() => setCompressLevel("max")}
                className={`glass-panel rounded-2xl p-6 border transition-all duration-200 cursor-pointer text-left flex flex-col gap-4 ${
                  compressLevel === "max"
                    ? "border-rose-500 bg-rose-500/5 shadow-[0_4px_20px_rgba(244,63,94,0.15)]"
                    : "border-white/5 hover:border-white/20"
                }`}
              >
                <div className="flex justify-between items-center gap-2">
                  <h3 className="text-lg font-bold font-space-grotesk text-white">
                    Max Shrink (Scanned)
                  </h3>
                  <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-amber-500/10 text-amber-300 border border-amber-500/20">
                    Rasterized
                  </span>
                </div>
                <p className="text-xs text-gray-400 leading-relaxed">
                  Re-encodes pages as compressed JPEGs while preserving original page size. Drastically shrinks scanned portfolios or image-heavy PDFs.
                </p>
              </div>
            </div>

            {compressLevel === "max" && (
              <div className="glass-panel rounded-2xl p-5 border border-white/5">
                <span className="block text-xs font-bold uppercase tracking-wider text-gray-400 mb-3">
                  Shrink Strength
                </span>
                <div className="grid grid-cols-3 gap-3">
                  {Object.entries(RASTER_PRESETS).map(([key, preset]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setRasterPreset(key)}
                      className={`p-3 rounded-xl border text-left transition-all ${
                        rasterPreset === key
                          ? "border-rose-500/60 bg-rose-500/10 text-white"
                          : "border-white/10 bg-white/[0.02] text-gray-400 hover:bg-white/5"
                      }`}
                    >
                      <div className="text-sm font-bold">{preset.label}</div>
                      <div className="text-[10px] text-gray-400 mt-0.5">
                        {preset.desc}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Action Pane */}
          <div className="lg:col-span-1">
            <div className="glass-panel rounded-2xl p-6 flex flex-col gap-6">
              <h3 className="text-base font-bold font-space-grotesk text-white">
                Compression Action
              </h3>

              <div className="flex flex-col gap-1.5 text-xs text-gray-400 leading-relaxed bg-white/[0.01] border border-white/5 rounded-xl p-3.5">
                <div className="flex gap-2 items-start">
                  <Info className="w-4 h-4 text-gray-500 flex-shrink-0 mt-0.5" />
                  <span>
                    Many job portals limit uploads to <strong>2MB</strong>. Compression helps you stay under that limit.
                  </span>
                </div>
              </div>

              <div className="flex flex-col gap-3 border-t border-white/5 pt-6">
                <button
                  onClick={compressPdf}
                  className="w-full px-5 py-3 rounded-xl bg-gradient-to-r from-rose-600 to-red-600 hover:from-rose-500 hover:to-red-500 text-white font-semibold text-sm flex items-center justify-center gap-1.5 shadow-md shadow-rose-600/20 hover:scale-102 transition-all duration-200"
                >
                  <Zap className="w-4.5 h-4.5" />
                  Compress PDF
                </button>
                <button
                  onClick={reset}
                  className="w-full px-5 py-3 rounded-xl border border-white/10 hover:border-red-500/30 hover:bg-red-500/10 text-gray-400 hover:text-red-300 text-sm font-semibold transition-all duration-200"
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
