"use client";

import React, { useState, useRef } from "react";
import Link from "next/link";
import {
  Upload,
  Download,
  ArrowLeft,
  Loader2,
  Trash2,
  FileText,
  Plus,
  RefreshCw,
  FolderArchive,
  Layers,
} from "lucide-react";
import JSZip from "jszip";
import confetti from "canvas-confetti";
import {
  loadPdfJs,
  openPdfDocument,
  closePdfDocument,
  renderPageToCanvas,
  downloadBlob,
  downloadDataUrl,
  formatBytes,
  isPdfFile,
  getPdfErrorMessage,
} from "../../lib/pdfjs";

const SCALE_OPTIONS = [
  { value: 1.5, label: "Standard (1.5×)" },
  { value: 2.0, label: "High (2×)" },
  { value: 3.0, label: "Ultra (3×)" },
];

export default function PdfToImageClient({
  defaultFormat = "image/png",
  titleOverride = "Multiple PDF to Image Converter",
  subtitleOverride = "Convert single or multiple PDF documents into high-resolution PNG or JPG images. 100% private, local client-side processing.",
} = {}) {
  const [pdfFiles, setPdfFiles] = useState([]);
  const [outputFormat, setOutputFormat] = useState(defaultFormat); // image/png | image/jpeg
  const [scale, setScale] = useState(2.0);
  const [jpegQuality, setJpegQuality] = useState(0.92);
  const [loading, setLoading] = useState(false);
  const [progressText, setProgressText] = useState("");
  const [progressPercent, setProgressPercent] = useState(0);
  const [error, setError] = useState("");
  const [selectedDocId, setSelectedDocId] = useState(null);
  const [dragActive, setDragActive] = useState(false);
  const fileInputRef = useRef(null);
  const addMoreInputRef = useRef(null);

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
    const files = Array.from(e.dataTransfer.files).filter(isPdfFile);
    if (files.length > 0) {
      processFiles(files);
    } else {
      setError("Please drop valid PDF files.");
    }
  };

  const handleFileChange = (e) => {
    const files = Array.from(e.target.files || []).filter(isPdfFile);
    if (files.length > 0) {
      processFiles(files);
    } else if (e.target.files && e.target.files.length > 0) {
      setError("Please select valid PDF files.");
    }
    if (e.target) e.target.value = "";
  };

  const renderSingleFile = async (
    pdfjsLib,
    file,
    docIdx,
    totalDocs,
    targetFormat,
    targetScale,
    targetQuality
  ) => {
    const fileBuffer = await file.arrayBuffer();
    const pdf = await openPdfDocument(pdfjsLib, fileBuffer);
    const numPages = pdf.numPages;
    const renderedPages = [];
    const ext = targetFormat === "image/jpeg" ? "jpg" : "png";
    const baseName = file.name.replace(/\.[^/.]+$/, "");
    const fillWhite = targetFormat === "image/jpeg";

    try {
      for (let i = 1; i <= numPages; i++) {
        const overallProgress = Math.round(
          ((docIdx + (i - 1) / numPages) / totalDocs) * 100
        );
        setProgressPercent(overallProgress);
        setProgressText(`Rendering ${file.name} (page ${i}/${numPages})...`);

        const page = await pdf.getPage(i);
        const { canvas } = await renderPageToCanvas(page, {
          scale: targetScale,
          fillWhite,
        });

        const dataUrl =
          targetFormat === "image/jpeg"
            ? canvas.toDataURL("image/jpeg", targetQuality)
            : canvas.toDataURL("image/png");

        // Estimate decoded byte size from base64 length
        const base64Part = dataUrl.split(",")[1] || "";
        const estimatedBytes = Math.round((base64Part.length * 3) / 4);

        renderedPages.push({
          pageNumber: i,
          dataUrl,
          format: targetFormat,
          ext: ext.toUpperCase(),
          width: canvas.width,
          height: canvas.height,
          estimatedBytes,
          fileName: `${baseName}_page_${i}.${ext}`,
        });

        // Release canvas memory promptly
        canvas.width = 0;
        canvas.height = 0;
        page.cleanup?.();
      }
    } finally {
      await closePdfDocument(pdf);
    }

    return {
      id: `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
      file,
      name: file.name,
      size: file.size,
      pageCount: numPages,
      format: targetFormat,
      scale: targetScale,
      pages: renderedPages,
    };
  };

  const processFiles = async (newFiles) => {
    setError("");
    setLoading(true);
    setProgressPercent(0);
    setProgressText("Loading PDF engine...");

    try {
      const pdfjsLib = await loadPdfJs();
      const processedDocs = [];
      const failedNames = [];
      const totalDocs = newFiles.length;

      for (let docIdx = 0; docIdx < totalDocs; docIdx++) {
        const file = newFiles[docIdx];
        setProgressText(`Processing PDF ${docIdx + 1} of ${totalDocs}: ${file.name}`);
        try {
          const doc = await renderSingleFile(
            pdfjsLib,
            file,
            docIdx,
            totalDocs,
            outputFormat,
            scale,
            jpegQuality
          );
          processedDocs.push(doc);
        } catch (fileErr) {
          console.error(`Failed to render ${file.name}:`, fileErr);
          failedNames.push(`${file.name}: ${getPdfErrorMessage(fileErr)}`);
        }
      }

      if (processedDocs.length > 0) {
        setPdfFiles((prev) => {
          const updated = [...prev, ...processedDocs];
          if (!selectedDocId || !updated.some((d) => d.id === selectedDocId)) {
            setSelectedDocId(processedDocs[0].id);
          }
          return updated;
        });

        setProgressPercent(100);
        confetti({
          particleCount: 75,
          spread: 60,
          origin: { y: 0.8 },
        });
      }

      if (failedNames.length > 0) {
        setError(failedNames.join(" | "));
      }
    } catch (err) {
      console.error("PDF Render Error:", err);
      setError(
        getPdfErrorMessage(
          err,
          "Error processing PDF files. Protected or corrupted PDFs cannot be converted."
        )
      );
    } finally {
      setLoading(false);
      setProgressText("");
    }
  };

  const reconvertAll = async () => {
    if (pdfFiles.length === 0) return;
    setError("");
    setLoading(true);
    setProgressPercent(0);
    setProgressText("Re-rendering with new settings...");

    try {
      const pdfjsLib = await loadPdfJs();
      const updatedDocs = [];
      const totalDocs = pdfFiles.length;

      for (let i = 0; i < totalDocs; i++) {
        const existing = pdfFiles[i];
        const reRendered = await renderSingleFile(
          pdfjsLib,
          existing.file,
          i,
          totalDocs,
          outputFormat,
          scale,
          jpegQuality
        );
        updatedDocs.push({ ...reRendered, id: existing.id });
      }

      setPdfFiles(updatedDocs);
      setProgressPercent(100);
    } catch (err) {
      console.error("Re-convert error:", err);
      setError(getPdfErrorMessage(err, "Failed to re-convert PDF files."));
    } finally {
      setLoading(false);
      setProgressText("");
    }
  };

  const removeDoc = (id) => {
    setPdfFiles((prev) => {
      const filtered = prev.filter((d) => d.id !== id);
      if (selectedDocId === id) {
        setSelectedDocId(filtered.length > 0 ? filtered[0].id : null);
      }
      return filtered;
    });
  };

  const clearAll = () => {
    setPdfFiles([]);
    setSelectedDocId(null);
    setError("");
    setProgressPercent(0);
  };

  const downloadSinglePage = (page) => {
    downloadDataUrl(page.dataUrl, page.fileName);
  };

  const downloadDocZip = async (doc) => {
    const zip = new JSZip();
    const folderName = doc.name.replace(/\.[^/.]+$/, "");

    doc.pages.forEach((page) => {
      const base64Data = page.dataUrl.split(",")[1];
      zip.file(page.fileName, base64Data, { base64: true });
    });

    const content = await zip.generateAsync({ type: "blob" });
    downloadBlob(content, `${folderName}_images.zip`);
  };

  const downloadAllZip = async () => {
    if (pdfFiles.length === 0) return;
    const zip = new JSZip();

    pdfFiles.forEach((doc) => {
      const docFolder = doc.name.replace(/\.[^/.]+$/, "");
      doc.pages.forEach((page) => {
        const base64Data = page.dataUrl.split(",")[1];
        if (pdfFiles.length === 1) {
          zip.file(page.fileName, base64Data, { base64: true });
        } else {
          zip.folder(docFolder).file(page.fileName, base64Data, { base64: true });
        }
      });
    });

    const content = await zip.generateAsync({ type: "blob" });
    downloadBlob(content, `CVGrid_Converted_PDF_Images.zip`);
  };

  const totalPagesCount = pdfFiles.reduce((acc, d) => acc + d.pages.length, 0);
  const activeDoc = pdfFiles.find((d) => d.id === selectedDocId) || pdfFiles[0];
  const needsReconvert =
    pdfFiles.length > 0 &&
    pdfFiles.some((d) => d.format !== outputFormat || d.scale !== scale);

  return (
    <div className="max-w-6xl mx-auto px-4 py-12 flex-grow w-full">
      {/* Header / Back Link */}
      <div className="mb-8">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-sm text-gray-400 hover:text-indigo-400 transition-colors mb-4"
        >
          <ArrowLeft size={16} /> Back to All PDF Tools
        </Link>
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-extrabold font-space-grotesk text-white">
              {titleOverride}
            </h1>
            <p className="text-gray-400 text-sm mt-1">{subtitleOverride}</p>
          </div>

          {pdfFiles.length > 0 && (
            <div className="flex items-center gap-3 flex-wrap">
              <button
                onClick={() => addMoreInputRef.current?.click()}
                disabled={loading}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold bg-white/5 hover:bg-white/10 text-gray-200 border border-white/10 transition-colors disabled:opacity-50"
              >
                <Plus size={15} /> Add More PDFs
              </button>
              <input
                ref={addMoreInputRef}
                type="file"
                multiple
                accept=".pdf,application/pdf"
                className="hidden"
                onChange={handleFileChange}
              />
              <button
                onClick={downloadAllZip}
                disabled={loading}
                className="inline-flex items-center gap-2 px-5 py-2 rounded-xl text-sm font-semibold bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white shadow-lg shadow-blue-500/20 transition-all disabled:opacity-50"
              >
                <FolderArchive size={16} /> Download All ({totalPagesCount} Images)
              </button>
              <button
                onClick={clearAll}
                disabled={loading}
                className="p-2 text-gray-400 hover:text-red-400 hover:bg-red-500/10 rounded-xl transition-colors"
                title="Clear all files"
              >
                <Trash2 size={18} />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Conversion Settings Bar */}
      <div className="mb-6 p-4 rounded-2xl border border-white/10 bg-white/[0.02] flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-4">
          {/* Format */}
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-gray-400 uppercase tracking-wider">
              Format
            </span>
            <div className="inline-flex rounded-lg bg-black/30 p-1 border border-white/10">
              <button
                type="button"
                onClick={() => setOutputFormat("image/png")}
                className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors ${
                  outputFormat === "image/png"
                    ? "bg-blue-600 text-white"
                    : "text-gray-400 hover:text-white"
                }`}
              >
                PNG
              </button>
              <button
                type="button"
                onClick={() => setOutputFormat("image/jpeg")}
                className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors ${
                  outputFormat === "image/jpeg"
                    ? "bg-blue-600 text-white"
                    : "text-gray-400 hover:text-white"
                }`}
              >
                JPG
              </button>
            </div>
          </div>

          {/* Resolution */}
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-gray-400 uppercase tracking-wider">
              Resolution
            </span>
            <select
              value={scale}
              onChange={(e) => setScale(Number(e.target.value))}
              className="px-3 py-1.5 rounded-lg bg-black/30 border border-white/10 text-xs font-medium text-white focus:outline-none focus:border-blue-500"
            >
              {SCALE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value} className="bg-[#0f131b]">
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {/* JPG Quality */}
          {outputFormat === "image/jpeg" && (
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-gray-400 uppercase tracking-wider">
                Quality
              </span>
              <input
                type="range"
                min="0.6"
                max="1"
                step="0.02"
                value={jpegQuality}
                onChange={(e) => setJpegQuality(Number(e.target.value))}
                className="w-24 accent-blue-500"
              />
              <span className="text-xs text-gray-300 w-9">
                {Math.round(jpegQuality * 100)}%
              </span>
            </div>
          )}
        </div>

        {pdfFiles.length > 0 && (
          <button
            type="button"
            onClick={reconvertAll}
            disabled={loading}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all disabled:opacity-50 ${
              needsReconvert
                ? "bg-amber-500/20 border border-amber-500/40 text-amber-300 hover:bg-amber-500/30"
                : "bg-white/5 border border-white/10 text-gray-300 hover:bg-white/10"
            }`}
          >
            <RefreshCw size={13} />
            {needsReconvert ? "Apply Settings & Re-convert" : "Re-convert"}
          </button>
        )}
      </div>

      {/* Upload Zone when no files */}
      {pdfFiles.length === 0 && !loading && (
        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          className={`border-2 border-dashed rounded-3xl p-12 text-center cursor-pointer transition-all duration-300 relative group overflow-hidden max-w-3xl mx-auto my-8 ${
            dragActive
              ? "border-blue-500 bg-blue-500/10"
              : "border-white/10 hover:border-indigo-500/50 bg-white/[0.02] hover:bg-indigo-500/[0.02]"
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".pdf,application/pdf"
            className="hidden"
            onChange={handleFileChange}
          />
          <div className="w-16 h-16 rounded-2xl bg-blue-500/10 border border-blue-500/20 text-blue-400 flex items-center justify-center mx-auto mb-5 group-hover:scale-110 transition-transform">
            <Upload size={28} />
          </div>
          <h3 className="text-xl font-bold text-white mb-2 font-space-grotesk">
            Drop your PDF files here
          </h3>
          <p className="text-gray-400 text-sm max-w-md mx-auto mb-4">
            Select one or multiple PDF documents. Convert resume pages, portfolios, contracts, or certificates into high-quality{" "}
            {outputFormat === "image/jpeg" ? "JPG" : "PNG"} images.
          </p>
          <div className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-medium text-sm transition-colors shadow-lg shadow-blue-500/25">
            <Layers size={16} /> Browse Multiple PDFs
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-4 text-xs text-gray-500">
            <span>✓ Batch upload enabled</span>
            <span>✓ 100% Private (0 upload)</span>
            <span>✓ High-res {scale}× scaling</span>
          </div>
        </div>
      )}

      {/* Progress & Error indicators */}
      {loading && (
        <div className="max-w-2xl mx-auto my-8 p-6 glass-panel rounded-2xl border border-blue-500/20 text-center">
          <Loader2 className="animate-spin text-blue-400 mx-auto mb-3" size={32} />
          <p className="text-white font-medium text-sm mb-2">
            {progressText || "Processing PDF pages..."}
          </p>
          <div className="w-full bg-white/5 h-2 rounded-full overflow-hidden mb-2">
            <div
              className="h-full bg-gradient-to-r from-blue-500 to-indigo-500 transition-all duration-300"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
          <span className="text-xs text-gray-400">{progressPercent}% complete</span>
        </div>
      )}

      {error && (
        <div className="max-w-3xl mx-auto my-4 p-4 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-sm text-center">
          {error}
        </div>
      )}

      {/* Processed Documents View */}
      {pdfFiles.length > 0 && !loading && (
        <div className="space-y-8 mt-6">
          {/* Document Tabs selector if multiple PDFs */}
          {pdfFiles.length > 1 && (
            <div className="flex items-center gap-2 overflow-x-auto pb-2 border-b border-white/5">
              {pdfFiles.map((doc) => (
                <button
                  key={doc.id}
                  onClick={() => setSelectedDocId(doc.id)}
                  className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition-all whitespace-nowrap ${
                    (activeDoc && activeDoc.id === doc.id)
                      ? "bg-blue-500/20 border border-blue-500/30 text-blue-300 shadow-md shadow-blue-500/10"
                      : "bg-white/5 hover:bg-white/10 text-gray-400 border border-transparent"
                  }`}
                >
                  <FileText size={15} />
                  <span className="max-w-[160px] truncate">{doc.name}</span>
                  <span className="text-xs px-2 py-0.5 rounded-full bg-white/10 text-gray-300">
                    {doc.pages.length}p
                  </span>
                </button>
              ))}
            </div>
          )}

          {/* Active Document Details & Page Grid */}
          {activeDoc && (
            <div className="glass-panel p-6 rounded-2xl border border-white/5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6 pb-4 border-b border-white/5">
                <div>
                  <h3 className="text-lg font-bold text-white flex items-center gap-2">
                    <FileText size={18} className="text-blue-400" />
                    {activeDoc.name}
                  </h3>
                  <p className="text-xs text-gray-400 mt-0.5">
                    {activeDoc.pages.length} {activeDoc.pages.length === 1 ? "page" : "pages"} rendered ·{" "}
                    {formatBytes(activeDoc.size)} source ·{" "}
                    {activeDoc.format === "image/jpeg" ? "JPG" : "PNG"} @ {activeDoc.scale}×
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  <button
                    onClick={() => downloadDocZip(activeDoc)}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-white/10 hover:bg-white/15 text-gray-200 transition-colors"
                  >
                    <Download size={14} /> Download {activeDoc.pages.length} Pages (ZIP)
                  </button>
                  <button
                    onClick={() => removeDoc(activeDoc.id)}
                    className="p-2 text-gray-400 hover:text-red-400 hover:bg-red-500/10 rounded-xl transition-colors"
                    title="Remove this PDF"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>

              {/* Grid of rendered pages */}
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
                {activeDoc.pages.map((page) => (
                  <div
                    key={page.pageNumber}
                    className="group relative rounded-xl border border-white/10 bg-black/40 p-3 hover:border-blue-500/40 transition-all flex flex-col justify-between"
                  >
                    <div className="relative aspect-[3/4] w-full rounded-lg overflow-hidden bg-white/5 flex items-center justify-center mb-3">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={page.dataUrl}
                        alt={`Page ${page.pageNumber} of ${activeDoc.name}`}
                        className="w-full h-full object-contain"
                      />
                      <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2 p-2">
                        <button
                          onClick={() => downloadSinglePage(page)}
                          className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-medium text-xs flex items-center gap-1 shadow-md"
                        >
                          <Download size={12} /> Save {page.ext}
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-xs text-gray-400">
                      <div>
                        <span className="font-medium text-gray-300 block">
                          Page {page.pageNumber}
                        </span>
                        <span className="text-[10px] text-gray-500">
                          {page.width}×{page.height} · ~{formatBytes(page.estimatedBytes)}
                        </span>
                      </div>
                      <button
                        onClick={() => downloadSinglePage(page)}
                        className="text-blue-400 hover:text-blue-300 font-medium inline-flex items-center gap-1"
                      >
                        <Download size={12} /> {page.ext}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
