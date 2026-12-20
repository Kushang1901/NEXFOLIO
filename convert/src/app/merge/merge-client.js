"use client";

import React, { useState, useRef } from "react";
import Link from "next/link";
import {
  Upload,
  FileText,
  Loader2,
  Trash2,
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  FileStack,
  CheckCircle2,
} from "lucide-react";
import { PDFDocument } from "pdf-lib";
import confetti from "canvas-confetti";
import {
  downloadBlob,
  formatBytes,
  isPdfFile,
  getPdfErrorMessage,
} from "../../lib/pdfjs";

export default function MergePdf() {
  const [files, setFiles] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [successInfo, setSuccessInfo] = useState(null);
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
    const droppedFiles = Array.from(e.dataTransfer.files);
    handlePdfFiles(droppedFiles);
  };

  const handleFileChange = (e) => {
    const selectedFiles = Array.from(e.target.files || []);
    handlePdfFiles(selectedFiles);
  };

  const handlePdfFiles = async (selectedFiles) => {
    setError("");
    setSuccessInfo(null);
    const pdfFiles = selectedFiles.filter(isPdfFile);

    if (pdfFiles.length === 0) {
      setError("Please upload valid PDF files.");
      return;
    }

    setLoading(true);
    try {
      const newFiles = [];
      const failedFiles = [];

      for (let i = 0; i < pdfFiles.length; i++) {
        const file = pdfFiles[i];
        try {
          const arrayBuffer = await file.arrayBuffer();
          const pdfDoc = await PDFDocument.load(arrayBuffer.slice(0));
          const pageCount = pdfDoc.getPageCount();

          newFiles.push({
            id: `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
            file,
            name: file.name,
            size: file.size,
            pageCount,
            arrayBuffer,
          });
        } catch (err) {
          console.error(`Error reading ${file.name}:`, err);
          failedFiles.push(`${file.name}: ${getPdfErrorMessage(err)}`);
        }
      }

      if (newFiles.length > 0) {
        setFiles((prev) => [...prev, ...newFiles]);
      }
      if (failedFiles.length > 0) {
        setError(failedFiles.join(" | "));
      }
    } finally {
      setLoading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const moveFile = (index, direction) => {
    const newIndex = index + direction;
    if (newIndex < 0 || newIndex >= files.length) return;

    const updatedFiles = [...files];
    const temp = updatedFiles[index];
    updatedFiles[index] = updatedFiles[newIndex];
    updatedFiles[newIndex] = temp;
    setFiles(updatedFiles);
    setSuccessInfo(null);
  };

  const deleteFile = (id) => {
    setFiles((prev) => prev.filter((file) => file.id !== id));
    setSuccessInfo(null);
  };

  const mergePdfs = async () => {
    if (files.length < 2) {
      setError("Please add at least 2 PDF files to merge.");
      return;
    }

    setLoading(true);
    setError("");
    setSuccessInfo(null);

    try {
      const mergedPdf = await PDFDocument.create();

      for (let i = 0; i < files.length; i++) {
        const fileObj = files[i];
        try {
          const srcPdf = await PDFDocument.load(fileObj.arrayBuffer.slice(0));
          const copiedPages = await mergedPdf.copyPages(
            srcPdf,
            srcPdf.getPageIndices()
          );
          copiedPages.forEach((page) => mergedPdf.addPage(page));
        } catch (fileErr) {
          throw new Error(`${fileObj.name}: ${getPdfErrorMessage(fileErr)}`);
        }
      }

      const pdfBytes = await mergedPdf.save({ useObjectStreams: true });
      const blob = new Blob([pdfBytes], { type: "application/pdf" });
      const fileName = `CVGrid_Merged_${files.length}_files.pdf`;
      downloadBlob(blob, fileName);

      setSuccessInfo({
        fileName,
        size: pdfBytes.length,
        pageCount: mergedPdf.getPageCount(),
      });

      confetti({
        particleCount: 120,
        spread: 80,
        origin: { y: 0.8 },
      });
    } catch (err) {
      console.error("PDF merge error:", err);
      setError(
        getPdfErrorMessage(
          err,
          "Failed to merge PDF files. Some files might be encrypted or corrupted."
        )
      );
    } finally {
      setLoading(false);
    }
  };

  const reset = () => {
    setFiles([]);
    setError("");
    setSuccessInfo(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const totalPages = files.reduce(
    (acc, f) => acc + (typeof f.pageCount === "number" ? f.pageCount : 0),
    0
  );
  const totalSize = files.reduce((acc, f) => acc + f.size, 0);

  return (
    <div
      className="flex-grow max-w-5xl mx-auto px-6 py-12 w-full flex flex-col"
      onDragOver={files.length > 0 ? handleDragOver : undefined}
      onDragLeave={files.length > 0 ? handleDragLeave : undefined}
      onDrop={files.length > 0 ? handleDrop : undefined}
    >
      {/* Hidden shared file input */}
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleFileChange}
        accept=".pdf,application/pdf"
        multiple
        className="hidden"
      />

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
          <span className="w-10 h-10 rounded-xl bg-gradient-to-tr from-purple-500 to-pink-600 flex items-center justify-center text-white shadow-md">
            <FileStack className="w-5.5 h-5.5" />
          </span>
          Merge PDF Documents
        </h1>
        <p className="text-gray-400 mt-2 max-w-xl">
          Combine multiple PDF files in any order you choose. Instantly merge Cover Letters, Portfolios, and CVs on your device.
        </p>
      </div>

      {error && (
        <div className="mb-6 p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-red-300 text-sm">
          {error}
        </div>
      )}

      {successInfo && (
        <div className="mb-6 p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-sm flex items-center gap-3">
          <CheckCircle2 className="w-5 h-5 flex-shrink-0" />
          <span>
            Merged successfully! Downloaded <strong>{successInfo.fileName}</strong> ({successInfo.pageCount} pages, {formatBytes(successInfo.size)}).
          </span>
        </div>
      )}

      {/* Workspace Area */}
      {files.length === 0 ? (
        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          className={`flex-grow min-h-[350px] rounded-2xl border-2 border-dashed transition-all duration-300 flex flex-col items-center justify-center cursor-pointer p-8 group text-center ${
            dragActive
              ? "border-purple-500 bg-purple-500/10"
              : "border-white/10 hover:border-purple-500/40 bg-white/[0.01] hover:bg-white/[0.02]"
          }`}
        >
          <div className="w-16 h-16 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center mb-6 group-hover:scale-110 transition-transform duration-300">
            <Upload className="w-8 h-8 text-gray-400 group-hover:text-purple-400 transition-colors" />
          </div>
          <h3 className="text-xl font-bold font-space-grotesk text-white mb-2">
            Drag &amp; drop your PDF files here
          </h3>
          <p className="text-sm text-gray-400 max-w-xs leading-relaxed">
            Select 2 or more PDF documents. Processing is 100% private.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-8 flex-grow">
          {/* File list pane */}
          <div className="lg:col-span-3 flex flex-col gap-6">
            <div className="flex items-center justify-between">
              <span className="text-sm text-gray-400 font-medium">
                {files.length} {files.length === 1 ? "file" : "files"} listed
              </span>
              <button
                onClick={() => fileInputRef.current?.click()}
                disabled={loading}
                className="px-3.5 py-2 rounded-xl border border-white/10 hover:border-purple-500/30 hover:bg-purple-500/5 text-gray-300 hover:text-purple-300 text-xs font-semibold transition-all duration-200 disabled:opacity-50"
              >
                + Add More PDFs
              </button>
            </div>

            {/* List of files with sort controls */}
            <div className="flex flex-col gap-4">
              {files.map((fileObj, idx) => (
                <div
                  key={fileObj.id}
                  className="glass-panel rounded-2xl p-5 border border-white/5 flex flex-col sm:flex-row items-center justify-between gap-4 transition-all duration-200"
                >
                  <div className="flex items-center gap-3.5 w-full sm:w-auto min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-purple-500/10 border border-purple-500/20 flex items-center justify-center text-purple-400 flex-shrink-0 font-bold text-xs">
                      {idx + 1}
                    </div>
                    <div className="min-w-0 flex-grow">
                      <h4 className="text-sm font-bold text-white truncate max-w-[250px] md:max-w-[450px] flex items-center gap-2">
                        <FileText className="w-4 h-4 text-purple-400 flex-shrink-0" />
                        <span className="truncate">{fileObj.name}</span>
                      </h4>
                      <p className="text-xs text-gray-400 mt-0.5">
                        {fileObj.pageCount}{" "}
                        {fileObj.pageCount === 1 ? "page" : "pages"} &bull;{" "}
                        {formatBytes(fileObj.size)}
                      </p>
                    </div>
                  </div>

                  {/* Actions & Sorting */}
                  <div className="flex items-center gap-3 w-full sm:w-auto justify-end">
                    <div className="flex items-center gap-1.5 border-r border-white/5 pr-3.5">
                      <button
                        onClick={() => moveFile(idx, -1)}
                        disabled={idx === 0 || loading}
                        className="p-1.5 rounded-lg bg-white/5 border border-white/10 text-gray-400 hover:text-white disabled:opacity-30 disabled:pointer-events-none transition-colors"
                        title="Move up"
                      >
                        <ArrowUp className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => moveFile(idx, 1)}
                        disabled={idx === files.length - 1 || loading}
                        className="p-1.5 rounded-lg bg-white/5 border border-white/10 text-gray-400 hover:text-white disabled:opacity-30 disabled:pointer-events-none transition-colors"
                        title="Move down"
                      >
                        <ArrowDown className="w-4 h-4" />
                      </button>
                    </div>
                    <button
                      onClick={() => deleteFile(fileObj.id)}
                      disabled={loading}
                      className="p-2 rounded-lg hover:bg-red-500/10 text-gray-500 hover:text-red-400 transition-colors disabled:opacity-30"
                      title="Remove file"
                    >
                      <Trash2 className="w-4.5 h-4.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Merge PDF sidebar */}
          <div className="lg:col-span-1 flex flex-col gap-6">
            <div className="glass-panel rounded-2xl p-6 flex flex-col gap-6 sticky top-24">
              <h3 className="text-base font-bold font-space-grotesk text-white">
                Merge Summary
              </h3>

              <div className="flex flex-col gap-3">
                <div className="flex justify-between items-center text-sm">
                  <span className="text-gray-400">Total Files</span>
                  <span className="font-semibold text-white">{files.length}</span>
                </div>
                <div className="flex justify-between items-center text-sm">
                  <span className="text-gray-400">Total Pages</span>
                  <span className="font-semibold text-white">{totalPages}</span>
                </div>
                <div className="flex justify-between items-center text-sm">
                  <span className="text-gray-400">Total Size</span>
                  <span className="font-semibold text-white">
                    {formatBytes(totalSize)}
                  </span>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex flex-col gap-3 mt-4 border-t border-white/5 pt-6">
                <button
                  onClick={mergePdfs}
                  disabled={loading || files.length < 2}
                  className="w-full px-5 py-3 rounded-xl bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-500 hover:to-pink-500 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-md shadow-purple-600/20 hover:scale-102 transition-all duration-200 disabled:opacity-40 disabled:pointer-events-none"
                >
                  {loading ? (
                    <>
                      <Loader2 className="w-4.5 h-4.5 animate-spin" />
                      Merging PDFs...
                    </>
                  ) : (
                    <>
                      <FileStack className="w-4.5 h-4.5" />
                      Merge Files
                    </>
                  )}
                </button>
                <button
                  onClick={reset}
                  disabled={loading}
                  className="w-full px-5 py-3 rounded-xl border border-white/10 hover:border-red-500/30 hover:bg-red-500/10 text-gray-400 hover:text-red-300 text-sm font-semibold transition-all duration-200"
                >
                  Reset Tool
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
