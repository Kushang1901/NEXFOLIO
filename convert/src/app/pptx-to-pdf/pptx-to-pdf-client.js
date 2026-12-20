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
import JSZip from "jszip";
import { PDFDocument } from "pdf-lib";
import confetti from "canvas-confetti";
import { downloadBlob, formatBytes, canvasToBlob } from "../../lib/pdfjs";

const EMU_PER_POINT = 12700;

function parseXml(xmlText) {
  return new DOMParser().parseFromString(xmlText, "application/xml");
}

function getElements(parent, localName) {
  if (!parent) return [];
  return Array.from(parent.getElementsByTagNameNS("*", localName));
}

function getFirst(parent, localName) {
  const list = getElements(parent, localName);
  return list.length > 0 ? list[0] : null;
}

function getDirectChild(parent, localName) {
  if (!parent || !parent.childNodes) return null;
  for (let i = 0; i < parent.childNodes.length; i++) {
    const node = parent.childNodes[i];
    if (node.nodeType === 1 && node.localName === localName) return node;
  }
  return null;
}

function getDirectChildren(parent, localName) {
  const out = [];
  if (!parent || !parent.childNodes) return out;
  for (let i = 0; i < parent.childNodes.length; i++) {
    const node = parent.childNodes[i];
    if (node.nodeType === 1 && node.localName === localName) out.push(node);
  }
  return out;
}

function normalizeTarget(basePath, target) {
  if (!target) return "";
  if (target.startsWith("/")) return target.replace(/^\/+/, "");
  const parts = basePath.split("/");
  parts.pop();
  for (const seg of target.split("/")) {
    if (seg === "..") parts.pop();
    else if (seg !== "." && seg !== "") parts.push(seg);
  }
  return parts.join("/");
}

function parseColor(container) {
  if (!container) return null;
  const srgb = getFirst(container, "srgbClr");
  if (srgb) {
    const val = srgb.getAttribute("val");
    if (val && /^[0-9a-fA-F]{6}$/.test(val)) return `#${val}`;
  }
  const sys = getFirst(container, "sysClr");
  if (sys) {
    const last = sys.getAttribute("lastClr");
    if (last && /^[0-9a-fA-F]{6}$/.test(last)) return `#${last}`;
  }
  return null;
}

function getTransform(node) {
  const xfrm = getFirst(node, "xfrm");
  if (!xfrm) return null;
  const off = getDirectChild(xfrm, "off");
  const ext = getDirectChild(xfrm, "ext");
  if (!off || !ext) return null;
  const x = parseInt(off.getAttribute("x") || "0", 10);
  const y = parseInt(off.getAttribute("y") || "0", 10);
  const cx = parseInt(ext.getAttribute("cx") || "0", 10);
  const cy = parseInt(ext.getAttribute("cy") || "0", 10);
  if (cx <= 0 || cy <= 0) return null;
  return { x, y, w: cx, h: cy };
}

function guessMime(path) {
  const lower = path.toLowerCase();
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".gif")) return "image/gif";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".svg")) return "image/svg+xml";
  return "application/octet-stream";
}

