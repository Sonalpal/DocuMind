
import { useState } from "react";
import UploadDocument from "./components/UploadDocument";
import DocumentList from "./components/DocumentList";
import Chat from "./components/Chat";
import "./App.css";

function App() {
  const [refresh, setRefresh] = useState(false);
  const [selectedUploadId, setSelectedUploadId] = useState(null);

  const handleUploadSuccess = () => {
    setRefresh((prev) => !prev);
  };

  return (
    <div className="app-container">
      {/* Sidebar */}
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-icon">D</div>
          <h2>DocuMind</h2>
        </div>

        <nav className="sidebar-nav">
          <a className="nav-item active" href="#dashboard">
            <span>⌂</span>
            Dashboard
          </a>

          <a className="nav-item" href="#documents">
            <span>▤</span>
            Documents
          </a>

          <a className="nav-item" href="#upload">
            <span>↑</span>
            Upload PDF
          </a>
        </nav>

        <div className="sidebar-footer">
          <p>RAG Document Assistant</p>
          <span>Powered by AI</span>
        </div>
      </aside>

      {/* Main Content */}
      <main className="main-content" id="dashboard">
        <header className="topbar">
          <div>
            <h1>Document Research</h1>
            <p>
              Upload your PDFs, manage your documents, and
              find answers from your knowledge base.
            </p>
          </div>
        </header>

        <div className="workspace">
          {/* Left: Document Management */}
          <div className="document-column">

            <section className="content-card upload-card" id="upload">
              <div className="section-heading">
                <div>
                  <h2>Upload PDF</h2>
                  <p>Add a document to your knowledge base</p>
                </div>
              </div>

              <UploadDocument
                onUploadSuccess={handleUploadSuccess}
              />
            </section>

            <section className="content-card documents-card" id="documents">
              <DocumentList
                refresh={refresh}
                selectedUploadId={selectedUploadId}
                onSelectDocument={setSelectedUploadId}
              />
            </section>
          </div>

          {/* Right: Research Chat */}
          <section className="content-card chat-card" id="chat">
            <div className="section-heading">
              <div>
                <h2>Ask DocuMind</h2>
                <p>
                  Ask questions using a selected PDF or all documents.
                </p>
              </div>
            </div>

            <Chat selectedUploadId={selectedUploadId} />
          </section>
        </div>
      </main>
    </div>
  );
}

export default App;
