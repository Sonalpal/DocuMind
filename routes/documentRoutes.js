import express from "express";
import multer from "multer";
import { PDFParse } from "pdf-parse";
import { randomUUID, createHash } from "node:crypto";

import { generateAnswer } from "../services/answerService.js";
import { splitIntoChunks } from "../services/chunkingService.js";
import { generateEmbedding } from "../services/embeddingService.js";

import qdrant, { COLLECTION_NAME } from "../config/qdrant.js";

import { QDRANT_SCORE_THRESHOLD, TOP_K } from "../config/ragConfig.js";

const router = express.Router();

// --------------------------------------------------
// Multer configuration
// --------------------------------------------------

const upload = multer({
  storage: multer.memoryStorage(),

  limits: {
    fileSize: 10 * 1024 * 1024,
  },

  fileFilter: (req, file, cb) => {
    if (file.mimetype === "application/pdf") {
      cb(null, true);
    } else {
      cb(new Error("Only PDF files are allowed."));
    }
  },
});

// --------------------------------------------------
// Similarity threshold conversion
// --------------------------------------------------

// ChromaDB cosine distance = 1 - cosine similarity.
// Qdrant cosine score = cosine similarity.
//
// This assumes your existing SIMILARITY_THRESHOLD
// represents ChromaDB cosine distance.

// --------------------------------------------------
// Helper: Convert Qdrant points into application data
// --------------------------------------------------

const formatPoint = (point) => {
  const payload = point.payload || {};

  return {
    id: point.id,

    document: payload.document,

    metadata: {
      filename: payload.filename,
      chunkIndex: payload.chunkIndex,
      documentHash: payload.documentHash,
      uploadId: payload.uploadId,
    },

    score: point.score,

    // Preserve the old ChromaDB-style distance field
    distance: 1 - point.score,
  };
};

// --------------------------------------------------
// Helper: Retrieve all points using pagination
// --------------------------------------------------

const getAllPoints = async (filter = undefined) => {
  const allPoints = [];
  let offset = undefined;

  while (true) {
    const result = await qdrant.scroll(COLLECTION_NAME, {
      limit: 1000,
      offset,
      filter,
      with_payload: true,
      with_vector: false,
    });

    allPoints.push(...result.points);

    if (
      result.next_page_offset === null ||
      result.next_page_offset === undefined
    ) {
      break;
    }

    offset = result.next_page_offset;
  }

  return allPoints;
};

// --------------------------------------------------
// 1. Upload PDF
// --------------------------------------------------

router.post("/upload", upload.single("file"), async (req, res) => {
  let parser;
  let uploadId;
  let ids = [];
  let upsertCompleted = false;

  const controller = new AbortController();
  const { signal } = controller;

  const abortUpload = () => {
    if (!signal.aborted) {
      controller.abort();
    }
  };

  // Detect when browser cancels or disconnects
  const handleResponseClose = () => {
    if (!res.writableEnded) {
      abortUpload();
    }
  };

  req.once("aborted", abortUpload);
  res.once("close", handleResponseClose);

  const checkCancelled = () => {
    if (signal.aborted) {
      const error = new Error("Upload cancelled by user.");
      error.name = "AbortError";
      throw error;
    }
  };

  const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  try {
    checkCancelled();

    if (!req.file) {
      return res.status(400).json({
        error: "Please upload a PDF file.",
      });
    }

    // 1. Generate SHA-256 hash
    const documentHash = createHash("sha256")
      .update(req.file.buffer)
      .digest("hex");

    checkCancelled();

    // 2. Check whether the PDF already exists
    const existingDocument = await qdrant.scroll(COLLECTION_NAME, {
      filter: {
        must: [
          {
            key: "documentHash",
            match: {
              value: documentHash,
            },
          },
        ],
      },

      limit: 1,
      with_payload: true,
      with_vector: false,
    });

    checkCancelled();

    if (existingDocument.points.length > 0) {
      return res.status(409).json({
        error: "This PDF has already been uploaded.",
      });
    }

    // 3. Parse PDF
    parser = new PDFParse({
      data: req.file.buffer,
    });

    // 4. Extract text
    const result = await parser.getText();

    checkCancelled();

    const extractedText = result.text;

    if (!extractedText || !extractedText.trim()) {
      return res.status(400).json({
        error: "No readable text found in the PDF.",
      });
    }

    // 5. Divide text into chunks
    const chunks = splitIntoChunks(extractedText);

    if (chunks.length === 0) {
      return res.status(400).json({
        error: "No readable text chunks found in the PDF.",
      });
    }

    checkCancelled();

    // 6. Generate upload ID
    uploadId = randomUUID();

    // Qdrant requires UUID or unsigned integer point IDs
    ids = chunks.map(() => randomUUID());

    // 7. Generate embeddings sequentially
    const embeddings = [];

    for (let i = 0; i < chunks.length; i++) {
      checkCancelled();

      const embedding = await generateEmbedding(chunks[i]);

      checkCancelled();

      embeddings.push(embedding);

      // Wait between requests to reduce quota spikes
      if (i < chunks.length - 1) {
        await delay(2000);
        checkCancelled();
      }
    }

    // 8. Generate Qdrant points
    const points = chunks.map((chunk, index) => ({
      id: ids[index],

      vector: embeddings[index],

      payload: {
        document: chunk,
        filename: req.file.originalname,
        chunkIndex: index,
        documentHash,
        uploadId,
      },
    }));

    checkCancelled();

    // 9. Store everything in Qdrant
    await qdrant.upsert(COLLECTION_NAME, {
      points,
      wait: true,
    });

    upsertCompleted = true;

    // Clean up if cancellation happened while saving
    checkCancelled();

    // 10. Send response
    return res.json({
      message: "PDF uploaded and indexed successfully!",
      filename: req.file.originalname,
      totalPages: result.total,
      textLength: extractedText.length,
      totalChunks: chunks.length,
      totalEmbeddings: embeddings.length,
      uploadId,
    });
  } catch (error) {
    if (signal.aborted || error.name === "AbortError") {
      console.log("PDF upload cancelled.");

      // Delete newly inserted points if upload was cancelled
      if (upsertCompleted && ids.length > 0) {
        try {
          await qdrant.delete(COLLECTION_NAME, {
            points: ids,
            wait: true,
          });
        } catch (cleanupError) {
          console.error("Cancelled upload cleanup failed:", cleanupError);
        }
      }

      // Client disconnected; do not send a response
      return;
    }

    console.error("PDF upload error:", error);

    if (!res.headersSent && !res.destroyed) {
      return res.status(500).json({
        error: error.message || "PDF upload failed.",
      });
    }
  } finally {
    req.removeListener("aborted", abortUpload);
    res.removeListener("close", handleResponseClose);

    if (parser) {
      await parser.destroy();
    }
  }
});

