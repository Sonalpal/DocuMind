
import { useState, useRef } from "react";
import API_URL from "../api";

function UploadDocument({ onUploadSuccess }) {
  const [file, setFile] = useState(null);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [showCancel, setShowCancel] = useState(false);

  const abortControllerRef = useRef(null);
  const fileInputRef = useRef(null);
  const cancelTimerRef = useRef(null);

  const handleUpload = async () => {
    if (!file) {
      setMessage("Please select a PDF first.");
      return;
    }

    const formData = new FormData();
    formData.append("file", file);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    let responseReceived = false;

    try {
      setLoading(true);
      setShowCancel(false);

      cancelTimerRef.current = setTimeout(() => {
        setShowCancel(true);
      }, 1000);

      setMessage("Uploading and processing your PDF...");

      const response = await fetch(
        `${API_URL}/api/documents/upload`,
        {
          method: "POST",
          body: formData,
          signal: controller.signal,
        }
      );

      responseReceived = true;

      // Read response as text first
      const responseText = await response.text();

      // Handle empty response
      if (!responseText.trim()) {
        throw new Error(
          `Server returned an empty response. Status: ${response.status}`
        );
      }

      // Safely parse JSON
      let data;

      try {
        data = JSON.parse(responseText);
      } catch {
        throw new Error(
          "Server returned an invalid response. Please check backend logs."
        );
      }

      // Handle unsuccessful responses
      if (!response.ok) {
        throw new Error(data.error || "Upload failed.");
      }

      setMessage("PDF uploaded successfully!");

      setFile(null);

      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }

      onUploadSuccess?.();

    } catch (error) {
      if (error.name === "AbortError") {
        setMessage("Upload cancelled.");
      } else {
        setMessage(error.message || "Something went wrong.");
      }
    } finally {
      clearTimeout(cancelTimerRef.current);

      setShowCancel(false);

      // Reset selected file only after receiving a response
      if (responseReceived && abortControllerRef.current === controller) {
        // Keep the file selected on unsuccessful responses
      }

      setLoading(false);
      abortControllerRef.current = null;
    }
  };

  const handleCancel = () => {
    abortControllerRef.current?.abort();
  };

  return (
    <div className="upload-wrapper">
      <div className="upload-area">
        <div className="upload-icon">↑</div>

        <h3>Choose a PDF document</h3>

        <p>
          Upload your PDF to add it to your knowledge base.
        </p>

        <label htmlFor="pdf-upload" className="choose-file-btn">
          Browse Files
        </label>

        <input
          ref={fileInputRef}
          id="pdf-upload"
          type="file"
          accept=".pdf,application/pdf"
          disabled={loading}
          onChange={(e) => {
            setFile(e.target.files[0] || null);
            setMessage("");
          }}
          hidden
        />

        {file && (
          <div className="selected-file">
            <span>PDF</span>
            <span>{file.name}</span>
          </div>
        )}
      </div>

      {loading && (
        <div className="upload-progress">
          <div className="upload-spinner"></div>

          <div className="upload-progress-text">
            <strong>Processing your document</strong>

            <p>
              Uploading PDF and preparing it for your knowledge base.
              Please wait...
            </p>
          </div>
        </div>
      )}

      <div className="upload-actions">
        <button
          className="upload-btn"
          onClick={handleUpload}
          disabled={loading || !file}
        >
          {loading ? "Processing..." : "Upload Document"}
        </button>

        {loading && showCancel && (
          <button
            className="cancel-upload-btn"
            onClick={handleCancel}
          >
            Cancel Upload
          </button>
        )}
      </div>

      {message && (
        <p className="upload-message">{message}</p>
      )}
    </div>
  );
}

export default UploadDocument;
