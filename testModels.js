
import "dotenv/config";
import { GoogleGenAI } from "@google/genai";

async function main() {
  try {
    const ai = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY
    });

    console.log("Checking Gemini API...");

    const models = await ai.models.list({
      config: {
        pageSize: 100
      }
    });

    let count = 0;

    for await (const model of models) {
      count++;

      console.log("\nModel number:", count);
      console.log("Name:", model.name);
      console.log("Full details:", JSON.stringify(model, null, 2));
    }

    console.log("\nTotal models found:", count);

    if (count === 0) {
      console.log("No models were returned by the API.");
    }

  } catch (error) {
    console.error("Gemini API error:", error);
  }
}

main();
