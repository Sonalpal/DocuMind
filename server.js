import "dotenv/config";
import express from "express";
import cors from "cors";

import searchRoutes from "./routes/searchRoutes.js";
import documentRoutes from "./routes/documentRoutes.js";
import { connectQdrant } from "./config/qdrant.js";

const app = express();

app.use(cors());
app.use(express.json());

app.use("/api", searchRoutes);
app.use("/api/documents", documentRoutes);

const PORT = process.env.PORT || 5000;

const startServer = async () => {
  try {
    // Connect to Qdrant and initialize the collection
    await connectQdrant();

    // Start Express server after successful connection
    app.listen(PORT, () => {
      console.log(`Server running on port ${PORT}`);
    });
  } catch (error) {
    console.error("Failed to start server:", {
      name: error.name,
      message: error.message,
      cause: error.cause?.message,
      code: error.cause?.code,
    });
    process.exit(1);
  }
};

startServer();
