import express from "express";
import multer from "multer";
import { PDFParse } from "pdf-parse";
import { generateAnswer } from "../services/answerService.js";
import { splitIntoChunks } from "../services/chunkingService.js";
import { generateEmbedding } from "../services/embeddingService.js";
import { collection } from "../config/chroma.js";
import { randomUUID, createHash } from "node:crypto";
import { SIMILARITY_THRESHOLD, TOP_K } from "../config/ragConfig.js";

const router = express.Router();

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

  // Detect when the browser cancels or disconnects.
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

  const delay = (ms) =>
    new Promise((resolve) => setTimeout(resolve, ms));

  try {
    checkCancelled();

    if (!req.file) {
      return res.status(400).json({
        error: "Please upload a PDF file.",
      });
    }

    const documentHash = createHash("sha256")
      .update(req.file.buffer)
      .digest("hex");

    checkCancelled();

    const existingDocument = await collection.get({
      where: { documentHash },
      include: ["metadatas"],
    });

    checkCancelled();

    if (existingDocument.ids.length > 0) {
      return res.status(409).json({
        error: "This PDF has already been uploaded.",
      });
    }

    // 1. Parse PDF
    parser = new PDFParse({
      data: req.file.buffer,
    });

    // 2. Extract text
    const result = await parser.getText();
    checkCancelled();

    const extractedText = result.text;

    if (!extractedText || !extractedText.trim()) {
      return res.status(400).json({
        error: "No readable text found in the PDF.",
      });
    }

    // 3. Divide text into chunks
    const chunks = splitIntoChunks(extractedText);

    checkCancelled();

    // Generate IDs before embedding so we can clean up if needed.
    uploadId = randomUUID();
    ids = chunks.map((_, index) => `${uploadId}-${index}`);

    // 4. Generate embeddings sequentially
    const embeddings = [];

    for (let i = 0; i < chunks.length; i++) {
      checkCancelled();

      const embedding = await generateEmbedding(chunks[i]);

      checkCancelled();

      embeddings.push(embedding);

      // Wait between requests to reduce quota spikes.
      if (i < chunks.length - 1) {
        await delay(2000);
        checkCancelled();
      }
    }

    // 5. Generate metadata
    const metadatas = chunks.map((_, index) => ({
      filename: req.file.originalname,
      chunkIndex: index,
      documentHash,
      uploadId,
    }));

    checkCancelled();

    // 6. Store everything in ChromaDB
    await collection.upsert({
      ids,
      documents: chunks,
      embeddings,
      metadatas,
    });

    upsertCompleted = true;

    // If cancellation happened while ChromaDB was saving,
    // remove the newly inserted chunks.
    checkCancelled();

    // 7. Send response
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

      // Clean up if the document was already stored.
      if (upsertCompleted && ids.length > 0) {
        try {
          await collection.delete({ ids });
        } catch (cleanupError) {
          console.error("Cancelled upload cleanup failed:", cleanupError);
        }
      }

      // The client has disconnected; do not send a response.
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

    // 3. Retrieve chunks from ChromaDB
    const results = await collection.query({
      queryEmbeddings: [queryEmbedding],
      nResults: TOP_K,
    });

    // 4. Extract ChromaDB response arrays
    const documents = results.documents?.[0] ?? [];
    const metadatas = results.metadatas?.[0] ?? [];
    const ids = results.ids?.[0] ?? [];
    const distances = results.distances?.[0] ?? [];

    // 5. Combine data into an array of objects
    const matches = documents.map((document, index) => ({
      id: ids[index],
      document,
      metadata: metadatas[index] ?? {},
      distance: distances[index],
    }));

    // 6. Apply similarity threshold
    const threshold = SIMILARITY_THRESHOLD;

    const relevantMatches = matches.filter((match) => {
      return (
        typeof match.distance === "number" &&
        Number.isFinite(match.distance) &&
        match.distance <= threshold
      );
    });

    // 7. Return filtered results
    res.json({
      query: query.trim(),
      totalResults: relevantMatches.length,
      results: relevantMatches,
    });
  } catch (error) {
    console.error("Search error:", error);

    res.status(500).json({
      error: error.message,
    });
  }
});

