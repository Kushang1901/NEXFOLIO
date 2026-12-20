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
import { PDFDocument } from "pdf-lib";
import confetti from "canvas-confetti";
import { downloadBlob, formatBytes, canvasToBlob } from "../../lib/pdfjs";

const PAGE_SIZES = {
  a4: { label: "A4", ptW: 595.28, ptH: 841.89, pxW: 794, pxH: 1123 },
  letter: { label: "US Letter", ptW: 612, ptH: 792, pxW: 816, pxH: 1056 },
};

const DOC_STYLE = `
  .docx-render-root {
    font-family: Arial, Helvetica, sans-serif;
    color: #111827;
    background: #ffffff;
    font-size: 13.5px;
    line-height: 1.55;
    box-sizing: border-box;
    word-wrap: break-word;
  }
  .docx-render-root h1 { font-size: 24px; font-weight: 700; margin: 16px 0 10px; color: #0f172a; line-height: 1.25; }
  .docx-render-root h2 { font-size: 19px; font-weight: 700; margin: 14px 0 8px; color: #1e293b; line-height: 1.3; }
  .docx-render-root h3 { font-size: 16px; font-weight: 700; margin: 12px 0 6px; color: #1e293b; }
  .docx-render-root h4, .docx-render-root h5, .docx-render-root h6 { font-size: 14px; font-weight: 700; margin: 10px 0 4px; color: #334155; }
  .docx-render-root p { margin: 0 0 10px; }
  .docx-render-root ul, .docx-render-root ol { margin: 0 0 10px; padding-left: 24px; }
  .docx-render-root li { margin: 0 0 4px; }
  .docx-render-root table { width: 100%; border-collapse: collapse; margin: 12px 0; font-size: 12.5px; }
  .docx-render-root th, .docx-render-root td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; vertical-align: top; }
  .docx-render-root th { background: #f1f5f9; font-weight: 700; }
  .docx-render-root img { max-width: 100%; height: auto; display: block; margin: 8px 0; }
  .docx-render-root blockquote { border-left: 3px solid #cbd5e1; padding-left: 12px; margin: 10px 0; color: #475569; }
  .docx-render-root a { color: #2563eb; text-decoration: underline; }
  .docx-render-root strong, .docx-render-root b { font-weight: 700; }
  .docx-render-root em, .docx-render-root i { font-style: italic; }
`;

function isDocxFile(file) {
  if (!file) return false;
  const name = (file.name || "").toLowerCase();
  return (
    name.endsWith(".docx") ||
    file.type ===
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  );
}

