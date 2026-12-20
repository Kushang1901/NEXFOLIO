"use client";

import React, { useState, useRef, useEffect } from "react";
import Link from "next/link";
import {
  Upload,
  ArrowLeft,
  Loader2,
  Trash2,
  ArrowUp,
  ArrowDown,
  FileDown,
  Images,
  Plus,
  RotateCw,
} from "lucide-react";
import { PDFDocument, degrees } from "pdf-lib";
import confetti from "canvas-confetti";
import {
  downloadBlob,
  formatBytes,
  isImageFile,
  canvasToBlob,
} from "../../lib/pdfjs";

const IMAGE_ACCEPT =
  "image/jpeg,image/png,image/webp,image/gif,image/bmp,image/svg+xml,.jpg,.jpeg,.png,.webp,.gif,.bmp,.svg";

async function loadHtmlImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not decode image file."));
    img.src = src;
  });
}

async function rasterizeImage(previewUrl, { asPng = false, quality = 0.92 } = {}) {
  const img = await loadHtmlImage(previewUrl);
  const width = img.naturalWidth || 1200;
  const height = img.naturalHeight || 1600;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Could not initialize 2D canvas context.");
  }
  if (!asPng) {
    // Fill white so transparent PNG/WebP/GIF/SVG areas never turn black in JPEG
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
  }
  ctx.drawImage(img, 0, 0, width, height);
  const mime = asPng ? "image/png" : "image/jpeg";
  const blob = await canvasToBlob(canvas, mime, quality);
  const buffer = await blob.arrayBuffer();
  canvas.width = 0;
  canvas.height = 0;
  return new Uint8Array(buffer);
}

async function embedImageIntoPdf(pdfDoc, imgObj) {
  const { file, previewUrl } = imgObj;
  const mime = (file.type || "").toLowerCase();
  const name = (file.name || "").toLowerCase();

  const isPng = mime === "image/png" || name.endsWith(".png");
  const isJpeg =
    mime === "image/jpeg" ||
    mime === "image/jpg" ||
    name.endsWith(".jpg") ||
    name.endsWith(".jpeg");
  const isSvg = mime === "image/svg+xml" || name.endsWith(".svg");

  // Preserve lossless PNG & transparency directly without JPEG re-encoding
  if (isPng) {
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      return await pdfDoc.embedPng(bytes);
    } catch {
      const pngBytes = await rasterizeImage(previewUrl, { asPng: true });
      return await pdfDoc.embedPng(pngBytes);
    }
  }

  // Embed JPEG directly to avoid double-compression loss
  if (isJpeg) {
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      return await pdfDoc.embedJpg(bytes);
    } catch {
      const jpgBytes = await rasterizeImage(previewUrl, {
        asPng: false,
        quality: 0.94,
      });
      return await pdfDoc.embedJpg(jpgBytes);
    }
  }

  // WebP, GIF, BMP, SVG -> rasterize via canvas (preserve PNG for SVG transparency)
  if (isSvg) {
    const pngBytes = await rasterizeImage(previewUrl, { asPng: true });
    return await pdfDoc.embedPng(pngBytes);
  }

  const jpgBytes = await rasterizeImage(previewUrl, {
    asPng: false,
    quality: 0.94,
  });
  return await pdfDoc.embedJpg(jpgBytes);
}