router.post("/ask", async (req, res) => {
  try {
    const { query, uploadId } = req.body;

    // 1. Validate the user's question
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

    // 3. Generate embedding for the user's question
    const queryEmbedding = await generateEmbedding(query.trim());

    // 4. Prepare ChromaDB query options
    const queryOptions = {
      queryEmbeddings: [queryEmbedding],
      nResults: TOP_K,
    };

    // Apply document filter if a specific PDF is selected
    if (uploadId) {
      queryOptions.where = {
        uploadId: uploadId.trim(),
      };
    }

    // 5. Retrieve relevant chunks from ChromaDB
    const results = await collection.query(queryOptions);

    // 6. Extract documents and metadata
    const documents = results.documents?.[0] ?? [];
    const metadatas = results.metadatas?.[0] ?? [];
    const ids = results.ids?.[0] ?? [];
    const distances = results.distances?.[0] ?? [];

    if (documents.length === 0) {
      return res.status(404).json({
        message: uploadId
          ? "No content found in the selected PDF."
          : "No documents found. Please upload a PDF first.",
      });
    }

    // 7. Prepare retrieved chunks with their source information
    const retrievedChunks = documents.map((document, index) => ({
      id: ids[index],
      document,
      filename: metadatas[index]?.filename,
      chunkIndex: metadatas[index]?.chunkIndex,
      distance: distances[index],
    }));

    // 8. Remove exact duplicate chunks
    const seen = new Set();

    const uniqueChunks = retrievedChunks.filter((chunk) => {
      if (seen.has(chunk.document)) {
        return false;
      }

      seen.add(chunk.document);
      return true;
    });

    // 9. Apply similarity threshold
    const relevantChunks = uniqueChunks.filter((chunk) => {
      return (
        typeof chunk.distance === "number" &&
        Number.isFinite(chunk.distance) &&
        chunk.distance <= SIMILARITY_THRESHOLD
      );
    });

    // 10. Handle case when no relevant chunks are found
    if (relevantChunks.length === 0) {
      return res.status(200).json({
        question: query.trim(),
        answer:
          "I couldn't find sufficiently relevant information in the uploaded documents.",
        sources: [],
      });
    }

    // 11. Combine retrieved chunks into one context string
    const context = relevantChunks
      .map(
        (chunk, index) =>
          `Source ${index + 1}:
Filename: ${chunk.filename}
Chunk: ${chunk.chunkIndex}

Content:
${chunk.document}`,
      )
      .join("\n\n----------------\n\n");

    // 12. Generate an answer using OpenRouter
    const answer = await generateAnswer(query.trim(), context);

    // 13. Return answer and source information
    return res.json({
      question: query.trim(),
      answer,
      sources: relevantChunks.map((chunk) => ({
        filename: chunk.filename,
        chunkIndex: chunk.chunkIndex,
        distance: chunk.distance,
      })),
    });
  } catch (error) {
    console.error("RAG error:", error);

    return res.status(500).json({
      error: "Unable to generate an answer.",
    });
  }
});

router.delete("/:uploadId", async (req, res) => {
  try {
    const { uploadId } = req.params;

    // Find all chunks belonging to this PDF
    const existingChunks = await collection.get({
      where: {
        uploadId: uploadId,
      },
      include: ["metadatas"],
    });

    // Check whether this PDF exists
    if (existingChunks.ids.length === 0) {
      return res.status(404).json({
        error: "PDF not found.",
      });
    }

    // Delete all chunks belonging to this PDF
    await collection.delete({
      ids: existingChunks.ids,
    });

    res.json({
      message: "PDF and its chunks deleted successfully.",
      uploadId: uploadId,
      deletedChunks: existingChunks.ids.length,
    });
  } catch (error) {
    console.error("PDF deletion error:", error);

    res.status(500).json({
      error: "Unable to delete PDF.",
    });
  }
});

router.get("/", async (req, res) => {
  try {
    const records = await collection.get({
      include: ["metadatas"],
    });

    const documents = new Map();

    records.metadatas.forEach((metadata) => {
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

    res.json({
      totalDocuments: documents.size,
      documents: Array.from(documents.values()),
    });
  } catch (error) {
    console.error("Document listing error:", error);

    res.status(500).json({
      error: "Unable to retrieve documents.",
    });
  }
});

//for fun

// router.delete("/deleteAll",async(req,res)=>{
//   try{
//       const results =await collection.get({
//     include: ["metadatas"],
//   })

//   const ids = results.ids

//   await collection.delete({
//       ids: ids,
//     });

//     res.status(200).json({
//       message:"All data deleted successfully"
//     })
//   }catch(err){
//     console.error("Document listing error:", error);

//     res.status(500).json({
//       error: "Unable to retrieve documents.",
//     });
//   }

// });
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
