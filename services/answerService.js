
export const generateAnswer = async (question, context) => {
  if (!process.env.OPENROUTER_API_KEY) {
    throw new Error("OPENROUTER_API_KEY is missing.");
  }

  const response = await fetch(
    "https://openrouter.ai/api/v1/chat/completions",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: "openrouter/free",
        messages: [
          {
            role: "system",
            content: `You are a helpful question-answering assistant.
Answer the user's question using only the provided document context.
If the answer is not available in the context, clearly say that
the provided documents do not contain the answer.
Do not invent information.`
          },
          {
            role: "user",
            content: `DOCUMENT CONTEXT:
${context}

USER QUESTION:
${question}`
          }
        ],
        temperature: 0.2
      })
    }
  );

  const data = await response.json();

  if (!response.ok) {
    throw new Error(
      data.error?.message || `OpenRouter error: ${response.status}`
    );
  }

  const answer = data.choices?.[0]?.message?.content;

  if (!answer) {
    throw new Error("OpenRouter returned an empty answer.");
  }

  return answer;
};