// --------------------------------------------------
// 2. Search Query
// --------------------------------------------------

router.post("/searchQuery", async (req, res) => {
  try {
    const { query } = req.body;

    // 1. Validate user query
    if (!query || typeof query !== "string" || !query.trim()) {
      return res.status(400).json({
        error: "Please provide a valid search query.",
      });
    }

    // 2. Generate query embedding
    const queryEmbedding = await generateEmbedding(query.trim());

    // 3. Retrieve chunks from Qdrant
    const results = await qdrant.query(COLLECTION_NAME, {
      query: queryEmbedding,
      limit: TOP_K,
      with_payload: true,
      with_vector: false,
    });

    // 4. Extract Qdrant points
    const matches = results.points.map(formatPoint);

    // 5. Apply similarity threshold
    const relevantMatches = matches.filter((match) => {
      return (
        typeof match.score === "number" &&
        Number.isFinite(match.score) &&
        match.score >= QDRANT_SCORE_THRESHOLD
      );
    });

    // 6. Return filtered results
    return res.json({
      query: query.trim(),
      totalResults: relevantMatches.length,

      results: relevantMatches,
    });
  } catch (error) {
    console.error("Search error:", error);

    return res.status(500).json({
      error: error.message,
    });
  }
});

// --------------------------------------------------
// 3. Ask Question (RAG)
// --------------------------------------------------