function loadImage(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function wrapTextLines(ctx, text, maxWidth) {
  if (!text) return [""];
  const words = text.split(/\s+/);
  const lines = [];
  let current = "";
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = candidate;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function isPptxFile(file) {
  if (!file) return false;
  const name = (file.name || "").toLowerCase();
  return (
    name.endsWith(".pptx") ||
    file.type ===
      "application/vnd.openxmlformats-officedocument.presentationml.presentation"
  );
}

export default function PptxToPdfClient() {
  const [file, setFile] = useState(null);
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
    if (name.endsWith(".ppt") && !name.endsWith(".pptx")) {
      setError(
        "Legacy binary .ppt files cannot be converted locally. Please save it as .pptx in PowerPoint or Google Slides and try again."
      );
      return;
    }
    if (!isPptxFile(selected)) {
      setError("Please select a valid .pptx PowerPoint presentation.");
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
    setProgress(5);
    setError("");
    setStatusText("Opening PPTX archive...");

    try {
      const arrayBuffer = await file.arrayBuffer();
      const zip = await JSZip.loadAsync(arrayBuffer);

      // Parse slide dimensions and order from ppt/presentation.xml
      const presFile = zip.file("ppt/presentation.xml");
      if (!presFile) {
        throw new Error("Invalid PPTX file: missing ppt/presentation.xml.");
      }
      const presDoc = parseXml(await presFile.async("text"));

      const sldSz = getFirst(presDoc, "sldSz");
      const slideEmuW = sldSz ? parseInt(sldSz.getAttribute("cx") || "12192000", 10) : 12192000;
      const slideEmuH = sldSz ? parseInt(sldSz.getAttribute("cy") || "6858000", 10) : 6858000;

      const pdfW = slideEmuW / EMU_PER_POINT;
      const pdfH = slideEmuH / EMU_PER_POINT;

      // Map relationship IDs to slide paths
      const presRelsFile = zip.file("ppt/_rels/presentation.xml.rels");
      const presRels = new Map();
      if (presRelsFile) {
        const relsDoc = parseXml(await presRelsFile.async("text"));
        for (const rel of getElements(relsDoc, "Relationship")) {
          presRels.set(rel.getAttribute("Id"), rel.getAttribute("Target"));
        }
      }

      const slidePaths = [];
      for (const sldId of getElements(presDoc, "sldId")) {
        const rId =
          sldId.getAttribute("r:id") ||
          sldId.getAttributeNS(
            "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
            "id"
          );
        const target = presRels.get(rId);
        if (target) {
          slidePaths.push(normalizeTarget("ppt/presentation.xml", target));
        }
      }

      if (slidePaths.length === 0) {
        // Fallback: sort slide XML filenames numerically
        const fallbackSlides = Object.keys(zip.files)
          .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
          .sort((a, b) => {
            const na = parseInt(a.match(/\d+/)?.[0] || "0", 10);
            const nb = parseInt(b.match(/\d+/)?.[0] || "0", 10);
            return na - nb;
          });
        slidePaths.push(...fallbackSlides);
      }

      if (slidePaths.length === 0) {
        throw new Error("No slides were found inside this PPTX file.");
      }

      const canvasW = 1600;
      const canvasH = Math.max(400, Math.round((canvasW * slideEmuH) / slideEmuW));
      const scaleX = canvasW / slideEmuW;
      const scaleY = canvasH / slideEmuH;
      const pxPerPt = canvasW / pdfW;

      const pdfDoc = await PDFDocument.create();

      for (let i = 0; i < slidePaths.length; i++) {
        const slidePath = slidePaths[i];
        setProgress(10 + Math.round((i / slidePaths.length) * 80));
        setStatusText(`Rendering slide ${i + 1} of ${slidePaths.length}...`);

        const slideFile = zip.file(slidePath);
        if (!slideFile) continue;

        const slideDoc = parseXml(await slideFile.async("text"));

        // Load slide relationships for embedded images
        const slideFileName = slidePath.split("/").pop();
        const relsPath = `ppt/slides/_rels/${slideFileName}.rels`;
        const slideRels = new Map();
        const relsZipFile = zip.file(relsPath);
        if (relsZipFile) {
          const relsDoc = parseXml(await relsZipFile.async("text"));
          for (const rel of getElements(relsDoc, "Relationship")) {
            slideRels.set(rel.getAttribute("Id"), rel.getAttribute("Target"));
          }
        }

        const canvas = document.createElement("canvas");
        canvas.width = canvasW;
        canvas.height = canvasH;
        const ctx = canvas.getContext("2d");

        // Slide background
        const bgEl = getFirst(slideDoc, "bg");
        const bgColor = bgEl ? parseColor(bgEl) : null;
        ctx.fillStyle = bgColor || "#ffffff";
        ctx.fillRect(0, 0, canvasW, canvasH);

        const spTree = getFirst(slideDoc, "spTree");
        const nodes = spTree ? Array.from(spTree.childNodes).filter((n) => n.nodeType === 1) : [];

        for (const node of nodes) {
          const tag = node.localName;

          if (tag === "pic") {
            const xfrm = getTransform(node);
            const blip = getFirst(node, "blip");
            if (!xfrm || !blip) continue;
            const rId =
              blip.getAttribute("r:embed") ||
              blip.getAttributeNS(
                "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
                "embed"
              );
            const target = slideRels.get(rId);
            if (!target) continue;
            const mediaPath = normalizeTarget(slidePath, target);
            const mediaFile = zip.file(mediaPath);
            if (!mediaFile) continue;

            const base64 = await mediaFile.async("base64");
            const dataUrl = `data:${guessMime(mediaPath)};base64,${base64}`;
            const img = await loadImage(dataUrl);
            if (img) {
              ctx.drawImage(
                img,
                xfrm.x * scaleX,
                xfrm.y * scaleY,
                xfrm.w * scaleX,
                xfrm.h * scaleY
              );
            }
          } else if (tag === "sp") {
            const xfrm = getTransform(node);
            if (!xfrm) continue;
            const rx = xfrm.x * scaleX;
            const ry = xfrm.y * scaleY;
            const rw = xfrm.w * scaleX;
            const rh = xfrm.h * scaleY;

            // Optional shape solid fill
            const spPr = getDirectChild(node, "spPr");
            if (spPr) {
              const fill = getDirectChild(spPr, "solidFill");
              const fillColor = fill ? parseColor(fill) : null;
              if (fillColor) {
                ctx.fillStyle = fillColor;
                ctx.fillRect(rx, ry, rw, rh);
              }
            }

            // Text body
            const txBody = getDirectChild(node, "txBody");
            if (txBody) {
              const paragraphs = getDirectChildren(txBody, "p");
              const padX = 12;
              let cursorY = ry + 14;
              const maxW = Math.max(20, rw - padX * 2);

              for (const p of paragraphs) {
                const pPr = getDirectChild(p, "pPr");
                const algn = pPr?.getAttribute("algn") || "l";

                const runs = getDirectChildren(p, "r");
                const fullText = runs
                  .map((r) => {
                    const t = getDirectChild(r, "t");
                    return t?.textContent || "";
                  })
                  .join("");

                if (!fullText.trim()) {
                  cursorY += 18;
                  continue;
                }

                // Use first run styling for paragraph rendering
                const firstRPr = runs.length > 0 ? getDirectChild(runs[0], "rPr") : null;
                const szAttr = firstRPr?.getAttribute("sz");
                const fontPt = szAttr ? parseInt(szAttr, 10) / 100 : 18;
                const fontPx = Math.max(10, Math.min(120, Math.round(fontPt * pxPerPt)));
                const isBold = firstRPr?.getAttribute("b") === "1";
                const isItalic = firstRPr?.getAttribute("i") === "1";
                const textColor =
                  (firstRPr && parseColor(getDirectChild(firstRPr, "solidFill"))) ||
                  "#111827";

                ctx.font = `${isItalic ? "italic " : ""}${isBold ? "bold " : ""}${fontPx}px Arial, sans-serif`;
                ctx.fillStyle = textColor;
                ctx.textBaseline = "top";

                const lines = wrapTextLines(ctx, fullText, maxW);
                const lineH = fontPx * 1.28;

                for (const line of lines) {
                  if (cursorY > ry + rh + fontPx) break;
                  let drawX = rx + padX;
                  if (algn === "ctr") {
                    ctx.textAlign = "center";
                    drawX = rx + rw / 2;
                  } else if (algn === "r") {
                    ctx.textAlign = "right";
                    drawX = rx + rw - padX;
                  } else {
                    ctx.textAlign = "left";
                  }
                  ctx.fillText(line, drawX, cursorY);
                  cursorY += lineH;
                }
                cursorY += fontPx * 0.25;
              }
            }
          }
        }

        const jpgBlob = await canvasToBlob(canvas, "image/jpeg", 0.93);
        const jpgBytes = new Uint8Array(await jpgBlob.arrayBuffer());
        const embedded = await pdfDoc.embedJpg(jpgBytes);
        const pdfPage = pdfDoc.addPage([pdfW, pdfH]);
        pdfPage.drawImage(embedded, { x: 0, y: 0, width: pdfW, height: pdfH });

        canvas.width = 0;
        canvas.height = 0;
      }

      setProgress(95);
      setStatusText("Finalizing PDF...");
      const pdfBytes = await pdfDoc.save({ useObjectStreams: true });
      const blob = new Blob([pdfBytes], { type: "application/pdf" });
      const fileName = `${file.name.replace(/\.[^/.]+$/, "")}.pdf`;

      setProgress(100);
      setResult({ blob, fileName, size: blob.size, slides: slidePaths.length });
      downloadBlob(blob, fileName);

      confetti({
        particleCount: 90,
        spread: 70,
        origin: { y: 0.8 },
      });
    } catch (err) {
      console.error("PPTX to PDF error:", err);
      setError(
        err?.message ||
          "Failed to convert PPTX to PDF. Make sure the file is a valid .pptx presentation."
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
          <span className="w-10 h-10 rounded-xl bg-gradient-to-tr from-pink-500 to-rose-600 flex items-center justify-center text-white shadow-md">
            <Presentation className="w-5.5 h-5.5" />
          </span>
          PPTX to PDF Converter
        </h1>
        <p className="text-gray-400 mt-2 max-w-2xl">
          Convert PowerPoint (.pptx) presentations into PDF documents locally in your browser. Preserves slide dimensions, backgrounds, shapes, images, and text.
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
              ? "border-pink-500 bg-pink-500/10"
              : "border-white/10 hover:border-pink-500/40 bg-white/[0.01] hover:bg-white/[0.02]"
          }`}
        >
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleFileChange}
            accept=".pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation"
            className="hidden"
          />
          <div className="w-16 h-16 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center mb-6 group-hover:scale-110 transition-transform duration-300">
            <Upload className="w-8 h-8 text-pink-400" />
          </div>
          <h3 className="text-xl font-bold font-space-grotesk text-white mb-2">
            Drop your PPTX presentation here
          </h3>
          <p className="text-sm text-gray-400 max-w-md leading-relaxed">
            Supports modern PowerPoint (.pptx) files. 100% private client-side conversion.
          </p>
        </div>
      ) : loading ? (
        <div className="flex-grow min-h-[340px] glass-panel rounded-2xl p-12 flex flex-col items-center justify-center">
          <Loader2 className="w-10 h-10 text-pink-500 animate-spin mb-4" />
          <h3 className="text-lg font-bold font-space-grotesk text-white mb-2">
            {statusText || "Converting PPTX to PDF..."}
          </h3>
          <div className="w-56 bg-white/5 rounded-full h-1.5 overflow-hidden">
            <div
              className="bg-pink-500 h-1.5 rounded-full transition-all duration-200"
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
              className="flex-1 px-5 py-3 rounded-xl bg-gradient-to-r from-pink-600 to-rose-600 hover:from-pink-500 hover:to-rose-500 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-lg shadow-pink-600/20 transition-all"
            >
              <Download className="w-4 h-4" /> Download PDF
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-8 flex-grow">
          <div className="lg:col-span-3 flex flex-col gap-6">
            <div className="glass-panel rounded-2xl p-6 border border-white/5 flex items-center gap-4">
              <div className="w-12 h-12 rounded-xl bg-pink-500/10 border border-pink-500/20 flex items-center justify-center text-pink-400 flex-shrink-0">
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

            <div className="glass-panel rounded-2xl p-5 border border-white/5 flex gap-3 items-start text-xs text-gray-400 leading-relaxed">
              <Info className="w-4 h-4 text-pink-400 flex-shrink-0 mt-0.5" />
              <span>
                Converts slides 100% locally by parsing the PPTX XML and embedded media. Best for standard text, images, and solid-color layouts. For legacy <strong>.ppt</strong> files, re-save as <strong>.pptx</strong> first.
              </span>
            </div>
          </div>

          <div className="lg:col-span-1">
            <div className="glass-panel rounded-2xl p-6 flex flex-col gap-6">
              <h3 className="text-base font-bold font-space-grotesk text-white">
                Convert Action
              </h3>
              <div className="flex flex-col gap-3 border-t border-white/5 pt-4">
                <button
                  onClick={convertToPdf}
                  className="w-full px-5 py-3 rounded-xl bg-gradient-to-r from-pink-600 to-rose-600 hover:from-pink-500 hover:to-rose-500 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-md shadow-pink-600/20 transition-all"
                >
                  <Presentation className="w-4 h-4" /> Convert to PDF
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