export default function DocxToPdfClient() {
  const [file, setFile] = useState(null);
  const [pageFormat, setPageFormat] = useState("a4");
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

  const validateAndSet = (selected) => {
    if (!selected) return;
    const name = (selected.name || "").toLowerCase();
    if (name.endsWith(".doc") && !name.endsWith(".docx")) {
      setError(
        "Legacy binary .doc files cannot be converted locally. Please save it as .docx in Word or Google Docs and try again."
      );
      return;
    }
    if (!isDocxFile(selected)) {
      setError("Please select a valid .docx Word document.");
      return;
    }
    setFile(selected);
    setError("");
    setResult(null);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragActive(false);
    validateAndSet(e.dataTransfer.files[0]);
  };

  const handleFileChange = (e) => {
    validateAndSet(e.target.files?.[0]);
    if (e.target) e.target.value = "";
  };

  const convertToPdf = async () => {
    if (!file) return;
    setLoading(true);
    setProgress(10);
    setError("");
    setStatusText("Reading DOCX document...");

    let sandbox = null;
    try {
      const [mammothMod, html2canvasMod] = await Promise.all([
        import("mammoth"),
        import("html2canvas-pro"),
      ]);
      const mammoth = mammothMod.default || mammothMod;
      const html2canvas = html2canvasMod.default || html2canvasMod;

      const arrayBuffer = await file.arrayBuffer();
      const { value: html } = await mammoth.convertToHtml(
        { arrayBuffer },
        {
          convertImage: mammoth.images.imgElement((image) =>
            image.read("base64").then((imageBuffer) => ({
              src: `data:${image.contentType};base64,${imageBuffer}`,
            }))
          ),
        }
      );

      if (!html || !html.trim()) {
        throw new Error("This DOCX document appears to be empty.");
      }

      setProgress(35);
      setStatusText("Laying out document pages...");

      const spec = PAGE_SIZES[pageFormat] || PAGE_SIZES.a4;
      const padPx = 56;

      sandbox = document.createElement("div");
      sandbox.style.position = "fixed";
      sandbox.style.left = "-10000px";
      sandbox.style.top = "0";
      sandbox.style.width = `${spec.pxW}px`;
      sandbox.style.background = "#ffffff";
      sandbox.style.zIndex = "-1";

      const styleEl = document.createElement("style");
      styleEl.textContent = DOC_STYLE;
      sandbox.appendChild(styleEl);

      const contentEl = document.createElement("div");
      contentEl.className = "docx-render-root";
      contentEl.style.width = `${spec.pxW}px`;
      contentEl.style.padding = `${padPx}px`;
      contentEl.style.minHeight = `${spec.pxH}px`;
      contentEl.innerHTML = html;
      sandbox.appendChild(contentEl);

      document.body.appendChild(sandbox);

      // Wait briefly for embedded data-URI images to decode
      const imgs = Array.from(contentEl.querySelectorAll("img"));
      await Promise.all(
        imgs.map((img) =>
          img.complete
            ? Promise.resolve()
            : new Promise((res) => {
                img.onload = res;
                img.onerror = res;
              })
        )
      );

      setProgress(55);
      setStatusText("Rendering high-resolution pages...");

      const scale = 2;
      const fullCanvas = await html2canvas(contentEl, {
        scale,
        backgroundColor: "#ffffff",
        useCORS: true,
        logging: false,
        width: spec.pxW,
        windowWidth: spec.pxW,
      });

      const sliceHeightPx = Math.round(spec.pxH * scale);
      const totalPages = Math.max(
        1,
        Math.ceil(fullCanvas.height / sliceHeightPx)
      );

      const pdfDoc = await PDFDocument.create();

      for (let i = 0; i < totalPages; i++) {
        setProgress(55 + Math.round(((i + 1) / totalPages) * 35));
        setStatusText(`Building PDF page ${i + 1} of ${totalPages}...`);

        const srcY = i * sliceHeightPx;
        const srcH = Math.min(sliceHeightPx, fullCanvas.height - srcY);

        const pageCanvas = document.createElement("canvas");
        pageCanvas.width = fullCanvas.width;
        pageCanvas.height = sliceHeightPx;
        const ctx = pageCanvas.getContext("2d");
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, pageCanvas.width, pageCanvas.height);
        ctx.drawImage(
          fullCanvas,
          0,
          srcY,
          fullCanvas.width,
          srcH,
          0,
          0,
          fullCanvas.width,
          srcH
        );

        const jpgBlob = await canvasToBlob(pageCanvas, "image/jpeg", 0.94);
        const jpgBytes = new Uint8Array(await jpgBlob.arrayBuffer());
        const embedded = await pdfDoc.embedJpg(jpgBytes);

        const pdfPage = pdfDoc.addPage([spec.ptW, spec.ptH]);
        pdfPage.drawImage(embedded, {
          x: 0,
          y: 0,
          width: spec.ptW,
          height: spec.ptH,
        });

        pageCanvas.width = 0;
        pageCanvas.height = 0;
      }

      fullCanvas.width = 0;
      fullCanvas.height = 0;

      setProgress(95);
      setStatusText("Finalizing PDF...");
      const pdfBytes = await pdfDoc.save({ useObjectStreams: true });
      const blob = new Blob([pdfBytes], { type: "application/pdf" });
      const fileName = `${file.name.replace(/\.[^/.]+$/, "")}.pdf`;

      setProgress(100);
      setResult({ blob, fileName, size: blob.size, pages: totalPages });
      downloadBlob(blob, fileName);

      confetti({
        particleCount: 90,
        spread: 70,
        origin: { y: 0.8 },
      });
    } catch (err) {
      console.error("DOCX to PDF error:", err);
      setError(
        err?.message ||
          "Failed to convert DOCX to PDF. Make sure the file is a valid .docx document."
      );
    } finally {
      if (sandbox && sandbox.parentNode) {
        sandbox.parentNode.removeChild(sandbox);
      }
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
          <span className="w-10 h-10 rounded-xl bg-gradient-to-tr from-cyan-500 to-blue-600 flex items-center justify-center text-white shadow-md">
            <FileText className="w-5.5 h-5.5" />
          </span>
          DOCX to PDF Converter
        </h1>
        <p className="text-gray-400 mt-2 max-w-2xl">
          Convert Microsoft Word (.docx) documents into clean, paginated PDF files directly in your browser. Preserves headings, lists, tables, and embedded images.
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
              ? "border-cyan-500 bg-cyan-500/10"
              : "border-white/10 hover:border-cyan-500/40 bg-white/[0.01] hover:bg-white/[0.02]"
          }`}
        >
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleFileChange}
            accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            className="hidden"
          />
          <div className="w-16 h-16 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center mb-6 group-hover:scale-110 transition-transform duration-300">
            <Upload className="w-8 h-8 text-cyan-400" />
          </div>
          <h3 className="text-xl font-bold font-space-grotesk text-white mb-2">
            Drop your DOCX file here
          </h3>
          <p className="text-sm text-gray-400 max-w-md leading-relaxed">
            Supports modern Word (.docx) files. 100% private client-side conversion.
          </p>
        </div>
      ) : loading ? (
        <div className="flex-grow min-h-[340px] glass-panel rounded-2xl p-12 flex flex-col items-center justify-center">
          <Loader2 className="w-10 h-10 text-cyan-500 animate-spin mb-4" />
          <h3 className="text-lg font-bold font-space-grotesk text-white mb-2">
            {statusText || "Converting DOCX to PDF..."}
          </h3>
          <div className="w-56 bg-white/5 rounded-full h-1.5 overflow-hidden">
            <div
              className="bg-cyan-500 h-1.5 rounded-full transition-all duration-200"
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
              PDF Ready!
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
              className="flex-1 px-5 py-3 rounded-xl bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-lg shadow-cyan-600/20 transition-all"
            >
              <Download className="w-4 h-4" /> Download PDF
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-8 flex-grow">
          <div className="lg:col-span-3 flex flex-col gap-6">
            <div className="glass-panel rounded-2xl p-6 border border-white/5 flex items-center gap-4">
              <div className="w-12 h-12 rounded-xl bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center text-cyan-400 flex-shrink-0">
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

            <div className="glass-panel rounded-2xl p-6 border border-white/5">
              <span className="block text-xs font-bold uppercase tracking-wider text-gray-400 mb-3">
                Output Page Size
              </span>
              <div className="grid grid-cols-2 gap-4 max-w-md">
                {Object.entries(PAGE_SIZES).map(([key, spec]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setPageFormat(key)}
                    className={`p-3 rounded-xl border text-left transition-all ${
                      pageFormat === key
                        ? "border-cyan-500/60 bg-cyan-500/10 text-white"
                        : "border-white/10 bg-white/[0.02] text-gray-400 hover:bg-white/5"
                    }`}
                  >
                    <div className="text-sm font-bold">{spec.label}</div>
                    <div className="text-[10px] text-gray-400 mt-0.5">
                      {key === "a4" ? "210 × 297 mm" : "8.5 × 11 in"}
                    </div>
                  </button>
                ))}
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
                  100% browser-native conversion. Works with .docx files (not legacy .doc).
                </span>
              </div>
              <div className="flex flex-col gap-3 border-t border-white/5 pt-6">
                <button
                  onClick={convertToPdf}
                  className="w-full px-5 py-3 rounded-xl bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-md shadow-cyan-600/20 transition-all"
                >
                  <FileText className="w-4 h-4" /> Convert to PDF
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