export default function ImageToPdfClient({
  titleOverride = "Multiple Images to PDF Converter",
  subtitleOverride = "Stack and combine multiple PNG, JPG, WebP, or GIF images into a clean, formatted PDF document. Reorder pages, select standard paper sizes (A4, Letter, Fit), and set custom margins.",
} = {}) {
  const [images, setImages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [progressText, setProgressText] = useState("");
  const [error, setError] = useState("");
  const [pageSize, setPageSize] = useState("fit"); // fit, a4, letter
  const [orientation, setOrientation] = useState("portrait"); // portrait, landscape
  const [margin, setMargin] = useState("none"); // none, thin, standard
  const [dragActive, setDragActive] = useState(false);
  const fileInputRef = useRef(null);
  const addMoreInputRef = useRef(null);
  const imagesRef = useRef([]);

  useEffect(() => {
    imagesRef.current = images;
  }, [images]);

  useEffect(() => {
    return () => {
      imagesRef.current.forEach((img) => URL.revokeObjectURL(img.previewUrl));
    };
  }, []);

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
    const droppedFiles = Array.from(e.dataTransfer.files);
    handleImageFiles(droppedFiles);
  };

  const handleFileChange = (e) => {
    const selectedFiles = Array.from(e.target.files || []);
    handleImageFiles(selectedFiles);
  };

  const handleImageFiles = (files) => {
    setError("");
    const validFiles = files.filter(isImageFile);

    if (validFiles.length === 0) {
      setError("Please upload valid images (JPG, PNG, WebP, GIF, BMP, SVG).");
      return;
    }

    const newImages = validFiles.map((file) => ({
      id: `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
      file,
      name: file.name,
      size: file.size,
      rotation: 0,
      previewUrl: URL.createObjectURL(file),
    }));

    setImages((prev) => [...prev, ...newImages]);
    if (fileInputRef.current) fileInputRef.current.value = "";
    if (addMoreInputRef.current) addMoreInputRef.current.value = "";
  };

  const moveImage = (index, direction) => {
    const newIndex = index + direction;
    if (newIndex < 0 || newIndex >= images.length) return;

    const updatedImages = [...images];
    const temp = updatedImages[index];
    updatedImages[index] = updatedImages[newIndex];
    updatedImages[newIndex] = temp;
    setImages(updatedImages);
  };

  const rotateImage = (id) => {
    setImages((prev) =>
      prev.map((img) =>
        img.id === id ? { ...img, rotation: (img.rotation + 90) % 360 } : img
      )
    );
  };

  const deleteImage = (id) => {
    const imageToDelete = images.find((img) => img.id === id);
    if (imageToDelete) {
      URL.revokeObjectURL(imageToDelete.previewUrl);
    }
    setImages((prev) => prev.filter((img) => img.id !== id));
  };

  const generatePdf = async () => {
    if (images.length === 0) return;
    setLoading(true);
    setError("");
    setProgressText(`Processing 0 of ${images.length} images...`);

    try {
      const pdfDoc = await PDFDocument.create();

      let marginSize = 0;
      if (margin === "thin") marginSize = 20;
      if (margin === "standard") marginSize = 40;

      for (let i = 0; i < images.length; i++) {
        const imgObj = images[i];
        setProgressText(`Adding image ${i + 1} of ${images.length}: ${imgObj.name}`);

        const embeddedImage = await embedImageIntoPdf(pdfDoc, imgObj);
        const rot = imgObj.rotation || 0;
        const isRotatedSideways = rot === 90 || rot === 270;
        const imgWidth = isRotatedSideways
          ? embeddedImage.height
          : embeddedImage.width;
        const imgHeight = isRotatedSideways
          ? embeddedImage.width
          : embeddedImage.height;

        let pageWidth;
        let pageHeight;

        if (pageSize === "a4") {
          pageWidth = orientation === "portrait" ? 595.28 : 841.89;
          pageHeight = orientation === "portrait" ? 841.89 : 595.28;
        } else if (pageSize === "letter") {
          pageWidth = orientation === "portrait" ? 612 : 792;
          pageHeight = orientation === "portrait" ? 792 : 612;
        } else {
          pageWidth = imgWidth + marginSize * 2;
          pageHeight = imgHeight + marginSize * 2;
        }

        const page = pdfDoc.addPage([pageWidth, pageHeight]);

        let drawBoxW = Math.max(1, pageWidth - marginSize * 2);
        let drawBoxH = Math.max(1, pageHeight - marginSize * 2);

        if (pageSize !== "fit") {
          const imgRatio = imgWidth / imgHeight;
          const pageRatio = drawBoxW / drawBoxH;
          if (imgRatio > pageRatio) {
            drawBoxH = drawBoxW / imgRatio;
          } else {
            drawBoxW = drawBoxH * imgRatio;
          }
        }

        const xCenter = marginSize + (pageWidth - marginSize * 2 - drawBoxW) / 2;
        const yCenter = marginSize + (pageHeight - marginSize * 2 - drawBoxH) / 2;

        // pdf-lib rotates around the (x, y) bottom-left anchor point
        let rawW = isRotatedSideways ? drawBoxH : drawBoxW;
        let rawH = isRotatedSideways ? drawBoxW : drawBoxH;
        let x = xCenter;
        let y = yCenter;

        if (rot === 90) {
          x = xCenter + drawBoxW;
          y = yCenter;
        } else if (rot === 180) {
          x = xCenter + drawBoxW;
          y = yCenter + drawBoxH;
        } else if (rot === 270) {
          x = xCenter;
          y = yCenter + drawBoxH;
        }

        page.drawImage(embeddedImage, {
          x,
          y,
          width: rawW,
          height: rawH,
          rotate: degrees(rot),
        });
      }

      setProgressText("Finalizing PDF...");
      const pdfBytes = await pdfDoc.save({ useObjectStreams: true });
      const blob = new Blob([pdfBytes], { type: "application/pdf" });
      downloadBlob(blob, `CVGrid_Images_${images.length}_pages.pdf`);

      confetti({
        particleCount: 85,
        spread: 70,
        origin: { y: 0.8 },
      });
    } catch (err) {
      console.error("PDF generation error:", err);
      setError(
        err?.message ||
          "Failed to generate PDF. Make sure none of the image files are corrupted."
      );
    } finally {
      setLoading(false);
      setProgressText("");
    }
  };

  const reset = () => {
    images.forEach((img) => URL.revokeObjectURL(img.previewUrl));
    setImages([]);
    setError("");
  };

  return (
    <div
      className="flex-grow max-w-5xl mx-auto px-6 py-12 w-full flex flex-col"
      onDragOver={images.length > 0 ? handleDragOver : undefined}
      onDragLeave={images.length > 0 ? handleDragLeave : undefined}
      onDrop={images.length > 0 ? handleDrop : undefined}
    >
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
      <div className="mb-10 text-center md:text-left flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl md:text-4xl font-extrabold font-space-grotesk text-white flex items-center justify-center md:justify-start gap-3">
            <span className="w-10 h-10 rounded-xl bg-gradient-to-tr from-emerald-500 to-teal-600 flex items-center justify-center text-white shadow-md">
              <Images className="w-5.5 h-5.5" />
            </span>
            {titleOverride}
          </h1>
          <p className="text-gray-400 mt-2 max-w-xl">{subtitleOverride}</p>
        </div>

        {images.length > 0 && (
          <div className="flex items-center gap-3">
            <button
              onClick={() => addMoreInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold bg-white/5 hover:bg-white/10 text-gray-200 border border-white/10 transition-colors"
            >
              <Plus size={15} /> Add Images
            </button>
            <input
              ref={addMoreInputRef}
              type="file"
              multiple
              accept={IMAGE_ACCEPT}
              className="hidden"
              onChange={handleFileChange}
            />
            <button
              onClick={reset}
              className="p-2 text-gray-400 hover:text-red-400 hover:bg-red-500/10 rounded-xl transition-colors"
              title="Clear all images"
            >
              <Trash2 size={18} />
            </button>
          </div>
        )}
      </div>

      {error && (
        <div className="mb-6 p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-red-300 text-sm">
          {error}
        </div>
      )}

      {/* Workspace Area */}
      {images.length === 0 ? (
        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          className={`flex-grow min-h-[350px] rounded-2xl border-2 border-dashed transition-all duration-300 flex flex-col items-center justify-center cursor-pointer p-8 group text-center ${
            dragActive
              ? "border-emerald-500 bg-emerald-500/10"
              : "border-white/10 hover:border-emerald-500/40 bg-white/[0.01] hover:bg-white/[0.02]"
          }`}
        >
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleFileChange}
            accept={IMAGE_ACCEPT}
            multiple
            className="hidden"
          />
          <div className="w-16 h-16 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center mb-6 group-hover:scale-110 transition-transform duration-300">
            <Upload className="w-8 h-8 text-emerald-400" />
          </div>
          <h2 className="text-xl font-bold text-white mb-2 font-space-grotesk">
            Drop your images here
          </h2>
          <p className="text-gray-400 text-sm max-w-md mb-6">
            Supports multiple JPG, PNG, WebP, GIF, BMP, and SVG files. PNG transparency is preserved losslessly.
          </p>
          <button
            type="button"
            className="px-6 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white font-medium text-sm transition-all duration-200 shadow-lg shadow-emerald-500/20"
          >
            Select Multiple Images
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-8">
          {/* Configuration Bar */}
          <div className="p-6 rounded-2xl border border-white/5 bg-white/[0.02] backdrop-blur-sm grid grid-cols-1 sm:grid-cols-3 gap-6">
            {/* Page Size */}
            <div>
              <label className="block text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">
                Page Format
              </label>
              <div className="grid grid-cols-3 gap-2">
                {["fit", "a4", "letter"].map((size) => (
                  <button
                    key={size}
                    onClick={() => setPageSize(size)}
                    className={`py-2 text-xs font-medium rounded-lg capitalize border transition-all duration-200 ${
                      pageSize === size
                        ? "bg-emerald-500/20 border-emerald-500/50 text-emerald-300"
                        : "bg-white/5 border-white/5 text-gray-400 hover:bg-white/10"
                    }`}
                  >
                    {size === "fit" ? "Fit Image" : size.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>

            {/* Orientation */}
            <div>
              <label className="block text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">
                Orientation
              </label>
              <div className="grid grid-cols-2 gap-2">
                {["portrait", "landscape"].map((orient) => (
                  <button
                    key={orient}
                    onClick={() => setOrientation(orient)}
                    disabled={pageSize === "fit"}
                    className={`py-2 text-xs font-medium rounded-lg capitalize border transition-all duration-200 ${
                      pageSize === "fit"
                        ? "opacity-40 cursor-not-allowed bg-white/5 border-white/5 text-gray-500"
                        : orientation === orient
                        ? "bg-emerald-500/20 border-emerald-500/50 text-emerald-300"
                        : "bg-white/5 border-white/5 text-gray-400 hover:bg-white/10"
                    }`}
                  >
                    {orient}
                  </button>
                ))}
              </div>
            </div>

            {/* Margins */}
            <div>
              <label className="block text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">
                Margins
              </label>
              <div className="grid grid-cols-3 gap-2">
                {["none", "thin", "standard"].map((m) => (
                  <button
                    key={m}
                    onClick={() => setMargin(m)}
                    className={`py-2 text-xs font-medium rounded-lg capitalize border transition-all duration-200 ${
                      margin === m
                        ? "bg-emerald-500/20 border-emerald-500/50 text-emerald-300"
                        : "bg-white/5 border-white/5 text-gray-400 hover:bg-white/10"
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Images Grid / Sort List */}
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
            {images.map((img, index) => (
              <div
                key={img.id}
                className="relative group rounded-xl border border-white/5 bg-white/[0.02] p-2 flex flex-col hover:border-emerald-500/30 transition-all duration-200"
              >
                {/* Page Number Badge */}
                <div className="absolute top-3 left-3 z-10 w-6 h-6 rounded-full bg-black/75 backdrop-blur-md border border-white/10 flex items-center justify-center text-[10px] font-bold text-white">
                  {index + 1}
                </div>

                {/* Thumbnail Image */}
                <div className="relative aspect-[3/4] w-full rounded-lg overflow-hidden bg-black/40 mb-2 flex items-center justify-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={img.previewUrl}
                    alt={img.name}
                    style={{ transform: `rotate(${img.rotation}deg)` }}
                    className="w-full h-full object-contain transition-transform duration-200"
                  />
                </div>

                {/* File info */}
                <div className="px-1 mt-auto mb-2">
                  <p className="text-xs text-gray-300 truncate font-medium">
                    {img.name}
                  </p>
                  <p className="text-[10px] text-gray-500">
                    {formatBytes(img.size)}
                    {img.rotation ? ` · ${img.rotation}°` : ""}
                  </p>
                </div>

                {/* Always-accessible action bar (works cleanly on mobile too) */}
                <div className="flex items-center justify-between gap-1 pt-2 border-t border-white/5">
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => moveImage(index, -1)}
                      disabled={index === 0}
                      className="w-7 h-7 rounded-lg bg-white/5 border border-white/10 flex items-center justify-center text-gray-300 hover:text-white disabled:opacity-30 transition-colors"
                      title="Move Up"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => moveImage(index, 1)}
                      disabled={index === images.length - 1}
                      className="w-7 h-7 rounded-lg bg-white/5 border border-white/10 flex items-center justify-center text-gray-300 hover:text-white disabled:opacity-30 transition-colors"
                      title="Move Down"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => rotateImage(img.id)}
                      className="w-7 h-7 rounded-lg bg-white/5 border border-white/10 flex items-center justify-center text-gray-300 hover:text-emerald-300 transition-colors"
                      title="Rotate 90°"
                    >
                      <RotateCw className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <button
                    onClick={() => deleteImage(img.id)}
                    className="w-7 h-7 rounded-lg bg-red-500/10 border border-red-500/20 flex items-center justify-center text-red-400 hover:bg-red-500 hover:text-white transition-colors"
                    title="Remove"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Action Button */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-4">
            <span className="text-xs text-gray-500">
              {progressText ||
                `Ready to combine ${images.length} ${
                  images.length === 1 ? "image" : "images"
                } into one PDF.`}
            </span>
            <button
              onClick={generatePdf}
              disabled={loading}
              className="w-full sm:w-auto px-8 py-3.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500 text-white font-semibold text-sm transition-all duration-200 shadow-lg shadow-emerald-500/20 flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Compiling {images.length} Pages...
                </>
              ) : (
                <>
                  <FileDown className="w-4 h-4" />
                  Convert {images.length}{" "}
                  {images.length === 1 ? "Image" : "Images"} to PDF
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
