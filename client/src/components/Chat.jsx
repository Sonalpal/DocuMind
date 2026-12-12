import { useState } from "react";
import API_URL from "../api"

function Chat({ selectedUploadId }) {
  const [query, setQuery] = useState("");
  const [answer, setAnswer] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [sources, setSources] = useState([]);

  const handleAsk = async () => {
    // 1. Validate the question
    if (!query.trim()) {
      return;
    }

    try {
      setLoading(true);
      setError("");
      setAnswer("");
      setSources([]);

      // 2. Prepare the request body
      const requestBody = {
        query: query.trim(),
      };

      // Include uploadId only when a specific PDF is selected
      if (selectedUploadId) {
        requestBody.uploadId = selectedUploadId;
      }

      // 3. Send the question to the backend
      const response = await fetch(`${API_URL}/api/documents/ask`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(requestBody),
      });

      // 4. Read the backend response
      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.error || data.message || "Failed to generate answer.",
        );
      }

      // 5. Store the generated answer
      setAnswer(data.answer);
      setSources(data.sources || []);

      // Clear the input after successful submission
      setQuery("");
    } catch (error) {
      setError(error.message);
    } finally {
      setLoading(false);
    }
  };

  function refreshAnswer() {
    setQuery("");
    setAnswer("");
    setError("");
    setSources([]);
  }

  return (
    <div className="chat-container">
      {/* Answer and sources */}
      <div className="chat-messages">
        {answer && <div className="answer">{answer}</div>}

        {sources.length > 0 && (
          <div className="sources-section">
            <h4>Sources</h4>

            {sources.map((source, index) => (
              <div className="source-item" key={index}>
                <p>PDF: {source.filename}</p>
                <p>Chunk: {source.chunkIndex}</p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* New Chat button */}
      <button onClick={refreshAnswer} disabled={loading}>
        New Chat
      </button>

      {/* Question input */}
      <div className="chat-input-area">
        <input
          type="text"
          placeholder="Ask a question about your documents..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />

        <button disabled={loading || !query.trim()} onClick={handleAsk}>
          {loading ? "Thinking..." : "Ask"}
        </button>
      </div>

      {error && <p className="chat-error">{error}</p>}
    </div>
  );
}

export default Chat;
