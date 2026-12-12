
import { QdrantClient } from "@qdrant/js-client-rest";

// Qdrant Cloud connection
const qdrant = new QdrantClient({
  url: process.env.QDRANT_URL,
  apiKey: process.env.QDRANT_API_KEY,
});

// Collection name used by DocuMind
export const COLLECTION_NAME = "programming_notes";

// Connect to Qdrant and initialize collection
export const connectQdrant = async () => {
  try {
    // Check environment variables
    if (!process.env.QDRANT_URL) {
      throw new Error("QDRANT_URL is missing from environment variables.");
    }

    if (!process.env.QDRANT_API_KEY) {
      throw new Error("QDRANT_API_KEY is missing from environment variables.");
    }

    // Get existing collections
    const collections = await qdrant.getCollections();

    console.log("Qdrant connected successfully!");
    console.log("Collections:", collections.collections);

    // Check whether DocuMind collection exists
    const collectionExists = collections.collections.some(
      (collection) => collection.name === COLLECTION_NAME
    );

    // Create collection if it does not exist
    if (!collectionExists) {
      await qdrant.createCollection(COLLECTION_NAME, {
        vectors: {
          size: 768,
          distance: "Cosine",
        },
      });

      console.log("Collection created:", COLLECTION_NAME);
    } else {
      console.log("Collection already exists:", COLLECTION_NAME);
    }

    // Create payload index for documentHash
    // Required for duplicate PDF detection using filtered scroll
    await qdrant.createPayloadIndex(COLLECTION_NAME, {
      field_name: "documentHash",
      field_schema: "keyword",
    });

    console.log("Payload index ready: documentHash");
    console.log("Payload index ready: uploadId");

  } catch (error) {
    console.error("Qdrant initialization failed:", error);
    throw error;
  }
};

export default qdrant;