import { ChromaClient } from "chromadb";

const chroma = new ChromaClient({
  host: "localhost",
  port: 8000,
  ssl: false
});

const heartbeat = await chroma.heartbeat();

console.log("ChromaDB connected successfully!");
console.log("Heartbeat:", heartbeat);

// Create collection if it doesn't exist.
// Otherwise, reuse the existing collection.
export const collection = await chroma.getOrCreateCollection({
  name: "programming_notes",
  embeddingFunction: null
});

console.log("Collection ready: programming_notes");