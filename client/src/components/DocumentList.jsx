
import { useEffect, useState } from "react";

import API_URL from "../api"

function DocumentList({
  refresh,
  selectedUploadId,
  onSelectDocument,
}) {
  const [documents, setDocuments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [deleteLoadingId, setDeleteLoadingId] = useState(null);

  useEffect(() => {
    const fetchDocuments = async () => {
      try {
        setLoading(true);
        setError("");

        const response = await fetch(
          `${API_URL}/api/documents"`
        );

        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.error || "Failed to fetch documents.");
        }

        setDocuments(data.documents || []);
      } catch (error) {
        setError(error.message);
      } finally {
        setLoading(false);
      }
    };

    fetchDocuments();
  }, [refresh]);

  const handleDelete = async (doc) => {
    const confirmed = window.confirm(
      `Are you sure you want to delete "${doc.filename}"?`
    );

    if (!confirmed) return;

    try {
      setDeleteLoadingId(doc.uploadId);
      setError("");

      const response = await fetch(
        `${API_URL}/api/documents/${doc.uploadId}`,
        {
          method: "DELETE",
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Failed to delete PDF.");
      }

      setDocuments((previousDocuments) =>
        previousDocuments.filter(
          (item) => item.uploadId !== doc.uploadId
        )
      );

      if (selectedUploadId === doc.uploadId) {
        onSelectDocument(null);
      }
    } catch (error) {
      setError(error.message);
    } finally {
      setDeleteLoadingId(null);
    }
  };

  return (
    <div className="document-list">
      <div className="document-toolbar">
        <div>
          <h3>Uploaded Files</h3>
          <p>
            {documents.length} documents in your knowledge base
          </p>
        </div>

        <button
          className="all-documents-btn"
          onClick={() => onSelectDocument(null)}
        >
          All Documents
        </button>
      </div>

      {loading && (
        <div className="document-message">
          Loading documents...
        </div>
      )}

      {!loading && error && (
        <div className="document-error">{error}</div>
      )}

      {!loading && documents.length === 0 && !error && (
        <div className="empty-state">
          <div className="empty-icon">PDF</div>
          <h3>No documents uploaded</h3>
          <p>Upload your first PDF to get started.</p>
        </div>
      )}

      {!loading && documents.length > 0 && (
        <div className="documents-table-wrap">
          <table className="documents-table">
            <thead>
              <tr>
                <th>Document</th>
                <th>Chunks</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>

            <tbody>
              {documents.map((doc) => {
                const isSelected =
                  selectedUploadId === doc.uploadId;

                const isDeleting =
                  deleteLoadingId === doc.uploadId;

                return (
                  <tr
                    key={doc.uploadId}
                    className={isSelected ? "selected-row" : ""}
                  >
                    <td>
                      <div className="table-document">
                        <div className="table-pdf-icon">
                          PDF
                        </div>
                        <span title={doc.filename}>
                          {doc.filename}
                        </span>
                      </div>
                    </td>

                    <td className="chunk-count">
                      {doc.totalChunks}
                    </td>

                    <td>
                      <span
                        className={`table-status ${
                          isSelected ? "selected-status" : ""
                        }`}
                      >
                        {isSelected ? "Selected" : "Available"}
                      </span>
                    </td>

                    <td>
                      <div className="document-actions">
                        <button
                          className={`table-select-btn ${
                            isSelected ? "deselect-btn" : ""
                          }`}
                          disabled={isDeleting}
                          onClick={() =>
                            onSelectDocument(
                              isSelected ? null : doc.uploadId
                            )
                          }
                        >
                          {isSelected ? "Deselect" : "Select"}
                        </button>

                        <button
                          className="table-delete-btn"
                          disabled={isDeleting}
                          onClick={() => handleDelete(doc)}
                        >
                          {isDeleting ? "Deleting..." : "Delete"}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export default DocumentList;
