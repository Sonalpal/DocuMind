
import express from "express";
import { collection } from "../config/chroma.js";
import { generateEmbedding } from "../services/embeddingService.js";
import { TOP_K } from "../config/ragConfig.js";

const router = express.Router();

// Sample programming notes
const notes = [
  {
    id: "note_1",
    text: "JavaScript is used to build interactive websites.",
    topic: "JavaScript"
  },
  {
    id: "note_2",
    text: "React is a JavaScript library for building user interfaces.",
    topic: "React"
  },
  {
    id: "note_3",
    text: "MongoDB is a NoSQL database that stores documents.",
    topic: "MongoDB"
  },
  {
    id: "note_4",
    text: "Node.js allows JavaScript to run on the server.",
    topic: "Node.js"
  },
  {
    id: "note_5",
    text: "Express.js is a framework used to build APIs with Node.js.",
    topic: "Express"
  }
];

// API to store notes and embeddings
router.post("/index", async (req, res) => {
  try {
    const embeddings = await Promise.all(
      notes.map(note => generateEmbedding(note.text))
    );

    await collection.upsert({
      ids: notes.map(note => note.id),
      documents: notes.map(note => note.text),
      embeddings: embeddings,
      metadatas: notes.map(note => ({
        topic: note.topic
      }))
    });

    res.json({
      message: "Notes indexed successfully!",
      totalNotes: notes.length
    });

  } catch (error) {
    console.error(error);

    res.status(500).json({
      error: error.message
    });
  }
});


// API for semantic search
router.post("/search", async (req, res) => {
  try {
    const { query } = req.body;

    // Validate user query
    if (!query || typeof query !== "string" || !query.trim()) {
      return res.status(400).json({
        error: "Please provide a valid search query."
      });
    }

    // Convert search query into an embedding
    const queryEmbedding = await generateEmbedding(query.trim());

    // Search for similar vectors in ChromaDB
    const results = await collection.query({
      queryEmbeddings: [queryEmbedding],
      nResults: TOP_K
    });

    // Format search results
    const matches = (results.documents?.[0] ?? []).map(
      (document, index) => ({
        id: results.ids[0][index],
        document: document,
        metadata: results.metadatas?.[0]?.[index] ?? {},
        distance: results.distances?.[0]?.[index]
      })
    );

    res.json({
      query,
      totalResults: matches.length,
      results: matches
    });

  } catch (error) {
    console.error(error);

    res.status(500).json({
      error: error.message
    });
  }
});
// API to view stored records in ChromaDB
router.get("/records", async (req, res) => {
  try {
    const data = await collection.get({
      include: ["documents", "metadatas", "embeddings"]
    });

    const records = data.ids.map((id, index) => ({
      id: id,
      document: data.documents?.[index],
      metadata: data.metadatas?.[index],
      embeddingDimensions: data.embeddings?.[index]?.length,
      firstFiveEmbeddingValues: data.embeddings?.[index]?.slice(0, 5)
    }));

    res.json({
      totalRecords: records.length,
      records: records
    });

  } catch (error) {
    console.error(error);
    res.status(500).json({
      error: error.message
    });
  }
});
export default router;