router.post("/ask", async (req, res) => {
  try {
    const { query, uploadId } = req.body;

    // 1. Validate user's question
    if (!query || typeof query !== "string" || !query.trim()) {
      return res.status(400).json({
        error: "Please provide a valid question.",
      });
    }

    // 2. Validate uploadId if provided
    if (
      uploadId !== undefined &&
      (typeof uploadId !== "string" || !uploadId.trim())
    ) {
      return res.status(400).json({
        error: "Invalid document ID.",
      });
    }

    // 3. Generate embedding for user's question
    const queryEmbedding = await generateEmbedding(query.trim());

    // 4. Prepare Qdrant filter
    const filter = uploadId
      ? {
          must: [
            {
              key: "uploadId",
              match: {
                value: uploadId.trim(),
              },
            },
          ],
        }
      : undefined;

    // 5. Retrieve relevant chunks from Qdrant
    const results = await qdrant.query(COLLECTION_NAME, {
      query: queryEmbedding,
      limit: TOP_K,
      filter,
      with_payload: true,
      with_vector: false,
    });

    // 6. Extract documents and metadata
    const retrievedChunks = results.points.map(formatPoint);

    if (retrievedChunks.length === 0) {
      return res.status(404).json({
        message: uploadId
          ? "No content found in the selected PDF."
          : "No documents found. Please upload a PDF first.",
      });
    }

    // 7. Remove exact duplicate chunks
    const seen = new Set();

    const uniqueChunks = retrievedChunks.filter((chunk) => {
      if (seen.has(chunk.document)) {
        return false;
      }

      seen.add(chunk.document);
      return true;
    });

    // 8. Apply similarity threshold
    const relevantChunks = uniqueChunks.filter((chunk) => {
      return (
        typeof chunk.score === "number" &&
        Number.isFinite(chunk.score) &&
        chunk.score >= QDRANT_SCORE_THRESHOLD
      );
    });

    // 9. Handle case when no relevant chunks are found
    if (relevantChunks.length === 0) {
      return res.status(200).json({
        question: query.trim(),

        answer:
          "I couldn't find sufficiently relevant information in the uploaded documents.",

        sources: [],
      });
    }

    // 10. Combine retrieved chunks into one context string
    const context = relevantChunks
      .map(
        (chunk, index) =>
          `Source ${index + 1}:
Filename: ${chunk.metadata.filename}
Chunk: ${chunk.metadata.chunkIndex}

Content:
${chunk.document}`,
      )
      .join("\n\n----------------\n\n");

    // 11. Generate answer using OpenRouter
    const answer = await generateAnswer(query.trim(), context);

    // 12. Return answer and source information
    return res.json({
      question: query.trim(),

      answer,

      sources: relevantChunks.map((chunk) => ({
        filename: chunk.metadata.filename,
        chunkIndex: chunk.metadata.chunkIndex,

        // Preserve the previous distance field
        distance: chunk.distance,

        // Also provide the Qdrant similarity score
        score: chunk.score,
      })),
    });
  } catch (error) {
    console.error("RAG error:", error);

    return res.status(500).json({
      error: "Unable to generate an answer.",
    });
  }
});

// --------------------------------------------------
// 4. Delete a PDF
// --------------------------------------------------


router.delete("/:uploadId", async (req, res) => {
  let stage = "initializing";

  try {
    const { uploadId } = req.params;

    const filter = {
      must: [
        {
          key: "uploadId",
          match: {
            value: uploadId,
          },
        },
      ],
    };

    // Step 1: Find matching chunks
    stage = "fetching existing chunks";

    const existingChunks = await getAllPoints(filter);

    console.log("Matching chunks:", existingChunks.length);

    if (existingChunks.length === 0) {
      return res.status(404).json({
        error: "PDF not found.",
      });
    }

    // Step 2: Delete matching chunks
    stage = "deleting chunks from Qdrant";

    const deleteResult = await qdrant.delete(COLLECTION_NAME, {
      filter,
      wait: true,
    });

    console.log("Qdrant delete result:", deleteResult);

    return res.json({
      message: "PDF and its chunks deleted successfully.",
      uploadId,
      deletedChunks: existingChunks.length,
    });

  } catch (error) {
    console.error("PDF deletion failed at stage:", stage);
    console.error("Full error:", error);
    console.error("Error data:", error.data);
    console.error(
      "Serialized error:",
      JSON.stringify(error, Object.getOwnPropertyNames(error))
    );

    return res.status(500).json({
      error: "Unable to delete PDF.",
      stage,
      details:
        error.data?.status?.error ||
        error.message ||
        "Unknown error",
    });
  }
});


// --------------------------------------------------
// 5. List Uploaded Documents
// --------------------------------------------------

router.get("/", async (req, res) => {
  try {
    // 1. Retrieve all points from Qdrant
    const records = await getAllPoints();

    // 2. Group chunks by uploadId
    const documents = new Map();

    records.forEach((point) => {
      const metadata = point.payload;

      if (!metadata?.uploadId) return;

      const uploadId = metadata.uploadId;

      if (!documents.has(uploadId)) {
        documents.set(uploadId, {
          uploadId,
          filename: metadata.filename,
          documentHash: metadata.documentHash,
          totalChunks: 0,
        });
      }

      documents.get(uploadId).totalChunks++;
    });

    // 3. Return document list
    return res.json({
      totalDocuments: documents.size,

      documents: Array.from(documents.values()),
    });
  } catch (error) {
    console.error("Document listing error:", error);

    return res.status(500).json({
      error: "Unable to retrieve documents.",
    });
  }
});

// --------------------------------------------------
// 6. Multer and General Error Handling
// --------------------------------------------------

router.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    return res.status(400).json({
      error: err.message,
    });
  }

  if (err) {
    return res.status(400).json({
      error: err.message || "Something went wrong.",
    });
  }

  next();
});

export default router;
