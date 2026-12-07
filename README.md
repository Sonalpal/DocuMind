# DocuMind — PDF RAG Document Assistant

DocuMind is an AI-powered PDF question-answering application built with the **MERN-style JavaScript stack** and **Retrieval-Augmented Generation (RAG)**. Upload PDF documents, store their text as searchable vector embeddings, and ask questions using the information contained in your documents.

Instead of sending an entire document to an AI model for every question, DocuMind retrieves relevant text chunks from ChromaDB and passes that context to an LLM to generate a grounded answer.

## Features

- **PDF upload and text extraction** — upload PDF files and extract their text using `pdf-parse`.
- **Text chunking with overlap** — split extracted text into 500-word chunks with 100-word overlap to preserve context between chunks.
- **Semantic embeddings** — generate 768-dimensional embeddings using Google's `gemini-embedding-001` model.
- **Vector storage and retrieval** — store document chunks, embeddings, and metadata in ChromaDB.
- **RAG-based question answering** — retrieve relevant chunks and generate answers through OpenRouter.
- **Document-specific questions** — ask questions about one selected PDF or search across all uploaded PDFs.
- **Source information** — display the source PDF filename and chunk index used for an answer.
- **Document management** — list uploaded PDFs, view chunk counts, select documents, and delete a PDF with its associated chunks.
- **Duplicate detection** — use a SHA-256 hash to prevent uploading the same PDF more than once.
- **Relevance filtering** — apply a distance threshold before using retrieved chunks as answer context.
- **Upload cancellation and validation** — cancel an in-progress upload and handle unsupported, oversized, or text-free PDFs.
- **Retry handling** — retry selected temporary embedding API failures with exponential backoff.

## Technology Stack

| Area | Technologies |
|---|---|
| Frontend | React, Vite, CSS |
| Backend | Node.js, Express.js |
| Vector database | ChromaDB |
| PDF processing | pdf-parse |
| Embeddings | Google Gemini API — `gemini-embedding-001` |
| LLM / answer generation | OpenRouter — `openrouter/free` |
| File upload | Multer |
| Other tools | Docker, Git, GitHub, Postman |

## How RAG Works in DocuMind

1. **Upload:** The user uploads a PDF through the React interface.
2. **Extract:** The Express backend extracts text from the PDF.
3. **Chunk:** The extracted text is divided into overlapping chunks.
4. **Embed:** Gemini converts each chunk into a 768-dimensional embedding.
5. **Store:** Chunks, embeddings, and metadata are stored in the ChromaDB collection `programming_notes`.
6. **Retrieve:** When a user asks a question, the backend embeds the query and searches ChromaDB for the closest chunks.
7. **Filter:** Retrieved chunks are filtered using the configured distance threshold.
8. **Generate:** Relevant context and the user's question are sent to OpenRouter.
9. **Respond:** The answer and source information are returned to the frontend.

## Project Structure

```text
DocuMind/
├── client/
│   ├── src/
│   │   ├── components/
│   │   │   ├── UploadDocument.jsx
│   │   │   ├── DocumentList.jsx
│   │   │   └── Chat.jsx
│   │   ├── App.jsx
│   │   ├── App.css
│   │   └── index.css
│   └── package.json
├── config/
│   ├── chroma.js
│   └── ragConfig.js
├── routes/
│   ├── documentRoutes.js
│   └── searchRoutes.js
├── services/
│   ├── answerService.js
│   ├── chunkingService.js
│   └── embeddingService.js
├── server.js
├── package.json
├── .env.example
└── .gitignore
```

## Prerequisites

Install the following before running the project:

- Node.js (which includes npm)
- Docker Desktop
- A Google Gemini API key
- An OpenRouter API key

## Getting Started

### 1. Clone the repository

```bash
git clone https://github.com/Sonalpal/DocuMind.git
cd DocuMind
```

### 2. Install backend dependencies

From the project root:

```bash
npm install
```

### 3. Install frontend dependencies

```bash
cd client
npm install
cd ..
```

### 4. Configure environment variables

Create a `.env` file in the project root by copying `.env.example`:

**Windows (Command Prompt):**
```cmd
copy .env.example .env
```

**macOS / Linux:**
```bash
cp .env.example .env
```

Add your API keys to the `.env` file:

```env
GEMINI_API_KEY=your_gemini_api_key
OPENROUTER_API_KEY=your_openrouter_api_key
PORT=5000
```

Get your keys from:

- [Google AI Studio](https://aistudio.google.com/app/apikey)
- [OpenRouter](https://openrouter.ai/)

Keep your real `.env` file private. Do not commit API keys to GitHub.

### 5. Start ChromaDB

Start a local ChromaDB container using Docker:

```bash
docker run -d --name chroma -p 8000:8000 chromadb/chroma:1.5.3
```

The backend is configured to connect to ChromaDB at `localhost:8000`. Make sure Docker Desktop and the ChromaDB container are running before starting the backend.

### 6. Start the backend

Open a terminal in the project root:

```bash
npm run dev
```

The Express server runs at:

```text
http://localhost:5000
```

### 7. Start the frontend

Open a second terminal:

```bash
cd client
npm run dev
```

Open the local URL printed by Vite in your terminal (usually `http://localhost:5173`).

## API Endpoints

The backend exposes the following endpoints:

### Document management and RAG

| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/api/documents/upload` | Upload, extract, chunk, embed, and store a PDF |
| `GET` | `/api/documents` | List uploaded PDFs and their chunk counts |
| `POST` | `/api/documents/ask` | Ask a question across all documents or a selected PDF |
| `POST` | `/api/documents/searchQuery` | Perform semantic search with relevance filtering |
| `DELETE` | `/api/documents/:uploadId` | Delete a PDF and its stored chunks |

### Semantic-search utility routes

| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/api/index` | Index the sample programming notes |
| `POST` | `/api/search` | Search the indexed sample notes |
| `GET` | `/api/records` | Inspect stored ChromaDB records |

## Configuration

The RAG retrieval settings are defined in `config/ragConfig.js`:

- `TOP_K = 3` — retrieve up to three candidate chunks.
- `SIMILARITY_THRESHOLD = 0.3` — retain retrieved chunks whose ChromaDB distance is at or below this threshold.

The chunking defaults are defined in `services/chunkingService.js`:

- Chunk size: 500 words
- Overlap: 100 words

## Current Limitations

- Text is extracted from PDFs; scanned or image-only PDFs require OCR, which is not currently implemented.
- ChromaDB runs locally in Docker in the current configuration.
- The frontend and backend are configured for local development; a public deployment is not currently provided.
- Answer quality depends on the text available in the uploaded PDFs, retrieval relevance, and the availability of the configured AI services.

## Future Improvements

- Add OCR support for scanned PDFs.
- Add persistent cloud hosting for the application and vector database.
- Improve document preview and source navigation.
- Add richer retrieval and evaluation options.

## Author

**Sonal Pal**

- GitHub: [@Sonalpal](https://github.com/Sonalpal)
- Project: [DocuMind](https://github.com/Sonalpal/DocuMind)

---

If you find this project useful, feel free to explore the repository and share feedback.
