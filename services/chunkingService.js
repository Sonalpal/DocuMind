
export const splitIntoChunks = (
  text,
  chunkSize = 500,
  overlap = 100
) => {
  if (!text || !text.trim()) {
    return [];
  }

  if (overlap >= chunkSize || overlap < 0) {
    throw new Error("Overlap must be smaller than chunk size.");
  }

  const words = text.trim().split(/\s+/);
  const chunks = [];

  const step = chunkSize - overlap;

  for (let i = 0; i < words.length; i += step) {
    const chunkWords = words.slice(i, i + chunkSize);

    chunks.push(chunkWords.join(" "));

    if (i + chunkSize >= words.length) {
      break;
    }
  }

  return chunks;
};
