import { GoogleGenAI } from "@google/genai";

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
});

// Creates a delay using milliseconds
const delay = (ms) => {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
};
const RETRYABLE_STATUS_CODES = [429, 500, 503];
export const generateEmbedding = async (text) => {
  const MAX_ATTEMPTS = 4;
  let lastError;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const result = await ai.models.embedContent({
        model: "gemini-embedding-001",
        contents: text,
        config: {
          outputDimensionality: 768,
        },
      });

      const embedding = result.embeddings?.[0]?.values;

      if (!embedding) {
        throw new Error("Embedding generation failed");
      }

      return embedding;
    } catch (error) {
      lastError = error;

      const statusCode = error.status ?? error.statusCode;

      // Stop immediately for non-retryable errors
      if (!RETRYABLE_STATUS_CODES.includes(statusCode)) {
        throw error;
      }

      if (attempt === MAX_ATTEMPTS) {
        break;
      }

      const waitTime = 1000 * Math.pow(2, attempt - 1);

      console.log(
        `Embedding attempt ${attempt} failed. Retrying in ${waitTime / 1000} seconds...`,
      );

      await delay(waitTime);
    }
  }

  throw lastError;
};
