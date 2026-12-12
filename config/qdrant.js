import { QdrantClient } from "@qdrant/js-client-rest";

const qdrant = new QdrantClient({
  url: process.env.QDRANT_URL || "http://localhost:6333",
  apiKey: process.env.QDRANT_API_KEY,
});

export const COLLECTION_NAME = "programming_notes";

export const connectQdrant = async () => {
  const collections = await qdrant.getCollections();

  console.log("Qdrant connected successfully!");
  console.log("Collections:", collections.collections);

  const collectionExists = collections.collections.some(
    (collection) => collection.name === COLLECTION_NAME
  );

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
};

export default qdrant;