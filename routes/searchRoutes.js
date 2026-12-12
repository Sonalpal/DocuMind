
import express from "express";
import { randomUUID } from "node:crypto";

import qdrant, {
  COLLECTION_NAME,
} from "../config/qdrant.js";

import { generateEmbedding } from "../services/embeddingService.js";
import { TOP_K } from "../config/ragConfig.js";

const router = express.Router();

// Sample programming notes
const notes = [
  {
    id: "note_1",
    text: "JavaScript is used to build interactive websites.",
    topic: "JavaScript",
  },
  {
    id: "note_2",
    text: "React is a JavaScript library for building user interfaces.",
    topic: "React",
  },
  {
    id: "note_3",
    text: "MongoDB is a NoSQL database that stores documents.",
    topic: "MongoDB",
  },
  {
    id: "note_4",
    text: "Node.js allows JavaScript to run on the server.",
    topic: "Node.js",
  },
  {
    id: "note_5",
    text: "Express.js is a framework used to build APIs with Node.js.",
    topic: "Express",
  },
];

// Stable UUIDs for the sample notes.
// Qdrant does not accept arbitrary string IDs such as note_1.
const noteIds = {
  note_1: "00000000-0000-4000-8000-000000000001",
  note_2: "00000000-0000-4000-8000-000000000002",
  note_3: "00000000-0000-4000-8000-000000000003",
  note_4: "00000000-0000-4000-8000-000000000004",
  note_5: "00000000-0000-4000-8000-000000000005",
};

// --------------------------------------------------
// 1. API to store notes and embeddings
// POST /api/index
// --------------------------------------------------

router.post("/index", async (req, res) => {
  try {
    // Generate embeddings for all notes
    const embeddings = await Promise.all(
      notes.map((note) => generateEmbedding(note.text))
    );

    // Prepare Qdrant points
    const points = notes.map((note, index) => ({
      id: noteIds[note.id],

      vector: embeddings[index],

      payload: {
        noteId: note.id,
        document: note.text,
        topic: note.topic,
      },
    }));

    // Insert or update points in Qdrant
    await qdrant.upsert(COLLECTION_NAME, {
      points,
      wait: true,
    });

    return res.json({
      message: "Notes indexed successfully!",
      totalNotes: notes.length,
    });

  } catch (error) {
    console.error("Indexing error:", error);

    return res.status(500).json({
      error: error.message,
    });
  }
});

// --------------------------------------------------
// 2. API for semantic search
// POST /api/search
// --------------------------------------------------

router.post("/search", async (req, res) => {
  try {
    const { query } = req.body;

    // Validate user query
    if (!query || typeof query !== "string" || !query.trim()) {
      return res.status(400).json({
        error: "Please provide a valid search query.",
      });
    }

    // Convert search query into an embedding
    const queryEmbedding = await generateEmbedding(query.trim());

    // Search for similar vectors in Qdrant
    const results = await qdrant.query(COLLECTION_NAME, {
      query: queryEmbedding,
      limit: TOP_K,
      with_payload: true,
      with_vector: false,
    });

    // Format search results
    const matches = results.points.map((point) => ({
      id: point.payload?.noteId || point.id,
      document: point.payload?.document,
      metadata: {
        topic: point.payload?.topic,
      },
      score: point.score,
    }));

    return res.json({
      query: query.trim(),
      totalResults: matches.length,
      results: matches,
    });

  } catch (error) {
    console.error("Search error:", error);

    return res.status(500).json({
      error: error.message,
    });
  }
});

// --------------------------------------------------
// 3. API to view stored records in Qdrant
// GET /api/records
// --------------------------------------------------

router.get("/records", async (req, res) => {
  try {
    // Retrieve stored points, including their vectors
    const data = await qdrant.scroll(COLLECTION_NAME, {
      limit: 1000,
      with_payload: true,
      with_vector: true,
    });

    // Format records
    const records = data.points.map((point) => {
      const vector = Array.isArray(point.vector)
        ? point.vector
        : [];

      return {
        id: point.payload?.noteId || point.id,

        document: point.payload?.document,

        metadata: {
          topic: point.payload?.topic,
        },

        embeddingDimensions: vector.length,

        firstFiveEmbeddingValues: vector.slice(0, 5),
      };
    });

    return res.json({
      totalRecords: records.length,
      records,
    });

  } catch (error) {
    console.error("Records retrieval error:", error);

    return res.status(500).json({
      error: error.message,
    });
  }
});

export default router;
